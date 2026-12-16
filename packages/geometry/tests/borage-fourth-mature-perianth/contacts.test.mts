import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthMaturePerianth } from "../../src/borage/fourth-mature-perianth/index.mjs";

type Point = [bigint, bigint, bigint];
type Buffer = Float32Array | Float64Array;
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Point, b: Point): Point => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
const cross = (a: Point, b: Point): Point => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

// Power-of-two scaling is exact. BigInt refuses coordinates with a
// fractional remainder instead of rounding to fit the integer grid.
function points(p: Buffer) {
  const s = 2 ** 128;
  return Array.from({ length: p.length / 3 }, (_, i): Point => [
    BigInt(s * p[i * 3]),
    BigInt(s * p[i * 3 + 1]),
    BigInt(s * p[i * 3 + 2]),
  ]);
}
function face(q: Point[], ids: number[]) {
  const [a, b, c] = ids.map((i) => q[i]);
  const normal = cross(sub(b, a), sub(c, a));
  assert.ok(dot(normal, normal) > 0n, "degenerate triangle");
  const edges = ids.map((i, k) => ({
    root: q[i],
    inward: cross(normal, sub(q[ids[(k + 1) % 3]], q[i])),
  }));
  return { ids, normal, edges, root: a };
}
type Face = ReturnType<typeof face>;

function pierces(a: Point, b: Point, f: Face) {
  const A = dot(f.normal, sub(a, f.root)),
    B = dot(f.normal, sub(b, f.root));
  if ((A > 0n && B > 0n) || (A < 0n && B < 0n)) return false;
  // An isolated plane crossing is the convex combination of endpoints
  // weighted by the opposite unsigned distances. Division is unnecessary.
  if (A !== B) {
    const wa = B < 0n ? -B : B,
      wb = A < 0n ? -A : A;
    for (const { root, inward } of f.edges)
      if (wa * dot(inward, sub(a, root)) + wb * dot(inward, sub(b, root)) < 0n)
        return false;
    return true;
  }
  // Fully coplanar: intersect the exact closed interval [0,1] with the
  // three edge inequalities. Endpoints on an edge count as contact.
  let low = 0n,
    ld = 1n,
    high = 1n,
    hd = 1n;
  for (const { root, inward } of f.edges) {
    const u = dot(inward, sub(a, root)),
      v = dot(inward, sub(b, root));
    if (u < 0n && v < 0n) return false;
    if (u < 0n && -u * ld > low * (v - u)) {
      low = -u;
      ld = v - u;
    }
    if (v < 0n && u * hd < high * (u - v)) {
      high = u;
      hd = u - v;
    }
    if (low * hd > high * ld) return false;
  }
  return true;
}
function forbidden(q: Point[], a: Face, b: Face) {
  const shared = a.ids.filter((i) => b.ids.includes(i));
  if (shared.length === 3) return true;
  if (shared.length === 2) {
    const [u, v] = shared.map((i) => q[i]),
      e = sub(v, u);
    const left = (f: Face) =>
      cross(e, sub(q[f.ids.find((i) => !shared.includes(i))!], u));
    const p = left(a),
      r = left(b);
    return dot(cross(p, r), e) === 0n && dot(p, r) > 0n;
  }
  // With one common vertex, extend any nontrivial intersection ray
  // until it hits an opposite edge. Otherwise all six edges are eligible.
  const hit = (x: Face, y: Face) =>
    x.ids.some((i, k) => {
      const j = x.ids[(k + 1) % 3];
      return i !== shared[0] && j !== shared[0] && pierces(q[i], q[j], y);
    });
  return hit(a, b) || hit(b, a);
}

test("the exact oracle separates adjacent edges, overlaid coplanar skins, tangencies and through-crossings", () => {
  const q: Point[] = [
    [0n, 0n, 0n],
    [6n, 0n, 0n],
    [0n, 6n, 0n],
    [1n, -1n, 0n],
    [1n, 1n, -1n],
    [1n, 1n, 1n],
    [1n, 1n, 0n],
    [0n, 0n, 0n],
    [2n, 1n, 0n],
    [3n, 0n, 0n],
    [0n, 2n, 0n],
  ];
  const a = face(q, [0, 1, 2]),
    bad = (...ids: number[]) => forbidden(q, a, face(q, ids));
  assert.ok(!bad(1, 0, 3) && !bad(1, 0, 5) && !bad(0, 3, 4));
  assert.ok(
    bad(1, 0, 6) &&
      bad(2, 1, 0) &&
      bad(0, 4, 5) &&
      bad(3, 4, 5) &&
      bad(6, 8, 10) &&
      bad(3, 4, 9) &&
      bad(7, 1, 3),
  );
  assert.throws(() => bad(0, 1, 9), /degenerate/);
});
const m = buildBorageFourthMaturePerianth(),
  edges = new Set(m.fourthPerianth.mountRim);
