import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageSixthYoungBud } from "../../src/borage/sixth-young-bud/index.mjs";
import { buildBorageFifthYoungIncludedCorolla } from "../../src/borage/fifth-young-included-corolla/index.mjs";

type I = [bigint, bigint, bigint];
type V = [number, number, number];
type P = Float64Array | Float32Array;
const m = buildBorageFifthYoungIncludedCorolla(),
  old = buildBorageSixthYoungBud();
const own = "borage-original/cluster/5/young-corolla/";
const lining = "borage-original/cluster/5/receptacle/lining";
const floor = "borage-original/cluster/5/receptacle/chamber-floor";
const fourth = "borage-original/cluster/4/corolla/faucal-scale/";
const fifth = "borage-original/cluster/5/";
const sixth = "borage-original/cluster/6/";

const A = new Set(m.fifthIncludedCorolla.mount.outer),
  B = new Set(m.fifthIncludedCorolla.mount.inner);
const mount = new Set([...A, ...B]);
const newFace = (f: number) => m.faceIds[f].startsWith(own);
const corners = (f: number, index = m.index): V => [
  index[3 * f],
  index[3 * f + 1],
  index[3 * f + 2],
];
const at = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const vector = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const outer = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot3 = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V) => Math.hypot(...a);
const edgeKey = (i: number, j: number) =>
  Math.min(i, j) * 65536 + Math.max(i, j);
