import { buildOrganicTube } from "../../organic-tube/index.mjs";
import type { AuthoredSample } from "./samples.mjs";
import type { BoragePreviewQuality } from "./shell.mjs";

const petioleLength = 0.15;

/** Frozen authored blade midsurface in leaf-local coordinates. The V1 blade
 * rendered at opening 1; opening 0 is stored morph data, not an animated stage.
 * This sampler does not produce or admit a shell. */
export const sampleBorageLeafBlade: AuthoredSample = (u, v, opening) => {
  const w = 2 * u - 1;
  const ovate =
    Math.sin(Math.PI * Math.pow(v, 0.72)) ** 0.78 *
    (1 - 0.18 * Math.max(0, v - 0.45));
  const undulation = 1 - 0.035 * Math.sin(v * Math.PI * 7) ** 2;
  const halfWidth = (0.007 + 0.295 * ovate * undulation) * (0.28 + 0.72 * opening);
  const x = w * halfWidth;
  const rugose =
    0.0048 *
    Math.sin(v * 34 + 0.4) *
    Math.cos(w * Math.PI * 3) *
    Math.sin(Math.PI * v) *
    (1 - 0.65 * w * w);
  const z =
    0.048 * w * w * Math.sin(Math.PI * v) +
    0.068 * v * v +
    rugose * opening +
    Math.abs(x) * 0.36 * (1 - opening);
  return [x, petioleLength + 0.94 * v, z];
};

/** Static petiole as rendered by V1 OrganicPart, before foliage rotation and
 * placement. Geometry buffers are caller-owned, in legacy authored units. */
export function evaluateBoragePetiolePreview(quality: BoragePreviewQuality) {
  const low = quality === "overview" || quality === "low";
  if (!low && quality !== "medium" && quality !== "high" && quality !== "ultra") {
    throw new RangeError("Unsupported Borage preview quality");
  }
  return buildOrganicTube({
    organId: "borage-preview:petiole",
    points: [[0, 0, 0], [0, petioleLength * 0.5, 0.005], [0, petioleLength, 0]],
    radius: 0.015,
    endRadius: 0.01,
    // OrganicPart used the base color at both ends, not BORAGE_PETIOLE.tipColor.
    color: "#6b8b4d",
    tipColor: "#6b8b4d",
    grain: 0.015,
    segments: low ? 14 : 32,
    sides: low ? 8 : 16,
  });
}
