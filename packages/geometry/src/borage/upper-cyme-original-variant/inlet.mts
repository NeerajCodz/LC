import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageMiddleCymeBranches } from "../middle-cyme-branches/index.mjs";
import {
  add,
  sub,
  mul,
  cross,
  reject,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";

type Middle = ReturnType<typeof buildBorageMiddleCymeBranches>;
type Port = Middle["ports"]["continuation"];
export type UpperInlet = Pick<
  Middle,
  | "index"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "position"
  | "referencePosition"
  | "middleCyme"
> & {
  ports: { continuation: Port } & Record<string, Port>;
};

// Leave 0xffff unused even on consumers with primitive restart enabled.
export function checkCapacity(count: number) {
  if (!Number.isInteger(count) || count < 0 || count > 0xffff)
    throw new RangeError("upper Borage cyme exceeds Uint16");
}
export function checkPoint(x: number, float: number) {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(float) ||
    !Object.is(Math.fround(x), float) ||
    Math.abs(x - float) > 3e-8
  )
    throw new RangeError("invalid upper cyme Float32 rounding");
}

// Look up the one replaceable fan by identity, not its absolute face range.
// A separate graft at a different port may have moved faces or added vertices.
export function openUpperInlet(m: UpperInlet) {
  const frames = borageFrames(),
    { axis, pedicels } = frames,
    origin = axis.points[6],
    nv = m.vertexIds.length,
    nf = m.faceIds.length,
    old = m.ports.continuation;
  checkCapacity(nv);
  if (
    !(m.index instanceof Uint16Array) ||
    !(m.referencePosition instanceof Float64Array) ||
    !(m.position instanceof Float32Array) ||
    m.index.length !== 3 * nf ||
    m.faceOwners.length !== nf ||
    m.vertexOwners.length !== nv ||
    m.position.length !== 3 * nv ||
    m.referencePosition.length !== 3 * nv ||
    !old ||
    old.rim.length !== 24 ||
    "upperCyme" in m ||
    ["terminal", "fifth", "sixth"].some((key) => key in m.ports)
  )
    throw new Error("invalid upper inlet layout");
  const vertices = new Map(m.vertexIds.map((id, i) => [id, i]));
  const faces = new Map(m.faceIds.map((id, i) => [id, i]));
  if (vertices.size !== nv || faces.size !== nf)
    throw new Error("duplicate upper inlet IDs");
  for (let i = 0; i < 3 * nv; i++)
    checkPoint(m.referencePosition[i], m.position[i]);
  const retired = vertices.get(axis.id + "/v/cap/middle-continuation");
  if (
    retired === undefined ||
    retired !== old.center ||
    m.vertexOwners[retired] !== axis.id ||
    origin.some((x, k) => !Object.is(x, m.referencePosition[3 * retired + k]))
  )
    throw new Error("wrong upper inlet center");
  for (const [tag, port] of Object.entries(m.ports))
    if (
      tag !== "continuation" &&
      (port.center === retired || port.rim.includes(retired))
    )
      throw new Error("retired upper inlet center still in use");
  const at = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const last = m.middleCyme.shaft.rings.at(-1);
  // Pin both the centerline direction and the actual angular phase of the
  // reviewed .75 rim. Never rotate or snap any of these inherited samples.
  const tangent = unit(sub(origin, pedicels[3].points[0]));
  const u: Vec = [0.3732253903684644, 0.08605486226042251, -0.9237409640508788],
    v = cross(tangent, u),
    rim = old.rim.slice();
  const fan = new Set<number>();
  const mates = new Map<number, number>();
  for (const [k, i] of rim.entries()) {
    const next = rim[(k + 1) % 24],
      a = (2 * Math.PI * k) / 24;
    const expect = add(
      origin,
      mul(add(mul(u, Math.cos(a)), mul(v, Math.sin(a))), 0.012),
    );
    if (
      vertices.get(axis.id + "/v/middle/48/" + k) !== i ||
      m.vertexOwners[i] !== axis.id ||
      last?.t !== 0.75 ||
      last.ring.length !== 24 ||
      last.ring[k] !== i ||
      Math.hypot(...sub(at(i), expect)) > 7e-14
    )
      throw new Error("altered upper inlet rim");
    const f = faces.get(axis.id + "/f/cap/middle-continuation/" + k);
    if (
      f === undefined ||
      m.faceOwners[f] !== axis.id ||
      m.index[3 * f] !== retired ||
      m.index[3 * f + 1] !== i ||
      m.index[3 * f + 2] !== next
    )
      throw new Error("altered upper inlet fan");
    fan.add(f);
    mates.set(next, i);
  }
  const faceIds: string[] = [],
    faceOwners: string[] = [],
    index = new Uint16Array(3 * (nf - 24));
  const boundary = new Set(rim);
  for (const [f, id] of m.faceIds.entries()) {
    if (fan.has(f)) continue;
    if (id.startsWith(axis.id + "/f/cap/middle-continuation/"))
      throw new Error("extra inlet fan");
    for (let j = 0; j < 3; j++) {
      const i = m.index[3 * f + j],
        k = m.index[3 * f + ((j + 1) % 3)];
      if (i >= nv || i === retired)
        throw new Error("out-of-range or retired upper inlet index");
      if (boundary.has(i) && boundary.has(k)) {
        if (mates.get(i) !== k || m.faceOwners[f] !== axis.id)
          throw new Error("bad upper inlet rim mate");
        mates.delete(i);
      }
    }
    index.set(m.index.subarray(3 * f, 3 * f + 3), 3 * faceIds.length);
    faceIds.push(id);
    faceOwners.push(m.faceOwners[f]);
  }
  if (mates.size) throw new Error("missing upper inlet rim mate");
  return {
    frames,
    origin,
    rim,
    retired,
    tangent,
    startRadial: unit(reject(sub(at(rim[0]), origin), tangent)),
    index,
    faceIds,
    faceOwners,
  };
}