const next = (i: number) => (i + 1) % 3;
const degree = 180 / Math.PI;
const O: V = [0.53, -0.04, 0.09];
function volume(p: P, q: V) {
  const [a, b, c] = q.map((i) => vector(at(p, i), O));
  return dot3(a, outer(b, c)) / 6;
}
function topology(p: P, index = m.index) {
  const links = Array.from(
    { length: m.vertexIds.length },
    () => new Map<number, number>(),
  );
  const edges = new Map<
    number,
    { a: number; b: number; f: number; visits: number }
  >();
  const patchEdges = new Set<number>(),
    patchVertices = new Set<number>();
  const normals: V[] = [];
  let vol = 0,
    addedVolume = 0,
    areaCount = 0;
  let minAngle = Infinity,
    minAltitude = Infinity,
    wallBend = 0,
    outerBend = 0,
    innerBend = 0,
    seamA = 0,
    seamB = 0;
  for (const [f, id] of m.faceIds.entries()) {
    const q = corners(f, index),
      [a, b, c] = q.map((i) => at(p, i));
    const u = vector(b, a),
      v = vector(c, b),
      w = vector(a, c),
      n = outer(u, v),
      s = len(n);
    assert.ok(s > 0, "flat face " + id);
    normals.push(n);
    const dv = volume(p, q);
    vol += dv;
    if (newFace(f)) {
      areaCount++;
      addedVolume += dv;
      const x = len(u),
        y = len(v),
        z = len(w);
      minAngle = Math.min(
        minAngle,
        degree * Math.asin(s / Math.max(x * y, y * z, z * x)),
      );
      minAltitude = Math.min(minAltitude, s / Math.max(x, y, z));
      for (const [j, k] of q.entries()) {
        patchVertices.add(k);
        patchEdges.add(edgeKey(k, q[next(j)]));
      }
    }
    for (const [k, a] of q.entries()) {
      const b = q[next(k)],
        c = q[next(next(k))];
      assert.ok(links[a] && !links[a].has(b), "duplicate directed vertex link");
      links[a].set(b, c);
      const key = edgeKey(a, b),
        e = edges.get(key);
      if (!e) {
        edges.set(key, { a, b, f, visits: 1 });
        continue;
      }
      assert.ok(
        e.visits === 1 && e.a === b && e.b === a,
        "wrong opposite halfedge",
      );
      e.visits++;
      const isNew = newFace(e.f),
        other = newFace(f);
      if (!isNew && !other) continue;
      const angle =
        degree * Math.atan2(len(outer(n, normals[e.f])), dot3(n, normals[e.f]));
      if (isNew && other) wallBend = Math.max(wallBend, angle);
      else if (A.has(a) && A.has(b)) {
        seamA++;
        outerBend = Math.max(outerBend, angle);
      } else if (B.has(a) && B.has(b)) {
        seamB++;
        innerBend = Math.max(innerBend, angle);
      } else throw new Error("false included annulus boundary");
    }
  }
  assert.ok(
    [...edges.values()].every((x) => x.visits === 2),
    "open boundary in composite",
  );
  for (const link of links) {
    const start = link.keys().next().value;
    assert.ok(start !== undefined, "unused vertex");
    let q = start,
      n = 0;
    do {
      const k = link.get(q);
      assert.ok(k !== undefined && ++n <= link.size, "broken cyclic link");
      q = k;
    } while (q !== start);
    assert.equal(n, link.size, "pinched cyclic link");
  }
  const seen = new Uint8Array(links.length),
    queue = [0];
  seen[0] = 1;
  while (queue.length)
    for (const i of links[queue.pop()!].keys()) {
      if (seen[i]) continue;
      seen[i] = 1;
      queue.push(i);
    }
  assert.ok(seen.every(Boolean), "disconnected shell");
  assert.equal(links.length - edges.size + m.faceIds.length, 2);
  assert.equal(patchVertices.size - patchEdges.size + areaCount, 0);
  assert.deepEqual(
    [areaCount, patchVertices.size, patchEdges.size, seamA, seamB],
    [1968, 1008, 2976, 24, 24],
  );
  const retired = old.faceIds.reduce(
    (sum, id, f) =>
      id.startsWith(lining + "/f/inner/21/")
        ? sum + volume(p, corners(f, old.index))
        : sum,
    0,
  );
  assert.ok(
    vol > 0 && addedVolume - retired > 2e-8,
    "inverted or zero included tissue volume",
  );
  assert.ok(
    minAngle > 12 && minAltitude > 0.000085,
    "sliver in the inboard fold",
  );
  assert.ok(
    wallBend < 75 && outerBend < 2 && innerBend < 2,
    "sharp kink or inverted seam",
  );
  return {
    type: p.constructor.name,
    V: links.length,
    E: edges.size,
    F: m.faceIds.length,
    seamA,
    seamB,
    minAngle,
    minAltitude,
    wallBend,
    outerBend,
    innerBend,
    volume: vol,
    addedTissue: addedVolume - retired,
  };
}
test("both real rims have 24 outward mates on one completely used positive shell", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(JSON.stringify(topology(p)));
});
const sub = (a: I, b: I): I => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: I, b: I) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: I, b: I): I => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function dyadic(a: V): I {
  // Multiplying by a power of two is exact here. BigInt refuses data that
  // cannot be represented at the common scale; there is no rounded input.
  return a.map((x) => BigInt(x * 2 ** 128)) as I;
}
function exactTriangle(point: (i: number) => I, index: V) {
  const q = index.map(point);
  const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
  assert.ok(dot(n, n) > 0n, "degenerate exact triangle");
  const sides = q.map((a, i) => cross(n, sub(q[next(i)], a)));
  function where(p: I) {
    const h = dot(n, sub(p, q[0]));
    return [h, -h, ...sides.map((s, i) => dot(s, sub(p, q[i])))];
  }
  return { index, q, where };
}
type Simplex = ReturnType<typeof exactTriangle>;

function exactReaches(a: Simplex, b: Simplex) {
  const halfspaces = a.q.map(b.where);
  for (let i = 0; i < 3; i++) {
    const j = next(i),
      start = b.index.includes(a.index[i]),
      end = b.index.includes(a.index[j]);
    if (start && end) continue;
    let left = 0n,
      ld = 1n,
      right = 1n,
      rd = 1n;
    for (let k = 0; k < 5; k++) {
      const g = halfspaces[i][k],
        h = halfspaces[j][k];
      if (g < 0n && h < 0n) {
        left = 2n;
        ld = 1n;
        break;
      }
      if (g < 0n && -g * ld > (h - g) * left) {
        left = -g;
        ld = h - g;
      }
      if (h < 0n && g * rd < (g - h) * right) {
        right = g;
        rd = g - h;
      }
    }
    if (left * rd > right * ld) continue;
    if (start && right === 0n) continue;
    if (end && left === ld) continue;
    return true;
  }
  return false;
}
function forbidden(a: Simplex, b: Simplex) {
  return (
    a.index.every((i) => b.index.includes(i)) ||
    exactReaches(a, b) ||
    exactReaches(b, a)
  );
}
function pierces(a: I, b: I, t: Simplex) {
  const u = t.where(a),
    v = t.where(b);
  const abs = (x: bigint) => (x < 0n ? -x : x);
  return (
    u[0] * v[0] < 0n &&
    [2, 3, 4].every((k) => u[k] * abs(v[0]) + v[k] * abs(u[0]) > 0n)
  );
}

