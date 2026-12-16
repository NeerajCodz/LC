import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageThirdMaturePerianth } from "../../src/borage/third-mature-perianth/index.mjs";
import { buildBorageUpperCymeOriginalVariant } from "../../src/borage/upper-cyme-original-variant/index.mjs";
import {
  graftThirdMatureGynoecium,
  buildBorageThirdMatureGynoecium,
} from "../../src/borage/third-mature-gynoecium/index.mjs";
import { openThirdFloor } from "../../src/borage/third-mature-gynoecium/transplant.mjs";

type M = ReturnType<typeof buildBorageThirdMatureGynoecium>;
type P = Float64Array | Float32Array;
type V = [number, number, number];
const prior = buildBorageUpperCymeOriginalVariant();
const {
  clusters: [, , , tip],
  pedicels: [, , stem],
} = borageFrames();
const c = tip.position,
  R = stem.endRadius;
type Upper = ReturnType<typeof buildBorageUpperCymeOriginalVariant>;
type FaceMesh = Pick<Upper, "faceIds" | "faceOwners" | "index">;
const baseV = prior.vertexIds.length,
  baseF = prior.faceIds.length;
const { center: dead, rim } = prior.thirdPerianth.proofFloor;
const ns = "borage-original/cluster/3/gynoecium";
const floorPrefix = "borage-original/cluster/3/receptacle/f/proof-floor/";
const upperStartId = "borage-preview/stalk/0/f/upper-original/1/0/a";
function floorSlots(m: FaceMesh) {
  const slots = Array.from({ length: rim.length }, (_, k) =>
    m.faceIds.indexOf(floorPrefix + k),
  );
  assert.ok(slots.every((i) => i >= 0) && new Set(slots).size === rim.length);
  return slots;
}
const fan = floorSlots(prior),
  first = fan[0],
  inPlace = new Set(fan);
const added = (f: number) => inPlace.has(f) || f >= baseF;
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
    radial(pt(prior.referencePosition, prior.thirdPerianth.mountRim[0])),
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

