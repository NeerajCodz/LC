import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageSecondMaturePerianth } from "../../src/borage/second-mature-perianth/index.mjs";
import { buildBorageSecondMatureGynoecium } from "../../src/borage/second-mature-gynoecium/index.mjs";
import { openSecondFloor } from "../../src/borage/second-mature-gynoecium/transplant.mjs";

type M = ReturnType<typeof buildBorageSecondMatureGynoecium>;
type P = Float64Array | Float32Array;
type V = [number, number, number];
const prior = buildBorageSecondMaturePerianth();
const {
  clusters: [, , tip],
  pedicels: [, stem],
} = borageFrames();
const c = tip.position,
  R = stem.endRadius;
const baseV = prior.vertexIds.length,
  baseF = prior.faceIds.length - 24,
  first = 24766,
  dead = 9438;
const rim = Array.from({ length: 24 }, (_, i) => 12415 + i);
const ns = "borage-original/cluster/2/gynoecium";
const pt = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a: V) => Math.hypot(...a),
  unit = (a: V) => mul(a, 1 / len(a));
const n = unit(tip.basis[1]),
  h = (v: V) => dot(sub(v, c), n) / R;
const radial = (v: V) => sub(sub(v, c), mul(n, h(v) * R));
const r = (p: V) => len(radial(p)) / R;
const u = unit(
    radial(pt(prior.referencePosition, prior.secondPerianth.mountRim[0])),
  ),
  v = cross(n, u);
const pose = (h: number, r = 0, a = 0) =>
  add(
    c,
    mul(
      add(mul(n, h), mul(add(mul(u, Math.cos(a)), mul(v, Math.sin(a))), r)),
      R,
    ),
  );
const center = (p: P, r: number[]) =>
  mul(
    r.reduce<V>((a, i) => add(a, pt(p, i)), [0, 0, 0]),
    1 / r.length,
  );
const key = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);

