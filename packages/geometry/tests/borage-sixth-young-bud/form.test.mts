import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageSixthYoungBud } from "../../src/borage/sixth-young-bud/index.mjs";

type V = [number, number, number];
type P = Float64Array | Float32Array;
const m = buildBorageSixthYoungBud(),
  b = m.sixthYoungBud,
  ns = "borage-original/cluster/6/";
const O: V = [0.34, -0.07, 0.04],
  N: V = [-0.3599820013498871, -0.8799560032997257, 0.3099845011624023],
  U: V = [-0.07949622520002136, 0.35998200134988717, 0.9295661939222389],
  O5: V = [0.53, -0.04, 0.09],
  N5: V = [0.3201120588343208, -0.880308161794383, 0.350122564350038],
  U5: V = [0.1438703611927753, -0.32011205883432053, -0.936391792445402],
  O4: V = [0.64, 0.09, -0.18],
  N4: V = [0.64, -0.48, -0.6],
  U4: V = [0.7593189305143975, 0.5146265818067299, 0.39823892710330705],
  R = 0.0085;
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const sum = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a: V) => Math.hypot(...a);
const r = (a: V) => Math.hypot(a[0], a[1]);
const center: V = [0.02, -0.018, 0];
const point = (h: number, d = 0, t = 0): V => [
  d * Math.cos(t),
  d * Math.sin(t),
  h,
];
function project(a: V, o: V, n: V, u: V, v: V): V {
  const q = mul(sub(a, o), 1 / R);
  return [dot(q, u), dot(q, v), dot(q, n)];
}
function local(p: P, o = O, n = N, u = U) {
  const v = cross(n, u);
  return Array.from({ length: p.length / 3 }, (_, i) =>
    project([p[3 * i], p[3 * i + 1], p[3 * i + 2]], o, n, u, v),
  );
}
const spread = (a: number[]) => Math.max(...a) - Math.min(...a);
const mean = (x: V[]) => mul(x.reduce(sum), 1 / x.length);
const membership = [...m.faceOwners.keys()].filter((i) =>
  m.faceOwners[i].startsWith(ns),
);
function trim(t: V[], h: number, next: boolean) {
  const q: V[] = [],
    fit = (a: V) => (next ? a[2] >= h : a[2] <= h);
  for (const [j, a] of t.entries()) {
    const b = t[(j + 1) % t.length];
    if (fit(a)) q.push(a);
    if (fit(a) !== fit(b))
      q.push(sum(a, mul(sub(b, a), (h - a[2]) / (b[2] - a[2]))));
  }
  return q;
}
// Project the whole clipped polygon to a supporting ray that separates
// it from the tested axis; the extrema bound the triangle interiors.
function support(t: V[], c: V) {
  const d = sub(mean(t), c),
    a = Math.atan2(d[1], d[0]);
  return Math.min(...t.map((p) => dot(sub(p, c), point(0, 1, a))));
}
function aperture(p: V[]) {
  const q = b.corolla.aperture.map((i) => p[i]),
    peak = q.map((x) => r(sub(x, center)));
  let low = Infinity;
  for (const [j, a] of q.entries())
    low = Math.min(low, support([a, q[(j + 1) % q.length]], center));
  const high = Math.max(...peak),
    th = mean(q),
    e = r(th);
  assert.ok(
    low > 0.045 && high < 0.105 && high - low > 0.013 && e > 0.02 && e < 0.035,
    "sixth mouth closed, round or uncentered: " +
      JSON.stringify({ low, high, e }),
  );
  return { lipLow: low, lipHigh: high, epsilon: e };
}
function shape(p: V[]) {
  const crest = b.calyx.sepalCrests.map((i) => p[i][2]),
    trough = b.calyx.saddles.map((i) => p[i][2]);
  assert.equal(new Set(b.calyx.sepalCrests).size, 5);
  assert.equal(new Set(b.calyx.saddles).size, 5);
  assert.ok(
    crest.every(
      (v, k) => Math.abs(v - [2.3, 2.18, 2.34, 2.11, 2.24][k]) < 0.042,
    ) &&
      spread(crest) > 0.18 &&
      crest.every((v) => v > Math.max(...trough) + 0.3),
    "cloned or missing five crests: " + JSON.stringify({ crest, trough }),
  );
  assert.ok(
    p[b.proofFloor.center][2] > 0.82 &&
      p[b.proofFloor.center][2] < 0.89 &&
      b.proofFloor.rim.every(
        (i) => p[i][2] > p[b.proofFloor.center][2] + 0.006,
      ),
    "sixth floor not sunken",
  );
  const row = b.corolla.lip;
  assert.ok(row.length >= 5 && row.every((t) => t.length === 24));
  const low = Math.min(...row[0].map((i) => r(sub(p[i], center)))),
    high = Math.max(...b.corolla.aperture.map((i) => r(sub(p[i], center))));
  assert.ok(low - high > 0.026, "sixth lip too thin to carry a rolled return");
  const rollInner = b.calyx.turn.at(-1)!,
    rollThickness = Math.min(
      ...b.calyx.outer.at(-1)!.map((i, j) => r(p[i]) - r(p[rollInner[j]])),
    );
  assert.ok(
    rollThickness > 0.035,
    "sixth crest has lost its radial cross thickness",
  );
  return {
    crest,
    trough,
    depth: p[b.proofFloor.center][2],
    rollThickness,
    lipThickness: low - high,
    ...aperture(p),
  };
}
function clearance(p: V[]) {
  let minH = Infinity,
    maxH = -Infinity,
    maxR = 0,
    air = Infinity,
    wide = Infinity;
  const root = new Set(b.mountRim);
  const bands = [
    [1.081, 1.17],
    [1.17, 1.34],
    [1.34, 1.52],
    [1.52, 1.7],
    [1.7, 1.8],
    [1.8, 1.91],
    [1.91, 2.02],
    [2.02, 2.12],
  ];
  const calyx = Array<number>(bands.length).fill(Infinity),
    corolla = Array<number>(bands.length).fill(0);
  for (const f of membership) {
    const ids = m.index.subarray(3 * f, 3 * f + 3),
      t = Array.from(ids, (i) => p[i]);
    for (const [j, v] of t.entries()) {
      if (!root.has(ids[j])) minH = Math.min(minH, v[2]);
      maxH = Math.max(maxH, v[2]);
      maxR = Math.max(maxR, r(v));
    }
    const at = trim(t, 1.12, true);
    if (at.length) {
      air = Math.min(air, support(at, center));
      const small = trim(at, 1.58, false);
      if (small.length) wide = Math.min(wide, support(small, center));
    }
    const own = m.faceOwners[f];
    if (!own.startsWith(ns + "calyx") && !own.startsWith(ns + "corolla"))
      continue;
    for (const [k, [l, h]] of bands.entries()) {
      const q = trim(trim(t, l, true), h, false);
      if (!q.length) continue;
      if (own.startsWith(ns + "calyx"))
        calyx[k] = Math.min(calyx[k], support(q, [0, 0, 0]));
      else corolla[k] = Math.max(corolla[k], ...q.map(r));
    }
  }
  assert.ok(
    minH >= 0.12 && maxH <= 2.42 && maxR <= 1.25,
    "sixth material exceeded its authored bowl envelope",
  );
  assert.ok(
    air > 0.045 && wide > 0.18,
    "connected sixth lumen lost: " + JSON.stringify({ air, wide }),
  );
  const wallGap = calyx.map((r, k) => r - corolla[k]);
  assert.ok(
    wallGap.every((v) => Number.isFinite(v) && v > 0.065),
    "calyx touches corolla passage: " + wallGap,
  );
  return { minH, maxH, maxR, air, wide, wallGap };
}
function winding(p: V[], a: V) {
  let w = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const x = sub(p[m.index[i]], a),
      y = sub(p[m.index[i + 1]], a),
      z = sub(p[m.index[i + 2]], a);
    const L = len(x),
      M = len(y),
      N = len(z);
    w +=
      2 *
      Math.atan2(
        dot(x, cross(y, z)),
        L * M * N + dot(x, y) * N + dot(y, z) * L + dot(z, x) * M,
      );
  }
  return w / (4 * Math.PI);
}
test("uneven enclosed calyx crests, round eccentric lip and sunken bowl have continuous measured passages", (t) => {
  for (const q of [m.referencePosition, m.position]) {
    const p = local(q);
    t.diagnostic(
      JSON.stringify({
        type: q.constructor.name,
        ...shape(p),
        ...clearance(p),
      }),
    );
  }
});
test("the bore and calyx gap contain real clear air while the stem, bowl and two skins contain tissue", (t) => {
  for (const q of [m.referencePosition, m.position]) {
    const p = local(q);
    let air = 0,
      solid = 0;
    function check(x: V, w: number) {
      assert.ok(
        Math.abs(winding(p, x) - w) < 1e-8,
        "unexpected sixth winding at " + x + " expected " + w,
      );
      if (w) solid++;
      else air++;
    }
    for (const h of [-0.23, 0.18, 0.71, 0.82]) check(point(h), 1);
    for (const h of [0.907, 1.11, 1.3, 1.58, 1.86, 2.012, 2.06, 2.16, 2.43])
      check(sum(point(h), center), 0);
    for (const f of [0, 1, 2, 3, 4]) {
      const a = (2 * Math.PI * (f + 0.25)) / 5;
      check(point(1.37, 0.64, a), 0);
      check(point(1.43, 0.86, a), 1);
      check(point(1.23, 0.37, a), 1);
      for (const h of [1.12, 1.37, 1.58])
        check(sum(point(h, 0.176, a), center), 0);
    }
    t.diagnostic(JSON.stringify({ type: q.constructor.name, air, solid }));
  }
});
test("an actual pinched lip and a flattened crest fail separate envelope gates", () => {
  const p = local(m.position);
  for (const i of b.corolla.aperture) {
    const q = sub(p[i], center);
    p[i] = sum([0.2 * q[0], 0.2 * q[1], q[2]], center);
  }
  assert.throws(() => aperture(p), /mouth closed/);
  assert.throws(() => clearance(p), /lumen lost/);
  const q = local(m.position),
    a = b.calyx.sepalCrests[0];
  q[a][2] = q[b.calyx.sepalCrests[3]][2];
  assert.throws(() => shape(q), /cloned or missing/);
});

