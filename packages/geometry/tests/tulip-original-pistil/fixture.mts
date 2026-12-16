import assert from "node:assert/strict";
import { buildTulipOriginalPistil } from "../../src/tulip/original-pistil/index.mjs";
import { buildTulipOriginalInnerWhorl as donor } from "../../src/tulip/original-inner-whorl/index.mjs";
import {
  tri,
  xyz,
  sub,
  cross,
  angle,
  size,
  type Raw,
  type P,
} from "../tulip-original-rooted/audit.mjs";
import { basis } from "../tulip-original-inner-whorl/fixture.mjs";
export { donor, basis };
export type R2 = ReturnType<typeof donor>;
export const build = buildTulipOriginalPistil;
export type Geometry = ReturnType<typeof build>;
export const own = "tulip-original/pistil",
  ovaryMount = "tulip-original/mount/ovary/0";
export const rim = Array.from({ length: 32 }, (_, i) => 2690 + i);
export const retained = Array.from({ length: 32 }, (_, i) => 5289 + 2 * i);
export const cuts = Array.from({ length: 160 }, (_, i) => 5352 + i);
export const frees = Array.from({ length: 65 }, (_, i) => 2722 + i);
export const stamenSites = [5162, 5172, 5184, 5194, 5204, 5216];
export function quality(m: Raw, p: P) {
  let min = 180,
    altitude = Infinity,
    turn = 0,
    seam = 0,
    cap = 0,
    body = 0,
    where = "",
    sides = "";
  const ns = m.faceIds.map((_, f) => {
    const [a, b, c] = tri(m.index, f).map((i) => xyz(p, i));
    return cross(sub(b, a), sub(c, a));
  });
  const edges = new Map<number, number>();
  for (const [f, owner] of m.faceOwners.entries()) {
    const part = owner === own,
      t = tri(m.index, f),
      id = m.faceIds[f];
    for (const [k, a] of t.entries()) {
      const b = t[(k + 1) % 3],
        c = t[(k + 2) % 3],
        j = edges.get(b * 65536 + a);
      edges.set(a * 65536 + b, f);
      if (part) {
        const u = sub(xyz(p, b), xyz(p, a)),
          v = sub(xyz(p, c), xyz(p, a)),
          ex = angle(u, v);
        if (ex < min) {
          min = ex;
          where = id;
        }
        altitude = Math.min(altitude, size(ns[f]) / size(u));
      }
      if (j !== undefined && (part || m.faceOwners[j] === own)) {
        const by = angle(ns[f], ns[j]),
          prev = m.faceIds[j];
        if (by > turn) {
          turn = by;
          sides = id + " | " + prev;
        }
        if (!part || m.faceOwners[j] !== own) seam = Math.max(seam, by);
        if ([id, prev].some((s) => s.includes("/stigma/")))
          cap = Math.max(cap, by);
        else body = Math.max(body, by);
      }
    }
  }
  const report = { min, altitude, turn, seam, cap, body, where, sides };
  assert.ok(
    min >= 9 &&
      altitude > 0.0012 &&
      turn <= 110 &&
      cap > 0 &&
      body > 0 &&
      seam > 0,
    "pistil quality " + JSON.stringify(report),
  );
  return report;
}