function preserve(m: M) {
  assert.deepEqual(m.secondGynoecium.floorRim, rim);
  assert.equal(m.secondGynoecium.stigma.tip, dead);
  assert.equal(m.vertexIds[dead], ns + "/stigma/v/tip");
  assert.equal(m.vertexOwners[dead], ns + "/stigma");
  for (const k of ["position", "referencePosition"] as const) {
    assert.deepEqual(
      m[k].subarray(0, 3 * dead),
      prior[k].subarray(0, 3 * dead),
    );
    assert.deepEqual(
      m[k].subarray(3 * (dead + 1), 3 * baseV),
      prior[k].subarray(3 * (dead + 1)),
    );
  }
  for (const k of ["vertexIds", "vertexOwners"] as const) {
    assert.deepEqual(m[k].slice(0, dead), prior[k].slice(0, dead));
    assert.deepEqual(m[k].slice(dead + 1, baseV), prior[k].slice(dead + 1));
  }
  assert.deepEqual(
    m.index.subarray(0, 3 * baseF),
    new Uint16Array([
      ...prior.index.subarray(0, 3 * first),
      ...prior.index.subarray(3 * (first + 24)),
    ]),
  );
  for (const k of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(m[k].slice(0, baseF), [
      ...prior[k].slice(0, first),
      ...prior[k].slice(first + 24),
    ]);
  const { proofFloor, ...oldPerianth } = prior.secondPerianth;
  assert.deepEqual(proofFloor, { center: dead, rim });
  assert.deepEqual(m.secondPerianth, oldPerianth);
  assert.ok(!m.vertexIds.includes(prior.vertexIds[dead]));
  assert.ok(
    m.faceIds.every(
      (id) =>
        !id.startsWith("borage-original/cluster/2/receptacle/f/proof-floor/"),
    ),
    "second proof floor retained",
  );
  for (const k of [
    "ports",
    "calyx",
    "gynoecium",
    "corolla",
    "androecium",
    "faucalScales",
    "basalLeaf",
    "secondFork",
    "mouth",
    "throat",
    "axisSample",
    "landmarks",
    "tipClusterId",
  ] as const)
    assert.deepEqual(m[k], prior[k]);
}
test("remove only the second temporary floor and preserve all other encoding and anatomy metadata", () => {
  const m = buildBorageSecondMatureGynoecium();
  preserve(m);
  assert.ok(
    m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageSecondMatureGynoecium(), m);
});
test("moved floor rim, bad prior fan and retained proof cap fail", () => {
  const a = buildBorageSecondMaturePerianth();
  a.position[3 * rim[0]] += 0.0001;
  assert.throws(() => openSecondFloor(a), /second proof-floor rim/);
  const b = buildBorageSecondMaturePerianth();
  [b.index[3 * first + 1], b.index[3 * first + 2]] = [
    b.index[3 * first + 2],
    b.index[3 * first + 1],
  ];
  assert.throws(() => openSecondFloor(b), /second proof-floor fan/);
  const m = buildBorageSecondMatureGynoecium();
  m.faceIds.push(prior.faceIds[first]);
  m.faceOwners.push(prior.faceOwners[first]);
  assert.throws(() => preserve(m), /second proof floor retained/);
});

function winding(m: M, p: P, q: V) {
  let a = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const [x, y, z] = Array.from(m.index.subarray(i, i + 3)).map((i) =>
      sub(pt(p, i), q),
    );
    a +=
      2 *
      Math.atan2(
        dot(x, cross(y, z)),
        len(x) * len(y) * len(z) +
          dot(x, y) * len(z) +
          dot(x, z) * len(y) +
          dot(y, z) * len(x),
      );
  }
  return a / (4 * Math.PI);
}
function anatomy(m: M, p: P) {
  const a = m.secondGynoecium;
  assert.equal(a.lobes.length, 4);
  const z = (i: number) => h(pt(p, i)),
    r0 = (i: number) => r(pt(p, i));
  const insertion = z(a.style[0][a.style[0].length / 2]);
  const heights = [],
    radius = [];
  assert.ok(
    insertion >= 0.44 && insertion <= 0.49,
    "style not in the low basin",
  );
  for (const [i, l] of a.lobes.entries()) {
    assert.equal(l.owner, ns + "/ovary/lobe/" + i);
    assert.ok(l.crest.every((i) => m.vertexOwners[i] === l.owner));
    const peak = Math.max(...l.crest.map(z)),
      reach = Math.max(...l.crest.map(r0));
    heights.push(peak);
    radius.push(reach);
    assert.ok(peak >= 0.71 && peak <= 0.82 && reach > 0.47 && reach <= 0.58);
    assert.ok(
      peak - insertion > 0.19 &&
        peak - Math.max(...l.saddles.flat().map(z)) > 0.17,
      "no visible lobe saddle or gynobase",
    );
    assert.ok(
      reach - Math.max(...l.saddles.flat().map(r0)) > 0.14,
      "flattened lobe",
    );
    const mid = Math.PI / 18 + (i * Math.PI) / 2;
    assert.ok(
      Math.abs(winding(m, p, pose(0.54, 0.42, mid)) - 1) < 1e-9,
      "lobe hollow or missing",
    );
    assert.ok(
      Math.abs(winding(m, p, pose(0.54, 0.42, mid + Math.PI / 4))) < 1e-9,
      "lobes merge at their valley",
    );
  }
  assert.ok(
    Math.max(...heights) - Math.min(...heights) > 0.05,
    "lobes are cloned",
  );
  assert.ok(Math.max(...radius) - Math.min(...radius) > 0.03);
  let maxLean = 0;
  for (const row of a.style) {
    const x = center(p, row);
    maxLean = Math.max(maxLean, r(x));
    assert.ok(
      row.every(
        (i) =>
          m.vertexOwners[i] === ns + "/style" &&
          len(sub(pt(p, i), x)) / R < 0.073,
      ),
      "overwide style",
    );
    assert.ok(
      row.every((i) => len(sub(pt(p, i), x)) / R > 0.042),
      "pinched style",
    );
  }
  assert.ok(
    maxLean > 0.03 && maxLean < 0.055,
    "included style does not lean gently",
  );
  const stigmaH = z(a.stigma.tip),
    stigmaR = r0(a.stigma.tip);
  const crown = Math.max(...a.stigma.rings.flat().map(r0));
  assert.ok(
    stigmaH > 1.19 &&
      stigmaH <= 1.26 &&
      stigmaR < 0.055 &&
      crown < 0.15 &&
      crown > 0.09,
    "stigma not minute/included",
  );
  assert.ok(
    Math.abs(winding(m, p, pose(0.74)) - 1) < 1e-9,
    "former empty axis not occupied by the inserted style",
  );
  assert.ok(
    Math.abs(winding(m, p, pose(0.16)) - 1) < 1e-9,
    "lost receptacle tissue below the floor",
  );
  for (const z of [0.9, 1.15, 1.28, 1.6]) {
    for (let i = 0; i < 4; i++)
      assert.ok(
        Math.abs(winding(m, p, pose(z, 0.34, (i * Math.PI) / 2))) < 1e-9,
        "annular air witness blocked",
      );
    if (z >= 1.28)
      assert.ok(
        Math.abs(winding(m, p, pose(z))) < 1e-9,
        "air disk above stigma blocked",
      );
  }
  return { heights, radius, insertion, maxLean, stigmaH, stigmaR, crown };
}

