import { sampleTube, type TubeMesh, type TubeOptions } from "./mesh.mjs";
import { evaluatedNormals } from "./validate.mjs";

export type { TubeMesh, TubeOptions } from "./mesh.mjs";
export { assertOrganicTube } from "./validate.mjs";

/**
 * Sample a single static capped tube, never a calibrated or folded pose.
 * Open centerlines only, with 2–128 distinct controls, 1–4096 segments,
 * 3–512 sides, at most 131072 vertices, positive radii and flattening,
 * and |grain| < 1. A near-parallel turn whose transported frame exceeds
 * 1e-10 orthogonality error is unsupported, even if V1 would render it.
 * Each call owns its packed buffers; the metadata is JSON, not a wire asset.
 */
export function buildOrganicTube(options: TubeOptions): TubeMesh {
  const sampled = sampleTube(options);
  return { ...sampled, normal: evaluatedNormals(sampled) };
}
