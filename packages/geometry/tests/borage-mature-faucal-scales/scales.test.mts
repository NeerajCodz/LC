import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageMatureAndroecium } from "../../src/borage/mature-androecium/index.mjs";
import { buildBorageMatureFaucalScales } from "../../src/borage/mature-faucal-scales/index.mjs";
import { openScaleSlots } from "../../src/borage/mature-faucal-scales/transplant.mjs";

type M = ReturnType<typeof buildBorageMatureFaucalScales>;
type P = Float64Array | Float32Array;
type V = [number, number, number];
const old = buildBorageMatureAndroecium();
const {
  clusters: [, tip],
  pedicels: [pedicel],
} = borageFrames();
const c = tip.position,
  R = pedicel.endRadius;
const baseF = old.faceIds.length - 20,
  baseV = old.vertexIds.length;
const prefix = "borage-original/cluster/1/corolla/faucal-scale/";
const cuts = new Set(
  Array.from({ length: 5 }, (_, k) =>
    Array.from({ length: 4 }, (_, i) => 9074 + 24 * k + i),
  ).flat(),
);
const slots = Array.from({ length: 5 }, (_, k) => {
  const j = 6 + 12 * k,
    a = 4544,
    b = 4604;
  return [a + j, a + j - 1, b + j - 1, b + j, b + j + 1, a + j + 1];
});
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
const len = (v: V) => Math.hypot(...v),
  unit = (v: V) => mul(v, 1 / len(v));
const n = unit(tip.basis[1]);
const h = (v: V) => dot(sub(v, c), n) / R;
const radial = (v: V) => sub(sub(v, c), mul(n, h(v) * R));
const radius = (v: V) => len(radial(v)) / R;
const u = unit(radial(pt(old.referencePosition, old.calyx.rim[0]))),
  v = cross(n, u);
const axis = (t: number) => add(mul(u, Math.cos(t)), mul(v, Math.sin(t)));
const pose = (z: number, r = 0, t = 0): V =>
  add(c, mul(add(mul(n, z), mul(axis(t), r)), R));
const key = (i: number, j: number) => (i < j ? i + ":" + j : j + ":" + i);

