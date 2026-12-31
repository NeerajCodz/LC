import type { DataTexture, Material, WebGLRenderer } from "three";

type Upload = { bytes: number; width: number; height: number };

type WrapperRecord = { id: number; disposals: number };
type NativeRecord = { id: number; deletions: number; uploads: Upload[] };
type MaterialProperties = {
  uniforms?: { uTissueAtlas?: { value: DataTexture } };
};
type TextureProperties = { __webglTexture?: WebGLTexture };

type TissueSample = Upload & {
  wrapper: number;
  native: number;
  disposals: number;
  deletions: number;
  uploads: Upload[];
};

export type TissueContext = {
  id: number;
  connected: boolean;
  losses: number;
  frames: number;
  unmatchedDraws: number;
  samples: TissueSample[];
};

declare global {
  interface Window {
    lcTissueProbe: {
      snapshot(canvasOrId: HTMLCanvasElement | number): TissueContext | null;
      adapterRequests(): number;
    };
  }
}

/** Install before navigation; Playwright serializes this function on its own. */
export function installTissueContextProbe() {
  let adapterRequests = 0;
  // Deterministic no-adapter path: count optional bake requests without depending
  // on browser WebGPU support. The real app still produces and uploads its CPU field.
  Object.defineProperty(navigator, "gpu", {
    configurable: true,
    value: {
      requestAdapter() {
        adapterRequests++;
        return Promise.resolve(null);
      },
    },
  });

  let nextId = 0;
  const bytes = new WeakMap<ArrayBufferView, number>();
  const nativeIds = new WeakMap<WebGLTexture, number>();
  function objectId<T extends object>(ids: WeakMap<T, number>, object: T) {
    let id = ids.get(object);
    if (id === undefined) {
      id = ++nextId;
      ids.set(object, id);
    }
    return id;
  }
  const wrappers = new WeakMap<DataTexture, WrapperRecord>();
  const canvasIds = new WeakMap<HTMLCanvasElement, number>();
  const snapshots = new Map<number, () => TissueContext>();
  window.lcTissueProbe = {
    snapshot(canvasOrId) {
      const id =
        typeof canvasOrId === "number" ? canvasOrId : canvasIds.get(canvasOrId);
      return id === undefined ? null : (snapshots.get(id)?.() ?? null);
    },
    adapterRequests: () => adapterRequests,
  };

  // Three r185's observer runs on the actual application renderer, before the
  // first material draw. Never run an extra draw or dispatch a dispose event here.
  const diagnostics = new EventTarget();
  Object.assign(window, { __THREE_DEVTOOLS__: diagnostics });
  diagnostics.addEventListener("observe", (event) => {
    const observed = event as CustomEvent<WebGLRenderer>;
    const renderer = observed.detail;
    const canvas = renderer.domElement;
    if (
      !("isWebGLRenderer" in renderer) ||
      renderer.isWebGLRenderer !== true ||
      !(canvas instanceof HTMLCanvasElement)
    )
      return;
    const gl = renderer.getContext();
    if (!(gl instanceof WebGL2RenderingContext)) return;

    const id = ++nextId;
    let losses = 0;
    let frames = 0;
    let lastFrame: number | undefined;
    let unmatchedDraws = 0;
    let material: Material | undefined;
    let program: WebGLProgram | null = null;
    let activeUnit =
      (gl.getParameter(gl.ACTIVE_TEXTURE) as number) - gl.TEXTURE0;
    const bindings = new Map<number, WebGLTexture>();
    const samplers = new WeakMap<WebGLProgram, { unit: number }>();
    const locations = new WeakMap<WebGLUniformLocation, { unit: number }>();
    const textures = new WeakMap<WebGLTexture, NativeRecord>();
    const nativeRecord = (texture: WebGLTexture) => {
      let native = textures.get(texture);
      if (!native) {
        native = {
          id: objectId(nativeIds, texture),
          deletions: 0,
          uploads: [],
        };
        textures.set(texture, native);
      }
      return native;
    };
    const samples: {
      upload: Upload;
      wrapper: WrapperRecord;
      native: NativeRecord;
    }[] = [];
    canvasIds.set(canvas, id);
    canvas.addEventListener("webglcontextlost", () => losses++);
    const canvasRef = new WeakRef(canvas);
    snapshots.set(id, () => ({
      id,
      connected: canvasRef.deref()?.isConnected ?? false,
      losses,
      frames,
      unmatchedDraws,
      samples: samples.map(({ upload, wrapper, native }) => ({
        ...upload,
        wrapper: wrapper.id,
        native: native.id,
        disposals: wrapper.disposals,
        deletions: native.deletions,
        uploads: native.uploads,
      })),
    }));

    const render = renderer.renderBufferDirect;
    renderer.renderBufferDirect = function (...args) {
      const previous = material;
      material = args[3];
      try {
        return render.apply(this, args);
      } finally {
        material = previous;
      }
    };

    const nativeUseProgram = gl.useProgram.bind(gl);
    gl.useProgram = (value) => {
      nativeUseProgram(value);
      program = value;
    };
    const getLocation = gl.getUniformLocation.bind(gl);
    gl.getUniformLocation = (owner, name) => {
      const location = getLocation(owner, name);
      if (location && name === "uTissueAtlas") {
        const sampler = samplers.get(owner) ?? { unit: 0 };
        samplers.set(owner, sampler);
        locations.set(location, sampler);
      }
      return location;
    };
    const uniform1i = gl.uniform1i.bind(gl);
    gl.uniform1i = (location, value) => {
      uniform1i(location, value);
      const sampler = location && locations.get(location);
      if (sampler && program && samplers.get(program) === sampler)
        sampler.unit = value;
    };
    const activeTexture = gl.activeTexture.bind(gl);
    gl.activeTexture = (slot) => {
      activeTexture(slot);
      activeUnit = slot - gl.TEXTURE0;
    };
    const bindTexture = gl.bindTexture.bind(gl);
    gl.bindTexture = (target, texture) => {
      bindTexture(target, texture);
      if (target !== gl.TEXTURE_2D) return;
      if (texture) bindings.set(activeUnit, texture);
      else bindings.delete(activeUnit);
    };
    const deleteTexture = gl.deleteTexture.bind(gl);
    gl.deleteTexture = (texture) => {
      deleteTexture(texture);
      if (!texture) return;
      const native = textures.get(texture);
      if (native) native.deletions++;
      for (const [unit, bound] of bindings)
        if (bound === texture) bindings.delete(unit);
    };
    const recordUpload = (args: unknown[], width: number, height: number) => {
      // Both explicit-size WebGL2 overloads place their source view at index 8.
      const data = args[8];
      if (
        args[0] !== gl.TEXTURE_2D ||
        args[1] !== 0 ||
        !ArrayBuffer.isView(data)
      )
        return;
      const texture = bindings.get(activeUnit);
      if (texture)
        nativeRecord(texture).uploads.push({
          bytes: objectId(bytes, data),
          width,
          height,
        });
    };
    const subImage = gl.texSubImage2D;
    gl.texSubImage2D = (...args: unknown[]) => {
      Reflect.apply(subImage, gl, args);
      recordUpload(args, args[4] as number, args[5] as number);
    };
    const image = gl.texImage2D;
    gl.texImage2D = (...args: unknown[]) => {
      Reflect.apply(image, gl, args);
      recordUpload(args, args[3] as number, args[4] as number);
    };

    function recordDraw() {
      const sampler = program && samplers.get(program);
      if (!sampler) return;
      const bound = bindings.get(sampler.unit);
      // Correlate the draw-time native binding with the wrapper Three compiled
      // for this material. Two native handles alone cannot prove wrapper isolation.
      const compiled = material
        ? (renderer.properties.get(material) as MaterialProperties)
        : undefined;
      const texture = compiled?.uniforms?.uTissueAtlas?.value;
      const image = texture?.image;
      const allocation = texture
        ? (renderer.properties.get(texture) as TextureProperties)
        : undefined;
      if (
        !bound ||
        !texture?.isDataTexture ||
        !image ||
        !ArrayBuffer.isView(image.data) ||
        allocation?.__webglTexture !== bound
      ) {
        unmatchedDraws++;
        return;
      }
      let wrapper = wrappers.get(texture);
      if (!wrapper) {
        const observed = { id: ++nextId, disposals: 0 };
        texture.addEventListener("dispose", () => observed.disposals++);
        wrappers.set(texture, observed);
        wrapper = observed;
      }
      const native = nativeRecord(bound);
      const data = objectId(bytes, image.data);
      const frame = document.timeline.currentTime;
      if (typeof frame === "number" && frame !== lastFrame) {
        lastFrame = frame;
        frames++;
      }
      for (const sample of samples)
        if (
          sample.wrapper === wrapper &&
          sample.native === native &&
          sample.upload.bytes === data
        )
          return;
      samples.push({
        upload: { bytes: data, width: image.width, height: image.height },
        wrapper,
        native,
      });
    }
    for (const method of [
      "drawArrays",
      "drawElements",
      "drawArraysInstanced",
      "drawElementsInstanced",
    ] as const) {
      const draw = gl[method];
      const indexed =
        method === "drawElements" || method === "drawElementsInstanced";
      const instanced =
        method === "drawArraysInstanced" || method === "drawElementsInstanced";
      gl[method] = (...args: number[]) => {
        Reflect.apply(draw, gl, args);
        if (
          args[indexed ? 1 : 2] > 0 &&
          (!instanced || args[indexed ? 4 : 3] > 0)
        )
          recordDraw();
      };
    }
  });
}
