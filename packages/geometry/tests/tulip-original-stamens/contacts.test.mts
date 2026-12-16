import assert from "node:assert/strict";
import { test } from "node:test";
import {
  tri,
  xyz,
  type Trip,
  type V,
  type P,
} from "../tulip-original-rooted/audit.mjs";
import { build, stem, roof } from "./fixture.mjs";

type Z = [bigint, bigint, bigint];
const sub = (a: Z, b: Z): Z => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Z, b: Z): Z => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Z, b: Z) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// All delivered coordinates in both buffers lift losslessly onto this
// dyadic lattice. A new finer source would fail rather than round.
const lift = (v: V) => v.map((x) => BigInt(x * 2 ** 160)) as Z;
function triangle(p: P, v: Trip) {
  const q = v.map((i) => lift(xyz(p, i))),
    n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
  assert.ok(dot(n, n) > 0n);
  const w = q.map((a, j) => cross(n, sub(q[(j + 1) % 3], a)));
  const half = (x: Z) => {
    const height = dot(n, sub(x, q[0]));
    return [height, -height, ...w.map((s, i) => dot(s, sub(x, q[i])))];
  };
  return { v, q, half };
}
type Triangle = ReturnType<typeof triangle>;
type Fraction = [bigint, bigint];
const less = ([a, b]: Fraction, [c, d]: Fraction) => a * d < c * b;
const zero: Fraction = [0n, 1n],
  one: Fraction = [1n, 1n];
// Intersect a whole closed segment with all five closed halfspaces. In
// the plane the same inequalities also handle coplanar crossing/touch.
function overlap(a: bigint[], b: bigint[]) {
  let lo = zero,
    hi = one;
  for (const [j, x] of a.entries()) {
    const y = b[j];
    if (x < 0n && y < 0n) return null;
    if (x < 0n) {
      const t: Fraction = [-x, y - x];
      if (less(lo, t)) lo = t;
    }
    if (y < 0n) {
      const t: Fraction = [x, x - y];
      if (less(t, hi)) hi = t;
    }
  }
  return less(hi, lo) ? null : [lo, hi];
}
function violates(a: Triangle, b: Triangle) {
  const gates = a.q.map(b.half);
  for (const [k, i] of a.v.entries()) {
    const s = (k + 1) % 3,
      l = b.v.includes(i),
      r = b.v.includes(a.v[s]);
    if (l && r) continue;
    const interval = overlap(gates[k], gates[s]);
    if (!interval) continue;
    const [lo, hi] = interval;
    if (l && !less(zero, hi)) continue;
    if (r && !less(lo, one)) continue;
    return true;
  }
  return false;
}
const forbidden = (a: Triangle, b: Triangle) =>
  a.v.every((i) => b.v.includes(i)) || violates(a, b) || violates(b, a);