function preserveFaceOrdinals(
  after: FaceMesh,
  before: FaceMesh,
  vertexCount: number,
) {
  const slots = new Map(floorSlots(before).map((f, k) => [f, k]));
  for (let i = 0; i < before.faceIds.length; i++) {
    const t = after.index.subarray(3 * i, 3 * i + 3),
      k = slots.get(i);
    if (k === undefined) {
      assert.equal(
        after.faceIds[i],
        before.faceIds[i],
        "retained ID shifted at " + i,
      );
      assert.equal(
        after.faceOwners[i],
        before.faceOwners[i],
        "retained owner shifted at " + i,
      );
      assert.equal(t[0], before.index[3 * i]);
      assert.equal(t[1], before.index[3 * i + 1]);
      assert.equal(t[2], before.index[3 * i + 2]);
    } else {
      assert.equal(
        after.faceIds[i],
        ns + "/gynobase/f/collar/0/" + k + "/a",
        "missing directed floor bridge at " + i,
      );
      assert.equal(after.faceOwners[i], ns + "/gynobase");
      assert.equal(t[0], rim[k]);
      assert.equal(t[1], rim[(k + 1) % rim.length]);
      assert.ok(t[2] >= vertexCount, "floor slot got a nonlocal facet");
    }
  }
}
function preservedUpperFirstFace(
  after: Pick<Upper, "upperCyme" | "index" | "faceIds" | "faceOwners">,
  before: Upper,
) {
  const f = before.upperCyme.firstFace;
  assert.equal(before.faceIds[f], upperStartId);
  assert.equal(after.upperCyme.firstFace, f, "upper firstFace ordinal changed");
  assert.equal(
    after.faceIds[after.upperCyme.firstFace],
    upperStartId,
    "upper firstFace no longer names its original geometry",
  );
  assert.equal(after.faceOwners[f], before.faceOwners[f]);
  assert.deepEqual(
    after.index.subarray(3 * f, 3 * f + 3),
    before.index.subarray(3 * f, 3 * f + 3),
  );
}
function preserve(m: M) {
  assert.deepEqual(m.thirdGynoecium.floorRim, rim);
  assert.equal(m.thirdGynoecium.stigma.tip, dead);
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
  // This composite must actually include the approved upper stage, not
  // the earlier third-perianth-only fixture or a synthetic surrogate.
  assert.ok(m.upperCyme, "default builder omitted the approved upper cyme");
  preserveFaceOrdinals(m, prior, baseV);
  preservedUpperFirstFace(m, prior);
  const { proofFloor, ...oldPerianth } = prior.thirdPerianth;
  assert.deepEqual(proofFloor, { center: dead, rim });
  assert.deepEqual(m.thirdPerianth, oldPerianth);
  assert.ok(!m.vertexIds.includes(prior.vertexIds[dead]));
  assert.ok(
    m.faceIds.every(
      (id) =>
        !id.startsWith("borage-original/cluster/3/receptacle/f/proof-floor/"),
    ),
    "third proof floor retained",
  );
  const meshKeys = new Set([
    "referencePosition",
    "position",
    "vertexIds",
    "vertexOwners",
    "index",
    "faceIds",
    "faceOwners",
    "thirdPerianth",
  ]);
  for (const k of Object.keys(prior) as (keyof typeof prior)[])
    if (!meshKeys.has(k))
      assert.deepEqual(m[k], prior[k], "prior descriptor changed: " + k);
}
test("remove only the third temporary floor and preserve all other encoding and anatomy metadata", () => {
  const m = buildBorageThirdMatureGynoecium();
  preserve(m);
  assert.ok(
    m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageThirdMatureGynoecium(), m);
});
test("moved floor rim, bad prior fan and retained proof cap fail", () => {
  const a = buildBorageUpperCymeOriginalVariant();
  a.position[3 * rim[0]] += 0.0001;
  assert.throws(() => openThirdFloor(a), /third proof-floor rim/);
  const b = buildBorageUpperCymeOriginalVariant();
  [b.index[3 * first + 1], b.index[3 * first + 2]] = [
    b.index[3 * first + 2],
    b.index[3 * first + 1],
  ];
  assert.throws(() => openThirdFloor(b), /third proof-floor fan/);
  const m = buildBorageThirdMatureGynoecium();
  m.faceIds.push(prior.faceIds[first]);
  m.faceOwners.push(prior.faceOwners[first]);
  assert.throws(() => preserve(m), /third proof floor retained/);
});

function winding(m: M, p: P, q: V) {
  let sum = 0;
  const [x, y, z] = q;
  for (let f = 0; f < m.index.length; f += 3) {
    const a = 3 * m.index[f],
      b = 3 * m.index[f + 1],
      c = 3 * m.index[f + 2];
    const ax = p[a] - x,
      ay = p[a + 1] - y,
      az = p[a + 2] - z,
      bx = p[b] - x,
      by = p[b + 1] - y,
      bz = p[b + 2] - z,
      cx = p[c] - x,
      cy = p[c + 1] - y,
      cz = p[c + 2] - z;
    const A = Math.sqrt(ax * ax + ay * ay + az * az),
      B = Math.sqrt(bx * bx + by * by + bz * bz),
      C = Math.sqrt(cx * cx + cy * cy + cz * cz);
    const triple =
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx);
    sum +=
      2 *
      Math.atan2(
        triple,
        A * B * C +
          (ax * bx + ay * by + az * bz) * C +
          (bx * cx + by * cy + bz * cz) * A +
          (cx * ax + cy * ay + cz * az) * B,
      );
  }
  return sum / (4 * Math.PI);
}

