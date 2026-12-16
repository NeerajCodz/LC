import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../rooted-fork/path.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";
import type { buildBorageFifthYoungCalyx } from "../young-fifth-calyx/index.mjs";
import { fifthYoungProfile } from "../young-fifth-calyx/profiles.mjs";

type Host = ReturnType<typeof buildBorageFifthYoungCalyx>;
type Port = { center: number; rim: number[] };
export type FifthIncludedInput = Pick<
  Host,
  | "index"
  | "position"
  | "referencePosition"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "youngBudFifth"
  | "upperCyme"
> & { ports: Record<string, Port> };
export const own = "borage-original/cluster/5/young-corolla";
export const addedVertices = 960;
const lining = "borage-original/cluster/5/receptacle/lining";
const floor = "borage-original/cluster/5/receptacle/chamber-floor";
const retired = lining + "/f/inner/21/";
const N = 24;
const ac = new Set([0, 3, 4, 8, 9, 13, 14, 17, 18, 19, 22, 23]);
const steps = Array.from({ length: N }, (_, i) => i);
const same = (a: ArrayLike<number> | undefined, b: number[]) =>
  a?.length === b.length && b.every((x, i) => Object.is(x, a[i]));
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function openFifthIncludedLining(m: FifthIncludedInput) {
  const { clusters, pedicels } = borageFrames();
  const stem = pedicels[4],
    tip = clusters[5];
  const o = tip.position,
    R = stem.endRadius;
  const x = unit(tip.basis[0]),
    n = unit(tip.basis[1]),
    y = cross(n, x);
  const toWorld = ([a, b, h]: Vec) =>
    add(o, mul(add(add(mul(x, a), mul(y, b)), mul(n, h)), R));
  const local = (p: Vec): Vec => {
    const d = sub(p, o);
    return [dot(d, x) / R, dot(d, y) / R, dot(d, n) / R];
  };
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  checkCapacity(nv + addedVertices);
  const host = m.youngBudFifth;
  if (
    !host ||
    host.inner?.length !== 22 ||
    !host.floor ||
    !(m.index instanceof Uint16Array) ||
    !(m.referencePosition instanceof Float64Array) ||
    !(m.position instanceof Float32Array) ||
    m.index.length !== 3 * nf ||
    m.faceOwners.length !== nf ||
    m.vertexOwners.length !== nv ||
    m.referencePosition.length !== 3 * nv ||
    m.position.length !== 3 * nv ||
    !m.ports ||
    "fifth" in m.ports ||
    "fifthIncludedCorolla" in m
  )
    throw new Error("invalid fifth included corolla layout");
  const branch = m.upperCyme?.branches[0],
    t = branch?.tip;
  if (
    !t ||
    branch.branchId !== stem.id ||
    branch.tipClusterId !== tip.id ||
    host.sourceClusterId !== tip.id ||
    host.sourceStalkId !== stem.id ||
    t.sourceClusterOrdinal !== 5 ||
    t.kind !== "young" ||
    t.id !== tip.id ||
    t.scale !== tip.scale ||
    t.delay !== tip.delay ||
    t.nod !== tip.nod ||
    t.rotationOrder !== tip.rotationOrder ||
    !same(t.rotation, tip.rotation) ||
    !same(t.position, o) ||
    t.basis?.length !== 3 ||
    tip.basis.some((a, k) => !same(t.basis[k], a))
  )
    throw new Error("altered fifth young corolla source lineage");

  const vertices = new Map(m.vertexIds.map((s, i) => [s, i]));
  const faces = new Map(m.faceIds.map((s, i) => [s, i]));
  if (vertices.size !== nv || faces.size !== nf)
    throw new Error("duplicate fifth included donor identifiers");
  for (let i = 0; i < 3 * nv; i++)
    checkPoint(m.referencePosition[i], m.position[i]);
  const at = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const realized = fifthYoungProfile();

  function row(j: 19 | 20 | 21) {
    const ring = host.inner[j];
    if (ring?.length !== N) throw new Error("invalid fifth included rim phase");
    return steps.map((k) => {
      const id = vertices.get(lining + "/v/inner/" + j + "/" + k);
      if (
        id === undefined ||
        id !== ring[k] ||
        m.vertexOwners[id] !== lining ||
        !same(at(id), toWorld(realized.inner[j][k]))
      )
        throw new Error("altered fifth lining phase or point pin");
      return id;
    });
  }
  const Q = row(19),
    A = row(20),
    B = row(21);
  const C = vertices.get(floor + "/v/center");
  if (
    C === undefined ||
    C !== host.floor.center ||
    m.vertexOwners[C] !== floor ||
    !same(host.floor.rim, B) ||
    !same(at(C), toWorld(realized.floor)) ||
    Object.values(m.ports).some((p) => p.center === C || p.rim.includes(C))
  )
    throw new Error("altered fifth chamber floor pin");

  const cutA: number[] = [],
    cutB: number[] = [];
  const peers = new Map<number, { to: number; f: number }>();
  const floorFaces = new Set<number>();
  function exact(id: string, owner: string, q: Vec, what: string) {
    const f = faces.get(id);
    if (
      f === undefined ||
      m.faceOwners[f] !== owner ||
      !same(m.index.subarray(3 * f, 3 * f + 3), q)
    )
      throw new Error("altered fifth " + what);
    return f;
  }
  for (const k of steps) {
    const j = (k + 1) % N,
      a = A[k],
      a1 = A[j],
      b = B[k],
      b1 = B[j],
      d = ac.has(k);
    cutA.push(
      exact(
        retired + 2 * k,
        lining,
        d ? [a, a1, b1] : [a, a1, b],
        "included annulus",
      ),
    );
    cutB.push(
      exact(
        retired + (2 * k + 1),
        lining,
        d ? [a, b1, b] : [a1, b1, b],
        "included annulus",
      ),
    );
    const af = exact(
      lining + "/f/inner/20/" + (2 * k + 1),
      lining,
      [Q[d ? k : j], a1, a],
      "outer reverse mate",
    );
    const bf = exact(
      floor + "/f/fan/" + k,
      floor,
      [C, b, b1],
      "inner reverse mate or floor",
    );
    floorFaces.add(bf);
    peers.set(a1, { to: a, f: af });
    peers.set(b, { to: b1, f: bf });
  }
  const boundary = new Set([...A, ...B]),
    cuts = new Set([...cutA, ...cutB]);
  for (const [f, id] of m.faceIds.entries()) {
    if (cuts.has(f)) continue;
    if (id.startsWith(retired))
      throw new Error("extra fifth included annulus face");
    const q = m.index.subarray(3 * f, 3 * f + 3);
    if (new Set(q).size !== 3 || q.some((i) => i >= nv))
      throw new Error("invalid fifth included donor triangle");
    if ((id.startsWith(floor + "/f/") || q.includes(C)) && !floorFaces.has(f))
      throw new Error("extra use of the old fifth chamber floor");
    for (const [k, i] of q.entries()) {
      const j = q[(k + 1) % 3];
      if (!boundary.has(i) || !boundary.has(j)) continue;
      const peer = peers.get(i);
      if (!peer || peer.to !== j || peer.f !== f)
        throw new Error("extra fifth included rim mate");
      peers.delete(i);
    }
  }
  if (peers.size) throw new Error("missing fifth included rim mate");
  return {
    A,
    B,
    Q,
    C,
    cutA,
    cutB,
    at,
    local,
    toWorld,
    sourceClusterId: tip.id,
  };
}
