import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageThirdMaturePerianth } from "../third-mature-perianth/index.mjs";
import {
  add,
  cross,
  mul,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";

export type ThirdFloorInput = Pick<
  ReturnType<typeof buildBorageThirdMaturePerianth>,
  | "position"
  | "referencePosition"
  | "index"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "thirdPerianth"
>;
const receptacle = "borage-original/cluster/3/receptacle",
  count = 24;
const phaseWitness: Vec = [
  -0.665635355754274, -0.6697585672595123, 0.3291702215455802,
];

export function openThirdFloor(m: ThirdFloorInput) {
  const {
    clusters: [, , , tip],
    pedicels: [, , stem],
  } = borageFrames();
  const {
    frame,
    mountRim,
    proofFloor: { center: retired, rim },
  } = m.thirdPerianth;
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  if (
    nv >= 65536 ||
    m.vertexOwners.length !== nv ||
    m.position.length !== nv * 3 ||
    m.referencePosition.length !== nv * 3 ||
    m.faceOwners.length !== nf ||
    m.index.length !== nf * 3 ||
    frame.clusterId !== tip.id ||
    frame.kind !== "mature" ||
    frame.sourceScale !== tip.scale ||
    frame.sourceDelay !== tip.delay ||
    frame.sourceNod !== tip.nod ||
    mountRim.length !== count ||
    m.vertexIds[mountRim[0]] !== stem.id + "/v/2/9/0" ||
    rim.length !== count ||
    new Set(rim).size !== count ||
    rim.includes(retired) ||
    m.vertexIds[retired] !== receptacle + "/v/proof-floor-center" ||
    m.vertexOwners[retired] !== receptacle
  )
    throw new Error("unexpected third proof-floor layout");
  if (
    m.vertexIds.some(
      (id, i) => id === receptacle + "/v/proof-floor-center" && i !== retired,
    )
  )
    throw new Error("unexpected duplicate third proof-floor center");

  const O = tip.position,
    n = unit(tip.basis[1]),
    R = stem.endRadius;
  const get = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const u = unit(reject(sub(get(mountRim[0]), O), n)),
    v = cross(n, u);
  if (Math.hypot(...sub(u, phaseWitness)) > 1e-13)
    throw new Error("unexpected third proof-floor rim phase");
  const cartesian = (h: number, x: number, y: number): Vec =>
    add(O, mul(add(mul(n, h), add(mul(u, x), mul(v, y))), R));
  const xyz = (h: number, r: number, a: number) =>
    cartesian(h, r * Math.cos(a), r * Math.sin(a));
  function same(i: number, p: Vec) {
    return p.every(
      (x, j) =>
        Object.is(x, m.referencePosition[3 * i + j]) &&
        Object.is(Math.fround(x), m.position[3 * i + j]),
    );
  }
  if (!same(retired, xyz(0.254, 0, 0)))
    throw new Error("unexpected third proof-floor center coordinate");
  const rimIds = new Map(
    rim.map((i, k) => [receptacle + "/v/proof-floor-rim/" + k, i]),
  );
  const want = new Map(
    rim.map((_, k) => [receptacle + "/f/proof-floor/" + k, k]),
  );
  const keptDirection = new Map<number, number>();
  for (const [k, i] of rim.entries()) {
    if (
      m.vertexIds[i] !== receptacle + "/v/proof-floor-rim/" + k ||
      m.vertexOwners[i] !== receptacle ||
      !same(i, xyz(0.279, 0.355, (2 * Math.PI * k) / count))
    )
      throw new Error("unexpected third proof-floor rim vertex/coordinate");
    keptDirection.set(rim[(k + 1) % count] * nv + i, 0);
  }
  for (const [i, id] of m.vertexIds.entries())
    if (rimIds.has(id) && rimIds.get(id) !== i)
      throw new Error("unexpected duplicate third proof-floor rim vertex");
  const cut = new Set<number>(),
    slots = new Array<number>(count).fill(-1);
  for (const [f, id] of m.faceIds.entries()) {
    const k = want.get(id);
    if (k === undefined) {
      if (id.startsWith(receptacle + "/f/proof-floor/"))
        throw new Error("unexpected third proof-floor fan id");
      continue;
    }
    // Face identity and directed literal indices, never a global face order
    // or total count, establish that the discarded triangle is this fan.
    if (
      m.faceOwners[f] !== receptacle ||
      m.index[3 * f] !== retired ||
      m.index[3 * f + 1] !== rim[k] ||
      m.index[3 * f + 2] !== rim[(k + 1) % count]
    )
      throw new Error("unexpected third proof-floor fan triangle");
    cut.add(f);
    slots[k] = f;
    want.delete(id);
  }
  if (want.size || cut.size !== count)
    throw new Error("incomplete third proof-floor fan");
  for (let f = 0; f < nf; f++) {
    if (cut.has(f)) continue;
    const t = m.index.subarray(3 * f, 3 * f + 3);
    if (t.includes(retired))
      throw new Error("third proof-floor center still live");
    for (let k = 0; k < 3; k++) {
      const i = t[k],
        j = t[(k + 1) % 3],
        key = i * nv + j;
      if (keptDirection.has(key))
        keptDirection.set(key, keptDirection.get(key)! + 1);
      if (keptDirection.has(j * nv + i))
        throw new Error("wrong retained third proof-floor rim winding");
    }
  }
  if (Array.from(keptDirection.values()).some((n) => n !== 1))
    throw new Error("missing retained third proof-floor rim mate");
  return { xyz, cartesian, rim: [...rim], retired, slots };
}
