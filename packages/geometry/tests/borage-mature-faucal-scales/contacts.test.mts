import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageMatureAndroecium } from "../../src/borage/mature-androecium/index.mjs";
import { buildBorageMatureFaucalScales } from "../../src/borage/mature-faucal-scales/index.mjs";

// Exact clipping of each changed/new incident pair in both stored precisions;
// the unmodified prior triangles retain their previously audited geometry.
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

type M = ReturnType<typeof buildBorageMatureFaucalScales>;
const start = buildBorageMatureAndroecium().faceIds.length - 20;
function prepared(m: M, p: Float64Array | Float32Array) {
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

test("a shared rim edge is allowed, not a coincident unshared point or a thin skin collision", () => {
  const p: P[] = [
    [0, 0, 0],
    [2, 0, 0],
    [0, 2, 0],
    [-1, 0, -1],
    [0, 0, 0],
    [1, 1, 0],
    [0, 0, 0.00016],
    [2, 0, 0.00016],
    [0, 2, 0.00016],
    [0, 0, 0.00018],
    [2, 0, 0.00018],
    [0, 2, 0.00018],
  ];
  const q = p.map(exact),
    t = (...ids: number[]) => tri(p, q, ids),
    a = t(0, 1, 2),
    d = BigInt(0.00017 * grid);
  assert.ok(!forbidden(a, t(0, 1, 3)));
  assert.ok(forbidden(a, t(4, 1, 3)));
  assert.ok(forbidden(a, t(0, 1, 5)));
  assert.ok(!separated(a, t(6, 7, 8), d));
  assert.ok(separated(a, t(9, 10, 11), d));
  assert.throws(() => t(0, 4, 3), /zero exact triangle area/);
});
test("whole composite contact audit includes original petal edge and both skin/stamen clearance gates", (t) => {
  const m = buildBorageMatureFaucalScales(),
    skin = 0.00017,
    stamens = 0.0006;
  const role = m.faceIds.map((x) => x.split("/f/")[1].split("/")[0]);
  const st = m.faceOwners.map((x) =>
    x.startsWith("borage-original/cluster/1/androecium/stamen/"),
  );
  for (const p of [m.referencePosition, m.position]) {
    const tris = prepared(m, p);
    let total = 0,
      candidates = 0,
      petalSeams = 0,
      layerPairs = 0,
      layerExact = 0,
      stamenPairs = 0,
      stamenExact = 0;
    for (let i = start; i < tris.length; i++)
      for (let j = 0; j < i; j++) {
        const a = tris[i],
          b = tris[j],
          g = gap(a, b);
        total++;
        if (g <= 0) {
          candidates++;
          assert.ok(!forbidden(a, b), m.faceIds[i] + " meets " + m.faceIds[j]);
          if (
            j < start &&
            m.faceOwners[j].startsWith(
              "borage-original/cluster/1/corolla/petal/",
            ) &&
            a.ids.filter((i) => b.ids.includes(i)).length === 2
          )
            petalSeams++;
        }
        if (
          j >= start &&
          ((role[i] === "top" && role[j] === "back") ||
            (role[i] === "back" && role[j] === "top"))
        ) {
          layerPairs++;
          // Widen numeric AABB prefilter to two times the intended bound.
          // Every near candidate must supply an exact separating projection.
          if (g <= 2 * skin) {
            layerExact++;
            assert.ok(
              separated(a, b, BigInt(skin * grid)),
              m.faceIds[i] + " pinches against " + m.faceIds[j],
            );
          }
        }
        if (st[j]) {
          stamenPairs++;
          if (g <= 2 * stamens) {
            stamenExact++;
            assert.ok(
              separated(a, b, BigInt(stamens * grid)),
              m.faceIds[i] + " approaches " + m.faceIds[j],
            );
          }
        }
      }
    assert.equal(petalSeams, 10);
    assert.ok(layerExact > 0 && stamenPairs > 0 && candidates > 1000);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        total,
        candidates,
        petalSeams,
        skin,
        layerPairs,
        layerExact,
        stamens,
        stamenPairs,
        stamenExact,
      }),
    );
  }
});
test("decoded F32 intrusion into a stamen or a retained petal is rejected, even at a single unindexed point", () => {
  const m = buildBorageMatureFaucalScales();
  const j = m.faucalScales[0].top[4][2];
  function check(k: number, target: string) {
    const p = m.position.slice();
    p.set(p.subarray(3 * k, 3 * k + 3), 3 * j);
    const a = prepared(m, p);
    const incident = a.slice(start).filter((f) => f.ids.includes(j));
    const targets = a
      .slice(0, start)
      .filter((f, i) => f.ids.includes(k) && m.faceOwners[i] === target);
    assert.ok(
      targets.length &&
        incident.some((x) =>
          targets.some((y) => gap(x, y) <= 0 && forbidden(x, y)),
        ),
    );
  }
  const stamen = m.androecium.stamens[0],
    petal = m.corolla.petals[0];
  check(stamen.anther[2][4], stamen.antherOwner);
  check(petal.top[3][2], petal.owner);
});
