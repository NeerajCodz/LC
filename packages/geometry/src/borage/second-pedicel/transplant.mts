import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageMatureFaucalScales } from "../mature-faucal-scales/index.mjs";
import {
  add,
  cross,
  mul,
  path,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";

type Mature = ReturnType<typeof buildBorageMatureFaucalScales>;
const vertexCount = 7279,
  faces = 14554,
  first = 3936,
  retired = 1992;

/** Retire precisely the stage-proof continuation fan, not any sidewall. */
export function openContinuation(m: Mature) {
  const frames = borageFrames();
  const {
    axis,
    pedicels: [firstStem],
  } = frames;
  const origin = axis.points[2];
  const old = m.ports.continuation;
  if (
    m.position.length !== vertexCount * 3 ||
    m.referencePosition.length !== vertexCount * 3 ||
    m.vertexIds.length !== vertexCount ||
    m.vertexOwners.length !== vertexCount ||
    m.index.length !== faces * 3 ||
    m.faceIds.length !== faces ||
    m.faceOwners.length !== faces ||
    old.center !== retired ||
    m.vertexIds[retired] !== axis.id + "/v/cap/continuation" ||
    m.vertexOwners[retired] !== axis.id ||
    old.rim.length !== 24 ||
    origin.some(
      (v, i) =>
        !Object.is(m.referencePosition[retired * 3 + i], v) ||
        !Object.is(m.position[retired * 3 + i], Math.fround(v)),
    )
  )
    throw new Error("unexpected continuation cap layout");
  // Independently reconstruct the existing ring from the public first
  // shaft controls. A circular but rotated/reindexed seam is not accepted.
  const firstRoot = firstStem.points[0];
  const frame = path(
    [axis.points[0], axis.points[1], firstRoot, origin],
    [0, 0.125, firstStem.axisT, 0.25],
  )(0.25);
  const U = unit(
    reject(unit(sub(firstStem.points[1], firstRoot)), frame.tangent),
  );
  const V = cross(frame.tangent, U);
  const radius = axis.radius + 0.25 * (axis.endRadius - axis.radius);
  const rim = Array.from({ length: 24 }, (_, k) => 503 + k);
  const get = (i: number): Vec => [
    m.referencePosition[i * 3],
    m.referencePosition[i * 3 + 1],
    m.referencePosition[i * 3 + 2],
  ];
  let normal: Vec = [0, 0, 0];
  for (const [k, i] of rim.entries()) {
    const phase = (2 * Math.PI * (k - 12)) / 24;
    const want = add(
      frame.center,
      mul(add(mul(U, Math.cos(phase)), mul(V, Math.sin(phase))), radius),
    );
    if (
      old.rim[k] !== i ||
      m.vertexIds[i] !== axis.id + "/v/22/" + k ||
      m.vertexOwners[i] !== axis.id ||
      want.some(
        (x, j) =>
          !Object.is(m.referencePosition[i * 3 + j], x) ||
          !Object.is(m.position[i * 3 + j], Math.fround(x)),
      )
    )
      throw new Error("unexpected continuation rim vertex/coordinate");
    const j = rim[(k + 1) % rim.length],
      f = first + k;
    if (
      m.faceIds[f] !== axis.id + "/f/cap/continuation/" + k ||
      m.faceOwners[f] !== axis.id ||
      m.index[3 * f] !== retired ||
      m.index[3 * f + 1] !== i ||
      m.index[3 * f + 2] !== j
    )
      throw new Error("unexpected continuation cap face");
    normal = add(normal, cross(sub(get(i), origin), sub(get(j), origin)));
  }
  const index = new Uint16Array(m.index.length - rim.length * 3);
  index.set(m.index.subarray(0, 3 * first));
  index.set(m.index.subarray(3 * (first + rim.length)), 3 * first);
  if (index.includes(retired))
    throw new Error("continuation cap center still live");
  const trim = (a: string[]) => [
    ...a.slice(0, first),
    ...a.slice(first + rim.length),
  ];
  const tangent = unit(normal);
  return {
    frames,
    origin,
    tangent,
    startRadial: unit(reject(sub(get(rim[0]), origin), tangent)),
    rim,
    retired,
    index,
    faceIds: trim(m.faceIds),
    faceOwners: trim(m.faceOwners),
  };
}
