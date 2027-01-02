import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { add, cross, mul, unit, type Vec } from "../rooted-fork/path.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";
import type { buildBorageFourthMaturePerianth } from "../fourth-mature-perianth/index.mjs";

type Fourth = ReturnType<typeof buildBorageFourthMaturePerianth>;
type Port = Fourth["ports"][keyof Fourth["ports"]];
// Protect the ports still present; a later graft may have consumed others.
export type FourthFloorInput = Pick<
  Fourth,
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "index"
  | "referencePosition"
  | "position"
  | "fourthPerianth"
  | "upperCyme"
> & { ports: Record<string, Port> };
export const gyn = "borage-original/cluster/4/gynoecium";
const receptacle = "borage-original/cluster/4/receptacle";
const stalk = "borage-preview/stalk/4";
const upperFirst = "borage-preview/stalk/0/f/upper-original/1/0/a";
const sectors = 24;

// Consume the authored fourth mount, not a geometrically similar cap.
// Old faces can be reordered by another composition without authorizing
// any change to the directed rim, coordinate streams, or proof ownership.
export function admitFourthFloor(m: FourthFloorInput) {
  const {
    clusters: [, , , , tip],
    pedicels: [, , , pedicel],
  } = borageFrames();
  const nf = m.faceIds.length,
    nv = m.vertexIds.length,
    { frame, mountRim, proofFloor } = m.fourthPerianth;
  checkCapacity(nv);
  if (
    !proofFloor ||
    "fourthGynoecium" in m ||
    !(m.position instanceof Float32Array) ||
    m.position.length !== 3 * nv ||
    !(m.referencePosition instanceof Float64Array) ||
    m.referencePosition.length !== 3 * nv ||
    !(m.index instanceof Uint16Array) ||
    m.index.length !== 3 * nf ||
    m.vertexOwners.length !== nv ||
    m.faceOwners.length !== nf ||
    tip.kind !== "mature" ||
    tip.sourceClusterOrdinal !== 4 ||
    pedicel.id !== stalk ||
    pedicel.tipClusterId !== tip.id ||
    frame.clusterId !== tip.id ||
    frame.kind !== tip.kind ||
    frame.sourceScale !== tip.scale ||
    frame.sourceDelay !== tip.delay ||
    frame.sourceNod !== tip.nod ||
    mountRim.length !== sectors ||
    proofFloor.rim.length !== sectors
  )
    throw new Error("invalid fourth reproductive floor layout");
  const address = new Map(m.vertexIds.map((id, i) => [id, i]));
  const face = new Map(m.faceIds.map((id, i) => [id, i]));
  if (address.size !== nv || face.size !== nf)
    throw new Error("duplicate fourth reproductive identity");
  if (
    face.get(upperFirst) !== m.upperCyme.firstFace ||
    m.faceOwners[m.upperCyme.firstFace] !== "borage-preview/stalk/0"
  )
    throw new Error("unexpected upper face anchor in fourth floor input");
  for (let i = 0; i < 3 * nv; i++)
    checkPoint(m.referencePosition[i], m.position[i]);

  const O = tip.position,
    axis = unit(tip.basis[1]),
    R = pedicel.endRadius;
  const x: Vec = [0.7593189305143975, 0.5146265818067299, 0.39823892710330705],
    y = cross(axis, x);
  const project = (h: number, X: number, Y: number) =>
    add(O, mul(add(mul(axis, h), add(mul(x, X), mul(y, Y))), R));
  function equals(id: number, xyz: Vec) {
    return xyz.every((v, i) => Object.is(v, m.referencePosition[3 * id + i]));
  }
  const center = proofFloor.center,
    rim = proofFloor.rim.slice();
  if (
    address.get(receptacle + "/v/proof-floor-center") !== center ||
    m.vertexOwners[center] !== receptacle ||
    rim.includes(center) ||
    !equals(center, project(0.23, 0, 0))
  )
    throw new Error("unexpected fourth proof-floor center");
  for (const port of Object.values(m.ports))
    if (port.center === center || port.rim.includes(center))
      throw new Error("retired fourth floor center used by another port");

  const mates = new Map<number, number>();
  const prefix = receptacle + "/f/proof-floor/";
  const slots = rim.map((i, k) => {
    const a = (2 * Math.PI * k) / sectors,
      j = rim[(k + 1) % sectors],
      f = face.get(prefix + k);
    if (
      address.get(receptacle + "/v/proof-floor-rim/" + k) !== i ||
      m.vertexOwners[i] !== receptacle ||
      address.get(stalk + "/v/2/9/" + k) !== mountRim[k] ||
      !equals(i, project(0.266, 0.318 * Math.cos(a), 0.318 * Math.sin(a)))
    )
      throw new Error("unexpected fourth floor rim source identity");
    if (
      f === undefined ||
      m.faceOwners[f] !== receptacle ||
      m.index[3 * f] !== center ||
      m.index[3 * f + 1] !== i ||
      m.index[3 * f + 2] !== j
    )
      throw new Error("unexpected fourth floor fan triangle");
    mates.set(j, i);
    return f;
  });
  const retire = new Set(slots),
    ring = new Set(rim);
  for (const [f, id] of m.faceIds.entries()) {
    if (retire.has(f)) continue;
    if (id.startsWith(prefix))
      throw new Error("unexpected extra fourth floor fan");
    for (let k = 0; k < 3; k++) {
      const i = m.index[3 * f + k],
        j = m.index[3 * f + ((k + 1) % 3)];
      if (i === center || i >= nv)
        throw new Error(
          "retired or unknown fourth floor vertex still referenced",
        );
      if (ring.has(i) && ring.has(j)) {
        if (
          mates.get(i) !== j ||
          m.faceOwners[f] !== receptacle ||
          !id.startsWith(receptacle + "/f/bowl/0/")
        )
          throw new Error(
            "wrong opposing bowl mate at fourth reproductive seam",
          );
        mates.delete(i);
      }
    }
  }
  if (mates.size) throw new Error("missing opposite fourth floor bowl mate");
  return { center, rim, slots, project };
}
