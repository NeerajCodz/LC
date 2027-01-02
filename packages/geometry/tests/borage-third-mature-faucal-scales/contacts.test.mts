import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageThirdMatureFaucalScales } from "../../src/borage/third-mature-faucal-scales/index.mjs";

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

const m = buildBorageThirdMatureFaucalScales();
const points = (p: Float32Array | Float64Array): Point[] =>
  Array.from({ length: p.length / 3 }, (_, i) => [
    p[3 * i],
    p[3 * i + 1],
    p[3 * i + 2],
  ]);
const prefix = "borage-original/cluster/3/corolla/faucal-scale/";
const fourth = "borage-original/cluster/4/";
const fourthOrgan = fourth + "gynoecium/";

function fourthDepth(p: Float64Array | Float32Array) {
  let low = Infinity,
    upper = -Infinity,
    organTop = -Infinity;
  let fourthCount = 0,
    organCount = 0;
  for (const [f, id] of m.faceIds.entries()) {
    const fresh = id.startsWith(prefix),
      fourthAny = id.startsWith(fourth),
      gyn = id.startsWith(fourthOrgan);
    assert.equal(fresh, m.faceOwners[f].startsWith(prefix));
    assert.equal(fourthAny, m.faceOwners[f].startsWith(fourth));
    assert.equal(gyn, m.faceOwners[f].startsWith(fourthOrgan));
    if (!fresh && !fourthAny) continue;
    const z = ids(m.index, f).map((i) => p[3 * i + 2]);
    if (fresh) low = Math.min(low, ...z);
    if (fourthAny) {
      upper = Math.max(upper, ...z);
      fourthCount++;
    }
    if (gyn) {
      organTop = Math.max(organTop, ...z);
      organCount++;
    }
  }
  assert.equal(organCount, 2584, "real fourth reproductive surfaces missing");
  assert.equal(fourthCount, 12600);
  // The hull of each actual triangle is within the interval of its three
  // original binary coordinates. Test the interval endpoints directly.
  assert.ok(
    Number.isFinite(low) &&
      low > upper &&
      low > organTop &&
      low - upper > 0.4 &&
      low - organTop > 0.417,
    "fourth tissue depth isolation lost",
  );
  return { low, upper, organTop, fourthCount, organCount };
}
const thirdStamen = "borage-original/cluster/3/androecium/stamen/";
const rims = new Set(m.thirdFaucalScales.flatMap((s) => s.rim));

test("exact clipping checks every new-to-whole candidate in Float64 and Float32, including in-place mantle faces", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const v = points(p);
    const { low, upper, organTop, fourthCount, organCount } = fourthDepth(p);
    const boxes = m.faceIds
      .map((id, f) => {
        const q = ids(m.index, f);
        const lo = [0, 1, 2].map((j) => Math.min(...q.map((i) => v[i][j])));
        const hi = [0, 1, 2].map((j) => Math.max(...q.map((i) => v[i][j])));
        const fresh = id.startsWith(prefix);
        return { f, q, lo, hi, fresh };
      })
      .sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);

    const cache = new Map<number, T>();
    const exact = (b: (typeof boxes)[number]) => {
      let x = cache.get(b.f);
      if (!x) {
        x = triangle(v, b.q);
        cache.set(b.f, x);
      }
      return x;
    };
    const add = boxes.filter((b) => b.fresh).length;
    assert.equal(add, 1670);
    let candidates = 0,
      edges = 0,
      fourthCandidates = 0,
      organCandidates = 0,
      stamenCandidates = 0;
    for (const [i, a] of boxes.entries()) {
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
        candidates++;
        assert.ok(
          !forbidden(exact(a), exact(b)),
          m.faceIds[a.f] + " intersects " + m.faceIds[b.f],
        );
        if (a.fresh !== b.fresh) {
          const common = a.q.filter((i) => b.q.includes(i));
          assert.ok(
            common.every((i) => rims.has(i)),
            "foreign shared point",
          );
          if (common.length === 2) edges++;
          const prior = m.faceIds[(a.fresh ? b : a).f];
          if (prior.startsWith(fourth)) fourthCandidates++;
          if (prior.startsWith(fourthOrgan)) organCandidates++;
          if (prior.startsWith(thirdStamen)) stamenCandidates++;
        }
      }
    }
    assert.equal(edges, 30);
    assert.ok(candidates > 8000);
    assert.equal(fourthCandidates, 0);
    assert.equal(organCandidates, 0);
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        pairs: (add * (2 * boxes.length - add - 1)) / 2,
        candidates,
        edges,
        stamenCandidates,
        fourthCandidates,
        fourthPairs: add * fourthCount,
        fourthGap: low - upper,
        organCandidates,
        fourthOrganPairs: add * organCount,
        fourthOrganGap: low - organTop,
        flapMinimumZ: low,
        fourthMaximumZ: upper,
        fourthOrganMaximumZ: organTop,
      }),
    );
  }
});

test("a real flap edge driven through actual stamen, stigma and fourth collar triangles fails exact interior contact", () => {
  const f = m.faceIds.indexOf(prefix + "0/f/top/10/3");
  assert.ok(f >= 0);
  const branch = ids(m.index, f);
  const crossingTargets = [
    m.thirdAndroecium.stamens[1].antherOwner + "/f/apex/3",
    "borage-original/cluster/3/gynoecium/stigma/f/tip/3",
    fourthOrgan + "collar/f/seam/7",
    fourthOrgan + "stigma/f/tip/3",
  ];
  // The stable stigma tip can have a different face tag from ring labels.
  // Resolve one actual cap triangle by its vertex if the named one is absent.
  const capVertex = m.thirdGynoecium.stigma.tip;
  for (const [k, id] of crossingTargets.entries()) {
    let g = m.faceIds.indexOf(id);
    if (k === 1 && g < 0)
      g = m.faceOwners.findIndex(
        (s, i) =>
          s === "borage-original/cluster/3/gynoecium/stigma" &&
          ids(m.index, i).includes(capVertex),
      );
    assert.ok(g >= 0, "target absent: " + id);
    const target = ids(m.index, g);
    assert.ok(branch.every((i) => !target.includes(i)));
    const anchor = branch[0],
      moved = branch[1];
    for (const p of [m.referencePosition, m.position]) {
      const v = points(p),
        fixed = triangle(v, target);
      assert.ok(!forbidden(triangle(v, branch), fixed));
      const center = [0, 1, 2].map(
        (j) => target.reduce((near, i) => near + v[i][j], 0) / 3,
      );
      const x = p.slice();
      x.set(
        center.map((a, j) => a + (a - v[anchor][j]) / 8),
        moved * 3,
      );
      const moving = triangle(points(x), branch);
      assert.ok(
        crossesInterior(moving.v[0], moving.v[1], fixed),
        "not a strict interior crossing: " + id,
      );
      assert.ok(forbidden(moving, fixed), "forbidden crossing missed: " + id);
      if (id.startsWith(fourthOrgan))
        assert.throws(
          () => fourthDepth(x),
          /fourth tissue depth isolation lost/,
        );
    }
  }
});
