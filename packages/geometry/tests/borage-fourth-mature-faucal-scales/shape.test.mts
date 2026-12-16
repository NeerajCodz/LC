import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthMatureFaucalScales } from "../../src/borage/fourth-mature-faucal-scales/index.mjs";

type V = [number, number, number];
type P = Float64Array | Float32Array;
const m = buildBorageFourthMatureFaucalScales(),
  flaps = m.fourthFaucalScales;
const ns = "borage-original/cluster/4/";
const cup = ns + "corolla/faucal-scale/",
  stem = ns + "androecium/stamen/",
  gyn = ns + "gynoecium/";
const O: V = [0.64, 0.09, -0.18],
  N: V = [0.64, -0.4799999999999994, -0.6000000000000002],
  U: V = [0.7593189305143975, 0.5146265818067299, 0.39823892710330705],
  R = 0.0085;
const A: V = [0.6, 0.22, 0.24],
  B: V = [0.719856043185605, -0.4599080275908032, 0.5198960311896037],
  C: V = [-0.665635355754274, -0.6697585672595123, 0.3291702215455802];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const V4 = cross(N, U),
  V3 = cross(B, C);
const len = (a: V) => Math.hypot(...a);
const r = (a: V) => Math.hypot(a[0], a[1]);
const pm = (h: number, d = 0, a = 0): V => [
  d * Math.cos(a),
  d * Math.sin(a),
  h,
];
const spread = (a: number[]) => Math.max(...a) - Math.min(...a);
const direction = (k: number) => (2 * Math.PI * (k + 0.5)) / 5;
const average = (a: V[]) => mul(a.reduce(add), 1 / a.length);
function local(x: V): V {
  const q = mul(sub(x, O), 1 / R);
  return [dot(q, U), dot(q, V4), dot(q, N)];
}
const copy = (p: P) =>
  Array.from({ length: p.length / 3 }, (_, i) =>
    local([p[3 * i], p[3 * i + 1], p[3 * i + 2]]),
  );
