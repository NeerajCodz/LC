import assert from "node:assert/strict";
import { buildTulipOriginalStamens } from "../../src/tulip/original-stamens/index.mjs";
import { buildTulipOriginalPistil as donor } from "../../src/tulip/original-pistil/index.mjs";
import {
  basis,
  arcEntrances,
  arcExits,
  envelope,
} from "../tulip-original-inner-whorl/fixture.mjs";
import {
  tri,
  xyz,
  sub,
  angle,
  size,
  cross,
  dot,
  scale,
  sum,
  type Raw,
  type P,
} from "../tulip-original-rooted/audit.mjs";
export { donor, basis, arcEntrances, arcExits, envelope };
export function axes(m: Pick<R3, "head">, p: P, rim: number[]) {
  const f = m.head.frame,
    c = scale(rim.map((i) => sub(xyz(p, i), f.p)).reduce(sum), 1 / rim.length);
  const planar = sub(c, scale(f.n, dot(c, f.n))),
    r = size(planar),
    u = scale(planar, 1 / r),
    v = cross(f.n, u);
  return {
    ...basis(m, u, v),
    phase: Math.atan2(dot(u, f.v), dot(u, f.u)),
    centerR: r,
  };
}
export type R3 = ReturnType<typeof donor>;
export const build = buildTulipOriginalStamens;
export type Geometry = ReturnType<typeof build>;
export const stem = "tulip-original/stamen/",
  mount = "tulip-original/mount/stamen/";
export const seats = [5162, 5172, 5184, 5194, 5204, 5216].map((i) => [
  i,
  i + 1,
  i + 2,
  i + 3,
]);
export const rings = [
  [2595, 2596, 2597, 2629, 2628, 2627],
  [2600, 2601, 2602, 2634, 2633, 2632],
  [2606, 2607, 2608, 2640, 2639, 2638],
  [2611, 2612, 2613, 2645, 2644, 2643],
  [2616, 2617, 2618, 2650, 2649, 2648],
  [2622, 2623, 2624, 2656, 2655, 2654],
];
export const roof = [
  [5099, 5101, 5166, 5228, 5226, 5160],
  [5109, 5111, 5177, 5238, 5236, 5171],
  [5121, 5123, 5189, 5250, 5248, 5182],
  [5131, 5133, 5198, 5260, 5258, 5193],
  [5141, 5143, 5209, 5270, 5268, 5203],
  [5153, 5155, 5221, 5282, 5280, 5214],
];
export const table = [
  [0.3662, 0.3958, 0.407],
  [0.4368, 0.4778, 0.489],
  [0.3827, 0.4088, 0.42],
  [0.4509, 0.4915, 0.503],
  [0.3587, 0.3858, 0.397],
  [0.4321, 0.4659, 0.477],
];
export function quality(m: Raw, p: P) {
  const ns = m.faceIds.map((_, f) => {
    const [a, b, c] = tri(m.index, f).map((i) => xyz(p, i));
    return cross(sub(b, a), sub(c, a));
  });
  const dir = new Map<number, number>();
  let min = 180,
    alt = Infinity,
    turn = 0,
    joint = 0,
    cap = 0,
    worstAngle = "",
    worstTurn = "";
  for (const [f, id] of m.faceIds.entries()) {
    const owner = m.faceOwners[f],
      isStamen = owner.startsWith(stem),
      t = tri(m.index, f),
      n = ns[f];
    for (const [i, a] of t.entries()) {
      const b = t[(i + 1) % 3],
        c = t[(i + 2) % 3],
        j = dir.get(b * 65536 + a);
      dir.set(a * 65536 + b, f);
      if (isStamen) {
        const u = sub(xyz(p, b), xyz(p, a)),
          v = sub(xyz(p, c), xyz(p, a)),
          th = angle(u, v);
        if (th < min) {
          min = th;
          worstAngle = id;
        }
        alt = Math.min(alt, size(n) / size(u));
      }
      if (j !== undefined && (isStamen || m.faceOwners[j].startsWith(stem))) {
        const bend = angle(n, ns[j]);
        if (bend > turn) {
          turn = bend;
          worstTurn = id + " | " + m.faceIds[j];
        }
        if (m.faceOwners[j] !== owner) joint = Math.max(joint, bend);
        if ([id, m.faceIds[j]].some((x) => x.includes("/anther/cap/")))
          cap = Math.max(cap, bend);
      }
    }
  }
  const info = { min, alt, turn, joint, cap, worstAngle, worstTurn };
  assert.ok(
    min >= 9 && alt > 0.0012 && turn <= 110 && joint > 0 && cap > 0,
    "stamen quality " + JSON.stringify(info),
  );
  return info;
}
