import assert from "node:assert/strict";
import {
  tri,
  xyz,
  type P,
  type Raw,
  type Trip,
  type V,
} from "../../../../../packages/geometry/tests/tulip-original-rooted/audit.mjs";

type Z = [bigint, bigint, bigint];
type Fraction = [bigint, bigint];
const sub = (a: Z, b: Z): Z => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Z, b: Z): Z => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Z, b: Z) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lift = (v: V) => v.map((x) => BigInt(x * 2 ** 160)) as Z;
const less = ([a, b]: Fraction, [c, d]: Fraction) => a * d < c * b;
const zero: Fraction = [0n, 1n];
const one: Fraction = [1n, 1n];

function triangle(v: Trip, points: Z[]) {
  const q = v.map((i) => points[i]);
  const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
  assert.ok(dot(n, n) > 0n, "degenerate exact contact triangle");
  const w = q.map((a, j) => cross(n, sub(q[(j + 1) % 3], a)));
  const height = (x: Z) => dot(n, sub(x, q[0]));
  return { v, q, height, sides: (x: Z) => w.map((s, i) => dot(s, sub(x, q[i]))) };
}
type Triangle = ReturnType<typeof triangle>;

// Same closed dyadic halfspaces and shared-index exemptions as the pinned
// tulip-original-stamens/contacts.test.mts, whose predicate is not exported.
function interval(a: bigint[], b: bigint[]) {
  let lo = zero;
  let hi = one;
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
  const shared = a.v.map((i) => b.v.includes(i));
  const h = a.q.map(b.height);
  if (h.every((x) => x > 0n) || h.every((x) => x < 0n)) return false;
  const gates = a.q.map((p, k) => [h[k], -h[k], ...b.sides(p)]);
  for (const [k, l] of shared.entries()) {
    const s = (k + 1) % 3;
    const r = shared[s];
    if (l && r) continue;
    const overlap = interval(gates[k], gates[s]);
    if (!overlap) continue;
    const [lo, hi] = overlap;
    if (l && !less(zero, hi)) continue;
    if (r && !less(lo, one)) continue;
    return true;
  }
  return false;
}

function forbidden(a: Triangle, b: Triangle) {
  const other = a.v.filter((i) => !b.v.includes(i));
  if (other.length === 0) return true;
  // Distinct planes through the same indexed edge meet only on that line.
  if (other.length === 1 && b.height(a.q[a.v.indexOf(other[0])]) !== 0n)
    return false;
  return violates(a, b) || violates(b, a);
}

export function verifyContactRefusals() {
  const points = ([
    [0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 1], [0, -2, 0],
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [0.5, 0.5, -1], [0.5, 0.5, 1],
    [2, 2, 1], [-1, 0, 1], [0, -1, 1],
  ] satisfies V[]).map(lift);
  const base = triangle([0, 1, 2], points);
  const hit = (v: Trip) => forbidden(base, triangle(v, points));
  assert.ok(!hit([1, 0, 3]), "legitimate noncoplanar indexed edge");
  assert.ok(!hit([1, 0, 4]), "legitimate coplanar indexed edge");
  assert.ok(hit([1, 0, 7]), "overlap beyond shared indexed edge");
  assert.ok(hit([5, 6, 7]), "coplanar off-index overlap");
  assert.ok(hit([5, 11, 12]), "off-index tangency");
  assert.ok(hit([8, 9, 10]), "strict pierce");
}

export function exactContacts(m: Raw, p: P, verified?: P) {
  const unchanged = (i: number) =>
    verified !== undefined && p[3 * i] === verified[3 * i] &&
    p[3 * i + 1] === verified[3 * i + 1] && p[3 * i + 2] === verified[3 * i + 2];
  const points = m.vertexIds.map((_, i) => xyz(p, i));
  const lifted = points.map(lift);
  const fs = m.faceOwners.map((owner, f) => {
    const v = tri(m.index, f);
    const [a, b, c] = v.map((i) => points[i]);
    return {
      f, v, owner,
      settled: v.every(unchanged),
      stamen: owner.startsWith("tulip-original/stamen/"),
      lo: a.map((x, k) => Math.min(x, b[k], c[k])),
      hi: a.map((x, k) => Math.max(x, b[k], c[k])),
      exact: undefined as Triangle | undefined,
    };
  }).sort((a, b) => a.lo[1] - b.lo[1] || a.f - b.f);
  let tested = 0;
  let reused = 0;
  let old = 0;
  let own = 0;
  let peer = 0;
  let mixed = 0;
  let roots = 0;
  for (const [i, a] of fs.entries()) {
    for (let j = i + 1; j < fs.length; j++) {
      const b = fs[j];
      if (b.lo[1] > a.hi[1]) break;
      if (b.lo[0] > a.hi[0] || a.lo[0] > b.hi[0] ||
          b.lo[2] > a.hi[2] || a.lo[2] > b.hi[2]) continue;
      // The exact same indexed triangles already passed together if neither changed.
      if (a.settled && b.settled) reused++;
      else {
        tested++;
        a.exact ??= triangle(a.v, lifted);
        b.exact ??= triangle(b.v, lifted);
        if (forbidden(a.exact, b.exact))
          throw new Error(`forbidden contact: ${m.faceIds[a.f]} x ${m.faceIds[b.f]}`);
      }
      if (!a.stamen && !b.stamen) old++;
      else if (a.stamen && b.stamen) {
        if (a.owner === b.owner) own++;
        else peer++;
      } else {
        mixed++;
        if (a.v.filter((v) => b.v.includes(v)).length === 2) roots++;
      }
    }
  }
  assert.ok(old > 150_000 && own > 1000 && mixed >= 36, "incomplete contact coverage");
  assert.equal(roots, 36, "lost indexed stamen root mates");
  assert.equal(tested + reused, old + own + peer + mixed);
  return {
    narrowed: tested + reused, tested, reused, old, own, peer, mixed, roots, forbidden: 0,
  };
}