function actualFifthAir(q: V[]) {
  let bore = Infinity,
    chamber = Infinity,
    countBore = 0,
    countChamber = 0;
  for (const [f, o] of m.faceOwners.entries()) {
    if (!o.startsWith("borage-original/cluster/5/")) continue;
    const t = Array.from(m.index.subarray(3 * f, 3 * f + 3), (i) => q[i]),
      a = trim(t, 0.58, true),
      c = trim(trim(t, 1.12, true), 1.85, false);
    if (a.length) {
      bore = Math.min(bore, support(a, [0, 0, 0]));
      countBore++;
    }
    if (c.length) {
      chamber = Math.min(chamber, support(c, [0, 0, 0]));
      countChamber++;
    }
  }
  assert.ok(
    countBore > 3000 && countChamber > 700,
    "fifth actual chamber missing",
  );
  assert.ok(
    bore > 0.15 && chamber > 0.76,
    "fifth actual bore or chamber narrowed: " + [bore, chamber],
  );
  return { bore, chamber, countBore, countChamber };
}
test("actual fifth and sixth keep distinct continuous air paths and preserve the five mature fourth cup interiors", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const q = local(p, O5, N5, U5),
      a = local(p),
      fifth = actualFifthAir(q),
      sixth = clearance(a);
    assert.ok(fifth.bore > sixth.air * 2 && fifth.chamber > sixth.wide * 3);
    let air = 0,
      solid = 0;
    function check(x: V, w: number) {
      assert.ok(
        Math.abs(winding(q, x) - w) < 1e-8,
        "wrong combined winding " + x,
      );
      if (w) solid++;
      else air++;
    }
    for (const h of [0.58, 1.12, 1.48, 1.85, 2.35, 2.67, 2.76, 2.96])
      for (const k of [0, 1, 2, 3])
        check(point(h, k ? 0.145 : 0, (2 * Math.PI * k) / 3), 0);
    for (const h of [1.12, 1.4, 1.85])
      for (const k of [0, 1, 2, 3])
        check(point(h, 0.739, (Math.PI * k) / 2), 0);
    for (const k of [0, 1, 2, 3, 4])
      check(point(1.4, 1.2, (2 * Math.PI * k) / 5), 1);
    check(point(0.31), 1);
    check(point(0.53), 0);
    assert.equal(m.fourthFaucalScales.length, 5);
    for (const cup of m.fourthFaucalScales)
      check(mean([q[cup.top[5][4]], q[cup.back[5][4]]]), 1);
    for (const angle of [0, 2.7, 4.46]) {
      const w = sum(
        O4,
        mul(
          sum(
            mul(N4, 1.23),
            sum(
              mul(U4, 0.6 * Math.cos(angle)),
              mul(cross(N4, U4), 0.6 * Math.sin(angle)),
            ),
          ),
          R,
        ),
      );
      check(project(w, O5, N5, U5, cross(N5, U5)), 0);
    }
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        fifth,
        sixth: { bore: sixth.air, chamber: sixth.wide },
        air,
        solid,
      }),
    );
  }
});
test("pinching the real retained fifth lip erases its own connected clearance, not the sixth throat", () => {
  for (const p of [m.referencePosition, m.position]) {
    const q = local(p, O5, N5, U5),
      a = local(p);
    for (const i of m.youngBudFifth.inner[3])
      q[i] = [q[i][0] * 0.32, q[i][1] * 0.32, q[i][2]];
    assert.throws(
      () => actualFifthAir(q),
      /fifth actual bore or chamber narrowed/,
    );
    assert.ok(clearance(a).air > 0.045);
  }
});
