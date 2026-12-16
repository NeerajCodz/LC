import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageSecondPedicel } from "../second-pedicel/index.mjs";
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

type Prior = ReturnType<typeof buildBorageSecondPedicel>;
const vertices = 9439,
  faces = 18874,
  first = 3912,
  retired = 1991;

export function openBaseCap(m: Prior) {
  const {
    axis,
    pedicels: [leaflessStem],
  } = borageFrames();
  const origin = axis.points[0],
    old = m.ports.base;
  if (
    m.position.length !== 3 * vertices ||
    m.referencePosition.length !== 3 * vertices ||
    m.vertexIds.length !== vertices ||
    m.vertexOwners.length !== vertices ||
    m.index.length !== 3 * faces ||
    m.faceIds.length !== faces ||
    m.faceOwners.length !== faces ||
    old.center !== retired ||
    old.rim.length !== 24 ||
    m.vertexIds[retired] !== axis.id + "/v/cap/base" ||
    m.vertexOwners[retired] !== axis.id ||
    origin.some(
      (x, k) =>
        !Object.is(m.referencePosition[3 * retired + k], x) ||
        !Object.is(m.position[3 * retired + k], Math.fround(x)),
    )
  )
    throw new Error("unexpected Borage base cap layout");
  const root = leaflessStem.points[0];
  const tangent = path(
    [origin, axis.points[1], root, axis.points[2]],
    [0, 0.125, leaflessStem.axisT, 0.25],
  )(0).tangent;
  const radial = unit(reject(unit(sub(leaflessStem.points[1], root)), tangent));
  const lateral = cross(tangent, radial);
  const rim = Array.from({ length: 24 }, (_, i) => i);
  const get = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  let normal: Vec = [0, 0, 0];
  for (const i of rim) {
    const theta = (2 * Math.PI * (i - 12)) / 24;
    const want = add(
      origin,
      mul(
        add(mul(radial, Math.cos(theta)), mul(lateral, Math.sin(theta))),
        axis.radius,
      ),
    );
    if (
      old.rim[i] !== i ||
      m.vertexIds[i] !== axis.id + "/v/0/" + i ||
      m.vertexOwners[i] !== axis.id ||
      want.some(
        (x, k) =>
          !Object.is(m.referencePosition[3 * i + k], x) ||
          !Object.is(m.position[3 * i + k], Math.fround(x)),
      )
    )
      throw new Error("unexpected Borage base rim vertex/coordinate");
    const j = (i + 1) % rim.length,
      f = first + i;
    if (
      m.faceIds[f] !== axis.id + "/f/cap/base/" + i ||
      m.faceOwners[f] !== axis.id ||
      m.index[3 * f] !== retired ||
      m.index[3 * f + 1] !== j ||
      m.index[3 * f + 2] !== i
    )
      throw new Error("unexpected Borage base cap face");
    normal = add(normal, cross(sub(get(i), origin), sub(get(j), origin)));
  }
  const index = new Uint16Array(m.index.length - rim.length * 3);
  index.set(m.index.subarray(0, 3 * first));
  index.set(m.index.subarray(3 * (first + rim.length)), 3 * first);
  if (index.includes(retired))
    throw new Error("obsolete base cap center still live");
  const trim = (a: string[]) => [
    ...a.slice(0, first),
    ...a.slice(first + rim.length),
  ];
  const n = unit(normal),
    u = unit(reject(sub(get(0), origin), n)),
    v = cross(n, u);
  return {
    origin,
    n,
    u,
    v,
    r: axis.radius,
    rim,
    retired,
    index,
    faceIds: trim(m.faceIds),
    faceOwners: trim(m.faceOwners),
  };
}
