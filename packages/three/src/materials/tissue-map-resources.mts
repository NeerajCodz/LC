import {
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  NearestFilter,
  NearestMipmapNearestFilter,
  NoColorSpace,
  RedFormat,
  RedIntegerFormat,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  UnsignedShortType,
  type WebGLRenderer,
} from "three";

type Plane = {
  readonly name: string;
  readonly format: string;
  readonly encoding: string;
  readonly components: readonly string[];
};

// Structural view of the CPU writer's result, with no dependency on its Node bridge.
type TissueMaps = {
  readonly manifest: {
    readonly version: string;
    readonly channels: readonly Plane[];
    readonly levels: readonly { mip: number; width: number; height: number }[];
  };
  /** Returns a new, independently owned copy of the specified CPU plane and level. */
  copy(name: string, mip?: number): Uint8Array;
};

type Context = Pick<
  ReturnType<WebGLRenderer["getContext"]>,
  "isContextLost" | "getError" | "NO_ERROR"
>;
type TextureOwner = Pick<WebGLRenderer, "initTexture"> & {
  readonly capabilities: Pick<WebGLRenderer["capabilities"], "maxTextureSize">;
  getContext(): Context;
};

type Lease = {
  readonly texture: DataTexture;
  release(): void;
};
type Entry = { texture: DataTexture; refs: number };
const owners = new WeakMap<
  TextureOwner,
  WeakMap<TissueMaps, Map<string, Entry>>
>();
const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

function textureEncoding({ name, format, encoding, components }: Plane) {
  if (format === "float32-le") {
    if (encoding === "linear-sRGB-D65" && components.join() === "R,G,B") {
      return {
        format: RGBAFormat,
        type: FloatType,
        colorSpace: LinearSRGBColorSpace,
        internal: "RGBA32F",
      } as const;
    }
    if (encoding === "linear-data") {
      if (components.length === 1) {
        return {
          format: RedFormat,
          type: FloatType,
          colorSpace: NoColorSpace,
          internal: "R32F",
        } as const;
      }
      if (components.join() === "X,Y,Z") {
        return {
          format: RGBAFormat,
          type: FloatType,
          colorSpace: NoColorSpace,
          internal: "RGBA32F",
        } as const;
      }
    }
  }
  if (
    format === "unorm8" &&
    encoding === "sRGB" &&
    components.join() === "R,G,B"
  ) {
    return {
      format: RGBAFormat,
      type: UnsignedByteType,
      colorSpace: SRGBColorSpace,
      internal: "SRGB8_ALPHA8",
    } as const;
  }
  if (
    format === "uint16-le" &&
    encoding === "linear-data" &&
    components.join() === "id"
  ) {
    return {
      format: RedIntegerFormat,
      type: UnsignedShortType,
      colorSpace: NoColorSpace,
      internal: "R16UI",
    } as const;
  }
  throw new RangeError(`MAT-002: no exact WebGL texture encoding for ${name}`);
}

function nativeWords(
  bytes: Uint8Array,
  Word: Float32ArrayConstructor | Uint16ArrayConstructor,
) {
  const stride = Word.BYTES_PER_ELEMENT;
  const length = bytes.byteLength / stride;
  if (littleEndian && bytes.byteOffset % stride === 0) {
    return stride === 4
      ? new Float32Array(bytes.buffer, bytes.byteOffset, length)
      : new Uint16Array(bytes.buffer, bytes.byteOffset, length);
  }
  const data = new Word(length);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < length; i++)
    data[i] =
      stride === 4
        ? view.getFloat32(i * stride, true)
        : view.getUint16(i * stride, true);
  return data;
}

