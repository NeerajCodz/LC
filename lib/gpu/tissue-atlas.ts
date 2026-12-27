import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from "three";
import { isConstrainedDevice } from "../performance";
import { queueOptionalBake } from "./bake-queue";
import { withOptionalBakeDevice } from "./bake-device";
import { createTissueFallback } from "./tissue-fallback";

export type TissueBackend = "vgpu" | "webgl";
export const TISSUE_SIZE = 1024;

// One application-wide texture, shared by all species and WebGL contexts.
// A valid neutral texel keeps samplers complete before the optional bake.
const texture = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
texture.name = "Botanical tissue";
texture.magFilter = LinearFilter;
texture.minFilter = LinearMipmapLinearFilter;
texture.generateMipmaps = true;
texture.needsUpdate = true;

export const tissueUniforms = {
  uTissueAtlas: { value: texture },
  uTissueReady: { value: false },
};

const CONSTRAINED_TISSUE_SIZE = 512;
let pending: Promise<TissueBackend> | undefined;
let fallbackAttempted = false;
let atlasSize = CONSTRAINED_TISSUE_SIZE;

/** Complete the shared field before the first material compiles or draws. */
export function prepareTissueFallback(): boolean {
  if (tissueUniforms.uTissueReady.value) return true;
  if (fallbackAttempted) return false;
  fallbackAttempted = true;
  try {
    atlasSize = isConstrainedDevice() ? CONSTRAINED_TISSUE_SIZE : TISSUE_SIZE;
    texture.image = {
      data: createTissueFallback(atlasSize),
      width: atlasSize,
      height: atlasSize,
    };
    texture.needsUpdate = true;
    tissueUniforms.uTissueReady.value = true;
    return true;
  } catch {
    // If allocation is unavailable, materials retain their complete GLSL field.
    return false;
  }
}

/** Bake once, read once, release WebGPU before handing the pixels to the caller. */
function bake(signal: AbortSignal) {
  return withOptionalBakeDevice(signal, async (gpu) => {
    const [{ default: source }, { renderTissue }] = await Promise.all([
      import("./shaders/petal-tissue.wgsl"),
      import("./render-tissue"),
    ]);
    const pixels = await renderTissue(gpu, source, atlasSize, signal);
    return { data: pixels, width: atlasSize, height: atlasSize };
  });
}

export function prepareTissueAtlas(): Promise<TissueBackend> {
  if (pending) return pending;

  // Every renderer can sample the same field before the optional job runs.
  prepareTissueFallback();
  pending = queueOptionalBake("tissue", {
    supported: () => typeof navigator !== "undefined" && !!navigator.gpu,
    run: bake,
  }).then((result): TissueBackend => {
    if (result.state !== "complete") {
      if (result.state === "failed" && process.env.NODE_ENV === "development")
        console.info("Petal detail stays on WebGL:", result.error);
      return "webgl";
    }

    // Only a completed job can replace the shared CPU data. DataTexture does
    // not flip rows, so row zero stays at v=0 in the baked UV field.
    texture.image = result.value;
    texture.needsUpdate = true;
    tissueUniforms.uTissueReady.value = true;
    return "vgpu";
  });
  return pending;
}
