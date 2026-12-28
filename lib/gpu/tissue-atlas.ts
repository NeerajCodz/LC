import { isConstrainedDevice } from "../performance";
import { queueOptionalBake } from "./bake-queue";
import { withOptionalBakeDevice } from "./bake-device";
import { createTissueFallback } from "./tissue-fallback";

export type TissueBackend = "vgpu" | "webgl";
export const TISSUE_SIZE = 1024;

/** Published pixels are immutable; consumers borrow the bytes without copying. */
export type TissueSnapshot = Readonly<{
  data: Uint8Array;
  width: number;
  height: number;
}>;

type TissueListener = (snapshot: TissueSnapshot) => void;
const listeners = new Set<TissueListener>();
let snapshot: TissueSnapshot | undefined;

export function getTissueSnapshot(): TissueSnapshot | undefined {
  return snapshot;
}

export function subscribeTissueSnapshot(listener: TissueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publishTissueSnapshot(next: TissueSnapshot) {
  snapshot = Object.freeze(next);
  for (const listener of listeners) listener(next);
}

const CONSTRAINED_TISSUE_SIZE = 512;
let pending: Promise<TissueBackend> | undefined;
let fallbackAttempted = false;
let atlasSize = CONSTRAINED_TISSUE_SIZE;

/** Complete the shared field before the first material compiles or draws. */
export function prepareTissueFallback(): boolean {
  if (snapshot) return true;
  if (fallbackAttempted) return false;
  fallbackAttempted = true;
  let data: Uint8Array;
  try {
    atlasSize = isConstrainedDevice() ? CONSTRAINED_TISSUE_SIZE : TISSUE_SIZE;
    data = createTissueFallback(atlasSize);
  } catch {
    // If allocation is unavailable, materials retain their complete GLSL field.
    return false;
  }
  publishTissueSnapshot({ data, width: atlasSize, height: atlasSize });
  return true;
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

    // Only a completed job can replace the shared CPU data.
    publishTissueSnapshot(result.value);
    return "vgpu";
  });
  return pending;
}
