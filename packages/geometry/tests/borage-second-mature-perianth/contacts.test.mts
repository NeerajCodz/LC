import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageBasalLeaf } from "../../src/borage/basal-leaf/index.mjs";
import { buildBorageSecondMaturePerianth } from "../../src/borage/second-mature-perianth/index.mjs";

// Exact dyadic predicates in both encodings. Older unmodified faces and
// their literal incidence retain their already-audited intersections.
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

type M = ReturnType<typeof buildBorageSecondMaturePerianth>;
const start = buildBorageBasalLeaf().faceIds.length - 24;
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

test("shared indexed edge only, not an overlapping or thin opposite layer", () => {
  const v: P[] = [
    [0, 0, 0],
    [2, 0, 0],
    [0, 2, 0],
    [0, -2, 0],
    [1, 1, 0],
    [1, 1, -1],
    [1, 1, 1],
    [0, 0, 0],
    [0, 0, 0.00026],
    [2, 0, 0.00026],
    [0, 2, 0.00026],
    [0, 0, 0.00028],
    [2, 0, 0.00028],
    [0, 2, 0.00028],
  ];
  const q = v.map(exact),
    t = (...ids: number[]) => tri(v, q, ids),
    a = t(0, 1, 2),
    d = BigInt(0.00027 * grid);
  assert.ok(!forbidden(a, t(0, 1, 3)));
  assert.ok(forbidden(a, t(0, 1, 4)));
  assert.ok(forbidden(a, t(0, 5, 6)));
  assert.ok(forbidden(a, t(7, 3, 5)));
  assert.ok(!separated(a, t(8, 9, 10), d));
  assert.ok(separated(a, t(11, 12, 13), d));
  assert.throws(() => t(0, 7, 1), /zero exact triangle area/);
});
test("all new-patch contacts, the old indexed mount, opposing skins and inter-whorl clearances", (t) => {
  const m = buildBorageSecondMaturePerianth();
  const sepal = m.faceOwners.map((o) =>
    o.startsWith("borage-original/cluster/2/sepal/"),
  );
  const petal = m.faceOwners.map((o) =>
    o.startsWith("borage-original/cluster/2/corolla/petal/"),
  );
  const role = m.faceIds.map((id) => id.split("/f/")[1].split("/")[0]);
  const allowed = new Set(m.secondPerianth.mountRim),
    skin = 0.00027,
    whorl = 0.00048;
  const sk = BigInt(skin * grid),
    wh = BigInt(whorl * grid);
  for (const p of [m.referencePosition, m.position]) {
    const fs = prep(m, p);
    // Sweep every x interval. A strict x gap already excludes contact;
    // expand the interval to cover both exact minimum-distance gates.
    const ordered = fs
      .map((a, i) => ({ a, i }))
      .sort((a, b) => a.a.low[0] - b.a.low[0] || a.i - b.i);
    let candidates = 0,
      seams = 0,
      skinExact = 0,
      whorlExact = 0,
      sweep = 0;
    for (let ai = 0; ai < ordered.length; ai++) {
      const { a, i } = ordered[ai];
      for (let bi = ai + 1; bi < ordered.length; bi++) {
        const { a: b, i: j } = ordered[bi];
        if (b.low[0] - a.high[0] > 2 * whorl) break;
        if (i < start && j < start) continue;
        sweep++;
        const g = gap(a, b);
        if (g <= 0) {
          candidates++;
          assert.ok(!forbidden(a, b), m.faceIds[i] + " hits " + m.faceIds[j]);
          if (i < start || j < start) {
            const shared = a.ids.filter((k) => b.ids.includes(k));
            assert.ok(
              shared.every((k) => allowed.has(k)),
              "unexpected old contact identity",
            );
            if (shared.length === 2) seams++;
          }
        }
        if (g <= 2 * skin && m.faceOwners[i] === m.faceOwners[j]) {
          const r = new Set([role[i], role[j]]);
          if (
            (sepal[i] && r.has("outer") && r.has("inner")) ||
            (petal[i] && r.has("top") && r.has("back"))
          ) {
            skinExact++;
            assert.ok(
              separated(a, b, sk),
              m.faceIds[i] + " pinches opposite " + m.faceIds[j],
            );
          }
        }
        if (
          g <= 2 * whorl &&
          ((sepal[i] && petal[j]) || (petal[i] && sepal[j]))
        ) {
          whorlExact++;
          assert.ok(
            separated(a, b, wh),
            m.faceIds[i] + " crowds " + m.faceIds[j],
          );
        }
      }
    }
    assert.equal(seams, 24);
    assert.ok(candidates > 1000 && skinExact > 0);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        allPairs: ((fs.length - start) * (fs.length + start - 1)) / 2,
        sweep,
        candidates,
        seams,
        skin,
        skinExact,
        whorl,
        whorlExact,
      }),
    );
  }
});
test("decoded intrusion through a distinct sepal or retained terminal stalk is rejected", () => {
  const m = buildBorageSecondMaturePerianth(),
    s = m.secondPerianth;
  const j = s.corolla.petals[0].back[5][2];
  function collide(k: number) {
    const p = m.position.slice();
    p.set(p.subarray(3 * k, 3 * k + 3), 3 * j);
    const fa = prep(m, p),
      a = fa.slice(start).filter((t) => t.ids.includes(j)),
      b = fa.filter((t) => t.ids.includes(k));
    assert.ok(
      b.length &&
        a.some((x) => b.some((y) => gap(x, y) <= 0 && forbidden(x, y))),
    );
  }
  collide(s.calyx.sepals[0].outer[4][2]);
  collide(9300);
});
