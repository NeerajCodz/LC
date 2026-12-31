import {
  describe,
  reject,
  trianglesOf,
  type Petal,
  type PetalJob,
  type PetalProfile,
} from "./grid.mjs";
import { inflate } from "./normals.mjs";
import { assertPetal } from "./validate.mjs";
export { assertPetal, evaluatePetalPose } from "./validate.mjs";
export type { Petal, PetalJob, PetalProfile } from "./grid.mjs";

/** Sample one bounded, caller-authored seeded petal. There is no renderer,
 * asset lookup, RNG state, callback or executable text in the returned mesh.
 * Preserve the same site order across both skins and both absolute poses. */
export function samplePetal(job: PetalJob, profile: PetalProfile): Petal {
  const m = describe(job, profile);
  if (typeof profile.prepare !== "function")
    reject(m, "missing profile factory");
  const point = profile.prepare(m.seed);
  if (typeof point !== "function") reject(m, "missing point sampler");
  const index = trianglesOf(m);
  const position = new Float32Array(3 * m.vertices);
  const foldedPosition = new Float32Array(3 * m.vertices);
  const color = new Float32Array(3 * m.vertices);
  const uv = new Float32Array(2 * m.vertices);
  const skin = m.vertices / 2,
    stride = m.columns + 1;
  for (let i = 0; i < skin; i++) {
    const u = (i % stride) / m.columns,
      v = Math.floor(i / stride) / m.rows;
    const site = point(u, v);
    uv[2 * i] = u;
    uv[2 * i + 1] = v;
    for (const name of ["open", "folded", "color"] as const) {
      const triple = site?.[name];
      if (!Array.isArray(triple) || triple.length !== 3)
        reject(m, name + " site " + i + ": expected three components");
      const target =
        name === "color"
          ? color
          : name === "folded"
            ? foldedPosition
            : position;
      for (let k = 0; k < 3; k++) {
        const value = triple[k]!;
        if (
          !Number.isFinite(value) ||
          !Number.isFinite(Math.fround(value)) ||
          (name === "color" && (value < 0 || value > 1))
        )
          reject(
            m,
            name + " site " + i + " component " + k + ": invalid scalar",
          );
        target[i * 3 + k] = value;
      }
    }
  }
  for (const attribute of [position, foldedPosition, color, uv])
    attribute.copyWithin(attribute.length / 2, 0, attribute.length / 2);
  const mesh = {
    metadata: m,
    index,
    position,
    foldedPosition,
    color,
    uv,
    normal: inflate(m, position, index, "open"),
    foldedNormal: inflate(m, foldedPosition, index, "folded"),
  };
  assertPetal(mesh);
  return mesh;
}
