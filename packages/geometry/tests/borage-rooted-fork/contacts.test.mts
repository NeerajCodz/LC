import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBorageRootedFork } from "../../src/borage/rooted-fork/index.mjs";

// Exact dyadic predicates for the bounded authored coordinates. Reject any
// number that cannot be represented at this common binary scale.
type P = [bigint, bigint, bigint];
function encoded(x: number) {
  const k = BigInt(x * 2 ** 128);
  assert.equal(Number(k) / 2 ** 128 === x, true);
  return k;
}
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P, b: P): P => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function triangle(points: P[], ids: number[]) {
  const [a, b, c] = ids.map((i) => points[i]);
  const normal = cross(sub(b, a), sub(c, a));
  assert.ok(
    normal.some((x) => x !== 0n),
    "degenerate triangle",
  );
  const side = (u: P, v: P, p: P) => dot(normal, cross(sub(v, u), sub(p, u)));
  const distance = (p: P) => dot(normal, sub(p, a));
  const edges = [
    [a, b],
    [b, c],
    [c, a],
  ];
  const inside = (p: P) => edges.every(([u, v]) => side(u, v, p) >= 0n);
  function crosses(p: P, q: P) {
    const x = distance(p),
      y = distance(q);
    if (x * y > 0n) return false;
    if (x === 0n && y === 0n) {
      if (inside(p) || inside(q)) return true;
      return edges.some(([u, v]) => {
        if (
          side(p, q, u) * side(p, q, v) > 0n ||
          side(u, v, p) * side(u, v, q) > 0n
        )
          return false;
        return p.every(
          (_, i) =>
            !(p[i] < u[i] && p[i] < v[i] && q[i] < u[i] && q[i] < v[i]) &&
            !(p[i] > u[i] && p[i] > v[i] && q[i] > u[i] && q[i] > v[i]),
        );
      });
    }
    // The plane hit has barycentric half-space values
    // (x * side(q) - y * side(p)) / (x - y); compare without division.
    return edges.every(
      ([u, v]) => (x * side(u, v, q) - y * side(u, v, p)) * (x - y) >= 0n,
    );
  }
  return { ids, distance, side, crosses };
}
type Triangle = ReturnType<typeof triangle>;
function forbidden(points: P[], a: Triangle, b: Triangle) {
  const shared = a.ids.filter((k) => b.ids.includes(k));
  const rest = (t: Triangle) =>
    t.ids.filter((k) => !shared.includes(k)).map((i) => points[i]);
  if (shared.length === 3) return true;
  if (shared.length === 2) {
    // A noncoplanar edge pair can only intersect on its shared edge.
    const [u, v] = shared.map((i) => points[i]),
      [p] = rest(a),
      [q] = rest(b);
    return a.distance(q) === 0n && a.side(u, v, p) * a.side(u, v, q) > 0n;
  }
  if (shared.length === 1) {
    // Any overlap beyond the shared vertex must reach an opposite edge.
    const [p, q] = rest(a),
      [r, s] = rest(b);
    return a.crosses(r, s) || b.crosses(p, q);
  }
  const touches = (c: Triangle, d: Triangle) =>
    c.ids.some((k, i) => d.crosses(points[k], points[c.ids[(i + 1) % 3]]));
  return touches(a, b) || touches(b, a);
}

test("legal shared simplices only; reject coplanar overlap, touches, piercings and repeated faces", () => {
  const pts: P[] = [
    [0n, 0n, 0n],
    [4n, 0n, 0n],
    [0n, 4n, 0n],
    [1n, 1n, 0n],
    [1n, 1n, -1n],
    [1n, 1n, 1n],
    [0n, -2n, 0n],
    [2n, 0n, 0n],
    [6n, 0n, 0n],
    [8n, 0n, 0n],
    [6n, -1n, 0n],
    [-1n, 0n, 0n],
  ];
  const base = triangle(pts, [0, 1, 2]);
  const hit = (...ids: number[]) => forbidden(pts, base, triangle(pts, ids));
  assert.ok(!hit(0, 1, 6));
  assert.ok(!hit(0, 1, 5));
  assert.ok(!hit(0, 6, 11));
  assert.ok(!hit(8, 9, 10));
  assert.ok(hit(0, 1, 3));
  assert.ok(hit(0, 4, 5));
  assert.ok(hit(6, 7, 10));
  assert.ok(hit(4, 5, 10));
  assert.ok(hit(1, 0, 2));
  assert.throws(() => hit(0, 1, 7), /degenerate/);
});

test("exact contact audit of every overlapping AABB, including incident faces", (t) => {
  const m = buildBorageRootedFork();
  for (const p of [m.referencePosition, m.position]) {
    const points: P[] = Array.from({ length: p.length / 3 }, (_, i) => [
      encoded(p[3 * i]),
      encoded(p[3 * i + 1]),
      encoded(p[3 * i + 2]),
    ]);
    const faces = Array.from({ length: m.index.length / 3 }, (_, i) => {
      const ids = Array.from(m.index.subarray(i * 3, i * 3 + 3));
      const bounds = [0, 1, 2].map((k) => ids.map((j) => p[3 * j + k]));
      return {
        tri: triangle(points, ids),
        lo: bounds.map((b) => Math.min(...b)),
        hi: bounds.map((b) => Math.max(...b)),
      };
    });
    let candidates = 0;
    for (const [i, a] of faces.entries())
      for (let j = i + 1; j < faces.length; j++) {
        const b = faces[j];
        if (a.lo.some((x, k) => x > b.hi[k] || a.hi[k] < b.lo[k])) continue;
        candidates++;
        assert.ok(
          !forbidden(points, a.tri, b.tri),
          m.faceIds[i] + " meets " + m.faceIds[j],
        );
      }
    t.diagnostic(
      p.constructor.name +
        ": " +
        candidates +
        " exact pairs of " +
        (faces.length * (faces.length - 1)) / 2,
    );
  }
});
