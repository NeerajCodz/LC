import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageThirdMatureAndroecium } from "../../src/borage/third-mature-androecium/index.mjs";

type V = [bigint, bigint, bigint];
type Point = [number, number, number];
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const ids = (a: Uint16Array, i: number) =>
  Array.from(a.subarray(3 * i, 3 * i + 3));
function triangle(coords: Point[], index: number[]) {
  // Multiplication by a power of two is exact on this domain. BigInt rejects
  // non-integral coordinates rather than rounding away a possible contact.
  const v = index.map((i) => coords[i].map((x) => BigInt(x * 2 ** 128)) as V);
  const n = cross(minus(v[1], v[0]), minus(v[2], v[0]));
  assert.ok(dot(n, n) > 0n, "degenerate triangle");
  const side = v.map((a, i) => cross(n, minus(v[(i + 1) % 3], a)));
  function planes(q: V) {
    const h = dot(n, minus(q, v[0]));
    return [h, -h, ...side.map((s, i) => dot(s, minus(q, v[i])))];
  }
  return { index, v, planes };
}
type T = ReturnType<typeof triangle>;
// Clip each directed edge against the other closed triangle. In a
// nondegenerate source triangle a shared simplex can include a whole
// edge or just one endpoint on it; an interior hit elsewhere is forbidden.
function reaches(a: T, b: T) {
  const signs = a.v.map(b.planes);
  for (let j = 0; j < 3; j++) {
    const k = (j + 1) % 3,
      attached0 = b.index.includes(a.index[j]),
      attached1 = b.index.includes(a.index[k]);
    if (attached0 && attached1) continue;
    let l = 0n,
      ld = 1n,
      r = 1n,
      rd = 1n;
    for (let h = 0; h < 5; h++) {
      const p = signs[j][h],
        q = signs[k][h];
      if (p < 0n && q < 0n) {
        l = 2n;
        ld = 1n;
        break;
      }
      if (p < 0n && -p * ld > l * (q - p)) {
        l = -p;
        ld = q - p;
      }
      if (q < 0n && p * rd < r * (p - q)) {
        r = p;
        rd = p - q;
      }
    }
    if (l * rd > r * ld) continue;
    if (attached0 && r === 0n) continue;
    if (attached1 && l === ld) continue;
    return true;
  }
  return false;
}
function forbidden(a: T, b: T) {
  return (
    a.index.every((v) => b.index.includes(v)) || reaches(a, b) || reaches(b, a)
  );
}

function crossesInterior(a: V, b: V, target: T) {
  const x = target.planes(a),
    y = target.planes(b);
  const w = x[0],
    e = y[0];
  if (w * e >= 0n) return false;
  const abs = (q: bigint) => (q < 0n ? -q : q);
  return [2, 3, 4].every((j) => x[j] * abs(e) + y[j] * abs(w) > 0n);
}
test("exact segment admission distinguishes legal indexed contact from coplanar overlap, a shared-root crossing and an unindexed touch", () => {
  const p: Point[] = [
    [0, 0, 0],
    [4, 0, 0],
    [0, 4, 0],
    [0, -1, 0],
    [1, 1, 0],
    [1, 1, -1],
    [1, 1, 1],
    [0, 0, 0],
    [-1, 0, 1],
  ];
  const a = triangle(p, [0, 1, 2]);
  assert.ok(!forbidden(a, triangle(p, [1, 0, 3])));
  assert.ok(!forbidden(a, triangle(p, [0, 8, 3])));
  for (const branch of [
    [0, 1, 4],
    [0, 5, 6],
    [7, 8, 3],
    [3, 5, 6],
    [1, 2, 0],
  ])
    assert.ok(forbidden(a, triangle(p, branch)));
  assert.throws(() => triangle(p, [0, 1, 7]), /degenerate/);
});

const m = buildBorageThirdMatureAndroecium();
const points = (p: Float32Array | Float64Array): Point[] =>
  Array.from({ length: p.length / 3 }, (_, i) => [
    p[3 * i],
    p[3 * i + 1],
    p[3 * i + 2],
  ]);
const rims = new Set(m.thirdAndroecium.stamens.flatMap((s) => s.rim));
const graft = (f: number) =>
  m.faceOwners[f].startsWith("borage-original/cluster/3/androecium/stamen/");
const fourthPrefix = "borage-original/cluster/4/";
const fourth = (f: number) => m.faceIds[f].startsWith(fourthPrefix);
const fourthFloor = fourthPrefix + "receptacle/f/proof-floor/7";

