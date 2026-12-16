import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageMatureOriginalCorolla } from "../../src/borage/mature-original-corolla/index.mjs";
import { buildBorageMatureAndroecium } from "../../src/borage/mature-androecium/index.mjs";
import { openFilamentSlots } from "../../src/borage/mature-androecium/transplant.mjs";

type M = ReturnType<typeof buildBorageMatureAndroecium>;
type P = Float32Array | Float64Array;
type V = [number, number, number];
const old = buildBorageMatureOriginalCorolla();
const {
  clusters: [, tip],
  pedicels: [pedicel],
} = borageFrames();
const ns = "borage-original/cluster/1/androecium/stamen/";
const R = pedicel.endRadius,
  origin = tip.position;
const suffixes = [
  [0, 1, 118, 119],
  [22, 23, 24, 25],
  [46, 47, 48, 49],
  [70, 71, 72, 73],
  [94, 95, 96, 97],
];
const cut = new Set(suffixes.flat().map((i) => 8964 + i));
const faceLimit = old.faceIds.length - cut.size,
  vertexLimit = old.vertexIds.length;
const A = Array.from({ length: 60 }, (_, k) => 4484 + k),
  B = Array.from({ length: 60 }, (_, k) => 4544 + k);
const slots = Array.from({ length: 5 }, (_, k) => {
  const j = 12 * k,
    a = (i: number) => (i + 60) % 60;
  return [A[j], A[a(j - 1)], B[a(j - 1)], B[j], B[a(j + 1)], A[a(j + 1)]];
});
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (x: V) => Math.hypot(...x);
const unit = (x: V) => mul(x, 1 / len(x));
const pt = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const n = unit(tip.basis[1]);
const height = (p: V) => dot(sub(p, origin), n) / R;
const rad = (p: V) => sub(sub(p, origin), mul(n, height(p) * R));
const r = (p: V) => len(rad(p)) / R;
const u = unit(rad(pt(old.referencePosition, old.calyx.rim[0]))),
  v = cross(n, u);
const ray = (theta: number) =>
  add(mul(u, Math.cos(theta)), mul(v, Math.sin(theta)));
const pose = (h: number, r = 0, a = 0): V =>
  add(origin, mul(add(mul(n, h), mul(ray(a), r)), R));
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);

