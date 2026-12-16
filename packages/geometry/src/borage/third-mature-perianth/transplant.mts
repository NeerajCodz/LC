import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageMiddleCymeBranches } from "../middle-cyme-branches/index.mjs";
import {
  add,
  cross,
  mul,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";

type Prior = ReturnType<typeof buildBorageMiddleCymeBranches>;
const vertices = 21074,
  faces = 42144,
  first = 39240,
  retired = 19656;
const phaseWitness: Vec = [
  -0.6656353557542762, -0.6697585672595109, 0.32917022154557857,
];

/** Consume only the third proof fan using its existing terminal frame. */
export function openThirdMatureEnd(m: Prior) {
  const {
    clusters: [, , , tip],
    pedicels: [, , stem],
  } = borageFrames();
  const old = m.ports.third,
    O = tip.position,
    n = unit(tip.basis[1]),
    R = stem.endRadius;
  if (
    tip.kind !== "mature" ||
    tip.sourceClusterOrdinal !== 3 ||
    m.middleCyme.branches[0].tipClusterId !== tip.id ||
    tip.id !== stem.tipClusterId ||
    m.referencePosition.length !== 3 * vertices ||
    m.position.length !== 3 * vertices ||
    m.vertexIds.length !== vertices ||
    m.vertexOwners.length !== vertices ||
    m.index.length !== 3 * faces ||
    m.faceIds.length !== faces ||
    m.faceOwners.length !== faces ||
    old.rim.length !== 24 ||
    old.center !== retired ||
    m.vertexIds[retired] !== stem.id + "/v/cap/mature" ||
    m.vertexOwners[retired] !== stem.id ||
    O.some(
      (x, k) =>
        !Object.is(m.referencePosition[3 * retired + k], x) ||
        !Object.is(m.position[3 * retired + k], Math.fround(x)),
    )
  )
    throw new Error("unexpected third mature cap layout");
  const rim = Array.from({ length: 24 }, (_, k) => 19464 + k);
  const get = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const u = unit(reject(sub(get(rim[0]), O), n)),
    v = cross(n, u);
  if (Math.hypot(...sub(u, phaseWitness)) > 1e-13)
    throw new Error("unexpected third mature rim phase");
  const xyz = (h: number, r: number, a: number) =>
    add(
      O,
      mul(
        add(mul(n, h), add(mul(u, r * Math.cos(a)), mul(v, r * Math.sin(a)))),
        R,
      ),
    );
  const e = new Map<number, number>();
  for (const [k, i] of rim.entries()) {
    const next = rim[(k + 1) % rim.length],
      f = first + k,
      want = xyz(0, 1, (2 * Math.PI * k) / rim.length);
    if (
      old.rim[k] !== i ||
      m.vertexIds[i] !== stem.id + "/v/2/9/" + k ||
      m.vertexOwners[i] !== stem.id ||
      Math.hypot(...sub(want, get(i))) > 1e-13 ||
      get(i).some((x, k) => !Object.is(Math.fround(x), m.position[3 * i + k]))
    )
      throw new Error("unexpected third mature rim vertex/coordinate");
    if (
      m.faceIds[f] !== stem.id + "/f/cap/mature/" + k ||
      m.faceOwners[f] !== stem.id ||
      m.index[3 * f] !== retired ||
      m.index[3 * f + 1] !== i ||
      m.index[3 * f + 2] !== next
    )
      throw new Error("unexpected third mature cap face");
    e.set(next * vertices + i, 0);
  }
  const index = new Uint16Array(m.index.length - 3 * rim.length);
  index.set(m.index.subarray(0, 3 * first));
  index.set(m.index.subarray(3 * (first + rim.length)), 3 * first);
  if (index.includes(retired))
    throw new Error("third mature cap center still live");
  const retained = new Set(rim);
  for (let f = 0; f < index.length; f += 3)
    for (let k = 0; k < 3; k++) {
      const i = index[f + k],
        j = index[f + ((k + 1) % 3)],
        key = i * vertices + j;
      if (!retained.has(i) || !retained.has(j)) continue;
      if (e.has(key)) e.set(key, e.get(key)! + 1);
      if (e.has(j * vertices + i))
        throw new Error("wrong retained third mature rim winding");
    }
  if (Array.from(e.values()).some((m) => m !== 1))
    throw new Error("missing retained third mature rim mate");
  const trim = (a: string[]) => [
    ...a.slice(0, first),
    ...a.slice(first + rim.length),
  ];
  return {
    rim,
    retired,
    xyz,
    index,
    faceIds: trim(m.faceIds),
    faceOwners: trim(m.faceOwners),
    frame: {
      clusterId: tip.id,
      kind: tip.kind,
      sourceScale: tip.scale,
      sourceDelay: tip.delay,
      sourceNod: tip.nod,
    },
  };
}
