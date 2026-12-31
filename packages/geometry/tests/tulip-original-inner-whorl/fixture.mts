import assert from "node:assert/strict";
import { buildTulipOriginalOuterWhorl } from "../../src/tulip/original-outer-whorl/index.mjs";
import {
  tri,
  xyz,
  sum,
  sub,
  scale,
  dot,
  cross,
  size,
  angle,
  type P,
  type V,
  type Raw,
} from "../tulip-original-rooted/audit.mjs";

import { buildTulipOriginalInnerWhorl } from "../../src/tulip/original-inner-whorl/index.mjs";

export const donor = buildTulipOriginalOuterWhorl;
export type R1 = ReturnType<typeof donor>;
export const build = buildTulipOriginalInnerWhorl;
export type Geometry = ReturnType<typeof build>;
export const inner = "tulip-original/tepal/inner/",
  outer = "tulip-original/tepal/outer/",
  mount = "tulip-original/mount/inner/";
export const rimOrdinals = [
  [2503, 2504, 2505, 2506, 2538, 2537, 2536, 2535],
  [2513, 2514, 2515, 2516, 2548, 2547, 2546, 2545],
  [2524, 2525, 2526, 2527, 2559, 2558, 2557, 2556],
];
export const roofOrdinals = [
  [4915, 4917, 4919, 4985, 5046, 5044, 5042, 4977],
  [4935, 4937, 4939, 5004, 5066, 5064, 5062, 4996],
  [4957, 4959, 4961, 5027, 5088, 5086, 5084, 5018],
];
export const cutOrdinals = [4978, 4998, 5020].map((i) => [
  i,
  i + 1,
  i + 2,
  i + 3,
  i + 4,
  i + 5,
]);
export const arcEntrances = [5.62443143, 129.54312713, 253.15536048].map(
  (x) => (x * Math.PI) / 180,
);
export const arcExits = [67.58, 191.35, 309.39].map((x) => (x * Math.PI) / 180);
export const envelope = (h: number) => Math.max(0.224, 0.1484 + 0.72 * h);
export function basis(
  m: Pick<R1, "head">,
  radial = m.head.frame.u,
  sweep = m.head.frame.v,
) {
  const { p, n } = m.head.frame;
  return {
    local(q: V): V {
      const d = sub(q, p);
      return [dot(d, radial), dot(d, sweep), dot(d, n)];
    },
    world(x: number, y: number, h: number) {
      return sum(p, sum(scale(radial, x), sum(scale(sweep, y), scale(n, h))));
    },
  };
}
export function axes(m: Pick<R1, "head">, p: P, rim: number[]) {
  const f = m.head.frame,
    c = scale(rim.map((i) => xyz(p, i)).reduce(sum), 1 / 8),
    d = sub(c, f.p);
  const planar = f.n.map((x, i) => d[i] - x * dot(d, f.n)) as V;
  const u = scale(planar, 1 / size(planar)),
    v = cross(f.n, u);
  return { ...basis(m, u, v), phase: Math.atan2(dot(u, f.v), dot(u, f.u)) };
}
export const normal = (m: Raw, p: P, f: number) => {
  const [a, b, c] = tri(m.index, f).map((i) => xyz(p, i));
  return cross(sub(b, a), sub(c, a));
};
export function facetQuality(m: Raw, p: P) {
  let min = 180,
    altitude = Infinity,
    turn = 0,
    root = 0,
    roll = 0,
    tip = 0;
  let angleId = "",
    turnIds = "";
  const edges = new Map<number, number>(),
    normals = m.faceIds.map((_, f) => normal(m, p, f));
  for (const [f, id] of m.faceIds.entries()) {
    const q = tri(m.index, f),
      own = m.faceOwners[f].startsWith(inner);
    for (const [j, a] of q.entries()) {
      const b = q[(j + 1) % 3],
        c = q[(j + 2) % 3],
        mate = edges.get(b * 65536 + a);
      edges.set(a * 65536 + b, f);
      if (own) {
        const u = sub(xyz(p, b), xyz(p, a)),
          v = sub(xyz(p, c), xyz(p, a));
        const value = angle(u, v);
        if (value < min) {
          min = value;
          angleId = id;
        }
        altitude = Math.min(altitude, size(normals[f]) / size(u));
      }
      if (mate !== undefined && (own || m.faceOwners[mate].startsWith(inner))) {
        const d = angle(normals[f], normals[mate]),
          paired = m.faceIds[mate];
        if (d > turn) {
          turn = d;
          turnIds = id + " | " + paired;
        }
        if (m.faceOwners[f] !== m.faceOwners[mate]) root = Math.max(root, d);
        if ([id, paired].some((x) => x.includes("/tip/")))
          tip = Math.max(tip, d);
        if ([id, paired].some((x) => x.includes("/rim/")))
          roll = Math.max(roll, d);
      }
    }
  }
  const result = { min, altitude, turn, root, roll, tip, angleId, turnIds };
  assert.ok(
    min >= 9 &&
      altitude > 0.0012 &&
      turn <= 110 &&
      root > 0 &&
      tip > 0 &&
      roll > 0,
    "inner quality " + JSON.stringify(result),
  );
  return result;
}
