import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthMatureGynoecium } from "../../src/borage/fourth-mature-gynoecium/index.mjs";

type Q = [bigint, bigint, bigint];
type P = Float32Array | Float64Array;
const scale = 2 ** 128;
const dots = (a: Q, b: Q) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Q, b: Q): Q => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const normal = (a: Q, b: Q): Q => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function quantize(p: P) {
  // Exact power-of-two scaling only. BigInt rejects any coordinate
  // that would require rounding before entering the predicate.
  return Array.from({ length: p.length / 3 }, (_, i): Q => [
    BigInt(scale * p[3 * i]),
    BigInt(scale * p[3 * i + 1]),
    BigInt(scale * p[3 * i + 2]),
  ]);
}
function triangle(q: Q[], ids: number[]) {
  const v = ids.map((i) => q[i]),
    n = normal(minus(v[1], v[0]), minus(v[2], v[0]));
  assert.ok(dots(n, n) > 0n, "zero exact facet area");
  const edge = v.map((p, j) => [p, normal(n, minus(v[(j + 1) % 3], p))]);
  const signs = (p: Q) => {
    const d = dots(n, minus(p, v[0]));
    return [d, -d, ...edge.map(([o, n]) => dots(n, minus(p, o)))];
  };
  return { ids, v, signs };
}
type Facet = ReturnType<typeof triangle>;
function clip(a: Q, b: Q, t: Facet) {
  const from = t.signs(a),
    to = t.signs(b);
  let low = 0n,
    ln = 1n,
    high = 1n,
    hn = 1n;
  for (let i = 0; i < from.length; i++) {
    const x = from[i],
      y = to[i];
    if (x < 0n && y < 0n) return false;
    if (x < 0n && -x * ln > low * (y - x)) {
      low = -x;
      ln = y - x;
    }
    if (y < 0n && x * hn < high * (x - y)) {
      high = x;
      hn = x - y;
    }
    if (low * hn > high * ln) return false;
  }
  return true;
}
function forbidden(q: Q[], a: Facet, b: Facet) {
  const shared = a.ids.filter((i) => b.ids.includes(i));
  if (shared.length === 3) return true;
  if (shared.length === 2) {
    const [base, end] = shared.map((i) => q[i]),
      axis = minus(end, base);
    const turn = (t: Facet) =>
      normal(axis, minus(q[t.ids.find((i) => !shared.includes(i))!], base));
    const x = turn(a),
      y = turn(b);
    // If both triangles lie in one plane on the same side of their
    // common line, they overlap beyond the admitted full edge.
    return dots(normal(x, y), axis) === 0n && dots(x, y) > 0n;
  }
  const touches = (a: Facet, b: Facet) =>
    a.v.some((p, i) => {
      const j = (i + 1) % 3;
      // With one shared vertex, a nontrivial intersection ray also hits
      // one opposite edge. A touching shared vertex alone is permitted.
      return (
        a.ids[i] !== shared[0] && a.ids[j] !== shared[0] && clip(p, a.v[j], b)
      );
    });
  return touches(a, b) || touches(b, a);
}
test("exact contact predicates discriminate indexed seams, tangencies, crossings and coplanar overlaps", () => {
  const q: Q[] = [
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
  const a = triangle(q, [0, 1, 2]),
    hits = (...ids: number[]) => forbidden(q, a, triangle(q, ids));
  assert.ok(!hits(1, 0, 3) && !hits(1, 0, 5) && !hits(0, 3, 4));
  assert.ok(
    hits(1, 0, 6) &&
      hits(2, 1, 0) &&
      hits(0, 4, 5) &&
      hits(3, 4, 5) &&
      hits(6, 8, 10) &&
      hits(3, 4, 9) &&
      hits(7, 1, 3),
  );
  assert.throws(() => hits(0, 1, 9), /zero exact/);
});
const ingest = buildBorageFourthMatureGynoecium();
const n = "borage-original/cluster/4/gynoecium/";
const tri = (i: number) => Array.from(ingest.index.subarray(3 * i, 3 * i + 3));
const thirdStamen = "borage-original/cluster/3/androecium/stamen/";
function crossGap(q: Q[]) {
  let maxFourth: bigint | undefined,
    minThird: bigint | undefined,
    stamenFaces = 0,
    organFaces = 0;
  for (const [i, id] of ingest.faceIds.entries()) {
    if (id.startsWith(n)) {
      organFaces++;
      for (const j of tri(i))
        if (maxFourth === undefined || q[j][2] > maxFourth) maxFourth = q[j][2];
    } else if (id.startsWith(thirdStamen)) {
      stamenFaces++;
      for (const j of tri(i))
        if (minThird === undefined || q[j][2] < minThird) minThird = q[j][2];
    }
  }
  assert.equal(stamenFaces, 3090);
  assert.equal(organFaces, 2584);
  assert.ok(maxFourth !== undefined && minThird !== undefined);
  // The hull of a triangle lies between its vertex depths. Compare
  // exactly on the dyadic grid; no normals or tolerances enter here.
  const signedGap = minThird - maxFourth;
  assert.ok(
    5n * signedGap > 2n * 2n ** 128n,
    "third stamen–fourth organ depth separation lost",
  );
  return {
    stamenFaces,
    organFaces,
    crossPairs: stamenFaces * organFaces,
    depthGap: Number(signedGap) / scale,
  };
}
function audit(p: P) {
  const q = quantize(p),
    seam = new Set(ingest.fourthGynoecium.floorRim);
  const fourthOnly = "borage-original/cluster/4/";
  const body = ingest.faceIds
    .map((id, i) => {
      const ids = tri(i),
        coord = (k: number) => ids.map((i) => p[3 * i + k]);
      const added = id.startsWith(n),
        local =
          id.startsWith(fourthOnly) || id.startsWith("borage-preview/stalk/4/");
      return {
        id,
        facet: triangle(q, ids),
        added,
        local,
        lo: [0, 1, 2].map((j) => Math.min(...coord(j))),
        hi: [0, 1, 2].map((j) => Math.max(...coord(j))),
      };
    })
    .sort((a, b) => a.lo[0] - b.lo[0]);
  const addedCount = body.filter((t) => t.added).length;
  let candidates = 0,
    organPairs = 0,
    joins = 0,
    nonlocalPairs = 0;
  for (const [i, a] of body.entries())
    for (let j = i + 1; j < body.length; j++) {
      const b = body[j];
      if (b.lo[0] > a.hi[0]) break;
      if (
        a.hi[1] < b.lo[1] ||
        b.hi[1] < a.lo[1] ||
        a.hi[2] < b.lo[2] ||
        b.hi[2] < a.lo[2]
      )
        continue;
      candidates++;
      assert.ok(!forbidden(q, a.facet, b.facet), a.id + " contacts " + b.id);
      if (a.added || b.added) organPairs++;
      if (a.added !== b.added) {
        if (!a.local || !b.local) nonlocalPairs++;
        const common = a.facet.ids.filter((i) => b.facet.ids.includes(i));
        assert.ok(
          common.every((i) => seam.has(i)),
          "unexpected contact with a retained indexed vertex",
        );
        if (common.length === 2) joins++;
      }
    }
  assert.equal(joins, 24);
  assert.ok(addedCount > 2000 && organPairs > 10000);
  return {
    pairs: (body.length * (body.length - 1)) / 2,
    candidates,
    addedCandidatePairs: organPairs,
    addedPairUniverse: (addedCount * (2 * body.length - addedCount - 1)) / 2,
    nonlocalCandidates: nonlocalPairs,
    ...crossGap(q),
    joins,
  };
}
test("whole combined mesh has no extra overlaps, exact in reference and emitted coordinates", (t) => {
  for (const p of [ingest.referencePosition, ingest.position])
    t.diagnostic(JSON.stringify({ type: p.constructor.name, ...audit(p) }));
});
test("moving the actual fourth stigma to a distinct retained or nonlocal vertex produces forbidden contact in both encodings", () => {
  const g = ingest.fourthGynoecium,
    apex = g.stigma.tip;
  const around = (i: number) =>
    ingest.faceIds.flatMap((_, j) =>
      ingest.index.subarray(3 * j, 3 * j + 3).includes(i) ? [tri(j)] : [],
    );
  const examples = [
    g.floorRim[4],
    ingest.fourthPerianth.corolla.innerRim[19],
    ingest.thirdGynoecium.stigma.tip,
    ingest.ports.fifth.rim[17],
  ];
  for (const p of [ingest.referencePosition, ingest.position])
    for (const i of examples) {
      const copy = p.slice();
      copy.set(p.subarray(3 * i, 3 * i + 3), 3 * apex);
      const q = quantize(copy);
      const contacts = around(i)
        .filter((face) => !face.includes(apex))
        .map((l) => triangle(q, l));
      const newOnes = around(apex)
        .filter((face) => !face.includes(i))
        .map((l) => triangle(q, l));
      assert.ok(
        newOnes.some((x) => contacts.some((y) => forbidden(q, x, y))),
        "mutated apex not detected at " + i,
      );
    }
});

test("an actual third anther edge relocated through the interior of an actual fourth organ face fails both exact guards", () => {
  const stamen = ingest.thirdAndroecium.stamens[2],
    moving = stamen.apex,
    fixed = stamen.anther.at(-1)![1];
  const target = ingest.faceIds.indexOf(n + "stigma/f/tip/3");
  assert.ok(
    target >= 0 &&
      ingest.faceIds.some(
        (id, i) =>
          id.startsWith(thirdStamen) &&
          tri(i).includes(moving) &&
          tri(i).includes(fixed),
      ),
  );
  function strictlyPierces(a: Q, b: Q, f: Facet) {
    const x = f.signs(a),
      y = f.signs(b);
    if (x[0] * y[0] >= 0n) return false;
    const wa = y[0] < 0n ? -y[0] : y[0],
      wb = x[0] < 0n ? -x[0] : x[0];
    return x.slice(2).every((weight, j) => wa * weight + wb * y[2 + j] > 0n);
  }
  for (const p of [ingest.referencePosition, ingest.position]) {
    const ids = tri(target);
    const original = quantize(p);
    assert.ok(
      !clip(original[fixed], original[moving], triangle(original, ids)),
    );
    const sample = [0, 1, 2].map((k) =>
      ids.reduce((a, i) => a + p[3 * i + k] / 3, 0),
    );
    const distorted = p.slice();
    const across = sample.map((x, k) => x + 0.125 * (x - p[3 * fixed + k]));
    distorted.set(across, 3 * moving);
    const q = quantize(distorted),
      face = triangle(q, ids);
    assert.ok(
      strictlyPierces(q[fixed], q[moving], face),
      "fixture did not cross the strict face interior",
    );
    const around = ingest.faceIds.flatMap((id, f) => {
      if (!id.startsWith(thirdStamen)) return [];
      const ids = tri(f);
      return ids.includes(moving) && ids.includes(fixed)
        ? [triangle(q, ids)]
        : [];
    });
    assert.ok(around.some((t) => forbidden(q, t, face)));
    assert.throws(() => crossGap(q), /depth separation lost/);
  }
});