function thirdPoint(h: number, d = 0, a = 0) {
  return local(
    add(
      A,
      mul(
        add(mul(B, h), mul(add(mul(C, Math.cos(a)), mul(V3, Math.sin(a))), d)),
        R,
      ),
    ),
  );
}
function morphology(p: V[]) {
  const reach: number[] = [],
    height: number[] = [],
    width: number[] = [],
    recess: number[] = [],
    notch: number[] = [],
    radialNotch: number[] = [],
    cants: number[] = [];
  let thickness = Infinity,
    low = Infinity,
    high = -Infinity;
  for (const [k, s] of flaps.entries()) {
    const axis = pm(0, 1, direction(k)),
      across = pm(0, 1, direction(k) + Math.PI / 2);
    const roof = s.top.map((row) => row.map((i) => p[i])),
      back = s.back.map((row) => row.map((i) => p[i]));
    for (let i = 1; i < roof.length; i++)
      for (let j = 0; j < roof[i].length; j++) {
        thickness = Math.min(thickness, roof[i][j][2] - back[i][j][2]);
        low = Math.min(low, roof[i][j][2], back[i][j][2]);
        high = Math.max(high, roof[i][j][2], back[i][j][2]);
      }
    const floor = roof[3][4][2],
      tip = roof[10];
    recess.push(
      Math.min(
        Math.max(roof[1][4][2], roof[2][4][2]),
        Math.max(roof[3][1][2], roof[4][1][2]),
        Math.max(roof[3][7][2], roof[4][7][2]),
        roof[6][4][2],
      ) - floor,
    );
    notch.push(Math.min(tip[0][2], tip[8][2]) - tip[4][2]);
    radialNotch.push(
      dot(tip[4], axis) - Math.max(dot(tip[0], axis), dot(tip[8], axis)),
    );
    width.push(dot(sub(tip[8], tip[0]), across));
    reach.push(dot(tip[4], axis));
    height.push(tip[4][2]);
    cants.push(tip[8][2] - tip[0][2]);
  }
  const q = {
    thickness,
    low,
    high,
    reach,
    height,
    width,
    recess,
    notch,
    radialNotch,
    cants,
  };
  assert.ok(
    thickness > 0.02 && low > 1.15 && high < 1.48,
    "thin or folded cup: " + JSON.stringify(q),
  );
  assert.ok(
    recess.every((x) => x > 0.025) &&
      notch.every((x) => x > 0.037) &&
      radialNotch.every((x) => x > 0.008),
    "filled cup recess or lip notch: " + JSON.stringify(q),
  );
  assert.ok(
    width.every((x) => x > 0.139 && x < 0.183) &&
      reach.every((x) => x > 0.634 && x < 0.655) &&
      height.every((x) => x > 1.355 && x < 1.396),
    "implausible closed outline: " + JSON.stringify(q),
  );
  assert.ok(
    spread(width) > 0.039 &&
      spread(height) > 0.034 &&
      spread(reach) > 0.015 &&
      spread(cants) > 0.034,
    "cloned cup profile: " + JSON.stringify(q),
  );
  return q;
}
function clip(xs: V[], h: number, above: boolean) {
  const t: V[] = [];
  const fits = (x: V) => (above ? x[2] >= h : x[2] <= h);
  for (const [i, a] of xs.entries()) {
    const b = xs[(i + 1) % xs.length];
    if (fits(a)) t.push(a);
    if (fits(a) !== fits(b))
      t.push(add(a, mul(sub(b, a), (h - a[2]) / (b[2] - a[2]))));
  }
  return t;
}
function clearance(p: V[]) {
  let cupRad = Infinity,
    stemRad = Infinity,
    lowCup = Infinity,
    wCup = 0,
    wStem = 0,
    stigma = 0,
    foreignH = -Infinity,
    nonRim = 0,
    cups = 0,
    stems = 0;
  const frameRims = new Set(flaps.flatMap((s) => s.rim));
  const wall = Array<number>(5).fill(Infinity);
  const bands = [
    [1.1, 1.17],
    [1.17, 1.222],
    [1.222, 1.24],
    [1.24, 1.36],
    [1.36, 1.58],
  ];
  for (const [f, owner] of m.faceOwners.entries()) {
    const ids = Array.from(m.index.subarray(f * 3, f * 3 + 3)),
      q = ids.map((i) => p[i]);
    if (!owner.startsWith(ns)) {
      foreignH = Math.max(foreignH, ...q.map((x) => x[2]));
      continue;
    }
    const fourCup = owner.startsWith(cup),
      fourStem = owner.startsWith(stem);
    if (fourCup || fourStem) {
      const k = Number(
        owner.slice((fourCup ? cup : stem).length).split("/")[0],
      );
      const theta = fourCup ? direction(k) : (2 * Math.PI * k) / 5;
      const axis = pm(0, 1, theta),
        trans = pm(0, 1, theta + Math.PI / 2);
      for (const [j, a] of q.entries()) {
        const s = dot(a, axis),
          w = Math.abs(Math.atan2(dot(a, trans), s));
        if (fourCup) {
          cupRad = Math.min(cupRad, s);
          wCup = Math.max(wCup, w);
          if (!frameRims.has(ids[j])) nonRim = Math.max(nonRim, r(a));
        } else {
          stemRad = Math.min(stemRad, s);
          wStem = Math.max(wStem, w);
        }
      }
      if (fourCup) {
        cups++;
        for (const x of clip(q, 1.24, false))
          lowCup = Math.min(lowCup, dot(x, axis));
      } else stems++;
      continue;
    }
    if (owner.startsWith(gyn)) {
      for (const a of clip(q, 1.1, true)) stigma = Math.max(stigma, r(a));
      continue;
    }
    for (const [k, [a, b]] of bands.entries()) {
      const poly = clip(clip(q, a, true), b, false);
      if (!poly.length) continue;
      const mean = average(poly),
        dir = pm(0, 1, Math.atan2(mean[1], mean[0]));
      wall[k] = Math.min(wall[k], ...poly.map((x) => dot(x, dir)));
    }
  }
  const angle = Math.PI / 5 - wCup - wStem;
  const gap = R * 2 * Math.sqrt(cupRad * stemRad) * Math.sin(angle / 2);
  const out = {
    cupRad,
    stemRad,
    lowCup,
    stigma,
    wall,
    nonRim,
    foreignH,
    cupDeg: (wCup * 180) / Math.PI,
    stamenDeg: (wStem * 180) / Math.PI,
    gap,
    angleDeg: (angle * 180) / Math.PI,
  };
  assert.equal(cups, 1930);
  assert.equal(stems, 3690);
  assert.ok(
    cupRad > 0.605 &&
      stemRad > 0.613 &&
      lowCup > 0.685 &&
      stigma > 0 &&
      stigma < 0.065,
    "physical throat or stigma clearance lost: " + JSON.stringify(out),
  );
  assert.ok(
    out.cupDeg < 9.5 &&
      out.stamenDeg < 7.4 &&
      out.angleDeg > 19 &&
      gap > 0.0017,
    "stamen-cup wedge gap lost: " + JSON.stringify(out),
  );
  assert.ok(
    foreignH < 0.00002 &&
      nonRim < 0.738 &&
      wall.every((v, i) => v > [0.741, 0.747, 0.75, 0.844, 1.353][i]),
    "other heads or fourth casing no longer clear",
  );
  return out;
}
function winding(p: V[], a: V) {
  let z = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const x = sub(p[m.index[i]], a),
      y = sub(p[m.index[i + 1]], a),
      v = sub(p[m.index[i + 2]], a);
    const L = len(x),
      M = len(y),
      N = len(v);
    z +=
      2 *
      Math.atan2(
        dot(x, cross(y, v)),
        L * M * N + dot(x, y) * N + dot(y, v) * L + dot(v, x) * M,
      );
  }
  return z / (4 * Math.PI);
}
test("five unique actual roof depressions and thick notched lips protect the casing and alternating stamen sectors", (t) => {
  for (const q of [m.referencePosition, m.position]) {
    const p = copy(q);
    t.diagnostic(
      JSON.stringify({
        type: q.constructor.name,
        ...morphology(p),
        ...clearance(p),
      }),
    );
  }
});
test("solid-angle evidence distinguishes fourth chambers and open bores from the retained third cups", (t) => {
  for (const q of [m.referencePosition, m.position]) {
    const p = copy(q);
    let solid = 0,
      air = 0;
    const check = (a: V, w: number) => {
      assert.ok(Math.abs(winding(p, a) - w) < 1e-8, "wrong tissue/air at " + a);
      if (w) solid++;
      else air++;
    };
    for (const [k, s] of flaps.entries()) {
      for (const i of [2, 3, 6, 10]) {
        const x = p[s.top[i][4]],
          b = p[s.back[i][4]];
        check(average([x, b]), 1);
        check(add(x, [0, 0, 0.014]), 0);
      }
      for (const h of [1.06, 1.24, 1.57, 1.71])
        check(pm(h, 0.68, direction(k)), 0);
      const thirdCu = m.thirdFaucalScales[k];
      check(average([p[thirdCu.top[5][3]], p[thirdCu.back[5][3]]]), 1);
      check(thirdPoint(1.25, 0.6, direction(k)), 0);
    }
    for (const h of [0.82, 0.95, 1.1, 1.235, 1.76])
      for (const radius of [0.22, 0.6])
        for (const a of [0.27, 2.7, 4.46]) check(pm(h, radius, a), 0);
    for (const h of [1.17, 1.25, 1.48, 1.78, 4.2])
      for (const radius of [0, 0.15]) check(pm(h, radius, 0.86), 0);
    for (const a of [1.29, 1.55, 1.9]) check(thirdPoint(a), 0);
    t.diagnostic(JSON.stringify({ type: q.constructor.name, solid, air }));
  }
});
test("raising an actual basin, compressing a thickness layer, and filling a lip notch fail independently", () => {
  const s = flaps[1];
  const p = copy(m.position),
    a = s.top[3][4],
    b = s.back[3][4];
  p[a][2] += 0.02;
  p[b][2] += 0.02;
  assert.throws(() => morphology(p), /filled cup recess/);
  const q = copy(m.position);
  q[s.back[10][0]][2] = q[s.top[10][0]][2];
  assert.throws(() => morphology(q), /thin or folded cup/);
  const x = copy(m.position),
    k = s.top[10][4],
    j = s.top[10][0],
    d = pm(0, 1, direction(1));
  x[k] = add(x[k], mul(d, dot(x[j], d) - dot(x[k], d)));
  assert.throws(() => morphology(x), /lip notch/);
});
test("an actual flap point moved into the prior bore or toward an adjacent stamen fails clearance", () => {
  const i = flaps[1].top[10][4],
    q = copy(m.position),
    x = copy(m.position);
  q[i] = pm(1.33, 0.578, direction(1));
  assert.throws(() => clearance(q), /physical throat/);
  x[i] = pm(1.33, 0.65, direction(1) - 0.22);
  assert.throws(() => clearance(x), /wedge gap/);
});
