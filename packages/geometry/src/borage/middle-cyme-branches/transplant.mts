import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageSecondMatureFaucalScales } from "../second-mature-faucal-scales/index.mjs";
import {
  add,
  cross,
  mul,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";
type Prior = ReturnType<typeof buildBorageSecondMatureFaucalScales>;
const nv = 17090,
  nf = 34176,
  begin = 18802,
  retired = 1992,
  n = 24;

export function openMiddleContinuation(m: Prior) {
  const frames = borageFrames(),
    { axis, pedicels } = frames,
    origin = axis.points[3],
    old = m.ports.continuation;
  if (
    m.position.length !== 3 * nv ||
    m.referencePosition.length !== 3 * nv ||
    m.vertexIds.length !== nv ||
    m.vertexOwners.length !== nv ||
    m.faceIds.length !== nf ||
    m.faceOwners.length !== nf ||
    m.index.length !== 3 * nf ||
    old.center !== retired ||
    old.rim.length !== n ||
    m.vertexIds[retired] !== axis.id + "/v/cap/distal-continuation" ||
    m.vertexOwners[retired] !== axis.id ||
    origin.some(
      (v, k) =>
        !Object.is(v, m.referencePosition[3 * retired + k]) ||
        !Object.is(Math.fround(v), m.position[3 * retired + k]),
    )
  )
    throw new Error("unexpected middle continuation cap layout");
  const rim = Array.from({ length: n }, (_, k) => 7710 + k);
  const get = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const direction = unit(sub(origin, pedicels[1].points[0]));
  // Phase witness independently pinned from the reviewed intact .375 rim.
  const u = unit(
      reject(
        [0.23062736798718866, -0.692835056035441, -0.6832207566106795],
        direction,
      ),
    ),
    v = cross(direction, u),
    R = axis.radius + 0.375 * (axis.endRadius - axis.radius);
  let normal: Vec = [0, 0, 0];
  for (const [k, i] of rim.entries()) {
    const next = rim[(k + 1) % n],
      a = (2 * Math.PI * k) / n,
      p = get(i);
    const expect = add(
      origin,
      mul(add(mul(u, Math.cos(a)), mul(v, Math.sin(a))), R),
    );
    if (
      old.rim[k] !== i ||
      m.vertexIds[i] !== axis.id + "/v/distal/20/" + k ||
      m.vertexOwners[i] !== axis.id ||
      Math.hypot(...sub(p, expect)) > 7e-14 ||
      p.some((x, j) => !Object.is(Math.fround(x), m.position[3 * i + j]))
    )
      throw new Error("unexpected middle continuation rim vertex/coordinate");
    const f = begin + k;
    if (
      m.faceIds[f] !== axis.id + "/f/cap/distal-continuation/" + k ||
      m.faceOwners[f] !== axis.id ||
      m.index[3 * f] !== retired ||
      m.index[3 * f + 1] !== i ||
      m.index[3 * f + 2] !== next
    )
      throw new Error("unexpected middle continuation cap face");
    normal = add(normal, cross(sub(p, origin), sub(get(next), origin)));
  }
  const tangent = unit(normal),
    startRadial = unit(reject(sub(get(rim[0]), origin), tangent));
  if (Math.hypot(...sub(tangent, direction)) > 7e-14)
    throw new Error("unexpected middle continuation rim normal");
  const index = new Uint16Array(3 * (nf - n));
  index.set(m.index.subarray(0, 3 * begin));
  index.set(m.index.subarray(3 * (begin + n)), 3 * begin);
  if (index.includes(retired))
    throw new Error("middle continuation cap center is still live");
  const allowed = new Map(rim.map((i, k) => [rim[(k + 1) % n] * nv + i, 0]));
  const vertices = new Set(rim);
  for (let f = 0; f < index.length; f += 3)
    for (let j = 0; j < 3; j++) {
      const i = index[f + j],
        k = index[f + ((j + 1) % 3)];
      if (!vertices.has(i) || !vertices.has(k)) continue;
      if (allowed.has(i * nv + k))
        allowed.set(i * nv + k, allowed.get(i * nv + k)! + 1);
      if (allowed.has(k * nv + i))
        throw new Error("wrong retained middle continuation rim winding");
    }
  if (Array.from(allowed.values()).some((v) => v !== 1))
    throw new Error("missing retained middle continuation rim mate");
  const trim = (s: string[]) => [...s.slice(0, begin), ...s.slice(begin + n)];
  return {
    frames,
    origin,
    rim,
    retired,
    tangent,
    startRadial,
    index,
    faceIds: trim(m.faceIds),
    faceOwners: trim(m.faceOwners),
  };
}
