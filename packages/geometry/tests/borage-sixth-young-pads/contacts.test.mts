import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFifthYoungIncludedCorolla } from "../../src/borage/fifth-young-included-corolla/index.mjs";
import { buildBorageSixthYoungPads } from "../../src/borage/sixth-young-pads/index.mjs";

type V = [number, number, number];
type I = [bigint, bigint, bigint];
type P = Float64Array | Float32Array;
const m = buildBorageSixthYoungPads(),
  prior = buildBorageFifthYoungIncludedCorolla();
const ns = "borage-original/cluster/6/",
  stem = ns + "corolla",
  own = ns + "immature-staminal-pad/";
const fresh = (f: number) => m.faceOwners[f].startsWith(own);
const corner = (f: number, idx = m.index): V => [
  idx[3 * f],
  idx[3 * f + 1],
  idx[3 * f + 2],
];
const next = (i: number) => (i + 1) % 3;
const at = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const subF = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossF = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dotF = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V) => Math.hypot(...a);
const R = 0.0085;
const owner = (f: number) =>
  fresh(f) ? Number(m.faceOwners[f].slice(own.length)) : -1;
const rim = new Map(
  m.sixthYoungPads.pads.flatMap(({ rim }, k) =>
    rim.map((i) => [i, k] as const),
  ),
);
function tetra(p: P, x: V) {
  const offset: V = [0.34, -0.07, 0.04];
  const [a, b, c] = x.map((i) => subF(at(p, i), offset));
  return dotF(a, crossF(b, c)) / 6;
}
function topology(p: P, index = m.index) {
  const links = Array.from(
    { length: m.vertexIds.length },
    () => new Map<number, number>(),
  );
  const edges = new Map<
    number,
    { a: number; b: number; f: number; uses: number }
  >();
  const normals: V[] = [];
  const padDeltas = Array<number>(5).fill(0);
  const welds = Array<number>(5).fill(0);
  const perPad = Array<number>(5).fill(0);
  let minAngle = Infinity,
    minAltitude = Infinity,
    minTwiceArea = Infinity,
    maxSeam = 0,
    maxBend = 0,
    total = 0;
  for (const [f, id] of m.faceIds.entries()) {
    const t = corner(f, index),
      [a, b, c] = t.map((i) => at(p, i));
    const u = subF(b, a),
      v = subF(c, b),
      w = subF(a, c),
      n = crossF(u, v),
      S = len(n);
    assert.ok(S > 0, "degenerate " + id);
    normals.push(n);
    const v0 = tetra(p, t);
    total += v0;
    if (fresh(f)) {
      const k = owner(f),
        A = len(u),
        B = len(v),
        C = len(w);
      perPad[k]++;
      padDeltas[k] += v0;
      minAngle = Math.min(
        minAngle,
        (180 * Math.asin(S / Math.max(A * B, B * C, C * A))) / Math.PI,
      );
      minAltitude = Math.min(minAltitude, S / Math.max(A, B, C));
      minTwiceArea = Math.min(minTwiceArea, S / R ** 2);
      if (f < prior.faceIds.length)
        padDeltas[k] -= tetra(p, corner(f, prior.index));
    }
    for (const [i, a] of t.entries()) {
      const b = t[next(i)],
        c = t[next(next(i))];
      assert.ok(links[a] && !links[a].has(b), "wrong directed vertex link");
      links[a].set(b, c);
      const key = Math.min(a, b) * 65536 + Math.max(a, b),
        e = edges.get(key);
      if (!e) {
        edges.set(key, { a, b, f, uses: 1 });
        continue;
      }
      assert.ok(
        e.uses === 1 && e.a === b && e.b === a,
        "unpaired opposite halfedge",
      );
      e.uses++;
      if (!fresh(f) && !fresh(e.f)) continue;
      const p = normals[e.f],
        phi = (180 * Math.atan2(len(crossF(n, p)), dotF(n, p))) / Math.PI;
      if (fresh(f) && fresh(e.f)) {
        assert.equal(owner(f), owner(e.f));
        maxBend = Math.max(maxBend, phi);
      } else {
        const k = owner(fresh(f) ? f : e.f);
        assert.ok(rim.get(a) === k && rim.get(b) === k);
        assert.equal(m.faceOwners[fresh(f) ? e.f : f], stem);
        welds[k]++;
        maxSeam = Math.max(maxSeam, phi);
      }
    }
  }
  assert.ok(
    [...edges.values()].every((x) => x.uses === 2),
    "open edge",
  );
  assert.deepEqual(welds, Array<number>(5).fill(6));
  assert.deepEqual(perPad, Array<number>(5).fill(102));
  for (const link of links) {
    const first = link.keys().next().value;
    assert.ok(first !== undefined, "unused vertex");
    let i = first,
      count = 0;
    do {
      const k = link.get(i);
      assert.ok(k !== undefined && ++count <= link.size, "broken link");
      i = k;
    } while (i !== first);
    assert.equal(count, link.size, "pinched link");
  }
  const seen = new Set([0]);
  for (const i of seen) for (const j of links[i].keys()) seen.add(j);
  assert.equal(seen.size, links.length);
  assert.equal(links.length - edges.size + m.faceIds.length, 2);
  const addedVolumes = padDeltas.map((x) => x / R ** 3);
  assert.ok(
    total > 0 && addedVolumes.every((x) => x > 0.000025),
    "collapsed pad tissue: " + addedVolumes,
  );
  const q = {
    type: p.constructor.name,
    V: links.length,
    E: edges.size,
    F: m.faceIds.length,
    total,
    minAngle,
    minAltitude,
    minTwiceArea,
    maxSeam,
    maxBend,
    addedVolumes,
    welds,
  };
  assert.ok(
    minAngle >= 12 &&
      minAltitude > 0.000028 &&
      minTwiceArea > 0.00002 &&
      maxSeam < 32 &&
      maxBend < 55,
    "pad facet quality " + JSON.stringify(q),
  );
  return q;
}
test("five real pads add positive tissue to one outward genus-zero shell without slivers or sharp seats", (t) => {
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

type Box = { f: number; q: V; lo: V; hi: V; added: boolean; pad: number };
function box(p: P, f: number): Box {
  const q = corner(f),
    P = q.map((i) => at(p, i));
  return {
    f,
    q,
    lo: [0, 1, 2].map((d) => Math.min(...P.map((a) => a[d]))) as V,
    hi: [0, 1, 2].map((d) => Math.max(...P.map((a) => a[d]))) as V,
    added: fresh(f),
    pad: owner(f),
  };
}
function disjointFifth(p: P) {
  let n = 0,
    fifth = 0,
    xmax = -Infinity,
    xmin = Infinity;
  for (const [f, id] of m.faceIds.entries()) {
    const well = id.startsWith(own),
      b = id.startsWith("borage-original/cluster/5/");
    if (well) {
      n++;
      for (const i of corner(f)) xmax = Math.max(xmax, p[i * 3]);
    }
    if (b) {
      fifth++;
      for (const i of corner(f)) xmin = Math.min(xmin, p[i * 3]);
    }
  }
  assert.deepEqual([n, fifth], [510, 5688]);
  assert.ok(
    xmin - xmax > 0.17,
    "fifth body slab not separated from sixth pads",
  );
  return { gap: xmin - xmax, pairs: n * fifth };
}
test("whole actual Float64 and Float32 shells have no contact outside indexed simplices", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const boxes = m.faceIds
      .map((_, f) => box(p, f))
      .sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);
    const points = Array.from({ length: m.vertexIds.length }, (_, i) =>
      dyadic(at(p, i)),
    );
    const data = new Map<number, Simplex>();
    function exact(a: Box) {
      let q = data.get(a.f);
      if (!q) {
        q = exactTriangle((i) => points[i], a.q);
        data.set(a.f, q);
      }
      return q;
    }
    let candidates = 0,
      newCandidates = 0,
      mixed = 0,
      opposite = 0,
      crossFifth = 0,
      crossPeer = 0;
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
        candidates++;
        if (a.added || b.added) newCandidates++;
        assert.ok(
          !forbidden(exact(a), exact(b)),
          m.faceIds[a.f] + " intersects " + m.faceIds[b.f],
        );
        if (a.added && b.added && a.pad !== b.pad) crossPeer++;
        if (a.added === b.added) continue;
        mixed++;
        const older = a.added ? b : a,
          n = a.added ? a.pad : b.pad;
        if (m.faceIds[older.f].startsWith("borage-original/cluster/5/"))
          crossFifth++;
        const shared = a.q.filter((i) => b.q.includes(i));
        assert.ok(
          shared.every((i) => rim.get(i) === n),
          "new pad welded to foreign tissue",
        );
        if (shared.length === 2) {
          opposite++;
          assert.equal(m.faceOwners[older.f], stem);
        }
      }
    assert.ok(
      candidates > newCandidates && newCandidates > 2000 && mixed > 100,
    );
    assert.deepEqual([opposite, crossFifth, crossPeer], [30, 0, 0]);
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        pairs: (boxes.length * (boxes.length - 1)) / 2,
        candidates,
        newCandidates,
        mixed,
        opposite,
        crossFifth,
        crossPeer,
        fifth: disjointFifth(p),
        peerUniverse: 10 * 102 ** 2,
      }),
    );
  }
});
test("real pad, rim, old stigma, old rolled lip and fifth shape accept legal contact only", () => {
  const s = m.faceIds.indexOf(own + "0/f/crest/2");
  const peer = m.faceIds.indexOf(own + "3/f/shoulder/2/7");
  const targets = [
    peer,
    m.faceIds.indexOf(stem + "/f/hollow/11/4/b"),
    m.faceIds.findIndex((id) => id.startsWith(stem + "/f/lip/6/7/")),
    m.faceIds.indexOf("borage-original/cluster/4/gynoecium/stigma/f/tip/3"),
    m.faceIds.indexOf(
      "borage-original/cluster/5/young-corolla/lip/f/band/3/27",
    ),
  ];
  assert.ok(s >= 0 && targets.every((f) => f >= 0));
  const a = corner(s),
    bad = m.index.slice();
  bad.set([a[0], a[2], a[1]], 3 * s);
  assert.throws(() => topology(m.referencePosition, bad), /link|opposite/);
  for (const p of [m.referencePosition, m.position]) {
    const exact = (P: P, f: number) =>
      exactTriangle((i) => dyadic(at(P, i)), corner(f));
    assert.ok(a.every((i) => !corner(peer).includes(i)));
    const frozen = p.slice();
    frozen.set(at(p, corner(peer)[0]), 3 * a[1]);
    assert.ok(
      forbidden(exact(frozen, s), exact(p, peer)),
      "real off-index peer coincidence missed",
    );
    for (const f of targets) {
      assert.ok(!forbidden(exact(p, s), exact(p, f)));
      const tri = corner(f),
        origin = at(p, a[0]);
      const c = [0, 1, 2].map(
        (j) => tri.reduce((s, i) => s + p[3 * i + j], 0) / 3,
      );
      const moved = p.slice();
      moved.set(
        c.map((x, i) => x + (x - origin[i]) / 6),
        3 * a[1],
      );
      const shape = exact(moved, s),
        t = exact(p, f);
      assert.ok(
        pierces(shape.q[0], shape.q[1], t),
        "mutant missed real triangle interior " + m.faceIds[f],
      );
      assert.ok(forbidden(shape, t));
      if (f === targets.at(-1))
        assert.throws(() => disjointFifth(moved), /slab not separated/);
    }
  }
});
