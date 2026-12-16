import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageBasalLeaf } from "../../src/borage/basal-leaf/index.mjs";
import { buildBorageSecondMaturePerianth } from "../../src/borage/second-mature-perianth/index.mjs";
import { openMatureEnd } from "../../src/borage/second-mature-perianth/transplant.mjs";

type M = ReturnType<typeof buildBorageSecondMaturePerianth>;
type P = Float64Array | Float32Array;
type V = [number, number, number];
const old = buildBorageBasalLeaf();
const {
  clusters: [, first, tip],
  pedicels: [firstStem, stem],
} = borageFrames();
const R = stem.endRadius,
  O = tip.position;
const formerCenter = 9438,
  firstFace = 18826,
  baseF = old.faceIds.length - 24,
  baseV = old.vertexIds.length;
const rim = Array.from({ length: 24 }, (_, k) => 9318 + k);
const ns = "borage-original/cluster/2/";
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (x: V) => Math.hypot(...x),
  unit = (x: V) => mul(x, 1 / len(x));
const pt = (p: P, i: number): V => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
const n = unit(tip.basis[1]);
const h = (p: V) => dot(sub(p, O), n) / R;
const project = (p: V) => sub(sub(p, O), mul(n, h(p) * R));
const radius = (p: V) => len(project(p)) / R;
const u = unit(project(pt(old.referencePosition, rim[0]))),
  v = cross(n, u);
const bearing = (a: number) => add(mul(u, Math.cos(a)), mul(v, Math.sin(a)));
const phi = (q: V, t: number) => {
  const d = bearing(t);
  return (
    (Math.atan2(dot(project(q), cross(n, d)), dot(project(q), d)) * 180) /
    Math.PI
  );
};
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);