function fourthSeparation(v: Point[]) {
  let minStamenZ = Infinity,
    maxFourthZ = -Infinity,
    fourthFaces = 0;
  for (const [f, owner] of m.faceOwners.entries()) {
    const stamen = graft(f),
      petal = fourth(f);
    assert.equal(petal, owner.startsWith(fourthPrefix));
    if (!stamen && !petal) continue;
    if (petal) fourthFaces++;
    for (const vertex of ids(m.index, f)) {
      const z = v[vertex][2];
      if (stamen) minStamenZ = Math.min(minStamenZ, z);
      else maxFourthZ = Math.max(maxFourthZ, z);
    }
  }
  // Every point in a triangle lies in the Z interval of its vertices.
  // Compare actual endpoints directly before using the subtraction as a
  // useful lower bound. No sampled centers or projective tolerance.
  const gap = minStamenZ - maxFourthZ;
  assert.ok(
    fourthFaces > 0 &&
      Number.isFinite(minStamenZ) &&
      minStamenZ > maxFourthZ &&
      gap > 0.35,
    "fourth separation lost: " + gap,
  );
  return { fourthFaces, minStamenZ, maxFourthZ, gap };
}
test("every new-to-composite pair in each actual encoding allows only shared simplices, including the twenty in-place slots", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const v = points(p);
    const separation = fourthSeparation(v);
    const boxes = m.faceIds
      .map((_, f) => {
        const corners = ids(m.index, f);
        const lo = [0, 1, 2].map((j) =>
          Math.min(...corners.map((x) => v[x][j])),
        );
        const hi = [0, 1, 2].map((j) =>
          Math.max(...corners.map((x) => v[x][j])),
        );
        return { f, corners, lo, hi, fresh: graft(f) };
      })
      .sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);
    const cache = new Map<number, T>();
    function exact(box: (typeof boxes)[number]) {
      if (!cache.has(box.f)) cache.set(box.f, triangle(v, box.corners));
      return cache.get(box.f)!;
    }
    let exactPairs = 0,
      crossFourthCandidates = 0,
      sharedEdges = 0;
    const added = boxes.filter((b) => b.fresh).length;
    assert.equal(added, 3090);
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (b.lo[0] > a.hi[0]) break;
        if (!a.fresh && !b.fresh) continue;
        if (
          a.lo[1] > b.hi[1] ||
          b.lo[1] > a.hi[1] ||
          a.lo[2] > b.hi[2] ||
          b.lo[2] > a.hi[2]
        )
          continue;
        exactPairs++;
        if ((a.fresh && fourth(b.f)) || (b.fresh && fourth(a.f)))
          crossFourthCandidates++;
        assert.ok(
          !forbidden(exact(a), exact(b)),
          m.faceIds[a.f] + " intersects " + m.faceIds[b.f],
        );
        if (a.fresh !== b.fresh) {
          const common = a.corners.filter((i) => b.corners.includes(i));
          assert.ok(
            common.every((i) => rims.has(i)),
            "unplanned inherited contact",
          );
          if (common.length === 2) sharedEdges++;
        }
      }
    }
    assert.equal(sharedEdges, 30);
    assert.equal(crossFourthCandidates, 0);
    assert.ok(exactPairs > 15000);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        pairs: (added * (2 * boxes.length - added - 1)) / 2,
        exactPairs,
        sharedEdges,
        crossFourthCandidates,
        crossFourthPairUniverse: added * separation.fourthFaces,
        ...separation,
      }),
    );
  }
});
test("a real third apex edge driven strictly through an actual fourth floor face fails both guards", () => {
  const apex = m.thirdAndroecium.stamens[1].apex;
  const cap = m.faceIds.indexOf(
    m.thirdAndroecium.stamens[1].antherOwner + "/f/apex/3",
  );
  const floor = m.faceIds.indexOf(fourthFloor);
  assert.ok(
    cap >= 0 && floor >= 0,
    "named fourth floor or actual stamen cap absent",
  );
  const branch = ids(m.index, cap),
    target = ids(m.index, floor);
  assert.equal(branch[0], apex);
  assert.ok(branch.every((i) => !target.includes(i)));
  const rootward = branch[1];
  for (const p of [m.referencePosition, m.position]) {
    const v = points(p);
    const fixed = triangle(v, target);
    assert.ok(!forbidden(triangle(v, branch), fixed));
    const q = [0, 1, 2].map(
      (j) => target.reduce((sum, i) => sum + v[i][j], 0) / 3,
    );
    const intruded = p.slice();
    intruded.set(
      q.map((x, k) => x + (x - v[rootward][k]) / 8),
      3 * apex,
    );
    const x = points(intruded),
      moving = triangle(x, branch);
    assert.notDeepEqual(x[apex], v[apex]);
    assert.ok(crossesInterior(moving.v[0], moving.v[1], fixed));
    assert.ok(forbidden(moving, fixed), "off-index fourth crossing");
    assert.throws(() => fourthSeparation(x), /fourth separation lost/);
  }
});

test("actual emitted apex intrusion into the stigma, another anther or the wall fails independently", () => {
  const v = points(m.position);
  const i = m.thirdAndroecium.stamens[1].apex;
  const incident = (id: number) =>
    m.faceIds.flatMap((_, f) => {
      const corners = ids(m.index, f);
      return corners.includes(id) ? [triangle(v, corners)] : [];
    });
  for (const k of [
    m.thirdGynoecium.stigma.tip,
    m.thirdAndroecium.stamens[2].apex,
    m.thirdPerianth.corolla.innerRim[6],
  ]) {
    v[i] = v[k];
    const moved = incident(i),
      fixed = incident(k);
    assert.ok(
      moved.some((a) => fixed.some((b) => forbidden(a, b))),
      "expected forbidden apex contact",
    );
  }
});
