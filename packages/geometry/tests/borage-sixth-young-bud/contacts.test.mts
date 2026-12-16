import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageSixthYoungBud } from "../../src/borage/sixth-young-bud/index.mjs";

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

const m = buildBorageSixthYoungBud(),
  bud = m.sixthYoungBud;
type P = Float32Array | Float64Array;
const ns = "borage-original/cluster/6/",
  stem = "borage-preview/stalk/6/";
const fifthPrefix = "borage-original/cluster/5/";
const O: Point = [0.34, -0.07, 0.04];
const pAt = (p: P) =>
  Array.from(
    { length: p.length / 3 },
    (_, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]] as Point,
  );
const root = new Set(bud.mountRim);
function checkDistance(p: Point[]) {
  let future = 0,
    old = Infinity,
    dist = 0;
  for (const [f, id] of m.faceIds.entries()) {
    const corners = ids(m.index, f);
    if (id.startsWith(ns)) {
      for (const i of corners)
        dist = Math.max(dist, Math.hypot(...p[i].map((x, j) => x - O[j])));
    } else if (!id.startsWith(stem)) {
      const q = corners.map((i) => p[i].map((x, j) => x - O[j]));
      old = Math.min(
        old,
        Math.hypot(
          ...[0, 1, 2].map((j) =>
            Math.max(
              0,
              Math.min(...q.map((x) => x[j])),
              -Math.max(...q.map((x) => x[j])),
            ),
          ),
        ),
      );
      future++;
    }
  }
  assert.ok(
    future > 70000 && old > 0.07173 && dist < 0.023153 && old - dist > 0.0485,
    "old sixth branch isolation lost",
  );
  return { old, minGap: old - dist, dist, nonlocal: future };
}
function fifthSeparation(v: Point[]) {
  const groups = [fifthPrefix, ns].map((s) => {
    let count = 0,
      lo = Infinity,
      hi = -Infinity;
    for (const [f, id] of m.faceIds.entries()) {
      const yes = id.startsWith(s);
      assert.equal(yes, m.faceOwners[f].startsWith(s));
      if (!yes) continue;
      count++;
      for (const i of ids(m.index, f)) {
        lo = Math.min(lo, v[i][0]);
        hi = Math.max(hi, v[i][0]);
      }
    }
    return { lo, hi, count };
  });
  const [fifth, sixth] = groups;
  assert.equal(fifth.count, 3768);
  assert.equal(sixth.count, 9520);
  // A linear coordinate attains its extrema at actual triangle vertices.
  // Disjoint closed x slabs therefore rule out every cross-bud triangle pair.
  assert.ok(fifth.lo > sixth.hi, "actual fifth and sixth boxes overlap");
  const gap = fifth.lo - sixth.hi;
  assert.ok(gap > 0.1476, "actual fifth and sixth lost their strict gap");
  return { fifth, sixth, xGap: gap, crossPairs: fifth.count * sixth.count };
}
test("the two actual bud surfaces have disjoint closed x-slab bounds in both raw encodings", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({ type: p.constructor.name, ...fifthSeparation(pAt(p)) }),
    );
});
test("full exact binary triangle clearance admits only indexed intersections in both output formats", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const v = pAt(p),
      gap = checkDistance(v);
    const box = m.faceIds
      .map((id, f) => {
        const corners = ids(m.index, f),
          fresh = id.startsWith(ns);
        assert.equal(fresh, m.faceOwners[f].startsWith(ns));
        return {
          f,
          corners,
          fresh,
          lo: [0, 1, 2].map((j) => Math.min(...corners.map((i) => v[i][j]))),
          hi: [0, 1, 2].map((j) => Math.max(...corners.map((i) => v[i][j]))),
        };
      })
      .sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);
    const cache = new Map<number, T>();
    const exact = (q: (typeof box)[number]) => {
      let old = cache.get(q.f);
      if (!old) {
        old = triangle(v, q.corners);
        cache.set(q.f, old);
      }
      return old;
    };
    const added = box.filter((x) => x.fresh).length;
    let all = 0,
      newPairs = 0,
      welds = 0,
      oldCross = 0;
    for (const [i, a] of box.entries())
      for (let j = i + 1; j < box.length; j++) {
        const b = box[j];
        if (b.lo[0] > a.hi[0]) break;
        if (
          a.lo[1] > b.hi[1] ||
          b.lo[1] > a.hi[1] ||
          a.lo[2] > b.hi[2] ||
          b.lo[2] > a.hi[2]
        )
          continue;
        all++;
        if (a.fresh || b.fresh) newPairs++;
        assert.ok(
          !forbidden(exact(a), exact(b)),
          m.faceIds[a.f] + " intersects " + m.faceIds[b.f],
        );
        if (a.fresh !== b.fresh) {
          const common = a.corners.filter((x) => b.corners.includes(x));
          assert.ok(
            common.every((i) => root.has(i)),
            "unexpected indexed sixth contact",
          );
          if (common.length === 2) welds++;
          if (!m.faceIds[(a.fresh ? b : a).f].startsWith(stem)) oldCross++;
        }
      }
    assert.equal(welds, 24);
    assert.equal(oldCross, 0);
    assert.ok(newPairs > 5000 && all > newPairs && added > 2000);
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        pairs: (box.length * (box.length - 1)) / 2,
        all,
        newPairs,
        addedUniverse: (added * (2 * box.length - added - 1)) / 2,
        welds,
        oldCross,
        ...gap,
      }),
    );
  }
});
test("a real corolla lip edge touching another owner or driven through an actual calyx triangle fails in both formats", () => {
  const j = bud.corolla.aperture[4],
    crest = bud.calyx.sepalCrests[2];
  const f = m.faceIds.findIndex(
    (id, k) =>
      id.startsWith(ns + "corolla/f/lip/") && ids(m.index, k).includes(j),
  );
  const g = m.faceIds.findIndex(
    (id, k) =>
      id.startsWith(ns + "calyx/sepal/2/") && ids(m.index, k).includes(crest),
  );
  assert.ok(f >= 0 && g >= 0);
  const a = ids(m.index, f),
    b = ids(m.index, g),
    first = a.find((i) => i !== j)!;
  assert.ok(a.every((i) => !b.includes(i)));
  for (const p of [m.referencePosition, m.position]) {
    const v = pAt(p);
    assert.ok(!forbidden(triangle(v, a), triangle(v, b)));
    const copied = p.slice();
    copied.set(v[crest], 3 * j);
    assert.ok(
      forbidden(triangle(pAt(copied), a), triangle(v, b)),
      "uncoupled coincidence escaped",
    );
    const through = p.slice(),
      q = [0, 1, 2].map((d) => b.reduce((s, i) => s + v[i][d], 0) / 3);
    through.set(
      q.map((x, d) => x + (x - v[first][d]) * 0.17),
      3 * j,
    );
    const actual = triangle(pAt(through), [
        first,
        j,
        a.find((i) => i !== first && i !== j)!,
      ]),
      t = triangle(v, b);
    assert.ok(crossesInterior(actual.v[0], actual.v[1], t));
    assert.ok(forbidden(actual, t), "true crossing escaped");
  }
});

