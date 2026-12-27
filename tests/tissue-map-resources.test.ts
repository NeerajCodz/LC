import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ClampToEdgeWrapping,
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
  type Texture,
} from "three";
import { acquireTissueMapTexture } from "../packages/three/src/materials/tissue-map-resources.mjs";
import { generateTissueMaps } from "../scripts/tissue-maps.mjs";

const recipe: Parameters<typeof generateTissueMaps>[0] = JSON.parse(
  readFileSync(
    new URL("./evidence/tickets/MAT-002/recipe.json", import.meta.url),
    "utf8",
  ),
);

// Real Three textures; instrument the renderer's upload boundary in Node, not a GL driver.
function owner(onUpload?: (texture: DataTexture) => void) {
  const state = { lost: false, error: 0 };
  const context = {
    NO_ERROR: 0 as const,
    isContextLost: () => state.lost,
    getError() {
      const error = state.error;
      state.error = 0;
      return error;
    },
  };
  const uploads: DataTexture[] = [];
  const disposals: DataTexture[] = [];
  const live = new Set<DataTexture>();
  const renderer = {
    capabilities: { maxTextureSize: 4096 },
    getContext: () => context,
    initTexture(texture: Texture) {
      assert.ok(texture instanceof DataTexture);
      uploads.push(texture);
      live.add(texture);
      texture.addEventListener("dispose", () => {
        disposals.push(texture);
        live.delete(texture);
      });
      onUpload?.(texture);
    },
  } satisfies Parameters<typeof acquireTissueMapTexture>[0];
  return { state, renderer, uploads, disposals, live };
}

test("MAT-002 shares one lease entry per renderer, CPU bundle and plane", () => {
  const maps = generateTissueMaps(recipe);
  const sameBytes = generateTissueMaps(recipe);
  const original = maps.copy("roughness");
  const a = owner();
  const b = owner();
  const a1 = acquireTissueMapTexture(a.renderer, maps, "roughness");
  const a2 = acquireTissueMapTexture(a.renderer, maps, "roughness");
  const otherBundle = acquireTissueMapTexture(
    a.renderer,
    sameBytes,
    "roughness",
  );
  const otherPlane = acquireTissueMapTexture(a.renderer, maps, "regionId");
  const b1 = acquireTissueMapTexture(b.renderer, maps, "roughness");
  assert.equal(a1.texture, a2.texture);
  assert.notEqual(a1.texture, otherBundle.texture);
  assert.notEqual(a1.texture, otherPlane.texture);
  assert.notEqual(a1.texture, b1.texture);
  assert.notEqual(a1.texture.source, b1.texture.source);
  assert.deepEqual(a.uploads, [
    a1.texture,
    otherBundle.texture,
    otherPlane.texture,
  ]);
  assert.deepEqual(b.uploads, [b1.texture]);

  const dataA = a1.texture.image.data;
  const dataB = b1.texture.image.data;
  assert.ok(dataA instanceof Float32Array && dataB instanceof Float32Array);
  assert.notEqual(dataA.buffer, dataB.buffer);
  dataA.fill(2);
  assert.equal(dataB[0], new DataView(original.buffer).getFloat32(0, true));
  assert.deepEqual(maps.copy("roughness"), original);

  a1.release();
  a1.release();
  assert.ok(a.live.has(a2.texture));
  assert.deepEqual(a.disposals, []);
  a2.release();
  assert.deepEqual(a.disposals, [a1.texture]);
  assert.ok(b.live.has(b1.texture));

  const a3 = acquireTissueMapTexture(a.renderer, maps, "roughness");
  const b2 = acquireTissueMapTexture(b.renderer, maps, "roughness");
  assert.notEqual(a3.texture, a1.texture);
  assert.deepEqual(a3.texture.image.data, dataB);
  assert.equal(b1.texture, b2.texture);
  a2.release();
  assert.ok(a.live.has(a3.texture));
  b1.release();
  b2.release();
  assert.deepEqual(b.disposals, [b1.texture]);
  assert.ok(a.live.has(a3.texture));

  a3.release();
  otherBundle.release();
  otherPlane.release();
  assert.deepEqual(a.disposals, [
    a1.texture,
    a3.texture,
    otherBundle.texture,
    otherPlane.texture,
  ]);
  assert.deepEqual(maps.copy("roughness"), original);
});

for (const failure of ["throw", "webgl"] as const) {
  test(`MAT-002 disposes failed ${failure} upload before allowing retry`, () => {
    const maps = generateTissueMaps(recipe);
    const original = maps.copy("pigment");
    const allocationError = new Error("texture allocation failed");
    const gpu = owner((texture) => {
      if (gpu.uploads.length !== 1) return;
      texture.image.data?.fill(0);
      if (failure === "throw") throw allocationError;
      gpu.state.error = 0x0505; // OUT_OF_MEMORY
    });

    assert.throws(
      () => acquireTissueMapTexture(gpu.renderer, maps, "pigment"),
      failure === "throw"
        ? (error) => error === allocationError
        : /WebGL error 0x505 during tissue upload/,
    );
    assert.deepEqual(gpu.disposals, [gpu.uploads[0]]);
    assert.equal(gpu.live.size, 0);
    assert.deepEqual(maps.copy("pigment"), original);

    const next = acquireTissueMapTexture(gpu.renderer, maps, "pigment");
    assert.notEqual(next.texture, gpu.uploads[0]);
    assert.equal(
      next.texture.image.data?.[0],
      new DataView(original.buffer).getFloat32(0, true),
    );
    next.release();
    next.release();
    assert.deepEqual(gpu.disposals, [gpu.uploads[0], next.texture]);
    assert.equal(gpu.live.size, 0);
  });
}

