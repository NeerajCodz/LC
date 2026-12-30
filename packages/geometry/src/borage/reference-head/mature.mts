import type { buildBorageOriginalCymeBracts } from "../first-cyme-bract/index.mjs";
import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { cross, reject, unit } from "../rooted-fork/path.mjs";

type DonorSource = Pick<
  ReturnType<typeof buildBorageOriginalCymeBracts>,
  | "calyx"
  | "referencePosition"
  | "index"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
>;

const headPrefix = "borage-original/cluster/1/";
const rimPrefix = "borage-preview/stalk/1/v/2/8/";
const sides = 24;

/**
 * Extract once from the original static cyme, then reuse the local template.
 * The unscaled inlet is centered at the origin, with +Y into the head and
 * pin 0 on +X. The right-handed frame puts pin 1 toward -Z. Map the local rim
 * to the carrier's exit indices; the donor traverses k → k+1, the carrier
 * must traverse in reverse, with no intervening cap.
 */
export function extractBorageReferenceMatureHead(source: DonorSource) {
  const { clusters: [, tip] } = borageFrames();
  const { rim: sourceRim } = source.calyx;
  if (
    source.calyx.clusterId !== tip.id ||
    sourceRim.length !== sides ||
    sourceRim.some((v, k) => source.vertexIds[v] !== rimPrefix + k)
  )
    throw new Error("Missing original slot-1 Borage calyx inlet");

  // Select by face owner, not vertex owner: the literal weld pins belong
  // to the old pedicel. Put them first but preserve all triangle windings.
  const sourceVertices = sourceRim.slice();
  const rim = sourceRim.map((_, k) => k);
  const local = new Int32Array(source.vertexIds.length).fill(-1);
  for (const k of rim) local[sourceRim[k]] = k;
  const indices: number[] = [];
  const faceIds: string[] = [], faceOwners: string[] = [];
  for (const [f, owner] of source.faceOwners.entries()) {
    if (!owner.startsWith(headPrefix)) continue;
    faceIds.push(source.faceIds[f]);
    faceOwners.push(owner);
    for (let j = 3 * f; j < 3 * f + 3; j++) {
      const v = source.index[j];
      if (local[v] < 0) {
        local[v] = sourceVertices.length;
        sourceVertices.push(v);
      }
      indices.push(local[v]);
    }
  }

  const [ox, oy, oz] = tip.position;
  const xyz = source.referencePosition;
  const first = 3 * sourceRim[0];
  const y = unit(tip.basis[1]);
  const x = unit(reject([xyz[first] - ox, xyz[first + 1] - oy, xyz[first + 2] - oz], y));
  const z = cross(x, y);
  const referencePosition = new Float64Array(3 * sourceVertices.length);
  const vertexIds: string[] = [], vertexOwners: string[] = [];
  for (const [k, v] of sourceVertices.entries()) {
    const i = 3 * v, j = 3 * k;
    const a = xyz[i] - ox, b = xyz[i + 1] - oy, c = xyz[i + 2] - oz;
    referencePosition[j] = a * x[0] + b * x[1] + c * x[2];
    referencePosition[j + 1] = a * y[0] + b * y[1] + c * y[2];
    referencePosition[j + 2] = a * z[0] + b * z[1] + c * z[2];
    vertexIds.push(source.vertexIds[v]);
    vertexOwners.push(source.vertexOwners[v]);
  }
  return {
    referencePosition,
    index: new Uint16Array(indices),
    rim,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
  };
}