function preserve(m: M) {
  const meta = m.secondPerianth;
  assert.deepEqual(meta.mountRim, rim);
  assert.deepEqual(meta.frame, {
    clusterId: tip.id,
    kind: "mature",
    sourceScale: tip.scale,
    sourceDelay: tip.delay,
    sourceNod: tip.nod,
  });
  assert.equal(meta.proofFloor.center, formerCenter);
  assert.equal(
    m.vertexIds[formerCenter],
    ns + "receptacle/v/proof-floor-center",
  );
  assert.equal(m.vertexOwners[formerCenter], ns + "receptacle");
  assert.equal("second" in m.ports, false);
  assert.deepEqual(m.ports.base, old.ports.base);
  assert.deepEqual(m.ports.continuation, old.ports.continuation);
  for (const k of ["position", "referencePosition"] as const) {
    assert.deepEqual(
      m[k].subarray(0, 3 * formerCenter),
      old[k].subarray(0, 3 * formerCenter),
    );
    assert.deepEqual(
      m[k].subarray(3 * (formerCenter + 1), 3 * baseV),
      old[k].subarray(3 * (formerCenter + 1)),
    );
  }
  for (const k of ["vertexIds", "vertexOwners"] as const) {
    assert.deepEqual(
      m[k].slice(0, formerCenter),
      old[k].slice(0, formerCenter),
    );
    assert.deepEqual(
      m[k].slice(formerCenter + 1, baseV),
      old[k].slice(formerCenter + 1),
    );
  }
  assert.deepEqual(
    m.index.subarray(0, 3 * baseF),
    new Uint16Array([
      ...old.index.subarray(0, 3 * firstFace),
      ...old.index.subarray(3 * (firstFace + 24)),
    ]),
  );
  for (const k of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(m[k].slice(0, baseF), [
      ...old[k].slice(0, firstFace),
      ...old[k].slice(firstFace + 24),
    ]);
  assert.ok(!m.vertexIds.includes(stem.id + "/v/cap/mature"));
  assert.ok(
    m.faceIds.every((x) => !x.startsWith(stem.id + "/f/cap/mature/")),
    "mature proof cap survived",
  );
  for (const k of [
    "basalLeaf",
    "secondFork",
    "calyx",
    "gynoecium",
    "corolla",
    "androecium",
    "faucalScales",
    "mouth",
    "throat",
    "axisSample",
    "landmarks",
    "tipClusterId",
  ] as const)
    assert.deepEqual(m[k], old[k]);
}
test("replace precisely the second mature terminal fan, not first blossom or other ports", () => {
  const m = buildBorageSecondMaturePerianth();
  preserve(m);
  assert.ok(
    m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageSecondMaturePerianth(), m);
});
test("misphased mount, reversed old fan and reintroduced cap are all rejected", () => {
  const a = buildBorageBasalLeaf();
  a.position[3 * rim[0]] += 0.0001;
  assert.throws(() => openMatureEnd(a), /second mature rim/);
  const b = buildBorageBasalLeaf(),
    j = 3 * firstFace;
  [b.index[j + 1], b.index[j + 2]] = [b.index[j + 2], b.index[j + 1]];
  assert.throws(() => openMatureEnd(b), /second mature cap/);
  const m = buildBorageSecondMaturePerianth();
  m.faceIds.push(old.faceIds[firstFace]);
  m.faceOwners.push(old.faceOwners[firstFace]);
  assert.throws(() => preserve(m), /mature proof cap survived/);
});

function perianth(m: M, p: P) {
  const s = m.secondPerianth,
    q = (i: number) => pt(p, i);
  assert.equal(s.calyx.sepals.length, 5);
  assert.equal(s.corolla.petals.length, 5);
  let minH = Infinity,
    maxOld = -Infinity,
    minThickness = Infinity;
  for (let i = 0; i < p.length / 3; i++) {
    if (rim.includes(i)) continue;
    if (i >= baseV || i === formerCenter) minH = Math.min(minH, h(q(i)));
    else maxOld = Math.max(maxOld, h(q(i)));
  }
  assert.ok(
    minH >= 0.12 && maxOld * R < -0.00533,
    "second-mature terminal separation failed",
  );
  const sepalHeight = [],
    petalReach = [],
    petalCamber = [];
  let sepAngle = 0,
    petAngle = 0;
  for (const [k, t] of s.calyx.sepals.entries()) {
    const a = (2 * k * Math.PI) / 5;
    assert.equal(t.owner, ns + "sepal/" + k);
    assert.ok(t.outer.length === t.inner.length && t.outer.length >= 5);
    const apex = Math.max(...t.outer[t.outer.length - 1].map((i) => h(q(i))));
    sepalHeight.push(apex);
    assert.ok(apex >= 3.2 && apex <= 3.85, "not a mature narrow sepal");
    for (const [j, row] of t.outer.entries()) {
      assert.equal(row.length, t.inner[j].length);
      for (const [k, i] of row.entries()) {
        sepAngle = Math.max(
          sepAngle,
          Math.abs(phi(q(i), a)),
          Math.abs(phi(q(t.inner[j][k]), a)),
        );
        const thick = radius(q(i)) - radius(q(t.inner[j][k]));
        minThickness = Math.min(minThickness, thick);
        assert.ok(thick > 0.05, "pinched or reversed sepal skins");
      }
    }
  }
  for (const [k, t] of s.corolla.petals.entries()) {
    const a = ((2 * k + 1) * Math.PI) / 5;
    assert.equal(t.owner, ns + "corolla/petal/" + k);
    assert.ok(t.top.length === t.back.length && t.top.length >= 9);
    petalReach.push(Math.max(...t.top.flat().map((i) => radius(q(i)))));
    const profile = t.top[Math.floor(t.top.length / 2)];
    petalCamber.push(
      h(q(profile[Math.floor(profile.length / 2)])) -
        0.5 * (h(q(profile[0])) + h(q(profile[profile.length - 1]))),
    );
    for (const [j, row] of t.top.entries()) {
      assert.equal(row.length, t.back[j].length);
      for (const [k, i] of row.entries()) {
        const back = t.back[j][k],
          thick = h(q(i)) - h(q(back));
        minThickness = Math.min(minThickness, thick);
        assert.ok(thick > 0.05, "pinched or reversed petal skins");
        petAngle = Math.max(
          petAngle,
          Math.abs(phi(q(i), a)),
          Math.abs(phi(q(back), a)),
        );
        assert.ok(
          h(q(back)) > 1.0 && h(q(i)) < 1.8,
          "petal is not open and low over the calyx valley",
        );
      }
    }
  }
  const delta = (r: number[]) => Math.max(...r) - Math.min(...r);
  assert.ok(
    delta(sepalHeight) > 0.32 &&
      delta(petalReach) > 0.26 &&
      delta(petalCamber) > 0.065,
    "same repeated or uniformly rescaled blossom",
  );
  assert.ok(petalReach.every((x) => x > 4.1 && x < 4.63));
  const fN = unit(first.basis[1]),
    relative = (i: number) => {
      const q = sub(pt(old.referencePosition, i), first.position);
      return len(sub(q, mul(fN, dot(q, fN)))) / firstStem.endRadius;
    };
  const firstReach = old.corolla.petals.map((t) =>
    Math.max(...t.top.flat().map(relative)),
  );
  assert.ok(
    delta(firstReach) < 1e-10 && delta(petalReach) > 0.26,
    "second perianth lacks independent lobes",
  );
  assert.ok(
    sepAngle < 16 && petAngle < 13 && 36 - sepAngle - petAngle > 6,
    "second blossom lobes not alternating with a clearance wedge",
  );
  assert.ok(s.corolla.outerRim.every((i) => radius(q(i)) < 1.0));
  assert.ok(
    s.corolla.innerRim.every(
      (i) => radius(q(i)) > 0.79 && h(q(i)) >= 1.24 && h(q(i)) <= 1.4,
    ),
  );
  assert.equal(s.proofFloor.rim.length, 24);
  assert.ok(
    h(q(s.proofFloor.center)) >= 0.23 && h(q(s.proofFloor.center)) <= 0.3,
  );
  return {
    minH,
    maxOld,
    petalReach,
    sepalHeight,
    petalCamber,
    sepAngle,
    petAngle,
    angularGap: 36 - sepAngle - petAngle,
    minThickness,
  };
}

function bore(m: M, p: P) {
  const start = add(O, mul(n, 0.56 * R)),
    end = add(O, mul(n, 4.1 * R));
  const tissue = add(O, mul(n, 0.16 * R));
  let min = Infinity,
    air = 0,
    below = 0;
  const angle = (a: V[], w: V) => {
    const [p, q, r] = a.map((x) => sub(x, w));
    return (
      2 *
      Math.atan2(
        dot(p, cross(q, r)),
        len(p) * len(q) * len(r) +
          dot(p, q) * len(r) +
          dot(p, r) * len(q) +
          dot(q, r) * len(p),
      )
    );
  };
  for (let i = 0; i < m.index.length; i += 3) {
    const x = Array.from(m.index.subarray(i, i + 3)).map((k) => pt(p, k));
    const c = mul(x.reduce(add, [0, 0, 0] as V), 1 / 3);
    const proj = project(c);
    const axes = [n, mul(n, -1), ...(len(proj) > 0 ? [unit(proj)] : [])];
    const support = Math.max(
      ...axes.map(
        (a) =>
          Math.min(...x.map((v) => dot(a, v))) -
          Math.max(dot(a, start), dot(a, end)),
      ),
    );
    min = Math.min(min, support);
    air += angle(x, start);
    below += angle(x, tissue);
  }
  assert.ok(min > 0.18 * R, "second throat closed above its temporary floor");
  assert.ok(
    Math.abs(air / (4 * Math.PI)) < 1e-9 &&
      Math.abs(below / (4 * Math.PI) - 1) < 1e-9,
    "incorrect open throat or underlying proof floor",
  );
  return min / R;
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
  const join = new Set(rim.map((v, k) => edge(v, rim[(k + 1) % rim.length])));
  const inc = new Map<string, number>(),
    links = Array.from({ length: nv }, () => new Map<number, number>());
  const owners = new Set([
    ns + "calyx",
    ns + "receptacle",
    ns + "corolla/tube",
    ...m.secondPerianth.calyx.sepals.map((r) => r.owner),
    ...m.secondPerianth.corolla.petals.map((r) => r.owner),
  ]);
  let vol = 0,
    minAngle = 180,
    minAltitude = Infinity;
  const observed = new Set<string>();
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3)),
      owner = m.faceOwners[f];
    assert.ok(ids.every((i) => i < nv) && new Set(ids).size === 3, "bad index");
    const [a, b, c] = ids.map((i) => sub(pt(p, i), O));
    const area2 = len(cross(sub(b, a), sub(c, a)));
    assert.ok(area2 > 0);
    vol += dot(a, cross(b, c));
    if (f >= baseF) {
      assert.ok(
        owners.has(owner) && m.faceIds[f].startsWith(owner + "/f/"),
        "wrong perianth owner",
      );
      observed.add(owner);
      for (const i of ids)
        assert.ok(
          i >= baseV || i === formerCenter || rim.includes(i),
          "unrelated prior geometry used",
        );
    }
    for (let j = 0; j < 3; j++) {
      const i = ids[j],
        k = ids[(j + 1) % 3],
        l = ids[(j + 2) % 3],
        key = edge(i, k),
        previous = inc.get(key);
      if (f >= baseF && previous !== undefined && previous < baseF)
        assert.ok(join.delete(key), "wrong mount seam");
      inc.set(key, f);
      assert.ok(!links[i].has(k), "repeated directed edge");
      links[i].set(k, l);
      if (f < baseF) continue;
      const q = sub(pt(p, k), pt(p, i)),
        r = sub(pt(p, l), pt(p, i));
      minAngle = Math.min(
        minAngle,
        (Math.atan2(len(cross(q, r)), dot(q, r)) * 180) / Math.PI,
      );
      minAltitude = Math.min(minAltitude, area2 / len(q));
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const start = link.keys().next().value!;
    let a = start;
    for (let j = 1; j <= link.size; j++) {
      assert.ok(links[a].has(i), "unpaired halfedge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== start || j === link.size),
        "split vertex link",
      );
    }
    assert.equal(a, start);
  }
  const visited = new Set([0]);
  for (const i of visited) for (const j of links[i].keys()) visited.add(j);
  assert.equal(visited.size, nv);
  assert.equal(nv - inc.size + nf, 2);
  assert.equal(join.size, 0);
  assert.equal(observed.size, 13);
  assert.deepEqual(
    new Set(links[formerCenter].keys()),
    new Set(m.secondPerianth.proofFloor.rim),
  );
  assert.ok(
    vol > 0 && minAngle >= 10 && minAltitude > 0.003 * R,
    "poor second-mature triangle: " + minAngle,
  );
  return { v: nv, e: inc.size, f: nf, minAngle, minAltitude, volume: vol / 6 };
}

