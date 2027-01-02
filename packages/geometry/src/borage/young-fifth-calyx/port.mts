import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { pinnedCurve } from "../middle-cyme-branches/curves.mjs";
import {
  add,
  cross,
  mul,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";
import type { buildBorageUpperCymeOriginalVariant } from "../upper-cyme-original-variant/index.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";
import {
  pedicelSections,
  suffix,
} from "../upper-cyme-original-variant/sections.mjs";

type Upper = ReturnType<typeof buildBorageUpperCymeOriginalVariant>;
type Port = Upper["ports"]["fifth"];
export type FifthYoungInput = Pick<
  Upper,
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "index"
  | "referencePosition"
  | "position"
  | "upperCyme"
> & { ports: { fifth: Port } & Record<string, Port> };

export const addedVertices = 1872;
const size = 24;
const k24 = Array.from({ length: size }, (_, k) => k);
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const same = (a: ArrayLike<number> | undefined, b: number[]) =>
  a?.length === b.length && b.every((x, i) => Object.is(x, a[i]));

export function openFifthYoungPort(m: FifthYoungInput, inlet: Port) {
  const { clusters, pedicels, axis } = borageFrames();
  const stem = pedicels[4],
    tip = clusters[5];
  const { id: owner, endRadius: R, axisT } = stem;
  const O = tip.position,
    N = unit(tip.basis[1]),
    U = unit(tip.basis[0]),
    V = cross(N, U);
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  checkCapacity(nv + addedVertices);
  if (
    !inlet ||
    !Array.isArray(inlet.rim) ||
    inlet.rim.length !== size ||
    !(m.index instanceof Uint16Array) ||
    !(m.position instanceof Float32Array) ||
    !(m.referencePosition instanceof Float64Array) ||
    m.index.length !== nf * 3 ||
    m.faceOwners.length !== nf ||
    m.position.length !== nv * 3 ||
    m.referencePosition.length !== nv * 3 ||
    m.vertexOwners.length !== nv ||
    m.upperCyme?.variant !== "original-flared-upper" ||
    "youngBudFifth" in m
  )
    throw new Error("invalid fifth young port layout");

  const branch = m.upperCyme.branches[0];
  const x = branch?.tip;
  if (
    !x ||
    branch.branchId !== owner ||
    branch.collarId !== "borage-fork/collar/0-5" ||
    branch.tipClusterId !== tip.id ||
    x.id !== tip.id ||
    x.sourceClusterOrdinal !== 5 ||
    x.kind !== "young" ||
    x.scale !== tip.scale ||
    x.delay !== tip.delay ||
    x.nod !== tip.nod ||
    x.rotationOrder !== tip.rotationOrder ||
    !same(x.rotation, tip.rotation) ||
    !same(x.position, O) ||
    x.basis?.length !== 3 ||
    tip.basis.some((axis, i) => !same(x.basis[i], axis)) ||
    branch.root.axisT !== axisT ||
    !same(branch.root.position, stem.points[0]) ||
    branch.coefficients.length !== 4 ||
    stem.points.some((p, i) => !same(branch.coefficients[i], p)) ||
    branch.rings.length !== 17
  )
    throw new Error("altered fifth young source lineage");

  const vertices = new Map(m.vertexIds.map((id, i) => [id, i]));
  const faces = new Map(m.faceIds.map((id, i) => [id, i]));
  if (vertices.size !== nv || faces.size !== nf)
    throw new Error("duplicate fifth young donor identifiers");
  const ref = m.referencePosition;
  const pAt = (p: Float64Array | Float32Array, i: number): Vec => [
    p[3 * i],
    p[3 * i + 1],
    p[3 * i + 2],
  ];
  const toLocal = (a: Vec): Vec => {
    const d = sub(a, O);
    return [dot(d, U) / R, dot(d, V) / R, dot(d, N) / R];
  };
  const toWorld = ([a, b, h]: Vec) =>
    add(O, mul(add(add(mul(U, a), mul(V, b)), mul(N, h)), R));
  const center = vertices.get(owner + "/v/cap/young");
  if (
    center === undefined ||
    center !== inlet.center ||
    m.vertexOwners[center] !== owner ||
    !same(pAt(ref, center), O)
  )
    throw new Error("wrong fifth proof center");
  for (const [key, p] of Object.entries(m.ports))
    if (key !== "fifth" && (p.center === center || p.rim.includes(center)))
      throw new Error("fifth proof center shared by another port");
  const { upperCyme: upper } = m;
  if (
    upper.proximalRim.includes(center) ||
    upper.firstAxisRing.includes(center) ||
    upper.shaft.rings.some((r) => r.ring.includes(center)) ||
    upper.branches.some(
      (r) =>
        r.throat.includes(center) ||
        r.mouth.includes(center) ||
        r.rings.some((x) => x.ring.includes(center)),
    )
  )
    throw new Error("fifth proof center shared by retained carrier");

  // Reconstruct the live fifth port's last two carrier rings from their
  // original upper shaft tangent. The transported phase and tangent pins must
  // match even when a change is too small to survive a Float32 cast.
  const a = axis.points;
  const shaft = pinnedCurve(
    [a[6], stem.points[0], a[7], pedicels[5].points[0], a[8]],
    [0.75, 0.8, 0.875, 0.94, 1],
    unit(sub(a[6], pedicels[3].points[0])),
  );
  const tangent = shaft.at(axisT).tangent;
  const departure = unit(sub(suffix(stem, 0.6).center, stem.points[0]));
  const across = cross(tangent, unit(reject(departure, tangent)));
  const sections = pedicelSections(stem, 0.6, across, U);
  const backRing = branch.rings[15],
    endRing = branch.rings[16];
  const rim = inlet.rim.slice(),
    pre: number[] = [];
  const qOf = (k: number) => (k + 10) % size;
  if (
    (sections[0].shift + size) % size !== 10 ||
    endRing.u !== 1 ||
    backRing.u !== 0.975 ||
    !same(endRing.ring, rim) ||
    backRing.ring.length !== size
  )
    throw new Error("altered fifth inlet rim phase");
  for (const k of k24) {
    const q = qOf(k),
      before = vertices.get(owner + "/v/upper/15/" + q),
      i = rim[k];
    if (
      before === undefined ||
      before !== backRing.ring[q] ||
      vertices.get(owner + "/v/upper/16/" + q) !== i ||
      m.vertexOwners[i] !== owner ||
      m.vertexOwners[before] !== owner ||
      !same(pAt(ref, i), sections[16].points[q]) ||
      !same(pAt(ref, before), sections[15].points[q])
    )
      throw new Error("altered fifth angular rim or tangent pin");
    pre.push(before);
  }

  const cut: number[] = [];
  const peers = new Map<number, { to: number; at: number }>();
  const boundary = new Set(rim);
  const fan = owner + "/f/cap/young/";
  for (const [k, i] of rim.entries()) {
    const next = rim[(k + 1) % size];
    const f = faces.get(fan + k);
    const g = faces.get(owner + "/f/wall/16/" + qOf(k) + "/b");
    if (
      f === undefined ||
      m.faceOwners[f] !== owner ||
      !same(m.index.subarray(3 * f, 3 * f + 3), [center, i, next])
    )
      throw new Error("altered fifth young fan");
    if (
      g === undefined ||
      m.faceOwners[g] !== owner ||
      !same(m.index.subarray(3 * g, 3 * g + 3), [pre[k], next, i])
    )
      throw new Error("altered fifth reverse mate");
    cut.push(f);
    peers.set(next, { to: i, at: g });
  }
  const retired = new Set(cut);
  for (const [f, id] of m.faceIds.entries()) {
    if (retired.has(f)) continue;
    if (id.startsWith(fan)) throw new Error("extra fifth young fan");
    const [a, b, c] = m.index.subarray(3 * f, 3 * f + 3);
    if (a === b || a === c || b === c)
      throw new Error("invalid fifth donor triangle");
    for (const [i, j] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      if (i === center || i >= nv)
        throw new Error("invalid or retained fifth proof center");
      if (!boundary.has(i) || !boundary.has(j)) continue;
      const mate = peers.get(i);
      if (!mate || mate.to !== j || mate.at !== f)
        throw new Error("extra fifth reverse mate");
      peers.delete(i);
    }
  }
  if (peers.size) throw new Error("missing fifth reverse mate");
  for (let i = 0; i < nv; i++) {
    const p = pAt(ref, i),
      q = pAt(m.position, i);
    for (let j = 0; j < 3; j++) checkPoint(p[j], q[j]);
    // Every survivor except the exact indexed welded seam is behind the
    // inlet. Do not graft onto a different overlapping surface.
    if (
      i !== center &&
      !boundary.has(i) &&
      (toLocal(p)[2] > -0.4 || toLocal(q)[2] > -0.4)
    )
      throw new Error("retained fifth carrier reaches the new bud");
  }
  return {
    center,
    rim,
    pre,
    cut,
    toLocal,
    toWorld,
    at: (i: number) => pAt(ref, i),
    stem,
    tip,
  };
}