function uploadImage(
  maps: TissueMaps,
  plane: Plane,
  encoding: ReturnType<typeof textureEncoding>,
  { width, height, mip }: TissueMaps["manifest"]["levels"][number],
) {
  const copy = maps.copy(plane.name, mip);
  const size = width * height;
  const stride =
    encoding.type === FloatType
      ? 4
      : encoding.type === UnsignedShortType
        ? 2
        : 1;
  if (copy.byteLength !== size * plane.components.length * stride)
    throw new RangeError(
      `MAT-002: wrong byte length for ${plane.name} mip ${mip}`,
    );
  const samples =
    encoding.type === FloatType
      ? nativeWords(copy, Float32Array)
      : encoding.type === UnsignedShortType
        ? nativeWords(copy, Uint16Array)
        : copy;
  if (encoding.format !== RGBAFormat) return { data: samples, width, height };

  // Use WebGL2's sized RGBA formats without changing the three authored values.
  // The fourth component is opaque padding, never opacity or thickness data.
  const display = encoding.type === UnsignedByteType;
  const data = display ? new Uint8Array(size * 4) : new Float32Array(size * 4);
  const opaque = display ? 255 : 1;
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    data[i] = samples[j]!;
    data[i + 1] = samples[j + 1]!;
    data[i + 2] = samples[j + 2]!;
    data[i + 3] = opaque;
  }
  return { data, width, height };
}

function requireLive(context: Context) {
  if (context.isContextLost())
    throw new Error("MAT-002: WebGL context is lost");
}

function checkWebGLError(context: Context, when: string) {
  const code = context.getError();
  if (code !== context.NO_ERROR)
    throw new Error(`MAT-002: WebGL error 0x${code.toString(16)} ${when}`);
}

function upload(
  renderer: TextureOwner,
  context: Context,
  maps: TissueMaps,
  name: string,
) {
  if (maps.manifest.version !== "lc.tissue.maps/1")
    throw new RangeError("MAT-002: unsupported tissue map manifest");
  const plane = maps.manifest.channels.find((channel) => channel.name === name);
  if (!plane) throw new RangeError(`MAT-002: unknown tissue plane ${name}`);
  const encoding = textureEncoding(plane);
  const { width, height } = maps.manifest.levels[0]!;
  if (Math.max(width, height) > renderer.capabilities.maxTextureSize)
    throw new RangeError(
      `MAT-002: ${name} exceeds the renderer's maximum texture size`,
    );

  checkWebGLError(context, "before tissue upload");
  const images = maps.manifest.levels.map((level) =>
    uploadImage(maps, plane, encoding, level),
  );
  const texture = new DataTexture(
    images[0]!.data,
    width,
    height,
    encoding.format,
    encoding.type,
  );
  try {
    texture.name = `MAT-002 ${name}`;
    texture.internalFormat = encoding.internal;
    texture.colorSpace = encoding.colorSpace;
    // DataTexture's explicit chain includes level 0. No driver-generated mips.
    texture.mipmaps = images;
    // Core WebGL2 does not guarantee float32 linear filtering; IDs must never blend.
    if (encoding.type === UnsignedByteType) {
      texture.magFilter = LinearFilter;
      texture.minFilter = LinearMipmapLinearFilter;
    } else {
      texture.magFilter = NearestFilter;
      texture.minFilter = NearestMipmapNearestFilter;
    }
    texture.needsUpdate = true;
    renderer.initTexture(texture);
    requireLive(context);
    checkWebGLError(context, "during tissue upload");
    return texture;
  } catch (error) {
    texture.dispose();
    throw error;
  }
}

/**
 * Acquire one plane for this renderer and CPU bundle identity, with an independent release.
 * Only sample the texture on that renderer. Do not mutate, clone, or dispose it directly;
 * release all leases before disposing the renderer. Copies of the CPU plane remain independent.
 * A new upload checks the context's WebGL error flag before and after initTexture. A pending
 * error is consumed and reported rather than attributing an earlier error to this upload.
 */
export function acquireTissueMapTexture(
  renderer: TextureOwner,
  maps: TissueMaps,
  name: string,
): Lease {
  const context = renderer.getContext();
  requireLive(context);
  let byBundle = owners.get(renderer);
  let byPlane = byBundle?.get(maps);
  let entry = byPlane?.get(name);
  if (!entry) {
    const texture = upload(renderer, context, maps, name);
    if (!byBundle) owners.set(renderer, (byBundle = new WeakMap()));
    if (!byPlane) byBundle.set(maps, (byPlane = new Map()));
    entry = { texture, refs: 0 };
    byPlane.set(name, entry);
  }

  const planes = byPlane!;
  const leaseEntry = entry;
  let active = true;
  leaseEntry.refs++;
  return {
    texture: leaseEntry.texture,
    release() {
      if (!active) return;
      active = false;
      if (--leaseEntry.refs === 0) {
        planes.delete(name);
        leaseEntry.texture.dispose();
      }
    },
  };
}
