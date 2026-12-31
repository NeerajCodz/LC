import assert from "node:assert/strict";
import {
  buildActual,
  tri,
  xyz,
  angle,
  size,
  cross,
  dot,
  sub,
  scale,
  sum,
  type P,
  type V,
  type Raw,
} from "../tulip-original-rooted/audit.mjs";

const source =
  await import("../../src/tulip/original-outer-whorl/index.mjs").catch(
    (e: unknown) => {
      if ((e as { code: string }).code !== "ERR_MODULE_NOT_FOUND") throw e;
      return null;
    },
  );
export type R0 = ReturnType<typeof buildActual>;
export function build(m?: R0) {
  assert.ok(source, "missing original Tulip outer whorl");
  return source.buildTulipOriginalOuterWhorl(m);
}
export type Whorl = ReturnType<typeof build>;
export const mount = "tulip-original/mount/outer/";
export const tepal = "tulip-original/tepal/outer/";
export const rootWalks = [
  [2402, 2403, 2404, 2436, 2435, 2434, 2465, 2433],
  [2412, 2413, 2414, 2415, 2447, 2446, 2445, 2444],
  [2423, 2424, 2425, 2426, 2458, 2457, 2456, 2455],
];
export const opposed = [
  [4713, 4715, 4780, 4842, 4840, 4902, 4836, 4775],
  [4733, 4735, 4737, 4803, 4864, 4862, 4860, 4794],
  [4755, 4757, 4759, 4825, 4886, 4884, 4882, 4817],
];
export const cuts = [
  [4776, 4777, 4778, 4779, 4838, 4839],
  [4796, 4797, 4798, 4799, 4800, 4801],
  [4818, 4819, 4820, 4821, 4822, 4823],
];
export function axes(m: Whorl, p: P, slot: number) {
  const f = m.head.frame,
    rim = m.tepals[slot].rim;
  const c = scale(rim.map((i) => xyz(p, i)).reduce(sum), 1 / 8),
    d = sub(c, f.p);
  const w = sub(d, scale(f.n, dot(d, f.n))),
    u = scale(w, 1 / size(w)),
    v = cross(f.n, u);
  const angle = Math.atan2(dot(u, f.v), dot(u, f.u));
  const local = (q: V): V => [
    dot(sub(q, f.p), u),
    dot(sub(q, f.p), v),
    dot(sub(q, f.p), f.n),
  ];
  const global = (x: number, y: number, h: number) =>
    sum(f.p, sum(scale(f.n, h), sum(scale(u, x), scale(v, y))));
  return { local, global, angle, c };
}
function normal(m: Raw, p: P, f: number) {
  const [a, b, c] = tri(m.index, f).map((i) => xyz(p, i));
  return cross(sub(b, a), sub(c, a));
}
export function quality(m: Raw, p: P) {
  let min = 180,
    altitude = Infinity,
    turn = 0,
    seam = 0,
    tip = 0,
    rim = 0;
  const edges = new Map<number, number>();
  let worstAngle = "",
    worstTurn = "";
  for (const [f, owner] of m.faceOwners.entries()) {
    const verts = tri(m.index, f),
      flower = owner.startsWith(tepal),
      n = normal(m, p, f);
    for (const [k, a] of verts.entries()) {
      const b = verts[(k + 1) % 3],
        c = verts[(k + 2) % 3],
        mate = edges.get(b * 65536 + a);
      edges.set(a * 65536 + b, f);
      if (flower) {
        const ab = sub(xyz(p, b), xyz(p, a)),
          ac = sub(xyz(p, c), xyz(p, a));
        const theta = angle(ab, ac);
        if (theta < min) {
          min = theta;
          worstAngle = m.faceIds[f];
        }
        altitude = Math.min(altitude, size(n) / size(ab));
      }
      if (
        mate !== undefined &&
        (flower || m.faceOwners[mate].startsWith(tepal))
      ) {
        const d = angle(n, normal(m, p, mate));
        if (d > turn) {
          turn = d;
          worstTurn = m.faceIds[f] + ":" + m.faceIds[mate];
        }
        if (owner !== m.faceOwners[mate]) seam = Math.max(seam, d);
        if ([f, mate].some((i) => m.faceIds[i].includes("/tip/")))
          tip = Math.max(tip, d);
        if ([f, mate].some((i) => m.faceIds[i].includes("/rim/")))
          rim = Math.max(rim, d);
      }
    }
  }
  const result = { min, altitude, turn, seam, tip, rim, worstAngle, worstTurn };
  assert.ok(
    min >= 9 && altitude > 0.0012 && turn <= 110,
    "outer quality " + JSON.stringify(result),
  );
  return result;
}
