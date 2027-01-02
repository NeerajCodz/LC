import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageThirdMatureAndroecium } from "../../src/borage/third-mature-androecium/index.mjs";

type V = [number, number, number];
type P = Float32Array | Float64Array;
const m = buildBorageThirdMatureAndroecium();
const stems = m.thirdAndroecium.stamens;
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (v: V) => Math.hypot(...v);
const mean = (p: V[]) => mul(p.reduce(add), 1 / p.length);
const span = (x: number[]) => Math.max(...x) - Math.min(...x);
// Independent witness for the third pedicel's end frame and radius.
const O: V = [0.6, 0.22, 0.24],
  n: V = [0.719856043185605, -0.4599080275908032, 0.5198960311896037],
  u: V = [-0.665635355754274, -0.6697585672595123, 0.3291702215455802],
  v = cross(n, u);
function inThirdFrame(p: V): V {
  const x = mul(sub(p, O), 1 / 0.0085);
  return [dot(x, u), dot(x, v), dot(x, n)];
}
function local(p: P): V[] {
  return Array.from({ length: p.length / 3 }, (_, i) =>
    inThirdFrame([p[3 * i], p[3 * i + 1], p[3 * i + 2]]),
  );
}
const fourthAxial = (h: number) =>
  inThirdFrame(add([0.64, 0.09, -0.18], mul([0.64, -0.48, -0.6], 0.0085 * h)));