test("MAT-002 a lost, undersized or errored renderer does not affect CPU maps", () => {
  const maps = generateTissueMaps(recipe);
  const bytes = maps.copy("regionId", 1);
  const { renderer, state, uploads } = owner();
  state.lost = true;
  assert.throws(
    () => acquireTissueMapTexture(renderer, maps, "regionId"),
    /context is lost/,
  );
  state.lost = false;
  renderer.capabilities.maxTextureSize = 16;
  assert.throws(
    () => acquireTissueMapTexture(renderer, maps, "regionId"),
    /maximum texture size/,
  );
  renderer.capabilities.maxTextureSize = 4096;
  state.error = 0x0502; // INVALID_OPERATION from earlier work
  assert.throws(
    () => acquireTissueMapTexture(renderer, maps, "regionId"),
    /0x502 before tissue upload/,
  );
  assert.deepEqual(uploads, []);
  assert.deepEqual(maps.copy("regionId", 1), bytes);
  assert.equal(maps.manifest.gpu.status, "not-run");
  acquireTissueMapTexture(renderer, maps, "regionId").release();
});

test("MAT-002 preserves authored texels and mip levels with exact texture encodings", () => {
  const maps = generateTissueMaps({
    ...recipe,
    probes: { ...recipe.probes, normalTS: [0, -0.6, 0.8] },
  });
  const { renderer } = owner();
  const vein = maps.manifest.regions.find(
    ({ record }) => record.id === "petal-vein-upper",
  );
  assert.ok(vein);
  for (const [name, format, type, internal, space, components] of [
    ["pigment", RGBAFormat, FloatType, "RGBA32F", LinearSRGBColorSpace, 3],
    [
      "pigmentSrgb",
      RGBAFormat,
      UnsignedByteType,
      "SRGB8_ALPHA8",
      SRGBColorSpace,
      3,
    ],
    ["normalTS", RGBAFormat, FloatType, "RGBA32F", NoColorSpace, 3],
    ["roughness", RedFormat, FloatType, "R32F", NoColorSpace, 1],
    [`mask-${vein.id}`, RedFormat, FloatType, "R32F", NoColorSpace, 1],
    ["regionId", RedIntegerFormat, UnsignedShortType, "R16UI", NoColorSpace, 1],
  ] as const) {
    const lease = acquireTissueMapTexture(renderer, maps, name);
    try {
      const { texture } = lease;
      assert.equal(texture.colorSpace, space, name);
      assert.equal(texture.type, type, name);
      assert.equal(texture.format, format, name);
      assert.equal(texture.internalFormat, internal, name);
      assert.equal(texture.flipY, false);
      assert.equal(texture.generateMipmaps, false);
      assert.equal(texture.wrapS, ClampToEdgeWrapping);
      assert.equal(texture.wrapT, ClampToEdgeWrapping);
      const display = type === UnsignedByteType;
      assert.equal(texture.magFilter, display ? LinearFilter : NearestFilter);
      assert.equal(
        texture.minFilter,
        display ? LinearMipmapLinearFilter : NearestMipmapNearestFilter,
      );
      assert.equal(texture.mipmaps.length, maps.manifest.levels.length);
      for (const { width, height, mip } of maps.manifest.levels) {
        const image = texture.mipmaps[mip]!;
        assert.ok("data" in image);
        assert.equal(image.width, width);
        assert.equal(image.height, height);
        if (mip === 0) assert.equal(texture.image.data, image.data);
        const ArrayType = display
          ? Uint8Array
          : type === FloatType
            ? Float32Array
            : Uint16Array;
        assert.ok(image.data instanceof ArrayType);
        const stride = format === RGBAFormat ? 4 : 1;
        const bytes = maps.copy(name, mip);
        const view = new DataView(
          bytes.buffer,
          bytes.byteOffset,
          bytes.byteLength,
        );
        const expected = new ArrayType(width * height * stride);
        for (let i = 0; i < width * height; i++) {
          for (let c = 0; c < components; c++) {
            const j = i * components + c;
            expected[i * stride + c] = display
              ? view.getUint8(j)
              : type === FloatType
                ? view.getFloat32(4 * j, true)
                : view.getUint16(2 * j, true);
          }
          if (stride === 4) expected[i * stride + 3] = display ? 255 : 1;
        }
        assert.deepEqual(image.data, expected, `${name} mip ${mip}`);
      }
    } finally {
      lease.release();
    }
  }
});

test("MAT-002 leaves float64 metre planes on CPU instead of silently rounding them", () => {
  const maps = generateTissueMaps(recipe);
  const { renderer, uploads } = owner();
  for (const name of ["displacementMeters", "thicknessMeters"]) {
    assert.throws(
      () => acquireTissueMapTexture(renderer, maps, name),
      /no exact WebGL texture encoding/,
    );
    const bytes = maps.copy(name);
    assert.ok(bytes.byteLength > 0);
    assert.equal(
      new DataView(bytes.buffer).getFloat64(0, true),
      recipe.probes[name],
    );
  }
  assert.deepEqual(uploads, []);
});
