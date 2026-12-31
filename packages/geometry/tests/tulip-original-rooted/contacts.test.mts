import assert from "node:assert/strict";
import { test } from "node:test";
import { buildActual, tri, xyz, type P, type V, type Trip } from "./audit.mjs";

type Z = [bigint, bigint, bigint];
type Ratio = { p: bigint; q: bigint };
const shift = 2 ** 160;
const lift = (a: V): Z => [
  BigInt(a[0] * shift),
  BigInt(a[1] * shift),
  BigInt(a[2] * shift),
];
const difference = (a: Z, b: Z): Z => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const inner = (a: Z, b: Z) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const axial = (a: Z, b: Z): Z => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const compare = (a: Ratio, b: Ratio) => a.p * b.q - b.p * a.q;
const zero = { p: 0n, q: 1n },
  one = { p: 1n, q: 1n };
function exactFace(points: P, corners: Trip) {
  const v = corners.map((i) => lift(xyz(points, i)));
  const a = axial(difference(v[1], v[0]), difference(v[2], v[0]));
  assert.ok(
    a.some((q) => q !== 0n),
    "degenerate exact triangle",
  );
  const side = v.map((p, k) => axial(a, difference(v[(k + 1) % 3], p)));
  const relative = (p: Z) => {
    const h = inner(a, difference(p, v[0]));
    return [h, -h, ...side.map((a, i) => inner(a, difference(p, v[i])))];
  };
  return { v, relative, corners };
}
type X = ReturnType<typeof exactFace>;
function occupied(a: bigint[], b: bigint[]) {
  let lo = zero,
    hi = one;
  for (const [i, x] of a.entries()) {
    const y = b[i];
    if (x < 0n && y < 0n) return null;
    if (x < 0n) {
      const t = { p: -x, q: y - x };
      if (compare(t, lo) > 0n) lo = t;
    }
    if (y < 0n) {
      const t = { p: x, q: x - y };
      if (compare(t, hi) < 0n) hi = t;
    }
  }
  return compare(lo, hi) > 0n ? null : { lo, hi };
}
function beyondIndexedBoundary(a: X, b: X) {
  const h = a.v.map(b.relative);
  return a.corners.some((u, i) => {
    const j = (i + 1) % 3,
      v = a.corners[j],
      left = b.corners.includes(u),
      right = b.corners.includes(v);
    if (left && right) return false;
    const touch = occupied(h[i], h[j]);
    return (
      touch !== null &&
      !(left && compare(touch.hi, zero) === 0n) &&
      !(right && compare(touch.lo, one) === 0n)
    );
  });
}
function illegal(a: X, b: X) {
  return (
    a.corners.every((i) => b.corners.includes(i)) ||
    beyondIndexedBoundary(a, b) ||
    beyondIndexedBoundary(b, a)
  );
}
function strictPierces(edgeA: Z, edgeB: Z, b: X) {
  const x = b.relative(edgeA),
    y = b.relative(edgeB);
  if (x[0] * y[0] >= 0n) return false;
  const s = x[0] < 0n ? -x[0] : x[0],
    t = y[0] < 0n ? -y[0] : y[0];
  return [2, 3, 4].every((i) => x[i] * t + y[i] * s > 0n);
}
test("the rational segment proof distinguishes exact indexed touching from overlap and piercing", () => {
  const v = Float64Array.from([
    0, 0, 0, 4, 0, 0, 0, 4, 0, 0, -1, 0, 0.75, 0.75, 0, 1, 1, -1, 1, 1, 1, 0, 0,
    0, -2, -1, 0,
  ]);
  const a = exactFace(v, [0, 1, 2]);
  assert.ok(!illegal(a, exactFace(v, [0, 3, 1])));
  assert.ok(!illegal(a, exactFace(v, [0, 8, 3])));
  for (const b of [
    [1, 0, 4],
    [7, 8, 3],
    [0, 5, 6],
    [2, 1, 0],
    [8, 5, 6],
  ] as Trip[])
    assert.ok(illegal(a, exactFace(v, b)), "unreported exact contact " + b);
});
test("complete exact F64 and F32 narrowed scans admit only lawful indexed seams", (t) => {
  const m = buildActual();
  for (const p of [m.referencePosition, m.position]) {
    const F = m.faceIds
      .map((_, f) => {
        const v = tri(m.index, f),
          q = v.map((i) => xyz(p, i));
        const lo = [0, 1, 2].map((d) => Math.min(...q.map((a) => a[d]))),
          hi = [0, 1, 2].map((d) => Math.max(...q.map((a) => a[d])));
        return { f, v, lo, hi };
      })
      .sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);
    const store = new Map<number, X>();
    function face(f: (typeof F)[number]) {
      let q = store.get(f.f);
      if (!q) {
        q = exactFace(p, f.v);
        store.set(f.f, q);
      }
      return q;
    }
    let survivors = 0,
      leaves = 0,
      rootPairs = 0,
      opposedCandidates = 0;
    for (const [i, a] of F.entries())
      for (let j = i + 1; j < F.length; j++) {
        const b = F[j];
        if (b.lo[0] > a.hi[0]) break;
        if ([1, 2].some((d) => b.lo[d] > a.hi[d] || a.lo[d] > b.hi[d]))
          continue;
        survivors++;
        assert.ok(
          !illegal(face(a), face(b)),
          m.faceIds[a.f] + " touches " + m.faceIds[b.f],
        );
        const u = m.faceOwners[a.f],
          v = m.faceOwners[b.f];
        if (u.includes("/leaf/") || v.includes("/leaf/")) {
          leaves++;
          if (u !== v && a.v.filter((i) => b.v.includes(i)).length === 2)
            rootPairs++;
          if (u.includes("/leaf/") && v.includes("/leaf/") && u !== v)
            opposedCandidates++;
        }
      }
    assert.equal(rootPairs, 62);
    assert.ok(leaves > 1000 && survivors > leaves);
    const n = F.length;
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        pairs: (n * (n - 1)) / 2,
        survivors,
        leaves,
        rootPairs,
        opposedCandidates,
      }),
    );
  }
});
test("a real leaf edge can be forced through its stem, and an unindexed twin of a real root is detected", () => {
  const m = buildActual(),
    lower = m.leaves[0];
  const stem = m.faceIds.findIndex(
    (id, f) =>
      m.faceOwners[f] === "tulip-original/stem" &&
      tri(m.index, f).every((i) => m.referencePosition[i * 3 + 1] > 2.7),
  );
  const blade = m.faceIds.findIndex((id) =>
    id.startsWith(lower.owner + "/f/blade/31/"),
  );
  assert.ok(stem >= 0 && blade >= 0);
  const a = tri(m.index, stem),
    b = tri(m.index, blade);
  for (const p of [m.referencePosition, m.position]) {
    const face = exactFace(p, a),
      q = p.slice();
    const target = [0, 1, 2].map(
      (d) => a.reduce((s, i) => s + p[3 * i + d], 0) / 3,
    );
    assert.ok(!illegal(face, exactFace(p, b)));
    q.set(
      target.map((x, d) => x + (x - p[3 * b[0] + d]) * 0.19),
      3 * b[1],
    );
    const attack = exactFace(q, b);
    assert.ok(strictPierces(attack.v[0], attack.v[1], face));
    assert.ok(illegal(face, attack), "moved actual leaf edge did not fail");
    const e = lower.root.edges[4];
    const s = tri(m.index, m.faceIds.indexOf(e.retainedFace));
    const c = tri(m.index, m.faceIds.indexOf(e.insertedFace));
    const collision = s.find((i) => c.includes(i))!;
    const v = new (p instanceof Float32Array ? Float32Array : Float64Array)(
      p.length + 3,
    );
    v.set(p);
    v.set(xyz(p, collision), p.length);
    const fake = c.map((i) => (i === collision ? p.length / 3 : i)) as Trip;
    assert.ok(!illegal(exactFace(p, s), exactFace(p, c)));
    assert.ok(
      illegal(exactFace(v, s), exactFace(v, fake)),
      "coincident off-index duplicate escaped",
    );
  }
});
