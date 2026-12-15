import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageMatureOriginalCorolla } from "../../src/borage/mature-original-corolla/index.mjs";
import { buildBorageMatureAndroecium } from "../../src/borage/mature-androecium/index.mjs";

// Exact dyadic geometry guard for the inserted branches. The original
// shell's inherited contact proof is checked by its own focused suite.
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
type M = ReturnType<typeof buildBorageMatureAndroecium>;
const faceStart = buildBorageMatureOriginalCorolla().faceIds.length - 20;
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
const branch = (name: string) => name.split("/stamen/")[1]?.split("/")[0];

test("dyadic clipping accepts only indexed shared simplices and enforces finite spacing", () => {
  const p: P[] = [
    [0, 0, 0],
    [3, 0, 0],
    [0, 3, 0],
    [0, -1, 0],
    [1, 1, 0],
    [1, 1, -1],
    [1, 1, 1],
    [0, 0, 0],
    [0, 0, 0.0007],
    [3, 0, 0.0007],
    [0, 3, 0.0007],
    [0, 0, 0.00085],
    [3, 0, 0.00085],
    [0, 3, 0.00085],
  ];
  const q = p.map(exact),
    t = (ids: number[]) => tri(p, q, ids),
    A = t([0, 1, 2]),
    d = BigInt(0.0008 * grid);
  assert.ok(!forbidden(A, t([0, 1, 3])));
  assert.ok(forbidden(A, t([0, 1, 4])));
  assert.ok(forbidden(A, t([7, 3, 5])));
  assert.ok(forbidden(A, t([3, 5, 6])));
  assert.ok(!separated(A, t([8, 9, 10]), d));
  assert.ok(separated(A, t([11, 12, 13]), d));
  assert.throws(() => t([0, 7, 3]), /zero exact triangle area/);
});

test("all new contacts, including attachment neighbors, and independent stamen separation at both encodings", (t) => {
  const m = buildBorageMatureAndroecium();
  const spacing = 0.0008,
    d = BigInt(spacing * grid);
  const groups = m.faceOwners.map(branch);
  const gyn = m.faceOwners.map((o) =>
    o.startsWith("borage-original/cluster/1/gynoecium/"),
  );
  for (const p of [m.referencePosition, m.position]) {
    const faces = prep(m, p);
    let total = 0,
      exactPairs = 0,
      clearancePairs = 0,
      clearanceExact = 0;
    for (let i = faceStart; i < faces.length; i++)
      for (let j = 0; j < i; j++) {
        const a = faces[i],
          b = faces[j],
          g = gap(a, b);
        total++;
        if (g <= 0) {
          exactPairs++;
          assert.ok(
            !forbidden(a, b),
            m.faceIds[i] + " intersects " + m.faceIds[j],
          );
        }
        if (gyn[j] || (j >= faceStart && groups[i] !== groups[j])) {
          clearancePairs++;
          // Doubling the threshold only widens the numeric AABB prefilter;
          // if it doesn't separate the pair, use an exact dyadic certificate.
          if (g <= 2 * spacing) {
            clearanceExact++;
            assert.ok(
              separated(a, b, d),
              m.faceIds[i] + " lacks clearance from " + m.faceIds[j],
            );
          }
        }
      }
    assert.ok(exactPairs > 1000 && clearancePairs > 1000);
    t.diagnostic(
      p.constructor.name +
        ": " +
        exactPairs +
        " exact candidates of " +
        total +
        " new contact pairs; " +
        clearanceExact +
        " exact gaps of " +
        clearancePairs +
        " stamen/other-organ checks at " +
        spacing +
        " authored units",
    );
  }
});

test("emitted apex intrusion into the stigma or an adjacent anther is detected exactly", () => {
  const m = buildBorageMatureAndroecium();
  const p = m.position,
    tip = m.androecium.stamens[0].apex;
  function collide(k: number, who: string) {
    const changed = p.slice();
    changed.set(p.subarray(3 * k, 3 * k + 3), 3 * tip);
    const faces = prep(m, changed);
    const subject = faces.slice(faceStart).filter((f) => f.ids.includes(tip));
    const targets = faces.filter(
      (f, i) => m.faceOwners[i].startsWith(who) && f.ids.includes(k),
    );
    assert.ok(
      targets.length &&
        subject.some((a) =>
          targets.some((b) => gap(a, b) <= 0 && forbidden(a, b)),
        ),
    );
  }
  collide(m.gynoecium.stigma.tip, "borage-original/cluster/1/gynoecium/stigma");
  collide(
    m.androecium.stamens[1].anther[5][2],
    m.androecium.stamens[1].antherOwner,
  );
});