const strictPierce = (a: bigint[], b: bigint[]) => {
  const x = a[0],
    y = b[0];
  if (x * y >= 0n) return false;
  const m = x < 0n ? -x : x,
    n = y < 0n ? -y : y;
  return [2, 3, 4].every((k) => a[k] * n + b[k] * m > 0n);
};
test("full composed F64 and F32 shell exact classifications, no old or new pair omitted", (t) => {
  const m = build();
  assert.equal(m.stamens.length, 6, "R3 lacks raised stamens");
  for (const p of [m.referencePosition, m.position]) {
    const fs = m.faceOwners
      .map((owner, f) => {
        const v = tri(m.index, f),
          q = v.map((i) => xyz(p, i));
        const lo = [0, 1, 2].map((j) => Math.min(...q.map((a) => a[j]))),
          hi = [0, 1, 2].map((j) => Math.max(...q.map((a) => a[j])));
        return {
          owner,
          f,
          is: owner.startsWith(stem),
          lo,
          hi,
          tri: triangle(p, v),
        };
      })
      .sort((a, b) => a.lo[1] - b.lo[1] || a.f - b.f);
    let narrowed = 0,
      old = 0,
      own = 0,
      peer = 0,
      mixed = 0,
      root = 0,
      pistil = 0,
      wing = 0;
    for (const [i, a] of fs.entries())
      for (let j = i + 1; j < fs.length; j++) {
        const b = fs[j];
        if (b.lo[1] > a.hi[1]) break;
        if (
          b.lo[0] > a.hi[0] ||
          a.lo[0] > b.hi[0] ||
          b.lo[2] > a.hi[2] ||
          a.lo[2] > b.hi[2]
        )
          continue;
        narrowed++;
        assert.ok(
          !forbidden(a.tri, b.tri),
          m.faceIds[a.f] + " x " + m.faceIds[b.f],
        );
        if (!a.is && !b.is) old++;
        else if (a.is && b.is) {
          if (a.owner === b.owner) own++;
          else peer++;
        } else {
          mixed++;
          const o = a.is ? b.owner : a.owner;
          if (o === "tulip-original/pistil") pistil++;
          if (o.includes("/tepal/")) wing++;
          if (a.tri.v.filter((v) => b.tri.v.includes(v)).length === 2) root++;
        }
      }
    assert.ok(old > 150000 && own > 1000 && mixed >= 36);
    assert.equal(root, 36);
    assert.equal(old + own + peer + mixed, narrowed);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        theoretical: (fs.length * (fs.length - 1)) / 2,
        narrowed,
        old,
        own,
        peer,
        mixed,
        root,
        pistil,
        wing,
        forbidden: 0,
      }),
    );
  }
});
test("strict actual roof, R3 tissue, own and adjacent anther and both whorl pierces, split roots and tangency", () => {
  const m = build();
  assert.equal(m.stamens.length, 6);
  for (const p of [m.referencePosition, m.position])
    for (const s of [0, 1, 2, 3, 4, 5]) {
      const a = m.stamens[s],
        f = roof[s][0],
        w = tri(m.index, f),
        q = tri(m.index, m.faceIds.indexOf(a.edges[0].insertedFace));
      assert.ok(!forbidden(triangle(p, w), triangle(p, q)));
      const expanded = new (
        p instanceof Float32Array ? Float32Array : Float64Array
      )(p.length + 9);
      expanded.set(p);
      const v = p.length / 3;
      for (const [j, k] of q.entries())
        expanded.set(xyz(p, k), p.length + 3 * j);
      assert.ok(
        forbidden(
          triangle(p, w),
          triangle(
            expanded,
            q.map((i, j) => (i === a.rim[0] ? v + j : i)) as Trip,
          ),
        ),
      );
      assert.ok(
        forbidden(triangle(p, q), triangle(expanded, [v, v + 1, v + 2])),
        "coplanar ghost",
      );
      const y = m.faceIds.findIndex(
        (id) => id.startsWith(stem + s + "/f/filament/") && id.includes("/10/"),
      );
      const source = tri(m.index, y);
      assert.ok(y >= 0);
      const names = [
        f,
        m.faceIds.findIndex((id) =>
          id.startsWith("tulip-original/pistil/f/ovary/11/"),
        ),
        m.faceIds.findLastIndex((id) =>
          id.startsWith(stem + s + "/f/anther/cap/"),
        ),
        m.faceIds.findLastIndex((id) =>
          id.startsWith(stem + ((s + 1) % 6) + "/f/anther/cap/"),
        ),
        m.faceIds.findIndex((id) =>
          id.startsWith(
            "tulip-original/tepal/inner/" + (s % 3) + "/f/skin/front/13/",
          ),
        ),
        m.faceIds.findIndex((id) =>
          id.startsWith(
            "tulip-original/tepal/outer/" + (s % 3) + "/f/skin/front/13/",
          ),
        ),
      ];
      for (const t of names) {
        assert.ok(t >= 0);
        const target = tri(m.index, t),
          ref = triangle(p, target);
        assert.ok(!forbidden(triangle(p, source), ref));
        const c = [0, 1, 2].map(
          (k) => target.reduce((n, i) => n + p[3 * i + k], 0) / 3,
        );
        const miss = p.slice();
        miss.set(
          c.map((x, k) => x + 0.21 * (x - p[3 * source[0] + k])),
          3 * source[1],
        );
        const f = triangle(miss, source);
        assert.ok(
          strictPierce(ref.half(f.q[0]), ref.half(f.q[1])),
          "mutant does not strictly pierce " + m.faceIds[t],
        );
        assert.ok(forbidden(ref, f));
        const kiss = p.slice();
        kiss.set(xyz(p, target[0]), 3 * source[1]);
        assert.ok(
          forbidden(ref, triangle(kiss, source)),
          "off-index tangent allowed",
        );
      }
    }
});