test("second blossom is distinct and open, with one rooted outward manifold and clear alternatives", (t) => {
  const m = buildBorageSecondMaturePerianth();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(m, p),
        ...perianth(m, p),
        bore: bore(m, p),
      }),
    );
});
test("wrong owner, closed throat and a collapsed radial blade are caught", () => {
  const m = buildBorageSecondMaturePerianth(),
    p = m.position;
  const first = m.faceOwners[baseF];
  m.faceOwners[baseF] = ns + "corolla/tube";
  assert.throws(() => topology(m, p), /wrong perianth owner/);
  m.faceOwners[baseF] = first;
  const t = m.secondPerianth.corolla.innerRim;
  const c = p.length / 3;
  const closed = new Float32Array([...p, ...add(O, mul(n, 1.3 * R))]);
  const prev = m.index;
  m.index = new Uint16Array([
    ...prev,
    ...t.flatMap((i, k) => [c, i, t[(k + 1) % t.length]]),
  ]);
  assert.throws(() => bore(m, closed), /second throat closed/);
  m.index = prev;
  const collapsed = p.slice(),
    a = m.secondPerianth.corolla.petals[0],
    j = a.top.length - 1;
  const i = a.top[j][2];
  collapsed.set(pt(p, a.back[j][2]), 3 * i);
  assert.throws(() => perianth(m, collapsed), /pinched or reversed petal/);
});
test("reducing five tip reaches to one repeated silhouette fails the independent-lobe gate", () => {
  const m = buildBorageSecondMaturePerianth(),
    p = m.position.slice();
  for (const { top, back } of m.secondPerianth.corolla.petals) {
    const j = top.length - 1,
      k = top[j].length >> 1;
    const scale = 4.56 / radius(pt(p, top[j][k]));
    for (const i of [...top[j], ...back[j]]) {
      const prior = pt(p, i),
        r = project(prior);
      p.set(add(prior, mul(r, scale - 1)), 3 * i);
    }
  }
  assert.throws(
    () => perianth(m, p),
    /same repeated or uniformly rescaled blossom/,
  );
});
