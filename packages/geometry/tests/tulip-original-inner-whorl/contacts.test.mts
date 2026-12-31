import assert from "node:assert/strict";
import { test } from "node:test";
import {
  tri,
  xyz,
  type Trip,
  type V,
  type P,
} from "../tulip-original-rooted/audit.mjs";
import { build, inner, outer, roofOrdinals } from "./fixture.mjs";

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
test("all R2 whole-shell inclusive survivors receive exact dyadic intersection classification", (t) => {
  const m = build();
  assert.equal(m.innerTepals.length, 3, "missing actual geometry");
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
          new: owner.startsWith(inner),
          oldOuter: owner.startsWith(outer),
          lo,
          hi,
          tri: triangle(p, v),
        };
      })
      .sort((a, b) => a.lo[1] - b.lo[1] || a.f - b.f);
    let narrowed = 0,
      old = 0,
      same = 0,
      peer = 0,
      outerInner = 0,
      carrier = 0,
      seams = 0,
      priorOuterSeams = 0,
      leafSeams = 0;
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
        const common = a.tri.v.filter((v) => b.tri.v.includes(v)).length;
        if (!a.new && !b.new) {
          old++;
          if (common === 2 && a.oldOuter !== b.oldOuter) priorOuterSeams++;
          if (
            common === 2 &&
            a.owner !== b.owner &&
            (a.owner.includes("/leaf/") || b.owner.includes("/leaf/"))
          )
            leafSeams++;
        } else if (a.new && b.new) {
          if (a.owner === b.owner) same++;
          else peer++;
        } else if (a.oldOuter || b.oldOuter) outerInner++;
        else {
          carrier++;
          if (common === 2) seams++;
        }
      }
    assert.ok(old > 100000 && same > 1000 && carrier >= 24);
    assert.equal(seams, 24);
    assert.equal(priorOuterSeams, 24);
    assert.equal(leafSeams, 62);
    assert.equal(old + same + peer + outerInner + carrier, narrowed);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        theoretical: (fs.length * (fs.length - 1)) / 2,
        narrowed,
        old,
        same,
        peer,
        outerInner,
        carrier,
        seams,
        priorOuterSeams,
        leafSeams,
        forbidden: 0,
      }),
    );
  }
});
test("actual apical roofs, outer blades, inner peers and future sites reject pierced edges and off-index ghosts", () => {
  const m = build();
  assert.equal(m.innerTepals.length, 3, "missing actual geometry");
  for (const p of [m.referencePosition, m.position])
    for (const s of [0, 1, 2]) {
      const member = m.innerTepals[s],
        roof = tri(m.index, roofOrdinals[s][0]),
        matching = tri(
          m.index,
          m.faceIds.indexOf(member.edges[0].insertedFace),
        );
      const original = triangle(p, roof),
        graft = triangle(p, matching);
      assert.ok(!forbidden(original, graft));
      const bytes = new (
        p instanceof Float32Array ? Float32Array : Float64Array
      )(p.length + 9);
      bytes.set(p);
      const v = p.length / 3;
      for (const [i, k] of matching.entries())
        bytes.set(xyz(p, k), p.length + 3 * i);
      assert.ok(
        forbidden(
          original,
          triangle(
            bytes,
            matching.map((a, i) => (a === member.rim[0] ? v + i : a)) as Trip,
          ),
        ),
        "split indexed seam not rejected",
      );
      assert.ok(
        forbidden(graft, triangle(bytes, [v, v + 1, v + 2])),
        "coplanar unindexed full-facet ghost",
      );
      const blade = (owner: string) =>
        m.faceOwners.findIndex(
          (o, f) =>
            o === owner && tri(m.index, f).every((i) => p[3 * i + 1] > 6.39),
        );
      const targetFuture = m.head.ports.filter((x) => x.role === "stamen")[
        s * 2
      ];
      assert.ok(targetFuture);
      const slots = [
        roofOrdinals[s][0],
        blade(outer + s),
        blade(inner + ((s + 1) % 3)),
        m.faceIds.indexOf(targetFuture.faces[0]),
      ];
      const source = tri(m.index, blade(inner + s));
      for (const target of slots) {
        assert.ok(target >= 0);
        const dest = tri(m.index, target),
          accept = triangle(p, dest);
        assert.ok(!forbidden(triangle(p, source), accept));
        const c = [0, 1, 2].map(
          (k) => dest.reduce((z, i) => z + p[3 * i + k], 0) / 3,
        );
        const altered = p.slice();
        altered.set(
          c.map((x, k) => x + 0.21 * (x - p[3 * source[0] + k])),
          3 * source[1],
        );
        const bad = triangle(altered, source);
        assert.ok(
          strictPierce(accept.half(bad.q[0]), accept.half(bad.q[1])),
          "control did not really pierce " + m.faceIds[target],
        );
        assert.ok(forbidden(bad, accept), "actual piercing not rejected");
      }
    }
});
