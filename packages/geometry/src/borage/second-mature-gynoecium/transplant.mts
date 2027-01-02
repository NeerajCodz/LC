import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageSecondMaturePerianth } from "../second-mature-perianth/index.mjs";
import { add, cross, mul, reject, sub, unit } from "../rooted-fork/path.mjs";

type Prior = ReturnType<typeof buildBorageSecondMaturePerianth>;
const owner = "borage-original/cluster/2/receptacle";
const vertices = 13835,
  faces = 27666,
  first = 24766,
  retired = 9438;

/** Retire only the precise temporary floor fan, without reindexing any
 * surviving wall, flower, or leaf. The floor rim remains its actual size. */
export function openSecondFloor(m: Prior) {
  const {
    clusters: [, , tip],
    pedicels: [, stem],
  } = borageFrames();
  const old = m.secondPerianth;
  const O = tip.position,
    n = unit(tip.basis[1]),
    R = stem.endRadius;
  const i = old.mountRim[0];
  if (
    tip.kind !== "mature" ||
    tip.id !== old.frame.clusterId ||
    i !== 9318 ||
    m.vertexIds[i] !== stem.id + "/v/3/10/0" ||
    old.proofFloor.center !== retired ||
    m.vertexIds[retired] !== owner + "/v/proof-floor-center" ||
    m.vertexOwners[retired] !== owner ||
    old.proofFloor.rim.length !== 24 ||
    m.referencePosition.length !== 3 * vertices ||
    m.position.length !== 3 * vertices ||
    m.vertexIds.length !== vertices ||
    m.vertexOwners.length !== vertices ||
    m.index.length !== 3 * faces ||
    m.faceIds.length !== faces ||
    m.faceOwners.length !== faces
  )
    throw new Error("unexpected second proof-floor layout");
  const at = (i: number): [number, number, number] => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const u = unit(reject(sub(at(i), O), n)),
    v = cross(n, u);
  const xyz = (h: number, r: number, a: number) =>
    add(
      O,
      mul(
        add(mul(n, h), add(mul(u, r * Math.cos(a)), mul(v, r * Math.sin(a)))),
        R,
      ),
    );
  const exact = (i: number, w: number[]) =>
    w.every(
      (x, j) =>
        Object.is(m.referencePosition[3 * i + j], x) &&
        Object.is(m.position[3 * i + j], Math.fround(x)),
    );
  if (!exact(retired, xyz(0.262, 0, 0)))
    throw new Error("unexpected second proof-floor center");
  const rim = Array.from({ length: 24 }, (_, k) => 12415 + k);
  for (const [k, i] of rim.entries()) {
    if (
      old.proofFloor.rim[k] !== i ||
      m.vertexIds[i] !== owner + "/v/proof-floor-rim/" + k ||
      m.vertexOwners[i] !== owner ||
      !exact(i, xyz(0.283, 0.34, (2 * Math.PI * k) / rim.length))
    )
      throw new Error("unexpected second proof-floor rim vertex/coordinate");
    const f = first + k;
    if (
      m.faceIds[f] !== owner + "/f/proof-floor/" + k ||
      m.faceOwners[f] !== owner ||
      m.index[3 * f] !== retired ||
      m.index[3 * f + 1] !== i ||
      m.index[3 * f + 2] !== rim[(k + 1) % rim.length]
    )
      throw new Error("unexpected second proof-floor fan face");
  }
  const index = new Uint16Array(m.index.length - rim.length * 3);
  index.set(m.index.subarray(0, 3 * first));
  index.set(m.index.subarray(3 * (first + rim.length)), 3 * first);
  if (index.includes(retired))
    throw new Error("second proof-floor center still referenced");
  const trimmed = (a: string[]) => [
    ...a.slice(0, first),
    ...a.slice(first + rim.length),
  ];
  return {
    rim,
    retired,
    xyz,
    index,
    faceIds: trimmed(m.faceIds),
    faceOwners: trimmed(m.faceOwners),
  };
}