const ids = (i: number) => Array.from(m.index.subarray(3 * i, 3 * i + 3));
const fourthName = "borage-original/cluster/4/";
const thirdName = "borage-original/cluster/3/gynoecium/";
// This rational plane is 25 times the fourth axis (.64, -.48, -.60).
// Bounds evaluated on actual dyadic vertices extend to full facets by
// linearity; every cross-pair has a strictly positive signed gap.
function exactThirdFourthGap(q: Point[]) {
  const projected = q.map(([x, y, z]) => 16n * x - 12n * y - 15n * z);
  let lowFourth: bigint | undefined, highThird: bigint | undefined;
  let thirdFaces = 0,
    fourthFaces = 0;
  for (const [f, id] of m.faceIds.entries()) {
    if (id.startsWith(fourthName)) {
      fourthFaces++;
      for (const i of ids(f))
        if (lowFourth === undefined || projected[i] < lowFourth)
          lowFourth = projected[i];
    } else if (id.startsWith(thirdName)) {
      thirdFaces++;
      for (const i of ids(f))
        if (highThird === undefined || projected[i] > highThird)
          highThird = projected[i];
    }
  }
  assert.ok(
    thirdFaces > 2000 && fourthFaces > 9000,
    "missing actual third or fourth tissue",
  );
  assert.ok(lowFourth !== undefined && highThird !== undefined);
  const gap = lowFourth - highThird;
  assert.ok(gap > 8n * 2n ** 128n, "fourth crosses third tissue half-space");
  return {
    thirdFaces,
    fourthFaces,
    crossPairs: thirdFaces * fourthFaces,
    axisGap: Number(gap) / 2 ** 128 / 25,
  };
}
function sweep(p: Buffer) {
  const q = points(p);
  const faces = m.faceIds
    .map((id, i) => {
      const corners = ids(i);
      const ranges = [0, 1, 2].map((d) => corners.map((j) => p[3 * j + d]));
      return {
        id,
        tri: face(q, corners),
        added: id.startsWith(fourthName),
        third: id.startsWith(thirdName),
        lo: ranges.map((x) => Math.min(...x)),
        hi: ranges.map((x) => Math.max(...x)),
      };
    })
    .sort((a, b) => a.lo[0] - b.lo[0]);
  let candidates = 0,
    fourth = 0,
    welds = 0,
    crossCandidates = 0;
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i];
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j];
      if (b.lo[0] > a.hi[0]) break;
      if (
        a.hi[1] < b.lo[1] ||
        b.hi[1] < a.lo[1] ||
        a.hi[2] < b.lo[2] ||
        b.hi[2] < a.lo[2]
      )
        continue;
      candidates++;
      assert.ok(!forbidden(q, a.tri, b.tri), a.id + " hits " + b.id);
      if (a.added || b.added) fourth++;
      if ((a.added && b.third) || (b.added && a.third)) crossCandidates++;
      if (a.added !== b.added) {
        const common = a.tri.ids.filter((x) => b.tri.ids.includes(x));
        assert.ok(
          common.every((x) => edges.has(x)),
          "non-mount coincidence",
        );
        if (common.length === 2) welds++;
      }
    }
  }
  assert.equal(welds, 24);
  assert.ok(fourth > 1000 && candidates > fourth);
  return {
    pairs: (faces.length * (faces.length - 1)) / 2,
    candidates,
    ...exactThirdFourthGap(q),
    crossCandidates,
    fourth,
    welds,
  };
}
test("all prior and new triangles meet only on indexed simplices, including the in-place fourth proof floor", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(JSON.stringify({ type: p.constructor.name, ...sweep(p) }));
});
test("real fourth petal intrusions into a sepal, young carrier, third mouth or actual stigma fail in both precisions", () => {
  const stage = m.fourthPerianth,
    i = stage.corolla.petals[0].top.at(-1)![3];
  const records = (v: number) =>
    m.faceIds.flatMap((_, j) =>
      m.index.subarray(3 * j, 3 * j + 3).includes(v) ? [ids(j)] : [],
    );
  for (const p of [m.referencePosition, m.position])
    for (const j of [
      stage.calyx.sepals[0].outer.at(-1)![3],
      m.ports.sixth.rim[1],
      m.thirdPerianth.corolla.innerRim[0],
      m.thirdGynoecium.stigma.tip,
    ]) {
      const clone = p.slice();
      clone.set(p.subarray(3 * j, 3 * j + 3), 3 * i);
      const q = points(clone),
        targets = records(j).map((k) => face(q, k));
      if (j === m.thirdGynoecium.stigma.tip)
        assert.throws(() => exactThirdFourthGap(q), /crosses third tissue/);
      assert.ok(
        records(i).some((k) =>
          targets.some((f) => forbidden(q, face(q, k), f)),
        ),
      );
    }
});
