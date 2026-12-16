import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../rooted-fork/path.mjs";
import type { buildBorageUpperCymeOriginalVariant } from "../upper-cyme-original-variant/index.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";

type Upper = ReturnType<typeof buildBorageUpperCymeOriginalVariant>;
type Port = Upper["ports"]["fourth"];
export type WithFourthPort = Pick<
  Upper,
  | "index"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "position"
  | "referencePosition"
  | "middleCyme"
  | "upperCyme"
> & { ports: { fourth: Port } & Record<string, Port> };

export const bloom = "borage-original/cluster/4/";

// An upstream graft may shift the entire fan. Locate the exact 24 slots
// by identity; reusing them keeps every surviving face address valid.
export function fourthMount(m: WithFourthPort) {
  const frames = borageFrames(),
    tip = frames.clusters[4],
    stem = frames.pedicels[3],
    branch = m.middleCyme.branches[1],
    old = m.ports.fourth;
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  checkCapacity(nv);
  if (
    !old ||
    old.rim.length !== 24 ||
    "fourthPerianth" in m ||
    !(m.index instanceof Uint16Array) ||
    m.index.length !== 3 * nf ||
    m.faceOwners.length !== nf ||
    !(m.referencePosition instanceof Float64Array) ||
    !(m.position instanceof Float32Array) ||
    m.referencePosition.length !== 3 * nv ||
    m.position.length !== 3 * nv ||
    m.vertexOwners.length !== nv
  )
    throw new Error("invalid fourth mature layout");
  if (
    tip.kind !== "mature" ||
    tip.id !== stem.tipClusterId ||
    branch.branchId !== stem.id ||
    branch.tipClusterId !== tip.id ||
    branch.publicPoints.length !== stem.points.length ||
    stem.points.some((p, i) =>
      p.some((x, j) => !Object.is(branch.publicPoints[i][j], x)),
    )
  )
    throw new Error("wrong fourth arrival");
  const vertices = new Map(m.vertexIds.map((id, i) => [id, i])),
    faces = new Map(m.faceIds.map((id, i) => [id, i]));
  if (vertices.size !== nv || faces.size !== nf)
    throw new Error("duplicate fourth input identity");
  const upperOwner = "borage-preview/stalk/0";
  const upperFirst = m.upperCyme.firstFace;
  if (
    faces.get(upperOwner + "/f/upper-original/1/0/a") !== upperFirst ||
    m.faceOwners[upperFirst] !== upperOwner
  )
    throw new Error("stale upper face anchor in fourth input");
  for (let i = 0; i < 3 * nv; i++)
    checkPoint(m.referencePosition[i], m.position[i]);
  const center = old.center,
    rim = old.rim.slice(),
    origin = tip.position,
    axis = unit(tip.basis[1]);
  if (
    vertices.get(stem.id + "/v/cap/mature") !== center ||
    m.vertexOwners[center] !== stem.id ||
    origin.some((x, k) => !Object.is(m.referencePosition[center * 3 + k], x))
  )
    throw new Error("wrong fourth center");
  for (const [label, port] of Object.entries(m.ports))
    if (
      label !== "fourth" &&
      (port.center === center || port.rim.includes(center))
    )
      throw new Error("retired fourth center in another port");

  const u: Vec = [0.7593189305143975, 0.5146265818067299, 0.39823892710330705],
    v = cross(axis, u);
  function xyz(h: number, r: number, bearing: number) {
    const radial = add(
      mul(u, r * Math.cos(bearing)),
      mul(v, r * Math.sin(bearing)),
    );
    return add(origin, mul(add(mul(axis, h), radial), stem.endRadius));
  }
  const last = branch.rings.at(-1)?.ring,
    expected = new Map<number, number>(),
    boundary = new Set(rim);
  const cap = stem.id + "/f/cap/mature/";
  const slots = rim.map((i, k) => {
    const next = rim[(k + 1) % rim.length],
      f = faces.get(cap + k);
    const p: Vec = [
      m.referencePosition[3 * i],
      m.referencePosition[3 * i + 1],
      m.referencePosition[3 * i + 2],
    ];
    if (
      last?.length !== 24 ||
      last[k] !== i ||
      vertices.get(stem.id + "/v/2/9/" + k) !== i ||
      m.vertexOwners[i] !== stem.id ||
      Math.hypot(...sub(p, xyz(0, 1, (Math.PI * k) / 12))) > 7e-14
    )
      throw new Error("unexpected fourth rim");
    if (
      f === undefined ||
      m.faceOwners[f] !== stem.id ||
      m.index[3 * f] !== center ||
      m.index[3 * f + 1] !== i ||
      m.index[3 * f + 2] !== next
    )
      throw new Error("unexpected fourth fan");
    expected.set(next, i);
    return f;
  });
  const cut = new Set(slots);
  for (const [f, id] of m.faceIds.entries()) {
    if (cut.has(f)) continue;
    if (id.startsWith(cap)) throw new Error("extra fourth fan");
    for (let k = 0; k < 3; k++) {
      const a = m.index[3 * f + k],
        b = m.index[3 * f + ((k + 1) % 3)];
      if (a === center || a >= nv)
        throw new Error("retired or unknown fourth vertex");
      if (boundary.has(a) && boundary.has(b)) {
        if (expected.get(a) !== b || m.faceOwners[f] !== stem.id)
          throw new Error("wrong fourth rim mate");
        expected.delete(a);
      }
    }
  }
  if (expected.size) throw new Error("missing fourth rim mate");
  return {
    center,
    rim,
    slots,
    xyz,
    frame: {
      clusterId: tip.id,
      kind: tip.kind,
      sourceScale: tip.scale,
      sourceDelay: tip.delay,
      sourceNod: tip.nod,
    },
  };
}