function clip(p: V[], z: number, above: boolean) {
  const q: V[] = [];
  for (const [i, a] of p.entries()) {
    const b = p[(i + 1) % p.length],
      x = h(a),
      y = h(b),
      inside = (h: number) => (above ? h >= z : h <= z);
    if (inside(x)) q.push(a);
    if (inside(x) !== inside(y))
      q.push(add(a, mul(sub(b, a), (z - x) / (y - x))));
  }
  return q;
}
function clearance(m: M, p: P) {
  const bands = [
    [0.295, 0.31, 0.4, 0.36],
    [0.31, 0.345, 0.49, 0.38],
    [0.345, 0.4, 0.63, 0.48],
    [0.4, 0.85, 0.68, 0.58],
    [0.85, 1.275, 0.76, 0.15],
    [1.275, 4.1, 0.8, 0],
  ];
  const result = bands.map(() => ({ oldLower: Infinity, newUpper: 0 }));
  for (let f = 0; f < m.faceIds.length; f++) {
    const p0 = Array.from(m.index.subarray(3 * f, 3 * f + 3)).map((i) =>
      pt(p, i),
    );
    for (const [k, [low, high]] of bands.entries()) {
      const q = clip(clip(p0, low, true), high, false);
      if (!q.length) continue;
      if (f >= baseF)
        result[k].newUpper = Math.max(result[k].newUpper, ...q.map(r));
      else {
        const v = unit(q.reduce<V>((a, p) => add(a, radial(p)), [0, 0, 0]));
        result[k].oldLower = Math.min(
          result[k].oldLower,
          ...q.map((p) => dot(v, radial(p)) / R),
        );
      }
    }
  }
  for (const [k, b] of result.entries())
    assert.ok(
      b.oldLower > bands[k][2] && b.newUpper <= bands[k][3],
      "gynoecium blocks certified radial clearance in band " + k,
    );
  // Convex support separates the entire .22R–.60R annulus above .85R,
  // not just the winding witnesses at a few directions.
  return result;
}