type Box = { f: number; q: V; lo: V; hi: V; isNew: boolean };
function box(p: P, f: number): Box {
  const q = corners(f),
    points = q.map((i) => at(p, i));
  const lo = [0, 1, 2].map((a) => Math.min(...points.map((x) => x[a]))) as V;
  const hi = [0, 1, 2].map((a) => Math.max(...points.map((x) => x[a]))) as V;
  return { f, q, lo, hi, isNew: newFace(f) };
}
function separatedEarlier(p: P) {
  let xIncluded = Infinity,
    x5 = Infinity,
    x6 = -Infinity;
  let y5 = -Infinity,
    y4 = Infinity;
  let nIncluded = 0,
    n5 = 0,
    n6 = 0,
    n4 = 0;
  for (const [f, id] of m.faceIds.entries()) {
    const crown = newFace(f),
      b5 = id.startsWith(fifth),
      b6 = id.startsWith(sixth);
    const oldFourth = id.startsWith(fourth);
    assert.equal(crown, m.faceOwners[f].startsWith(own));
    assert.equal(b6, m.faceOwners[f].startsWith(sixth));
    if (crown) {
      nIncluded++;
      for (const i of corners(f)) {
        xIncluded = Math.min(xIncluded, p[3 * i]);
        y5 = Math.max(y5, p[3 * i + 1]);
      }
    }
    if (b5) {
      n5++;
      for (const i of corners(f)) x5 = Math.min(x5, p[3 * i]);
    }
    if (b6) {
      n6++;
      for (const i of corners(f)) x6 = Math.max(x6, p[3 * i]);
    }
    if (oldFourth) {
      n4++;
      for (const i of corners(f)) y4 = Math.min(y4, p[3 * i + 1]);
    }
  }
  assert.deepEqual([nIncluded, n5, n6, n4], [1968, 5688, 9520, 1930]);
  const sixthToIncludedX = xIncluded - x6,
    sixthToWholeFifthX = x5 - x6;
  const fourthFaucalYGap = y4 - y5;
  // Every world coordinate of a triangle lies between its actual binary
  // endpoint values. These intervals use the full real sixth (not its
  // retired proof disk) and the actually composed fifth.
  assert.ok(
    sixthToIncludedX > 0.18 &&
      sixthToWholeFifthX > 0.17 &&
      fourthFaucalYGap > 0.12,
    "actual earlier bud slabs overlap or lost a strict axis gap",
  );
  return {
    sixthToIncludedX,
    sixthToWholeFifthX,
    includedBySixthPairs: nIncluded * n6,
    wholeFifthBySixthPairs: n5 * n6,
    fourthFaucalYGap,
    fourthFaucalPairs: nIncluded * n4,
  };
}
test("both encoded complete meshes have no triangle contact outside their shared indexed simplices", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const boxes = m.faceIds
      .map((_, f) => box(p, f))
      .sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);
    const points = Array.from({ length: m.vertexIds.length }, (_, i) =>
      dyadic(at(p, i)),
    );
    const cache = new Map<number, Simplex>();
    function exact(a: Box) {
      let v = cache.get(a.f);
      if (!v) {
        v = exactTriangle((i) => points[i], a.q);
        cache.set(a.f, v);
      }
      return v;
    }
    let total = 0,
      fresh = 0,
      oldNew = 0,
      meetA = 0,
      meetB = 0;
    const sides: Record<string, number> = {};
    for (const [i, a] of boxes.entries())
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (b.lo[0] > a.hi[0]) break;
        if (
          a.lo[1] > b.hi[1] ||
          b.lo[1] > a.hi[1] ||
          a.lo[2] > b.hi[2] ||
          b.lo[2] > a.hi[2]
        )
          continue;
        total++;
        if (a.isNew || b.isNew) fresh++;
        assert.ok(
          !forbidden(exact(a), exact(b)),
          m.faceIds[a.f] + " intersects " + m.faceIds[b.f],
        );
        if (a.isNew === b.isNew) continue;
        oldNew++;
        const old = a.isNew ? b : a,
          owner = m.faceOwners[old.f];
        sides[owner] = (sides[owner] ?? 0) + 1;
        const shared = a.q.filter((i) => b.q.includes(i));
        assert.ok(
          shared.every((i) => mount.has(i)),
          "unintended indexed simplex with retained tissue",
        );
        if (shared.length !== 2) continue;
        if (shared.every((i) => A.has(i))) {
          assert.equal(owner, lining);
          meetA++;
        } else if (shared.every((i) => B.has(i))) {
          assert.equal(owner, floor);
          meetB++;
        } else throw new Error("mixed old annular seam");
      }
    assert.deepEqual([meetA, meetB], [24, 24]);
    assert.ok(total > fresh && fresh > 10000 && oldNew > 150);
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        allPairs: (boxes.length * (boxes.length - 1)) / 2,
        total,
        fresh,
        oldNew,
        meetA,
        meetB,
        sides,
        ...separatedEarlier(p),
      }),
    );
  }
});
test("genuine source-triangle reversal, an off-index floor touch, and strict old-tissue crossings are rejected", () => {
  const f = m.faceIds.indexOf(own + "lip/f/band/3/27");
  const g = m.faceIds.indexOf(lining + "/f/inner/17/51");
  const h = m.faceIds.indexOf(floor + "/f/fan/8");
  assert.ok(f >= 0 && g >= 0 && h >= 0);
  const q = corners(f),
    bad = m.index.slice();
  bad.set([q[0], q[2], q[1]], 3 * f);
  assert.throws(
    () => topology(m.referencePosition, bad),
    /link|opposite halfedge/,
  );
  for (const p of [m.referencePosition, m.position]) {
    const copy = p.slice(),
      center = m.youngBudFifth.floor.center;
    copy.set(at(p, center), 3 * q[1]);
    const actual = (coords: P, f: number) =>
      exactTriangle((i) => dyadic(at(coords, i)), corners(f));
    assert.ok(!forbidden(actual(p, f), actual(p, h)));
    assert.ok(forbidden(actual(copy, f), actual(p, h)));
    for (const j of [g, h]) {
      const target = actual(p, j);
      const a = at(p, q[0]),
        centroid = [0, 1, 2].map(
          (k) => target.index.reduce((s, i) => s + p[3 * i + k], 0) / 3,
        );
      const shifted = p.slice();
      shifted.set(
        centroid.map((x, k) => x + (x - a[k]) / 8),
        3 * q[1],
      );
      const v = actual(shifted, f);
      assert.ok(
        pierces(v.q[0], v.q[1], target),
        "mutant missed actual retained interior",
      );
      assert.ok(forbidden(v, target));
    }
  }
});

