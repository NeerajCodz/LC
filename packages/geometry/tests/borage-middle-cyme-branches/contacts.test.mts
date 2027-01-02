import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageSecondMatureFaucalScales } from "../../src/borage/second-mature-faucal-scales/index.mjs";
import { buildBorageMiddleCymeBranches } from "../../src/borage/middle-cyme-branches/index.mjs";

// Actual dyadic coordinates in both encodings. The x-interval sweep
// excludes no possible common simplex or face intersection.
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

type M = ReturnType<typeof buildBorageMiddleCymeBranches>;
const start = buildBorageSecondMatureFaucalScales().faceIds.length - 24;
function prep(m: M, p: Float32Array | Float64Array) {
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
test("exact dyadic clipping distinguishes an allowed edge, a duplicate point and a proper crossing", () => {
  const p: P[] = [
    [0, 0, 0],
    [4, 0, 0],
    [0, 4, 0],
    [0, -1, 0],
    [2, -1, 1],
    [2, 1, 0],
    [1, 1, -1],
    [1, 1, 1],
    [0, 0, 0],
  ];
  const q = p.map(exact),
    a = tri(p, q, [0, 1, 2]),
    check = (...ids: number[]) => forbidden(a, tri(p, q, ids));
  assert.ok(!check(0, 1, 3));
  assert.ok(check(0, 1, 5));
  assert.ok(check(4, 6, 7));
  assert.ok(check(8, 1, 3));
  assert.throws(() => check(0, 8, 2), /zero exact triangle area/);
});
test("both entire dyadic composites touch only at common indexed simplices, including old shell and both branches", (t) => {
  const m = buildBorageMiddleCymeBranches(),
    oldRim = new Set(m.middleCyme.proximalRim);
  for (const p of [m.referencePosition, m.position]) {
    const faces = prep(m, p);
    const sorted = faces
      .map((t, i) => ({ t, i }))
      .sort((a, b) => a.t.low[0] - b.t.low[0] || a.i - b.i);
    let xCandidates = 0,
      exactPairs = 0,
      sharedOld = 0;
    for (let i = 0; i < sorted.length; i++) {
      const { t: a, i: f } = sorted[i];
      for (let j = i + 1; j < sorted.length; j++) {
        const { t: b, i: g } = sorted[j];
        if (b.low[0] > a.high[0]) break;
        if (f < start && g < start) continue;
        xCandidates++;
        if (gap(a, b) > 0) continue;
        exactPairs++;
        assert.ok(!forbidden(a, b), m.faceIds[f] + " hits " + m.faceIds[g]);
        if (f < start || g < start) {
          const shared = a.ids.filter((k) => b.ids.includes(k));
          assert.ok(
            shared.every((v) => oldRim.has(v)),
            "unauthorized original shared sample",
          );
          if (shared.length === 2) sharedOld++;
        }
      }
    }
    assert.equal(sharedOld, 24);
    assert.ok(exactPairs > 1000);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        allPairs: ((faces.length - start) * (faces.length + start - 1)) / 2,
        xCandidates,
        exactPairs,
        sharedOld,
      }),
    );
  }
});
test("actual emitted non-seam contact with the old axis or the opposite branch is rejected", () => {
  const m = buildBorageMiddleCymeBranches();
  function collide(i: number, j: number) {
    const raw = m.position.slice();
    raw.set(raw.subarray(3 * j, 3 * j + 3), 3 * i);
    const f = prep(m, raw),
      a = f.slice(start).filter((t) => t.ids.includes(i)),
      b = f.filter((t) => t.ids.includes(j));
    assert.ok(
      a.length &&
        b.length &&
        a.some((t) => b.some((s) => gap(s, t) <= 0 && forbidden(s, t))),
    );
  }
  collide(m.middleCyme.firstAxisRing[6], 7708);
  collide(m.ports.third.rim[3], m.ports.fourth.rim[7]);
});
