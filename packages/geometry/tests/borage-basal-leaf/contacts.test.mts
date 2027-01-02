import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageSecondPedicel } from "../../src/borage/second-pedicel/index.mjs";
import { buildBorageBasalLeaf } from "../../src/borage/basal-leaf/index.mjs";

// Exact clipping of the actual dyadic triangles; inherited unchanged
// prior geometry retains its own contact audit. A common indexed
// simplex alone is legal, not a duplicated cap or coincident sheet.
type I = [bigint, bigint, bigint];
type P = [number, number, number];
const grid = 2 ** 128;
const exact = (p: P): I => [
  BigInt(p[0] * grid),
  BigInt(p[1] * grid),
  BigInt(p[2] * grid),
];
const add = (a: I, b: I): I => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: I, b: I): I => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: I, k: bigint): I => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: I, b: I) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: I, b: I): I => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
type Param = [bigint, bigint];
const less = ([a, b]: Param, [c, d]: Param) => a * d < c * b;

// The 3D triangle is the intersection of 5 closed halfspaces: one plane
// encoded twice and three edge planes. Intersect a segment with all five
// using dyadic integer signs and exact rational endpoints.
function tri(positions: P[], points: I[], ids: number[]) {
  const [a, b, c] = ids.map((i) => points[i]);
  const n = cross(sub(b, a), sub(c, a));
  assert.ok(dot(n, n) > 0n, "zero exact triangle area");
  const low = [0, 1, 2].map((j) =>
    Math.min(...ids.map((i) => positions[i][j])),
  );
  const high = [0, 1, 2].map((j) =>
    Math.max(...ids.map((i) => positions[i][j])),
  );
  const corners = [a, b, c],
    sides = corners.map((q, i) => cross(n, sub(corners[(i + 1) % 3], q)));
  const signs = (q: I) => {
    const t = dot(n, sub(q, a));
    return [t, -t, ...sides.map((s, i) => dot(s, sub(q, corners[i])))];
  };
  return { ids, corners, low, high, signs, n, sides };
}
type Tri = ReturnType<typeof tri>;

function clip(t: Tri, a: I, b: I): [Param, Param] | null {
  const p = t.signs(a),
    q = t.signs(b);
  let lo: Param = [0n, 1n],
    hi: Param = [1n, 1n];
  for (let i = 0; i < p.length; i++) {
    if (p[i] < 0n && q[i] < 0n) return null;
    if (p[i] < 0n) {
      const z: Param = [-p[i], q[i] - p[i]];
      if (less(lo, z)) lo = z;
    } else if (q[i] < 0n) {
      const z: Param = [p[i], p[i] - q[i]];
      if (less(z, hi)) hi = z;
    }
    if (less(hi, lo)) return null;
  }
  return [lo, hi];
}

function outsideShared(a: I, b: I, [t, d]: Param, common: I[]) {
  if (!common.length) return true;
  const p = add(mul(a, d - t), mul(b, t));
  const u = sub(p, mul(common[0], d));
  if (common.length === 1) return u.some((x) => x !== 0n);
  const v = mul(sub(common[1], common[0]), d);
  if (cross(u, v).some((x) => x !== 0n)) return true;
  const s = dot(u, v);
  return s < 0n || s > dot(v, v);
}

function forbidden(a: Tri, b: Tri) {
  const common = a.corners.filter((_, i) => b.ids.includes(a.ids[i]));
  if (common.length === 3) return true;
  const reaches = (p: Tri, q: Tri) =>
    p.corners.some((u, i) => {
      const v = p.corners[(i + 1) % 3],
        hit = clip(q, u, v);
      return hit?.some((t) => outsideShared(u, v, t, common)) ?? false;
    });
  // Every nonempty triangle intersection extremum lies on at least one
  // boundary edge of the input triangles. The admitted shared simplex is
  // convex, so testing clipped endpoints covers the full intersection.
  return reaches(a, b) || reaches(b, a);
}

function gap(a: Tri, b: Tri) {
  return Math.max(
    a.low[0] - b.high[0],
    b.low[0] - a.high[0],
    a.low[1] - b.high[1],
    b.low[1] - a.high[1],
    a.low[2] - b.high[2],
    b.low[2] - a.high[2],
  );
}

type M = ReturnType<typeof buildBorageBasalLeaf>;
const start = buildBorageSecondPedicel().faceIds.length - 24;
function prep(m: M, p: Float64Array | Float32Array) {
  const v: P[] = Array.from({ length: p.length / 3 }, (_, i) => [
    p[3 * i],
    p[3 * i + 1],
    p[3 * i + 2],
  ]);
  const q = v.map(exact);
  return m.faceIds.map((_, i) =>
    tri(v, q, Array.from(m.index.subarray(3 * i, 3 * i + 3))),
  );
}

test("exact predicate permits the indexed rim but not a copied layer or interpenetration", () => {
  const v: P[] = [
    [0, 0, 0],
    [2, 0, 0],
    [0, 2, 0],
    [0, -2, 0],
    [1, 1, 0],
    [0.3, 0.4, -1],
    [0.3, 0.4, 1],
    [0, 0, 0],
    [2, 0, 0],
    [0, 2, 0],
  ];
  const q = v.map(exact),
    t = (...ids: number[]) => tri(v, q, ids),
    a = t(0, 1, 2);
  assert.ok(!forbidden(a, t(0, 1, 3)));
  assert.ok(forbidden(a, t(7, 8, 9)));
  assert.ok(forbidden(a, t(0, 1, 4)));
  assert.ok(forbidden(a, t(3, 5, 6)));
  assert.throws(() => t(0, 7, 6), /zero exact triangle area/);
});
test("check every new-vs-composite candidate in both encodings, including the original base rim", (t) => {
  const m = buildBorageBasalLeaf(),
    allowed = new Set(m.basalLeaf.cymeRim);
  for (const p of [m.referencePosition, m.position]) {
    const fs = prep(m, p);
    let pairs = 0,
      candidates = 0,
      exactSharedEdges = 0;
    for (let i = start; i < fs.length; i++) {
      const a = fs[i];
      for (let j = 0; j < i; j++) {
        const b = fs[j];
        pairs++;
        if (gap(a, b) > 0) continue;
        candidates++;
        assert.ok(!forbidden(a, b), m.faceIds[i] + " meets " + m.faceIds[j]);
        if (j < start) {
          const shared = a.ids.filter((x) => b.ids.includes(x));
          assert.ok(shared.every((v) => allowed.has(v)));
          if (shared.length === 2) exactSharedEdges++;
        }
      }
    }
    assert.equal(exactSharedEdges, 24);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        pairs,
        candidates,
        exactSharedEdges,
      }),
    );
  }
});
test("extension folded into the retained shaft fails on actual emitted F32 contact", () => {
  const m = buildBorageBasalLeaf(),
    p = m.position.slice();
  const newPoint = m.basalLeaf.firstShootRing[8],
    retainedPoint = 34;
  assert.ok(!m.basalLeaf.cymeRim.includes(retainedPoint));
  p.set(p.subarray(3 * retainedPoint, 3 * retainedPoint + 3), 3 * newPoint);
  const fs = prep(m, p),
    newFaces = fs.slice(start).filter((f) => f.ids.includes(newPoint)),
    oldFaces = fs.slice(0, start).filter((f) => f.ids.includes(retainedPoint));
  assert.ok(
    oldFaces.length &&
      newFaces.some((a) =>
        oldFaces.some((b) => gap(a, b) <= 0 && forbidden(a, b)),
      ),
  );
});
