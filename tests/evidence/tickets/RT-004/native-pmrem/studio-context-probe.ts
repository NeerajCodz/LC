import type {
  DataTexture,
  Material,
  ShaderMaterial,
  Texture,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";

type MaterialProperties = { envMap?: Texture | null };
type TextureProperties = { __webglTexture?: WebGLTexture };

type StudioSample = { targetId: number; disposalCount: number; frames: number };
type StudioTarget = {
  renderers: number[];
  disposalCount: number;
  sourceId: number;
};

export type StudioContext = {
  id: number;
  frames: number;
  losses: number;
  samples: StudioSample[];
};

declare global {
  interface Window {
    lcStudioProbe: {
      snapshot(canvasOrId: HTMLCanvasElement | number): StudioContext | null;
      target(targetId: number): StudioTarget | null;
      adapterRequests(): number;
    };
  }
}

/** Install before navigation; Playwright serializes this function on its own. */
export function installStudioContextProbe() {
  let adapterRequests = 0;
  Object.defineProperty(navigator, "gpu", {
    configurable: true,
    value: {
      requestAdapter() {
        adapterRequests++;
        return Promise.resolve(null);
      },
    },
  });

  type TargetRecord = Omit<StudioSample, "frames"> & {
    renderers: Set<number>;
    sourceId: number;
    filtered: boolean;
  };
  type ContextRecord = Omit<StudioContext, "samples"> & {
    samples: Map<TargetRecord, { frames: number; lastFrame: number }>;
  };

  let nextId = 0;
  const sourceIds = new WeakMap<Uint16Array, number>();
  const targetRecords = new WeakMap<WebGLRenderTarget, TargetRecord>();
  const targetsByTexture = new WeakMap<Texture, TargetRecord>();
  const targetsById = new Map<number, TargetRecord>();
  const canvasIds = new WeakMap<HTMLCanvasElement, number>();
  const contexts = new Map<number, ContextRecord>();
  window.lcStudioProbe = {
    snapshot(canvasOrId) {
      const id =
        typeof canvasOrId === "number" ? canvasOrId : canvasIds.get(canvasOrId);
      const context = id === undefined ? undefined : contexts.get(id);
      if (!context) return null;
      return {
        ...context,
        samples: Array.from(
          context.samples,
          ([{ targetId, disposalCount }, { frames }]) => ({
            targetId,
            disposalCount,
            frames,
          }),
        ),
      };
    },
    target(targetId) {
      const record = targetsById.get(targetId);
      if (!record) return null;
      return {
        renderers: [...record.renderers],
        disposalCount: record.disposalCount,
        sourceId: record.sourceId,
      };
    },
    adapterRequests: () => adapterRequests,
  };

  // As in the tissue probe and GPU-004 replay, observe the app's own renderer
  // before its first draw. No extra render, upload, or dispose is issued.
  const diagnostics = new EventTarget();
  Object.assign(window, { __THREE_DEVTOOLS__: diagnostics });
  diagnostics.addEventListener("observe", (event) => {
    const observed = event as CustomEvent<WebGLRenderer>;
    const renderer = observed.detail;
    if (!("isWebGLRenderer" in renderer) || renderer.isWebGLRenderer !== true)
      return;
    const canvas = renderer.domElement;
    if (!(canvas instanceof HTMLCanvasElement)) return;
    const nativeContext = renderer.getContext();
    if (!(nativeContext instanceof WebGL2RenderingContext)) return;
    const gl: WebGL2RenderingContext = nativeContext;
    const context: ContextRecord = {
      id: ++nextId,
      frames: 0,
      losses: 0,
      samples: new Map(),
    };
    canvasIds.set(canvas, context.id);
    contexts.set(context.id, context);
    canvas.addEventListener("webglcontextlost", () => context.losses++);

    let material: Material | undefined;
    let lastFrame: number | undefined;
    const samplerLocations = new WeakMap<
      WebGLProgram,
      WebGLUniformLocation | null
    >();
    const uploads = new WeakMap<WebGLTexture, Uint16Array>();
    const scratchOutputs = new WeakMap<Texture, TargetRecord>();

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

    function studioSource(input: Texture | undefined) {
      const source = input as DataTexture | undefined;
      return source?.isDataTexture &&
        source.name === "Botanical studio radiance"
        ? source
        : undefined;
    }

    function filterInput() {
      // Both r185 PMREM passes call renderBufferDirect with a ShaderMaterial.
      const shader = material as ShaderMaterial;
      return shader.uniforms.envMap?.value as Texture | undefined;
    }

    for (const method of ["texImage2D", "texSubImage2D"] as const) {
      const upload = gl[method];
      const widthIndex = method === "texImage2D" ? 3 : 4;
      gl[method] = (...args: unknown[]) => {
        Reflect.apply(upload, gl, args);
        const data = args[8];
        if (
          material?.name !== "EquirectangularToCubeUV" ||
          args[0] !== gl.TEXTURE_2D ||
          args[1] !== 0 ||
          args[6] !== gl.RGBA ||
          args[7] !== gl.HALF_FLOAT ||
          !(data instanceof Uint16Array)
        )
          return;
        const source = studioSource(filterInput());
        if (
          !source ||
          data !== source.image.data ||
          args[widthIndex] !== source.image.width ||
          args[widthIndex + 1] !== source.image.height
        )
          return;
        const bound = gl.getParameter(
          gl.TEXTURE_BINDING_2D,
        ) as WebGLTexture | null;
        if (bound) uploads.set(bound, data);
      };
    }

    function nativeTexture(texture: Texture) {
      if (!renderer.properties.has(texture)) return;
      const allocation = renderer.properties.get(texture) as TextureProperties;
      return allocation.__webglTexture;
    }

    function sampledTexture(texture: Texture) {
      const allocation = nativeTexture(texture);
      if (!allocation) return;
      const program = gl.getParameter(
        gl.CURRENT_PROGRAM,
      ) as WebGLProgram | null;
      if (!program) return;
      let location = samplerLocations.get(program);
      if (location === undefined) {
        location = gl.getUniformLocation(program, "envMap");
        samplerLocations.set(program, location);
      }
      if (!location) return;
      const unit: unknown = gl.getUniform(program, location);
      if (typeof unit !== "number") return;
      const slot = gl.TEXTURE0 + unit;
      const active = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
      if (slot !== active) gl.activeTexture(slot);
      try {
        if (gl.getParameter(gl.TEXTURE_BINDING_2D) === allocation)
          return allocation;
      } finally {
        if (slot !== active) gl.activeTexture(active);
      }
    }

    function drawsInto(texture: Texture) {
      const allocation = nativeTexture(texture);
      return (
        allocation &&
        gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) &&
        gl.getFramebufferAttachmentParameter(
          gl.DRAW_FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME,
        ) === allocation
      );
    }

    function recordFilterDraw(conversion: boolean) {
      const output = renderer.getRenderTarget();
      const input = filterInput();
      if (!input || output?.texture.name !== "PMREM.cubeUv") return;
      if (conversion) {
        const source = studioSource(input);
        if (!source) return;
        const native = sampledTexture(source);
        const data = native && uploads.get(native);
        if (!data || data !== source.image.data || !drawsInto(output.texture))
          return;
        let record = targetRecords.get(output);
        if (!record) {
          let sourceId = sourceIds.get(data);
          if (sourceId === undefined) {
            sourceId = ++nextId;
            sourceIds.set(data, sourceId);
          }
          const observed: TargetRecord = {
            targetId: ++nextId,
            disposalCount: 0,
            renderers: new Set(),
            sourceId,
            filtered: false,
          };
          output.addEventListener("dispose", () => observed.disposalCount++);
          targetRecords.set(output, observed);
          targetsById.set(observed.targetId, observed);
          record = observed;
        }
        record.renderers.add(context.id);
        targetsByTexture.set(output.texture, record);
        return;
      }

      // In r185 GGX reads cubeUV into a scratch target and copies back. Both
      // targets have the same name; require both native draws to establish
      // that this is the filtered output, not the intermediate allocation.
      const converted = targetsByTexture.get(input);
      const scratch = scratchOutputs.get(input);
      if (
        converted &&
        !converted.filtered &&
        !targetsByTexture.has(output.texture)
      ) {
        if (sampledTexture(input) && drawsInto(output.texture))
          scratchOutputs.set(output.texture, converted);
      } else if (
        scratch &&
        !scratch.filtered &&
        targetsByTexture.get(output.texture) === scratch &&
        sampledTexture(input) &&
        drawsInto(output.texture)
      ) {
        scratch.filtered = true;
      }
    }

    function recordDraw() {
      if (!material) return;
      if (material.name === "EquirectangularToCubeUV") {
        recordFilterDraw(true);
        return;
      }
      if (material.name === "PMREMGGXConvolution") {
        recordFilterDraw(false);
        return;
      }
      const compiled = renderer.properties.get(material) as MaterialProperties;
      const texture = compiled.envMap;
      if (!texture) return;
      const record = targetsByTexture.get(texture);
      if (!record || !record.filtered) return;
      const frame = document.timeline.currentTime;
      const sample = context.samples.get(record);
      if (
        typeof frame !== "number" ||
        sample?.lastFrame === frame ||
        !sampledTexture(texture)
      )
        return;
      if (sample) {
        sample.lastFrame = frame;
        sample.frames++;
      } else {
        context.samples.set(record, { lastFrame: frame, frames: 1 });
        record.renderers.add(context.id);
      }
      if (lastFrame !== frame) {
        lastFrame = frame;
        context.frames++;
      }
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