test("stable floor IDs and exact triples survive arbitrary changes to upstream face ordinals", () => {
  const rev = Array.from(
    { length: prior.faceIds.length },
    (_, i) => (i + first + 7) % prior.faceIds.length,
  );
  const changed = {
    ...prior,
    faceIds: rev.map((i) => prior.faceIds[i]),
    faceOwners: rev.map((i) => prior.faceOwners[i]),
    index: Uint16Array.from(
      rev.flatMap((i) => Array.from(prior.index.subarray(3 * i, 3 * i + 3))),
    ),
    upperCyme: {
      ...prior.upperCyme,
      firstFace: rev.indexOf(prior.upperCyme.firstFace),
    },
    unrelatedProofTag: { kept: true },
  };
  assert.notEqual(changed.faceIds[first], prior.faceIds[first]);
  const after = graftThirdMatureGynoecium(changed),
    nominal = buildBorageThirdMatureGynoecium();
  assert.equal(after.unrelatedProofTag, changed.unrelatedProofTag);
  assert.notEqual(changed.upperCyme.firstFace, prior.upperCyme.firstFace);
  const shifted = floorSlots(changed);
  assert.notDeepEqual(shifted, fan);
  assert.ok(
    shifted[0] > shifted[7],
    "floor fan was not intentionally split across the array wrap",
  );
  preserveFaceOrdinals(after, changed, baseV);
  preservedUpperFirstFace(after, changed);
  assert.deepEqual(after.faceIds.slice(baseF), nominal.faceIds.slice(baseF));
  assert.deepEqual(
    after.faceOwners.slice(baseF),
    nominal.faceOwners.slice(baseF),
  );
  assert.deepEqual(
    after.index.subarray(3 * baseF),
    nominal.index.subarray(3 * baseF),
  );
  assert.deepEqual(after.referencePosition, nominal.referencePosition);
  assert.deepEqual(after.position, nominal.position);
  assert.deepEqual(after.thirdGynoecium, nominal.thirdGynoecium);
  assert.equal("proofFloor" in after.thirdPerianth, false);
});
test("all three upper proof ports retain the exact same indexed face fan and both byte encodings", () => {
  const m = buildBorageThirdMatureGynoecium();
  for (const [type, owner, tag] of [
    ["terminal", "borage-preview/stalk/0", "upper-terminal"],
    ["fifth", "borage-preview/stalk/5", "young"],
    ["sixth", "borage-preview/stalk/6", "young"],
  ] as const) {
    const port = prior.ports[type];
    assert.deepEqual(m.ports[type], port);
    assert.equal(port.rim.length, 24);
    for (const [k, i] of port.rim.entries()) {
      const id = owner + "/f/cap/" + tag + "/" + k,
        f = prior.faceIds.indexOf(id);
      assert.ok(f >= prior.upperCyme.firstFace);
      assert.equal(m.faceIds[f], id);
      assert.equal(m.faceOwners[f], owner);
      assert.deepEqual(Array.from(m.index.subarray(3 * f, 3 * f + 3)), [
        port.center,
        i,
        port.rim[(k + 1) % port.rim.length],
      ]);
    }
    for (const i of [port.center, ...port.rim]) {
      assert.deepEqual(
        m.referencePosition.subarray(3 * i, 3 * i + 3),
        prior.referencePosition.subarray(3 * i, 3 * i + 3),
      );
      assert.deepEqual(
        m.position.subarray(3 * i, 3 * i + 3),
        prior.position.subarray(3 * i, 3 * i + 3),
      );
    }
  }
});
test("the re-staged organ keeps its earlier authored faces and both coordinate encodings by stable identity", () => {
  const old = graftThirdMatureGynoecium(buildBorageThirdMaturePerianth()),
    together = buildBorageThirdMatureGynoecium();
  type Organ = Pick<
    Upper,
    | "faceIds"
    | "faceOwners"
    | "index"
    | "vertexIds"
    | "vertexOwners"
    | "referencePosition"
    | "position"
  >;
  function scoped(m: Organ) {
    const vertices = m.vertexIds.flatMap((id, i) =>
      m.vertexOwners[i].startsWith(ns + "/")
        ? [
            [
              id,
              m.vertexOwners[i],
              Array.from(m.referencePosition.subarray(3 * i, 3 * i + 3)),
              Array.from(m.position.subarray(3 * i, 3 * i + 3)),
            ],
          ]
        : [],
    );
    const faces = m.faceIds.flatMap((id, f) =>
      m.faceOwners[f].startsWith(ns + "/")
        ? [
            [
              id,
              m.faceOwners[f],
              Array.from(
                m.index.subarray(3 * f, 3 * f + 3),
                (i) => m.vertexIds[i],
              ),
            ],
          ]
        : [],
    );
    return { vertices, faces };
  }
  assert.deepEqual(scoped(old), scoped(together));
});
test("wrong duplicate stable ID and extra retained reference to the supposedly retired center both fail", () => {
  const a = buildBorageUpperCymeOriginalVariant();
  a.faceIds[first - 1] = a.faceIds[first];
  assert.throws(() => openThirdFloor(a), /third proof-floor fan/);
  const b = buildBorageUpperCymeOriginalVariant();
  b.index[0] = dead;
  assert.throws(() => openThirdFloor(b), /third proof-floor center still live/);
});
function anatomy(m: M, p: P) {
  const a = m.thirdGynoecium,
    z = (i: number) => h(pt(p, i)),
    R0 = (i: number) => r(pt(p, i));
  const spread = (q: number[]) => Math.max(...q) - Math.min(...q);
  const insertion = h(center(p, a.style[0])),
    heights: number[] = [],
    radii: number[] = [];
  assert.equal(a.lobes.length, 4);
  assert.ok(
    insertion > 0.44 && insertion < 0.48,
    "third style not in the deep basin",
  );
  for (const [k, l] of a.lobes.entries()) {
    assert.equal(l.owner, ns + "/ovary/lobe/" + k);
    assert.ok(l.crest.length >= 7 && l.saddles.length === 2);
    assert.ok(l.crest.every((i) => m.vertexOwners[i] === l.owner));
    const crest = Math.max(...l.crest.map(z)),
      rr = Math.max(...l.crest.map(R0));
    heights.push(crest);
    radii.push(rr);
    assert.ok(crest >= 0.73 && crest < 0.82 && rr > 0.5 && rr < 0.59);
    assert.ok(
      crest - insertion > 0.23 &&
        crest - Math.max(...l.saddles.flat().map(z)) > 0.14,
      "third lobe lacks a real saddle and recessed insertion",
    );
    assert.ok(
      rr - Math.max(...l.saddles.flat().map(R0)) > 0.033,
      "third rounded lobe flattened",
    );
    const angle = 0.21 + (k * Math.PI) / 2;
    assert.ok(
      Math.abs(winding(m, p, pose(0.626, 0.43, angle)) - 1) < 1e-9,
      "third ovary lobe lacks tissue",
    );
    assert.ok(
      Math.abs(winding(m, p, pose(0.626, 0.43, angle + Math.PI / 4))) < 1e-9,
      "third ovary fills its interlobe air",
    );
  }
  assert.ok(
    spread(heights) > 0.054 && spread(radii) > 0.038,
    "third lobes are cloned",
  );
  const styleCentres = a.style.map((row) => center(p, row)),
    lean = styleCentres.map(r);
  const max = Math.max(...lean),
    top = h(styleCentres[styleCentres.length - 1]),
    pivot = lean.indexOf(max);
  assert.ok(
    max > 0.052 &&
      max < 0.069 &&
      pivot >= 4 &&
      pivot < lean.length - 4 &&
      lean[0] < 0.003 &&
      lean[lean.length - 1] < 0.035 &&
      max - lean[lean.length - 1] > 0.024,
    "third style lacks the bowed return",
  );
  assert.ok(
    h(styleCentres[pivot]) > 0.7 && h(styleCentres[pivot]) < 1.02 && top > 1.08,
  );
  for (const [j, row] of a.style.entries()) {
    assert.ok(
      row.every((i) => m.vertexOwners[i] === ns + "/style"),
      "wrong third style owner",
    );
    const d = row.map((i) => len(sub(pt(p, i), styleCentres[j])) / R);
    assert.ok(
      d.every((x) => x > 0.033 && x < 0.069),
      "third style is too thin or broad",
    );
  }
  const tip = pt(p, a.stigma.tip);
  assert.ok(
    h(tip) > 1.221 && h(tip) < 1.261 && r(tip) < 0.034,
    "wrong included minute stigma apex",
  );
  assert.ok(
    a.stigma.rings.every((row) =>
      row.every((i) => m.vertexOwners[i] === ns + "/stigma" && R0(i) < 0.111),
    ),
  );
  assert.ok(
    Math.abs(winding(m, p, pose(0.16)) - 1) < 1e-9,
    "retained receptacle tissue missing",
  );
  assert.ok(
    Math.abs(winding(m, p, styleCentres[pivot]) - 1) < 1e-9,
    "bowed style center does not contain tissue",
  );
  for (const hh of [0.87, 1.05, 1.235, 1.31, 1.72])
    for (const rr of [0.22, 0.46, 0.6])
      for (const t of [0.21, 1.27, 2.49, 3.33, 4.35, 5.73])
        assert.ok(
          Math.abs(winding(m, p, pose(hh, rr, t))) < 1e-9,
          "third annular air obstructed",
        );
  for (const hh of [1.28, 1.31, 1.68])
    assert.ok(
      Math.abs(winding(m, p, pose(hh))) < 1e-9,
      "third above-tip axial air obstructed",
    );
  return {
    insertion,
    heights,
    radii,
    bowMax: max,
    bowAt: h(styleCentres[pivot]),
    bowEnd: lean[lean.length - 1],
    tipH: h(tip),
    tipR: r(tip),
  };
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
    [0.293, 0.317, 0.415, 0.381],
    [0.317, 0.36, 0.526, 0.447],
    [0.36, 0.42, 0.64, 0.501],
    [0.42, 0.86, 0.688, 0.59],
    [0.86, 1.275, 0.76, 0.15],
    [1.275, 4.1, 0.809, 0],
  ];
  const result = bands.map(() => ({ oldLower: Infinity, newUpper: 0 }));
  for (let f = 0; f < m.faceIds.length; f++) {
    const p0 = Array.from(m.index.subarray(3 * f, 3 * f + 3)).map((i) =>
      pt(p, i),
    );
    for (const [k, [low, high]] of bands.entries()) {
      const q = clip(clip(p0, low, true), high, false);
      if (!q.length) continue;
      if (added(f))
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
  // Convex support separates the entire .22R–.60R annulus above .86R,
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
    ...m.thirdGynoecium.lobes.map((l) => l.owner),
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
    if (added(f)) {
      assert.ok(
        owners.has(owner) && m.faceIds[f].startsWith(owner + "/f/"),
        "wrong third organ owner",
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
      if (prev !== undefined && added(f) !== added(prev))
        assert.ok(seam.delete(e), "wrong floor seam");
      inc.set(e, f);
      assert.ok(!links[i].has(k), "repeated directed edge");
      links[i].set(k, l);
      if (!added(f)) continue;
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

test("four differently rounded lobes and a returning included style preserve scoped annular and axial air on one shell", (t) => {
  const m = buildBorageThirdMatureGynoecium();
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
test("bad pose, wrong winding, straight style and a blocked annulus are rejected by actual geometry", () => {
  const m = buildBorageThirdMatureGynoecium(),
    p = m.position,
    f = 3 * first,
    d = m.thirdGynoecium;
  [m.index[f + 1], m.index[f + 2]] = [m.index[f + 2], m.index[f + 1]];
  assert.throws(
    () => topology(m, p),
    /repeated directed edge|unpaired directed edge/,
  );
  [m.index[f + 1], m.index[f + 2]] = [m.index[f + 2], m.index[f + 1]];
  const high = p.slice();
  for (const i of d.style[0]) high.set(add(pt(p, i), mul(n, 0.35 * R)), 3 * i);
  assert.throws(() => anatomy(m, high), /not in the deep basin/);
  const straight = p.slice();
  for (const row of d.style) {
    const off = radial(center(p, row));
    for (const i of row) straight.set(sub(pt(p, i), off), 3 * i);
  }
  assert.throws(() => anatomy(m, straight), /lacks the bowed return/);
  const plug = p.slice();
  plug.set(pose(1.125, 0.41, 0.4), 3 * d.stigma.tip);
  assert.throws(() => clearance(m, plug), /blocks certified radial clearance/);
});
test("equalized actual crest heights cannot substitute for four independent lobe profiles", () => {
  const m = buildBorageThirdMatureGynoecium(),
    p = m.position.slice();
  for (const l of m.thirdGynoecium.lobes) {
    const crest = Math.max(...l.crest.map((i) => h(pt(p, i))));
    for (const i of l.crest) {
      const v = pt(p, i);
      if (h(v) > 0.705) p.set(add(v, mul(n, (0.77 - crest) * R)), 3 * i);
    }
  }
  assert.throws(() => anatomy(m, p), /third lobes are cloned/);
});