const pose = (h: number, r = 0, a = 0): V => [
  r * Math.cos(a),
  r * Math.sin(a),
  h,
];
const r = (a: V) => Math.hypot(a[0], a[1]);
function winding(p: V[], point: V) {
  let a = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const x = sub(p[m.index[i]], point),
      y = sub(p[m.index[i + 1]], point),
      z = sub(p[m.index[i + 2]], point);
    const l = len(x),
      s = len(y),
      t = len(z);
    a +=
      2 *
      Math.atan2(
        dot(x, cross(y, z)),
        l * s * t + dot(x, y) * t + dot(y, z) * l + dot(z, x) * s,
      );
  }
  return a / (4 * Math.PI);
}
function high(p: V[], h: number) {
  const a: V[] = [];
  for (let i = 0; i < 3; i++) {
    const x = p[i],
      y = p[(i + 1) % 3];
    if (x[2] >= h) a.push(x);
    if (x[2] < h !== y[2] < h)
      a.push(add(x, mul(sub(y, x), (h - x[2]) / (y[2] - x[2]))));
  }
  return a;
}
// The mid-bearing separating plane provides a lower bound on distance
// to every point of a clipped face, not just a sample on its edges.
function lower(q: V[]) {
  const axis = mean(q),
    a = Math.atan2(axis[1], axis[0]);
  let lo = 0,
    hi = 0;
  for (const [x, y] of q) {
    const d = Math.atan2(
      y * Math.cos(a) - x * Math.sin(a),
      x * Math.cos(a) + y * Math.sin(a),
    );
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  const direction = pose(0, 1, a + (lo + hi) / 2);
  return Math.min(...q.map((p) => dot(p, direction)));
}
function clearance(p: V[]) {
  const ns = "borage-original/cluster/3/";
  let support = Infinity,
    maxAngle = 0,
    maxHigh = 0,
    minWall = Infinity,
    minHighWall = Infinity,
    maxStyle = 0;
  for (const [f, owner] of m.faceOwners.entries()) {
    const q = [0, 1, 2].map((j) => p[m.index[3 * f + j]]);
    const wedge = owner.startsWith(ns + "androecium/stamen/");
    if (wedge) {
      const k = Number(owner.split("/")[5]),
        angle = (2 * Math.PI * k) / 5;
      const axis = pose(0, 1, angle),
        tangent = pose(0, 1, angle + Math.PI / 2);
      for (const a of q) {
        const x = dot(a, axis),
          y = dot(a, tangent);
        support = Math.min(support, x);
        maxAngle = Math.max(maxAngle, Math.abs(Math.atan2(y, x)));
        assert.ok(a[2] >= 0.87999, "filament undercuts its own root");
      }
      for (const x of high(q, 1.275)) maxHigh = Math.max(maxHigh, r(x));
    } else {
      const polygon = high(q, 0.86);
      if (!polygon.length) continue;
      if (owner.startsWith(ns + "gynoecium/")) {
        for (const x of polygon) {
          maxStyle = Math.max(maxStyle, r(x));
          assert.ok(x[2] < 1.248, "stigma outside inherited axial band");
        }
      } else {
        minWall = Math.min(minWall, lower(polygon));
        const upper = high(q, 1.275);
        if (upper.length) minHighWall = Math.min(minHighWall, lower(upper));
      }
    }
  }
  assert.ok(support > 0.605, "inherited annulus invaded: " + support);
  assert.ok(
    maxAngle < (8 * Math.PI) / 180,
    "reserved alternating sector invaded: " + maxAngle,
  );
  assert.ok(
    maxStyle > 0 &&
      maxStyle < 0.109 &&
      minWall > 0.762 &&
      Number.isFinite(minWall),
    "inherited bore lost: " + JSON.stringify({ maxStyle, minWall }),
  );
  assert.ok(
    Number.isFinite(minHighWall) && minHighWall > 0.811 && maxHigh < 0.732,
    "upper wall envelope lost: " + JSON.stringify({ minHighWall, maxHigh }),
  );
  const gap = 2 * support * Math.sin(Math.PI / 5 - maxAngle);
  assert.ok(gap > 0.56);
  return {
    support,
    maxDeg: (maxAngle * 180) / Math.PI,
    gap,
    minWall,
    minHighWall,
    maxHigh,
    maxStyle,
  };
}
function morphology(p: V[]) {
  const heights: number[] = [],
    radii: number[] = [],
    widths: number[] = [],
    peaks: number[] = [];
  let minArea = Infinity,
    minRelief = Infinity;
  for (const [k, s] of stems.entries()) {
    const key = "borage-original/cluster/3/androecium/stamen/" + k;
    assert.equal(s.filamentOwner, key + "/filament");
    assert.equal(s.antherOwner, key + "/anther");
    assert.ok(
      s.filament.flat().every((i) => m.vertexOwners[i] === s.filamentOwner),
    );
    assert.ok(
      [...s.anther.flat(), s.apex].every(
        (i) => m.vertexOwners[i] === s.antherOwner,
      ),
    );
    const elbow = s.filament.map((row) => mean(row.map((i) => p[i])));
    assert.ok(
      r(elbow[0]) > 0.74 && r(elbow[4]) < 0.686 && elbow[4][2] > 1.03,
      "missing elbow",
    );
    assert.ok(elbow.at(-1)![2] > 1.19 && r(elbow.at(-1)!) < 0.692);
    const tip = p[s.apex];
    assert.ok(
      tip[2] > 1.77 && tip[2] < 1.96 && r(tip) > 0.638 && r(tip) < 0.674,
    );
    heights.push(tip[2]);
    radii.push(r(tip));
    const tangent = pose(0, 1, (2 * Math.PI * k) / 5 + Math.PI / 2);
    const rows = s.anther.map((row) => row.map((i) => p[i]));
    const width = rows.map((q) => span(q.map((x) => dot(x, tangent))));
    const w = Math.max(...width);
    assert.ok(
      w > 0.127 && w < 0.169 && width[0] < 0.7 * w && width.at(-1)! < 0.2 * w,
    );
    widths.push(w);
    peaks.push(width.indexOf(w));
    for (const q of rows) {
      const c = mean(q);
      const area =
        len(
          q
            .map((a, i) => cross(sub(a, c), sub(q[(i + 1) % q.length], c)))
            .reduce(add),
        ) / 2;
      minArea = Math.min(minArea, area);
    }
    // Two outward shoulders, measured from actual 12-point cross-sections.
    const q = rows[8];
    minRelief = Math.min(minRelief, r(q[5]) - r(q[6]), r(q[7]) - r(q[6]));
  }
  assert.ok(
    span(heights) > 0.15 &&
      span(radii) > 0.03 &&
      span(widths) > 0.015 &&
      span(peaks) >= 1,
    "cloned anther",
  );
  assert.ok(
    minArea > 0.00021 && minRelief > 0.003,
    "lost anther body/shoulders: " + JSON.stringify({ minArea, minRelief }),
  );
  return { heights, radii, widths, peaks, minArea, minRelief };
}
test("all five stalks bend inward then upward and carry differing tapered anthers with two dorsal shoulders", (t) => {
  for (const q of [m.referencePosition, m.position]) {
    const p = local(q);
    t.diagnostic(
      JSON.stringify({
        precision: q.constructor.name,
        ...morphology(p),
        ...clearance(p),
      }),
    );
  }
});
test("air occupies the third annulus and alternating windows and the fourth open bore; tissues have real interiors", () => {
  for (const q of [m.referencePosition, m.position]) {
    const p = local(q);
    function check(a: V, target: number) {
      assert.ok(
        Math.abs(winding(p, a) - target) < 1e-8,
        "wrong winding at " + a,
      );
    }
    for (const height of [1.29, 1.57, 1.94, 2.05]) check(pose(height), 0);
    check(pose(0.16), 1);
    check(fourthAxial(0.15), 1);
    for (const height of [0.57, 1.04, 1.7]) check(fourthAxial(height), 0);
    for (const [k, s] of stems.entries()) {
      const bearing = (2 * Math.PI * k) / 5;
      const gap = bearing + Math.PI / 5;
      check(mean(s.filament[5].map((i) => p[i])), 1);
      check(mean(s.anther[9].map((i) => p[i])), 1);
      check(pose(1.09, 0.69, gap), 0);
      check(pose(1.57, 0.68, gap), 0);
      // The radial support bounds certify the whole annulus, not just
      // these winding points at its near and far edges.
      for (const h of [0.87, 1.235, 1.69])
        for (const r of [0.22, 0.6]) check(pose(h, r, bearing), 0);
    }
  }
});
test("an actual emitted collapse, bore intrusion or clone cannot satisfy the same geometric constraints", () => {
  const p = local(m.position);
  for (const s of stems) p[s.apex][2] = 1.86;
  assert.throws(() => morphology(p), /cloned anther/);
  const q = local(m.position);
  q[stems[2].apex] = pose(1.85, 0.49, (4 * Math.PI) / 5);
  assert.throws(() => clearance(q), /annulus invaded/);
  const z = local(m.position);
  z[stems[1].anther[8][5]] = z[stems[1].anther[8][6]];
  assert.throws(() => morphology(z), /lost anther/);
});