test("a real fifth-to-sixth and a real sixth-to-fifth boundary triangle penetrating the other bud is rejected", () => {
  const f = m.faceIds.findIndex((id) =>
      id.startsWith(fifthPrefix + "calyx/f/outer/16/"),
    ),
    g = m.faceIds.findIndex((id) => id.startsWith(ns + "corolla/f/lip/3/"));
  assert.ok(f >= 0 && g >= 0);
  for (const p of [m.referencePosition, m.position]) {
    const v = pAt(p);
    for (const [s, t] of [
      [f, g],
      [g, f],
    ]) {
      const a = ids(m.index, s),
        b = ids(m.index, t);
      assert.ok(a.every((i) => !b.includes(i)));
      const target = triangle(v, b),
        moved = p.slice(),
        q = [0, 1, 2].map((d) => b.reduce((z, i) => z + v[i][d], 0) / 3);
      assert.ok(!forbidden(triangle(v, a), target));
      moved.set(
        q.map((x, d) => x + (x - v[a[0]][d]) * 0.15),
        3 * a[1],
      );
      const points = pAt(moved),
        crossing = triangle(points, a);
      assert.ok(crossesInterior(crossing.v[0], crossing.v[1], target));
      assert.ok(forbidden(crossing, target), "cross-bud piercing escaped");
      assert.throws(() => fifthSeparation(points), /boxes overlap|strict gap/);
    }
  }
});