test("strict actual fifth-included and sixth-lip piercings fail in both directions and precisions", () => {
  const f = m.faceIds.indexOf(own + "lip/f/band/3/27");
  const g = m.faceIds.findIndex((id) =>
    id.startsWith(sixth + "corolla/f/lip/3/"),
  );
  assert.ok(f >= 0 && g >= 0);
  for (const p of [m.referencePosition, m.position]) {
    for (const [u, v] of [
      [f, g],
      [g, f],
    ]) {
      const a = corners(u),
        b = corners(v);
      assert.ok(a.every((i) => !b.includes(i)));
      const exact = (q: P, f: V) => exactTriangle((i) => dyadic(at(q, i)), f);
      assert.ok(!forbidden(exact(p, a), exact(p, b)));
      const c = [0, 1, 2].map(
        (j) => b.reduce((s, i) => s + p[3 * i + j], 0) / 3,
      );
      const mutant = p.slice(),
        anchor = at(p, a[0]);
      mutant.set(
        c.map((x, j) => x + (x - anchor[j]) / 7),
        3 * a[1],
      );
      const t = exact(mutant, a),
        target = exact(p, b);
      assert.ok(
        pierces(t.q[0], t.q[1], target),
        "mutant missed the actual opposing flower's strict interior",
      );
      assert.ok(forbidden(t, target));
      assert.throws(() => separatedEarlier(mutant), /slabs overlap or lost/);
    }
  }
});
