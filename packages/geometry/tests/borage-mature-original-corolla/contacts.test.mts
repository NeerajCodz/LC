import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageMatureGynoecium } from "../../src/borage/mature-gynoecium/index.mjs";
import { buildBorageMatureOriginalCorolla } from "../../src/borage/mature-original-corolla/index.mjs";

// Exact rational clipping, scoped here to the new interfaces and both
// emitted precision domains. The fixture uses a common dyadic grid.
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
function clearance(a: Tri, b: Tri, d: bigint) {
  const ea = a.corners.map((x, i) => sub(a.corners[(i + 1) % 3], x));
  const eb = b.corners.map((x, i) => sub(b.corners[(i + 1) % 3], x));
  const axes = [
    a.n,
    b.n,
    ...a.sides,
    ...b.sides,
    ...ea.flatMap((e) => eb.map((f) => cross(e, f))),
  ];
  for (const n of axes) {
    const p = a.corners.map((x) => dot(x, n)),
      q = b.corners.map((x) => dot(x, n));
    const min = (s: bigint[]) => s.reduce((a, b) => (a < b ? a : b));
    const max = (s: bigint[]) => s.reduce((a, b) => (a > b ? a : b));
    const distance = [min(p) - max(q), min(q) - max(p)].find((x) => x > 0n);
    if (distance !== undefined && distance * distance > d * d * dot(n, n))
      return true;
  }
  return false;
}

type M = ReturnType<typeof buildBorageMatureOriginalCorolla>;
const faceStart = buildBorageMatureGynoecium().faceIds.length - 96;
function prepared(m: M, p: Float32Array | Float64Array) {
  const v: P[] = Array.from({ length: p.length / 3 }, (_, i) => [
    p[3 * i],
    p[3 * i + 1],
    p[3 * i + 2],
  ]);
  const exactV = v.map(exact);
  return m.faceIds.map((id, i) => ({
    role: id.split("/f/")[1].split("/")[0],
    tri: tri(v, exactV, Array.from(m.index.subarray(3 * i, 3 * i + 3))),
  }));
}

test("exact witnesses admit only an actual shared simplex and a positive layer clearance", () => {
  const v: P[] = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [1, 1, 0],
    [0.25, 0.25, -1],
    [0.25, 0.25, 1],
    [0, 0, 0.00017],
    [1, 0, 0.00017],
    [0, 1, 0.00017],
    [0, 0, 0.00019],
    [1, 0, 0.00019],
    [0, 1, 0.00019],
    [0, 0, 0],
  ];
  const q = v.map(exact),
    t = (ids: number[]) => tri(v, q, ids),
    a = t([0, 1, 2]),
    delta = BigInt(0.00018 * grid);
  assert.equal(forbidden(a, t([0, 1, 3])), false);
  assert.equal(forbidden(a, t([0, 1, 4])), true);
  assert.equal(forbidden(a, t([0, 5, 6])), true);
  assert.equal(forbidden(a, t([13, 3, 5])), true);
  assert.equal(clearance(a, t([7, 8, 9]), delta), false);
  assert.equal(clearance(a, t([10, 11, 12]), delta), true);
  assert.throws(() => t([0, 13, 2]), /zero exact triangle area/);
});

test("each new triangle clears the retained shell and other new faces; opposing corolla skins stay apart", (t) => {
  const m = buildBorageMatureOriginalCorolla(),
    margin = 0.00018;
  const d = BigInt(margin * grid);
  for (const p of [m.referencePosition, m.position]) {
    const faces = prepared(m, p);
    let broad = 0,
      overlaps = 0,
      paired = 0,
      exactGaps = 0;
    for (let i = faceStart; i < faces.length; i++) {
      const { role: r, tri: a } = faces[i];
      for (let j = 0; j < i; j++) {
        const { role: s, tri: b } = faces[j];
        broad++;
        const g = gap(a, b);
        if (g <= 0) {
          overlaps++;
          assert.ok(
            !forbidden(a, b),
            m.faceIds[i] + " intersects " + m.faceIds[j],
          );
        }
        // Pairs with larger AABB gaps require no exact separating axis;
        // 2x padding makes that prefilter conservative at either precision.
        if (
          j >= faceStart &&
          ((r === "inner" && s === "outer") || (s === "inner" && r === "outer"))
        ) {
          paired++;
          if (g <= 2 * margin) {
            exactGaps++;
            assert.ok(
              clearance(a, b, d),
              m.faceIds[i] + " pinches against " + m.faceIds[j],
            );
          }
        }
      }
    }
    assert.ok(exactGaps > 0 && overlaps > 1000);
    t.diagnostic(
      p.constructor.name +
        ": " +
        overlaps +
        " exact contact pairs of " +
        broad +
        "; " +
        exactGaps +
        " exact layer gaps of " +
        paired +
        " at " +
        margin +
        " authored units",
    );
  }
});

test("exact contact verifier detects an emitted petal pushed through the retained neighboring sepal", () => {
  const m = buildBorageMatureOriginalCorolla();
  const {
    clusters: [, tip],
  } = borageFrames();
  const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a: P, k: number): P => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a: P) => mul(a, 1 / Math.hypot(...a));
  const p = m.position,
    n = unit(tip.basis[1]);
  const v = (i: number): P => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
  const radial = (p: P) => sub(p, mul(n, dot(p, n)));
  const d = unit(radial(sub(v(m.calyx.rim[0]), tip.position)));
  const k = m.corolla.petals[0].top[3][0],
    q = sub(v(k), tip.position);
  // Widen the near margin towards the neighboring sepal's center angle.
  p.set(
    add(tip.position, add(mul(d, Math.hypot(...radial(q))), mul(n, dot(q, n)))),
    3 * k,
  );
  const faces = prepared(m, p);
  const altered = faces.slice(faceStart).filter((f) => f.tri.ids.includes(k));
  const sepal = faces
    .slice(0, faceStart)
    .filter((_, i) => m.faceOwners[i] === "borage-original/cluster/1/sepal/0");
  assert.ok(
    altered.some(({ tri: a }) =>
      sepal.some(({ tri: b }) => gap(a, b) <= 0 && forbidden(a, b)),
    ),
    "penetration mutant did not touch the neighboring sepal",
  );
});
