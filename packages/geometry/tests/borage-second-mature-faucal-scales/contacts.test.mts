import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageSecondMatureAndroecium } from "../../src/borage/second-mature-androecium/index.mjs";
import { buildBorageSecondMatureFaucalScales } from "../../src/borage/second-mature-faucal-scales/index.mjs";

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
function separated(a: Tri, b: Tri, d: bigint) {
  // An exact bounds gap is already a valid coordinate-axis certificate.
  for (let i = 0; i < 3; i++) {
    if (
      BigInt(a.low[i] * grid) - BigInt(b.high[i] * grid) > d ||
      BigInt(b.low[i] * grid) - BigInt(a.high[i] * grid) > d
    )
      return true;
  }
  const edges = (p: Tri) =>
    p.corners.map((x, i) => sub(p.corners[(i + 1) % 3], x));
  const axes = [
    a.n,
    b.n,
    ...a.sides,
    ...b.sides,
    ...edges(a).flatMap((e) => edges(b).map((f) => cross(e, f))),
  ];
  for (const n of axes) {
    const p = a.corners.map((x) => dot(x, n)),
      q = b.corners.map((x) => dot(x, n));
    const min = (s: bigint[]) => s.reduce((a, b) => (a < b ? a : b)),
      max = (s: bigint[]) => s.reduce((a, b) => (a > b ? a : b));
    const k = [min(p) - max(q), min(q) - max(p)].find((x) => x > 0n);
    if (k !== undefined && k * k > d * d * dot(n, n)) return true;
  }
  return false;
}

type M = ReturnType<typeof buildBorageSecondMatureFaucalScales>;
const start = buildBorageSecondMatureAndroecium().faceIds.length - 20;
const hood = "borage-original/cluster/2/corolla/faucal-scale/";
function prep(m: M, p: Float64Array | Float32Array) {
  const vs: P[] = Array.from({ length: p.length / 3 }, (_, i) => [
    p[3 * i],
    p[3 * i + 1],
    p[3 * i + 2],
  ]);
  const q = vs.map(exact);
  return m.faceIds.map((_, f) =>
    tri(vs, q, Array.from(m.index.subarray(3 * f, 3 * f + 3))),
  );
}

test("dyadic segment clipping catches actual nonshared point, line and area contact", () => {
  const v: P[] = [
    [0, 0, 0],
    [2, 0, 0],
    [0, 2, 0],
    [0, -1, 0],
    [0.4, 0.4, -1],
    [0.4, 0.4, 1],
    [0, 0, 0],
    [1, 1, 0],
    [0, 0, 0.0007],
    [2, 0, 0.0007],
    [0, 2, 0.0007],
    [0, 0, 0.0009],
    [2, 0, 0.0009],
    [0, 2, 0.0009],
  ];
  const p = v.map(exact),
    t = (...ids: number[]) => tri(v, p, ids),
    a = t(0, 1, 2),
    d = BigInt(0.0008 * grid);
  assert.ok(!forbidden(a, t(0, 1, 3)));
  assert.ok(forbidden(a, t(6, 1, 3)));
  assert.ok(forbidden(a, t(0, 1, 7)));
  assert.ok(forbidden(a, t(3, 4, 5)));
  assert.ok(!separated(a, t(8, 9, 10), d));
  assert.ok(separated(a, t(11, 12, 13), d));
  assert.throws(() => t(0, 6, 1), /zero exact triangle area/);
});

test("composite faces have only admitted shared simplices and exact spacing to every separate reproductive organ", (t) => {
  const m = buildBorageSecondMatureFaucalScales(),
    spacing = 0.0008,
    d = BigInt(spacing * grid);
  const foreign = m.faceOwners.map(
    (o) =>
      o.startsWith("borage-original/cluster/2/gynoecium/") ||
      o.startsWith("borage-original/cluster/2/androecium/"),
  );
  const rims = m.secondFaucalScales.map((s) => new Set(s.rim));
  for (const p of [m.referencePosition, m.position]) {
    const fs = prep(m, p);
    const sorted = fs
      .map((a, i) => ({ a, i }))
      .sort((a, b) => a.a.low[0] - b.a.low[0] || a.i - b.i);
    let sweep = 0,
      exactPairs = 0,
      shared = 0,
      clearance = 0;
    for (let k = 0; k < sorted.length; k++) {
      const { a, i } = sorted[k];
      for (let l = k + 1; l < sorted.length; l++) {
        const { a: b, i: j } = sorted[l];
        if (b.low[0] - a.high[0] > 4 * spacing) break;
        if (i < start && j < start) continue;
        sweep++;
        const g = gap(a, b);
        if (g <= 0) {
          exactPairs++;
          assert.ok(!forbidden(a, b), m.faceIds[i] + " hits " + m.faceIds[j]);
          if (i < start || j < start) {
            const k = Number(
              m.faceOwners[i >= start ? i : j].slice(hood.length),
            );
            const inc = a.ids.filter((i) => b.ids.includes(i));
            assert.ok(
              inc.every((i) => rims[k].has(i)),
              "admitted contact outside literal rim",
            );
            if (inc.length === 2) shared++;
          }
        }
        if (
          g <= 4 * spacing &&
          (i >= start && j >= start
            ? m.faceOwners[i] !== m.faceOwners[j]
            : foreign[i < start ? i : j])
        ) {
          clearance++;
          assert.ok(
            separated(a, b, d),
            m.faceIds[i] + " crowds " + m.faceIds[j],
          );
        }
      }
    }
    assert.equal(shared, 30);
    assert.ok(exactPairs > 1000 && clearance > 0);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        allPairs: ((fs.length - start) * (fs.length + start - 1)) / 2,
        sweep,
        exactPairs,
        shared,
        clearance,
        spacing,
      }),
    );
  }
});

test("deliberate real F32 lip intrusion into a stamen or a foreign hood cannot pass by owner labels", () => {
  const m = buildBorageSecondMatureFaucalScales(),
    a = m.secondFaucalScales[0].top.at(-1)![3];
  function collide(b: number) {
    const q = m.position.slice();
    q.set(q.subarray(3 * b, 3 * b + 3), 3 * a);
    const fs = prep(m, q),
      subject = fs.slice(start).filter((t) => t.ids.includes(a)),
      targets = fs.filter((t) => t.ids.includes(b));
    assert.ok(
      targets.length &&
        subject.some((t) =>
          targets.some((u) => gap(t, u) <= 0 && forbidden(t, u)),
        ),
    );
  }
  collide(m.secondAndroecium.stamens[0].anther[2][7]);
  collide(m.secondFaucalScales[1].top.at(-1)![3]);
});