function topology(m: M, p: P) {
  const nv = p.length / 3,
    nf = m.index.length / 3;
  assert.equal(m.vertexIds.length, nv);
  assert.equal(m.vertexOwners.length, nv);
  assert.equal(m.faceIds.length, nf);
  assert.equal(m.faceOwners.length, nf);
  assert.equal(new Set(m.vertexIds).size, nv);
  assert.equal(new Set(m.faceIds).size, nf);
  const seam = new Set(rim.map((i, k) => key(i, rim[(k + 1) % rim.length])));
  const inc = new Map<string, number>(),
    links = Array.from({ length: nv }, () => new Map<number, number>());
  const owners = new Set([
    ns + "/gynobase",
    ns + "/style",
    ns + "/stigma",
    ...m.secondGynoecium.lobes.map((l) => l.owner),
  ]);
  const seen = new Set<string>();
  let vol = 0,
    minAngle = 180,
    minAltitude = Infinity;
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3)),
      owner = m.faceOwners[f];
    assert.ok(new Set(ids).size === 3 && ids.every((i) => i < nv));
    const [x, y, z] = ids.map((i) => sub(pt(p, i), c)),
      area2 = len(cross(sub(y, x), sub(z, x)));
    assert.ok(area2 > 0);
    vol += dot(x, cross(y, z));
    if (f >= baseF) {
      assert.ok(
        owners.has(owner) && m.faceIds[f].startsWith(owner + "/f/"),
        "wrong second organ owner",
      );
      assert.ok(
        ids.every((i) => i === dead || i >= baseV || rim.includes(i)),
        "non-floor vertex reused",
      );
      seen.add(owner);
    }
    for (let j = 0; j < 3; j++) {
      const i = ids[j],
        k = ids[(j + 1) % 3],
        l = ids[(j + 2) % 3],
        e = key(i, k),
        prev = inc.get(e);
      if (f >= baseF && prev !== undefined && prev < baseF)
        assert.ok(seam.delete(e), "wrong floor seam");
      inc.set(e, f);
      assert.ok(!links[i].has(k), "repeated directed edge");
      links[i].set(k, l);
      if (f < baseF) continue;
      const a = sub(pt(p, k), pt(p, i)),
        b = sub(pt(p, l), pt(p, i));
      minAngle = Math.min(
        minAngle,
        (Math.atan2(len(cross(a, b)), dot(a, b)) * 180) / Math.PI,
      );
      minAltitude = Math.min(minAltitude, area2 / len(a));
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const a = link.keys().next().value!;
    let j = a;
    for (let b = 1; b <= link.size; b++) {
      assert.ok(links[j].has(i), "unpaired directed edge");
      j = link.get(j)!;
      assert.ok(
        j !== undefined && (j !== a || b === link.size),
        "split vertex link",
      );
    }
    assert.equal(j, a);
  }
  const vis = new Set([0]);
  for (const i of vis) for (const j of links[i].keys()) vis.add(j);
  assert.equal(vis.size, nv);
  assert.equal(nv - inc.size + nf, 2);
  assert.equal(seam.size, 0);
  assert.equal(seen.size, 7);
  assert.ok(
    vol > 0 && minAngle >= 10 && minAltitude > 0.003 * R,
    "poor inserted triangle: " + minAngle,
  );
  return { v: nv, e: inc.size, f: nf, volume: vol / 6, minAngle, minAltitude };
}
test("four unequal lobes, inset leaning style and real annular air space on a single outward surface", (t) => {
  const m = buildBorageSecondMatureGynoecium();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(m, p),
        ...anatomy(m, p),
        bands: clearance(m, p),
      }),
    );
});
test("reject sideways floor attachment, apical-style mutant and intrusive annular plug", () => {
  const m = buildBorageSecondMatureGynoecium(),
    p = m.position;
  const f = 3 * baseF;
  const saved = m.index[f];
  m.index[f] = rim[4];
  assert.throws(
    () => topology(m, p),
    /wrong floor seam|repeated directed edge|unpaired directed edge|split vertex link/,
  );
  m.index[f] = saved;
  const high = p.slice();
  for (const i of m.secondGynoecium.style[0])
    high.set(add(pt(p, i), mul(n, 0.26 * R)), 3 * i);
  assert.throws(() => anatomy(m, high), /style not in the low basin/);
  const plug = p.slice();
  plug.set(pose(1.1, 0.45, 0.5), 3 * m.secondGynoecium.stigma.tip);
  assert.throws(() => clearance(m, plug), /blocks certified radial clearance/);
});
test("flattening the four different crest heights to one clone signature is caught", () => {
  const m = buildBorageSecondMatureGynoecium(),
    p = m.position.slice();
  for (const { crest } of m.secondGynoecium.lobes) {
    const z = Math.max(...crest.map((i) => h(pt(p, i))));
    for (const i of crest) {
      const q = pt(p, i);
      if (h(q) > 0.7) p.set(add(q, mul(n, (0.76 - z) * R)), 3 * i);
    }
  }
  assert.throws(() => anatomy(m, p), /lobes are cloned/);
});