function exactSurvivors(m: M) {
  assert.deepEqual(
    m.androecium.stamens.map((x) => x.rim),
    slots,
  );
  for (const k of ["referencePosition", "position"] as const)
    assert.deepEqual(m[k].subarray(0, 3 * vertexLimit), old[k]);
  for (const k of ["vertexIds", "vertexOwners"] as const)
    assert.deepEqual(m[k].slice(0, vertexLimit), old[k]);
  for (const k of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(
      m[k].slice(0, faceLimit),
      old[k].filter((_, i) => !cut.has(i)),
    );
  assert.deepEqual(
    m.index.subarray(0, faceLimit * 3),
    new Uint16Array(old.index.filter((_, i) => !cut.has(Math.floor(i / 3)))),
  );
  const removed = new Set([...cut].map((i) => old.faceIds[i]));
  assert.ok(
    m.faceIds.every((id) => !removed.has(id)),
    "original disk retained",
  );
  for (const key of [
    "calyx",
    "corolla",
    "gynoecium",
    "ports",
    "mouth",
    "throat",
    "axisSample",
    "landmarks",
  ] as const)
    assert.deepEqual(m[key], old[key]);
}
test("five exact six-edge slots replace only twenty pinned triangles without a vertex remap", () => {
  const m = buildBorageMatureAndroecium();
  exactSurvivors(m);
  assert.ok(
    m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(new Float32Array(m.referencePosition), m.position);
  assert.deepEqual(buildBorageMatureAndroecium(), m);
});
test("reject altered root-shape, reversed old face or reintroduced disk", () => {
  const a = buildBorageMatureOriginalCorolla();
  a.position[3 * A[0]] += 0.0001;
  assert.throws(() => openFilamentSlots(a), /filament rim/);
  const b = buildBorageMatureOriginalCorolla(),
    i = 3 * 8964;
  [b.index[i + 1], b.index[i + 2]] = [b.index[i + 2], b.index[i + 1]];
  assert.throws(() => openFilamentSlots(b), /filament disk/);
  const m = buildBorageMatureAndroecium();
  m.index = new Uint16Array([...m.index, ...old.index.subarray(i, i + 3)]);
  m.faceIds.push(old.faceIds[8964]);
  m.faceOwners.push(old.faceOwners[8964]);
  assert.throws(() => exactSurvivors(m), /disk retained/);
});

function interior(m: M, p: P, x: V) {
  let angle = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = Array.from(m.index.subarray(i, i + 3)).map((j) =>
      sub(pt(p, j), x),
    );
    angle +=
      2 *
      Math.atan2(
        dot(a, cross(b, c)),
        len(a) * len(b) * len(c) +
          dot(a, b) * len(c) +
          dot(a, c) * len(b) +
          dot(b, c) * len(a),
      );
  }
  return angle / (4 * Math.PI);
}
function access(m: M, p: P) {
  const { stamens } = m.androecium;
  assert.equal(stamens.length, 5);
  const P = (i: number) => pt(p, i);
  let minRad = Infinity,
    maxUpper = 0,
    maxWedge = 0,
    minAntherWidth = Infinity,
    minAntherArea = Infinity;
  for (const [k, s] of stamens.entries()) {
    const mid = (2 * k * Math.PI) / 5,
      dir = ray(mid),
      tangent = cross(n, dir);
    const V = (a: V) =>
      (Math.abs(Math.atan2(dot(tangent, rad(a)), dot(dir, rad(a)))) * 180) /
      Math.PI;
    assert.equal(s.filamentOwner, ns + k + "/filament");
    assert.equal(s.antherOwner, ns + k + "/anther");
    assert.ok(s.filament.length >= 4 && s.anther.length >= 6);
    assert.ok(
      s.filament.flat().every((i) => m.vertexOwners[i] === s.filamentOwner),
    );
    assert.ok(
      s.anther.flat().every((i) => m.vertexOwners[i] === s.antherOwner) &&
        m.vertexOwners[s.apex] === s.antherOwner,
    );
    assert.ok(height(P(s.apex)) >= 2.1 && height(P(s.apex)) <= 2.3);
    assert.ok(
      r(P(s.apex)) >= 0.19 && r(P(s.apex)) < 0.31,
      "stamen apex entered the axial channel",
    );
    const start = s.filament[0],
      joint = s.filament[s.filament.length - 1];
    assert.ok(
      start.every((i) => r(P(i)) < 0.8),
      "isolated filament collar not inside tube",
    );
    assert.ok(
      r(mul(joint.map(P).reduce(add, [0, 0, 0] as V), 1 / joint.length)) > 0.55,
      "filament not short",
    );
    for (const i of [...s.filament.flat(), ...s.anther.flat(), s.apex]) {
      maxWedge = Math.max(maxWedge, V(P(i)));
      if (height(P(i)) >= 1.55) maxUpper = Math.max(maxUpper, r(P(i)));
    }
    for (const row of s.anther) {
      const pp = row.map(P);
      const tangentWidth =
        (Math.max(...pp.map((x) => dot(rad(x), tangent))) -
          Math.min(...pp.map((x) => dot(rad(x), tangent)))) /
        R;
      assert.ok(
        tangentWidth > 0.023 && tangentWidth < 0.2,
        "flattened or overwide anther",
      );
      minAntherWidth = Math.min(minAntherWidth, tangentWidth);
      const local = pp.map((x) => sub(x, pp[0]));
      const section = local.reduce<V>(
        (a, x, j) => add(a, cross(x, local[(j + 1) % local.length])),
        [0, 0, 0],
      );
      minAntherArea = Math.min(minAntherArea, len(section) / (2 * R * R));
    }
    const chamber = pose(1.62, 0.493, mid),
      window = pose(1.62, 0.493, mid + Math.PI / 5);
    assert.ok(
      Math.abs(interior(m, p, chamber) - 1) < 1e-9,
      "absent distinct anther",
    );
    assert.ok(
      Math.abs(interior(m, p, window)) < 1e-9,
      "blocked mid-column air window",
    );
    assert.ok(
      Math.abs(interior(m, p, pose(1.15, 0.7, mid + Math.PI / 5))) < 1e-9,
      "blocked basal air window",
    );
  }
  assert.ok(minAntherArea > 0.00075, "anther cross section collapsed");
  const central = "borage-original/cluster/1/gynoecium/";
  const rMaxGyn = Math.max(
    ...m.vertexOwners.flatMap((owner, i) => {
      if (owner === central + "style" || owner === central + "stigma")
        return [r(P(i))];
      if (owner.startsWith(central))
        assert.ok(height(P(i)) < 0.82, "ovary reached the stigma corridor");
      return [];
    }),
  );
  // Use all style/stigma vertices, not just the ones sampled at a test
  // height: the entire central surface lies in the convex inner cylinder.
  assert.ok(rMaxGyn < 0.104);
  for (let i = faceLimit * 3; i < m.index.length; i += 3) {
    const rr = Array.from(m.index.subarray(i, i + 3)).map((j) => rad(P(j)));
    const bisector = unit(rr.reduce(add, [0, 0, 0] as V));
    minRad = Math.min(minRad, ...rr.map((a) => dot(a, bisector) / R));
    // To bound the upper outer clearance, clip the face, rather than just
    // selecting vertices above 1.55R.
    const q = Array.from(m.index.subarray(i, i + 3)).map(P);
    for (let j = 0; j < 3; j++) {
      const a = q[j],
        b = q[(j + 1) % 3],
        x = height(a),
        y = height(b);
      if (x < 1.55 !== y < 1.55)
        maxUpper = Math.max(
          maxUpper,
          r(add(a, mul(sub(b, a), (1.55 - x) / (y - x)))),
        );
    }
  }
  assert.ok(minRad > 0.19, "new tissue intrudes on the axial channel");
  assert.ok(maxWedge < 20, "a stamen crosses its distinct bore sector");
  assert.ok(maxUpper < 0.69, "missing upper outer air ring");
  assert.ok(
    Math.abs(interior(m, p, pose(1.8))) < 1e-9,
    "axis capped above stigma",
  );
  assert.ok(
    Math.abs(interior(m, p, pose(1.47, 0.145, 0.4))) < 1e-9,
    "stigma access blocked",
  );
  return { minRad, maxUpper, maxWedge, minAntherWidth, minAntherArea, rMaxGyn };
}

function shell(m: M, p: P) {
  const nv = p.length / 3,
    nf = m.index.length / 3;
  assert.equal(m.vertexIds.length, nv);
  assert.equal(m.vertexOwners.length, nv);
  assert.equal(m.faceIds.length, nf);
  assert.equal(m.faceOwners.length, nf);
  assert.equal(new Set(m.vertexIds).size, nv);
  assert.equal(new Set(m.faceIds).size, nf);
  const map = new Map<string, number>();
  for (const [k, slot] of slots.entries())
    for (const [j, i] of slot.entries())
      map.set(edge(i, slot[(j + 1) % slot.length]), k);
  const incidences = new Map<string, string>();
  const links = Array.from({ length: nv }, () => new Map<number, number>());
  const known = new Set(
    m.androecium.stamens.flatMap((s) => [s.filamentOwner, s.antherOwner]),
  );
  const seenOwners = new Set<string>();
  let vol6 = 0,
    minAngle = 180,
    minAltitude = Infinity;
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3));
    assert.ok(new Set(ids).size === 3 && ids.every((i) => i < nv), "bad index");
    const owner = m.faceOwners[f];
    const [a, b, c] = ids.map((i) => sub(pt(p, i), origin));
    const area2 = len(cross(sub(b, a), sub(c, a)));
    assert.ok(area2 > 0, "degenerate face");
    vol6 += dot(a, cross(b, c));
    if (f >= faceLimit) {
      assert.ok(
        known.has(owner) && m.faceIds[f].startsWith(owner + "/f/"),
        "wrong organ owner",
      );
      const stamen = m.androecium.stamens.find(
        (s) => s.filamentOwner === owner || s.antherOwner === owner,
      )!;
      seenOwners.add(owner);
      for (const i of ids)
        assert.ok(
          i >= vertexLimit
            ? m.vertexOwners[i] === stamen.filamentOwner ||
                m.vertexOwners[i] === stamen.antherOwner
            : owner === stamen.filamentOwner && stamen.rim.includes(i),
          "cross-stamen index",
        );
    }
    for (let j = 0; j < 3; j++) {
      const i = ids[j],
        k = ids[(j + 1) % 3],
        l = ids[(j + 2) % 3];
      const e = edge(i, k),
        prev = incidences.get(e);
      if (f >= faceLimit && prev !== undefined && !known.has(prev)) {
        const branch = map.get(e);
        assert.ok(
          branch !== undefined && owner === ns + branch + "/filament",
          "bad original slot seam",
        );
        map.delete(e);
      }
      incidences.set(e, owner);
      assert.ok(!links[i].has(k), "repeated directed edge");
      links[i].set(k, l);
      if (f < faceLimit) continue;
      const x = sub(pt(p, k), pt(p, i)),
        y = sub(pt(p, l), pt(p, i));
      minAngle = Math.min(
        minAngle,
        (Math.atan2(len(cross(x, y)), dot(x, y)) * 180) / Math.PI,
      );
      minAltitude = Math.min(minAltitude, area2 / len(x));
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const s = link.keys().next().value!;
    let a = s;
    for (let k = 1; k <= link.size; k++) {
      assert.ok(links[a].has(i), "unpaired halfedge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== s || k === link.size),
        "split vertex link",
      );
    }
    assert.equal(a, s);
  }
  const visited = new Set([0]);
  for (const i of visited) for (const j of links[i].keys()) visited.add(j);
  assert.equal(visited.size, nv);
  assert.equal(nv - incidences.size + nf, 2);
  assert.equal(map.size, 0, "missing original slot seam");
  for (let i = vertexLimit; i < nv; i++)
    assert.ok(
      known.has(m.vertexOwners[i]) &&
        m.vertexIds[i].startsWith(m.vertexOwners[i] + "/v/"),
      "wrong vertex owner",
    );
  assert.equal(seenOwners.size, 10);
  assert.ok(vol6 > 0);
  assert.ok(minAngle >= 10, "sliver triangle: " + minAngle);
  assert.ok(minAltitude > 0.003 * R, "pinched facet");
  return {
    v: nv,
    e: incidences.size,
    f: nf,
    volume: vol6 / 6,
    minAngle,
    minAltitude,
  };
}

test("one outward connected wall and five distinct slender stamens with persistent air windows", (t) => {
  const m = buildBorageMatureAndroecium();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...shell(m, p),
        ...access(m, p),
      }),
    );
});
test("reject a backwards attachment, a cross-owner face and an apex crossing the stigma channel", () => {
  const m = buildBorageMatureAndroecium(),
    i = 3 * faceLimit;
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  assert.throws(
    () => shell(m, m.position),
    /repeated directed edge|unpaired halfedge/,
  );
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  m.faceOwners[faceLimit] = m.androecium.stamens[1].filamentOwner;
  assert.throws(() => shell(m, m.position), /wrong organ owner/);
  const p = m.position,
    apex = m.androecium.stamens[0].apex;
  p.set(pose(2.2, 0.1, 0), 3 * apex);
  assert.throws(() => access(m, p), /stamen apex entered/);
});