function verifySurvivors(m: M) {
  assert.deepEqual(
    m.faucalScales.map((s) => s.rim),
    slots,
  );
  for (const k of ["referencePosition", "position"] as const)
    assert.deepEqual(m[k].subarray(0, 3 * baseV), old[k]);
  for (const k of ["vertexIds", "vertexOwners"] as const)
    assert.deepEqual(m[k].slice(0, baseV), old[k]);
  for (const k of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(
      m[k].slice(0, baseF),
      old[k].filter((_, i) => !cuts.has(i)),
    );
  assert.deepEqual(
    m.index.subarray(0, 3 * baseF),
    old.index.filter((_, i) => !cuts.has(Math.floor(i / 3))),
  );
  const removedIds = new Set([...cuts].map((i) => old.faceIds[i]));
  assert.ok(
    m.faceIds.every((id) => !removedIds.has(id)),
    "old faucal patch retained",
  );
  for (const k of [
    "calyx",
    "gynoecium",
    "corolla",
    "androecium",
    "ports",
    "throat",
    "mouth",
    "axisSample",
    "landmarks",
  ] as const)
    assert.deepEqual(m[k], old[k]);
}

test("derive five exact six-edge slots without altering or remapping a single retained vertex", () => {
  const m = buildBorageMatureFaucalScales();
  verifySurvivors(m);
  assert.ok(
    m.referencePosition instanceof Float64Array &&
      m.position instanceof Float32Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageMatureFaucalScales(), m);
});
test("shifted input rim, reversed old face and retained cut face are rejected", () => {
  const a = buildBorageMatureAndroecium();
  a.position[3 * slots[0][2]] += 0.0001;
  assert.throws(() => openScaleSlots(a), /faucal rim/);
  const b = buildBorageMatureAndroecium(),
    i = 9074 * 3;
  [b.index[i + 1], b.index[i + 2]] = [b.index[i + 2], b.index[i + 1]];
  assert.throws(() => openScaleSlots(b), /faucal disk/);
  const m = buildBorageMatureFaucalScales();
  m.index = new Uint16Array([...m.index, ...old.index.subarray(i, i + 3)]);
  m.faceIds.push(old.faceIds[9074]);
  m.faceOwners.push(old.faceOwners[9074]);
  assert.throws(() => verifySurvivors(m), /old faucal patch retained/);
});

function winding(m: M, p: P, q: V) {
  let s = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, d] = Array.from(m.index.subarray(i, i + 3)).map((j) =>
      sub(pt(p, j), q),
    );
    s +=
      2 *
      Math.atan2(
        dot(a, cross(b, d)),
        len(a) * len(b) * len(d) +
          dot(a, b) * len(d) +
          dot(a, d) * len(b) +
          dot(b, d) * len(a),
      );
  }
  return s / (4 * Math.PI);
}
function air(m: M, p: P, q: V) {
  assert.ok(Math.abs(winding(m, p, q)) < 1e-9, "air witness blocked");
}
function anatomy(m: M, p: P) {
  assert.equal(m.faucalScales.length, 5);
  const x = (i: number) => pt(p, i),
    z = (i: number) => h(x(i));
  let low = Infinity,
    high = -Infinity,
    angular = 0,
    cup = Infinity,
    notch = Infinity,
    thick = Infinity;
  let bore = Infinity;
  for (const [k, s] of m.faucalScales.entries()) {
    const t = ((2 * k + 1) * Math.PI) / 5,
      d = axis(t),
      w = cross(n, d);
    assert.equal(s.owner, prefix + k);
    assert.equal(s.top.length, s.back.length);
    assert.ok(s.top.length >= 6);
    assert.deepEqual(s.top[0], slots[k].slice(2, 5));
    assert.deepEqual(s.back[0], [slots[k][1], slots[k][0], slots[k][5]]);
    for (const [i, a] of s.top.entries()) {
      const b = s.back[i];
      assert.equal(a.length, b.length);
      for (const [j, id] of a.entries()) {
        const gap = z(id) - z(b[j]);
        assert.ok(gap > 0.02, "pinched or reversed hood skin");
        thick = Math.min(thick, gap);
      }
    }
    const idx = s.top.slice(1).flat().concat(s.back.slice(1).flat());
    assert.ok(idx.every((i) => m.vertexOwners[i] === s.owner));
    for (const i of idx) {
      const H = z(i);
      low = Math.min(low, H);
      high = Math.max(high, H);
      angular = Math.max(
        angular,
        (Math.abs(Math.atan2(dot(radial(x(i)), w), dot(radial(x(i)), d))) *
          180) /
          Math.PI,
      );
    }
    assert.ok(
      s.top[1].concat(s.back[1]).every((i) => radius(x(i)) <= 0.81),
      "collar did not depart inward",
    );
    const center = (row: number[]) => row[Math.floor(row.length / 2)];
    const tEnd = s.top[s.top.length - 1];
    const tipCenter = center(tEnd),
      l = z(tEnd[0]),
      r = z(tEnd[tEnd.length - 1]);
    assert.ok(radius(x(tipCenter)) >= 0.53 && radius(x(tipCenter)) <= 0.63);
    assert.ok(
      Math.abs(radius(x(tEnd[0])) - radius(x(tipCenter))) < 0.002 &&
        Math.abs(radius(x(tEnd[tEnd.length - 1])) - radius(x(tipCenter))) <
          0.002,
      "notch compared at different radii",
    );
    const notchDepth = Math.min(l, r) - z(tipCenter);
    assert.ok(
      notchDepth > 0.025 && z(tipCenter) > 1.34,
      "no two-shouldered notched lip",
    );
    notch = Math.min(notch, notchDepth);
    const interior = s.top.slice(2, -1),
      bottom = interior.reduce((a, b) => (z(center(a)) < z(center(b)) ? a : b));
    const dip = center(bottom);
    const cupDepth =
      Math.min(
        z(center(s.top[0])),
        z(tipCenter),
        z(bottom[0]),
        z(bottom[bottom.length - 1]),
      ) - z(dip);
    assert.ok(cupDepth > 0.025, "no genuinely recessed cup pocket");
    cup = Math.min(cup, cupDepth);
    const q = x(dip);
    air(m, p, add(q, mul(n, 0.013 * R)));
    assert.ok(
      Math.abs(winding(m, p, sub(q, mul(n, 0.013 * R))) - 1) < 1e-9,
      "cup lacks real back tissue",
    );
    air(m, p, pose(1.15, 0.7, t));
    air(m, p, pose(1.62, 0.493, t));
  }
  for (let f = baseF; f < m.faceIds.length; f++) {
    const p = Array.from(m.index.subarray(3 * f, 3 * f + 3)).map((i) =>
      radial(x(i)),
    );
    const a = unit(p.reduce(add, [0, 0, 0] as V));
    bore = Math.min(bore, ...p.map((v) => dot(v, a) / R));
  }
  assert.ok(bore >= 0.5, "hood enters the bore");
  assert.ok(
    low >= 1.205 && high <= 1.53,
    "hood blocks an inherited axial air band",
  );
  assert.ok(angular < 12, "hood enters neighboring stamen sector");
  air(m, p, pose(1.47, 0.145, 0.4));
  air(m, p, pose(1.8));
  return { low, high, angular, cup, notch, thick, bore };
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
  const expected = new Map<string, string>();
  for (const [k, slot] of slots.entries())
    for (const [j, i] of slot.entries())
      expected.set(key(i, slot[(j + 1) % slot.length]), prefix + k);
  const meshed = new Set<string>(),
    inc = new Map<string, number>();
  const links = Array.from({ length: nv }, () => new Map<number, number>());
  let vol6 = 0,
    minAngle = 180,
    minAltitude = Infinity;
  for (let f = 0; f < nf; f++) {
    const e = Array.from(m.index.subarray(3 * f, 3 * f + 3));
    assert.ok(e.every((i) => i < nv) && new Set(e).size === 3, "bad index");
    const [a, b, d] = e.map((i) => sub(pt(p, i), c));
    const area2 = len(cross(sub(b, a), sub(d, a)));
    assert.ok(area2 > 0, "degenerate face");
    vol6 += dot(a, cross(b, d));
    const owner = m.faceOwners[f];
    if (f >= baseF) {
      const s = m.faucalScales.find((s) => s.owner === owner);
      assert.ok(
        s && m.faceIds[f].startsWith(owner + "/f/"),
        "wrong scale owner",
      );
      meshed.add(owner);
      for (const i of e)
        assert.ok(
          i < baseV
            ? s.rim.includes(i)
            : m.vertexOwners[i] === owner &&
                m.vertexIds[i].startsWith(owner + "/v/"),
          "wrong scale incidence",
        );
    }
    for (let j = 0; j < 3; j++) {
      const i = e[j],
        l = e[(j + 1) % 3],
        o = e[(j + 2) % 3];
      const k = key(i, l),
        prev = inc.get(k);
      if (f >= baseF && prev !== undefined && prev < baseF) {
        assert.equal(expected.get(k), owner, "wrong six-edge weld");
        expected.delete(k);
      }
      inc.set(k, f);
      assert.ok(!links[i].has(l), "repeated directed edge");
      links[i].set(l, o);
      if (f < baseF) continue;
      const q = sub(pt(p, l), pt(p, i)),
        w = sub(pt(p, o), pt(p, i));
      minAngle = Math.min(
        minAngle,
        (Math.atan2(len(cross(q, w)), dot(q, w)) * 180) / Math.PI,
      );
      minAltitude = Math.min(minAltitude, area2 / len(q));
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const start = link.keys().next().value!;
    let a = start;
    for (let j = 1; j <= link.size; j++) {
      assert.ok(links[a].has(i), "missing opposite directed edge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== start || j === link.size),
        "split vertex link",
      );
    }
    assert.equal(a, start);
  }
  const vis = new Set([0]);
  for (const i of vis) for (const j of links[i].keys()) vis.add(j);
  assert.equal(vis.size, nv, "detached hood");
  assert.equal(nv - inc.size + nf, 2);
  assert.equal(expected.size, 0);
  assert.equal(meshed.size, 5);
  assert.ok(vol6 > 0);
  assert.ok(minAngle >= 10, "sliver triangle: " + minAngle);
  assert.ok(minAltitude > 0.003 * R, "collapsed face altitude");
  return { v: nv, e: inc.size, f: nf, volume: vol6 / 6, minAngle, minAltitude };
}

test("five real cupped, notched hoods on one outward shell preserve the inherited air windows in both encodings", (t) => {
  const m = buildBorageMatureFaucalScales();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(m, p),
        ...anatomy(m, p),
      }),
    );
});
test("reject wrong owner, reversed weld, pinched hood, flat lip and bore intrusion", () => {
  const m = buildBorageMatureFaucalScales();
  const i = 3 * baseF,
    s = m.faucalScales[0],
    p = m.position;
  const o = m.faceOwners[baseF];
  m.faceOwners[baseF] = m.faucalScales[1].owner;
  assert.throws(() => topology(m, p), /wrong scale owner/);
  m.faceOwners[baseF] = o;
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  assert.throws(
    () => topology(m, p),
    /repeated directed edge|missing opposite directed edge/,
  );
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  const pinch = p.slice();
  pinch.set(pt(p, s.back[2][2]), 3 * s.top[2][2]);
  assert.throws(() => anatomy(m, pinch), /pinched or reversed/);
  const flat = p.slice(),
    last = s.top[s.top.length - 1],
    mid = last[Math.floor(last.length / 2)];
  flat.set(
    add(pt(p, mid), mul(n, (h(pt(p, last[0])) - h(pt(p, mid))) * R)),
    3 * mid,
  );
  assert.throws(() => anatomy(m, flat), /notched lip/);
  const blocked = p.slice();
  blocked.set(pose(h(pt(p, s.top[3][2])), 0.1, Math.PI / 5), 3 * s.top[3][2]);
  assert.throws(
    () => anatomy(m, blocked),
    /hood enters the bore|air witness blocked|recessed cup pocket|cup lacks real back tissue/,
  );
});
