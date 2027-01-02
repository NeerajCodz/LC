import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageThirdMatureFaucalScales } from "../../src/borage/third-mature-faucal-scales/index.mjs";

type V = [number, number, number];
type P = Float64Array | Float32Array;
const specimen = buildBorageThirdMatureFaucalScales();
const flaps = specimen.thirdFaucalScales;
const ns = "borage-original/cluster/3/";
const flap = ns + "corolla/faucal-scale/",
  stamen = ns + "androecium/stamen/",
  gyn = ns + "gynoecium/";
const R = 0.0085;
const O: V = [0.6, 0.22, 0.24],
  N: V = [0.719856043185605, -0.4599080275908032, 0.5198960311896037],
  U: V = [-0.665635355754274, -0.6697585672595123, 0.3291702215455802];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a: V) => Math.hypot(...a);
const radial = (a: V) => Math.hypot(a[0], a[1]);
const V_AXIS = cross(N, U);
const mid = (a: V, b: V) => mul(add(a, b), 0.5);
const span = (a: number[]) => Math.max(...a) - Math.min(...a);
const pi2 = 2 * Math.PI;
const bearing = (k: number) => (pi2 * (k + 0.5)) / 5,
  stamenBearing = (k: number) => (pi2 * k) / 5;
const polar = (h: number, r = 0, t = 0): V => [
  r * Math.cos(t),
  r * Math.sin(t),
  h,
];
const toFrame = (p: V): V => {
  const a = mul(sub(p, O), 1 / R);
  return [dot(a, U), dot(a, V_AXIS), dot(a, N)];
};
const local = (p: P) =>
  Array.from({ length: p.length / 3 }, (_, i) =>
    toFrame([p[3 * i], p[3 * i + 1], p[3 * i + 2]]),
  );

function cups(p: V[]) {
  const reach: number[] = [],
    height: number[] = [],
    width: number[] = [],
    recess: number[] = [],
    notchHeight: number[] = [],
    notchReach: number[] = [],
    cant: number[] = [];
  let thickness = Infinity,
    lo = Infinity,
    hi = -Infinity;
  for (const [k, s] of flaps.entries()) {
    const base = bearing(k),
      d = polar(0, 1, base),
      side = polar(0, 1, base + Math.PI / 2);
    const top = s.top.slice(1).map((row) => row.map((i) => p[i]));
    const back = s.back.slice(1).map((row) => row.map((i) => p[i]));
    const cap = top.at(-1)!,
      bottom = back.at(-1)!,
      middle = top[4];
    for (const [i, row] of top.entries())
      for (const [j, a] of row.entries())
        thickness = Math.min(thickness, a[2] - back[i][j][2]);
    for (const id of new Set([
      ...s.top.slice(1).flat(),
      ...s.back.slice(1).flat(),
      ...s.rail.left,
      ...s.rail.right,
      ...s.rail.lip,
    ])) {
      lo = Math.min(lo, p[id][2]);
      hi = Math.max(hi, p[id][2]);
    }
    recess.push(Math.min(middle[1][2], middle[5][2]) - middle[3][2]);
    notchHeight.push(Math.min(cap[0][2], cap[6][2]) - cap[3][2]);
    notchReach.push(dot(cap[3], d) - Math.max(dot(cap[0], d), dot(cap[6], d)));
    width.push(dot(sub(cap[6], cap[0]), side));
    reach.push(dot(cap[3], d));
    height.push(cap[3][2]);
    cant.push(cap[6][2] - cap[0][2]);
    assert.ok(
      dot(sub(cap[3], bottom[3]), d) > 0.016,
      "missing inward tilted backing",
    );
  }
  const q = {
    thickness,
    lo,
    hi,
    reach,
    height,
    width,
    recess,
    notchHeight,
    notchReach,
    cant,
  };
  assert.ok(
    thickness > 0.027 && lo > 1.149 && hi < 1.502,
    "collapsed or implausible mantle: " + JSON.stringify(q),
  );
  assert.ok(
    recess.every((x) => x > 0.052) &&
      notchHeight.every((x) => x > 0.038) &&
      notchReach.every((x) => x > 0.008),
    "flattened cup or lost notch: " + JSON.stringify(q),
  );
  assert.ok(
    width.every((x) => x > 0.168 && x < 0.22) &&
      reach.every((x) => x > 0.657 && x < 0.687) &&
      height.every((x) => x > 1.365 && x < 1.407),
    "outline: " + JSON.stringify(q),
  );
  assert.ok(
    span(reach) > 0.023 &&
      span(width) > 0.044 &&
      span(cant) > 0.044 &&
      span(height) > 0.034,
    "cloned faucal flaps: " + JSON.stringify(q),
  );
  return q;
}

function clip(q: V[], h: number, above: boolean) {
  const p: V[] = [];
  for (let i = 0; i < 3; i++) {
    const a = q[i],
      b = q[(i + 1) % 3],
      keep = (x: V) => (above ? x[2] >= h : x[2] <= h);
    if (keep(a)) p.push(a);
    if (keep(a) !== keep(b))
      p.push(add(a, mul(sub(b, a), (h - a[2]) / (b[2] - a[2]))));
  }
  return p;
}
// For a convex polygon, every point is on the same side of the supporting
// line if its vertices are. The containing narrow angular wedge is convex.
function support(q: V[]) {
  const midpoint = q.reduce(add);
  const base = Math.atan2(midpoint[1], midpoint[0]);
  return Math.min(...q.map((p) => dot(p, polar(0, 1, base))));
}
function clearance(p: V[]) {
  let flapX = Infinity,
    stamenX = Infinity,
    flapAngle = 0,
    stamenAngle = 0,
    style = 0,
    uniqueStyle = 0,
    lowFlap = Infinity,
    wall = Infinity,
    flapCount = 0,
    stamenCount = 0;
  for (const [f, owner] of specimen.faceOwners.entries()) {
    const q = Array.from(
      specimen.index.subarray(3 * f, 3 * f + 3),
      (i) => p[i],
    );
    const newFlap = owner.startsWith(flap),
      stem = owner.startsWith(stamen);
    if (newFlap || stem) {
      const k = Number(
        owner.slice((newFlap ? flap : stamen).length).split("/")[0],
      );
      const a = newFlap ? bearing(k) : stamenBearing(k);
      const d = polar(0, 1, a),
        side = polar(0, 1, a + Math.PI / 2);
      for (const x of q) {
        const s = dot(x, d),
          theta = Math.abs(Math.atan2(dot(x, side), s));
        if (newFlap) {
          flapX = Math.min(flapX, s);
          flapAngle = Math.max(flapAngle, theta);
        } else {
          stamenX = Math.min(stamenX, s);
          stamenAngle = Math.max(stamenAngle, theta);
        }
      }
      if (newFlap) {
        flapCount++;
        const bottom = clip(q, 1.2, false);
        if (bottom.length)
          lowFlap = Math.min(lowFlap, ...bottom.map((x) => dot(x, d)));
      } else stamenCount++;
      continue;
    }
    const high = clip(q, 0.86, true);
    if (!high.length) continue;
    if (owner.startsWith(gyn)) {
      style = Math.max(style, ...high.map(radial));
      uniqueStyle = Math.max(
        uniqueStyle,
        ...clip(q, 1.07999, true).map(radial),
      );
    } else wall = Math.min(wall, support(high));
  }
  const angle = Math.PI / 5 - flapAngle - stamenAngle;
  const gap = R * 2 * Math.sqrt(flapX * stamenX) * Math.sin(angle / 2);
  assert.ok(
    flapCount === 1670 && stamenCount === 3090 && Number.isFinite(wall),
  );
  const q = {
    flapX,
    stamenX,
    lowFlap,
    wall,
    style,
    uniqueStyle,
    flapDeg: (flapAngle * 180) / Math.PI,
    stamenDeg: (stamenAngle * 180) / Math.PI,
    separationDeg: (angle * 180) / Math.PI,
    gap,
  };
  assert.ok(
    flapX > 0.605 &&
      stamenX > 0.605 &&
      lowFlap > 0.73 &&
      wall > 0.762 &&
      style > 0.0 &&
      style < 0.109 &&
      uniqueStyle > 0.0 &&
      uniqueStyle < 0.085,
    "annular bore narrowed: " + JSON.stringify(q),
  );
  assert.ok(
    q.flapDeg < 11 && q.stamenDeg < 7.1 && q.separationDeg > 18 && gap > 0.0016,
    "alternating direction lost: " + JSON.stringify(q),
  );
  return q;
}
function winding(p: V[], w: V) {
  let a = 0;
  for (let j = 0; j < specimen.index.length; j += 3) {
    const x = sub(p[specimen.index[j]], w),
      y = sub(p[specimen.index[j + 1]], w),
      z = sub(p[specimen.index[j + 2]], w);
    const l = len(x),
      s = len(y),
      r = len(z);
    a +=
      2 *
      Math.atan2(
        dot(x, cross(y, z)),
        l * s * r + dot(x, y) * r + dot(y, z) * l + dot(z, x) * s,
      );
  }
  return a / (4 * Math.PI);
}
test("five distinct cupped roof and notched lip forms protect the entire inherited air annulus and stamen wedges", (t) => {
  for (const buffer of [specimen.referencePosition, specimen.position]) {
    const p = local(buffer);
    t.diagnostic(
      JSON.stringify({
        type: buffer.constructor.name,
        ...cups(p),
        ...clearance(p),
      }),
    );
  }
});
test("actual solid-angle witnesses distinguish the cup, notched lip, third annulus, and preserved fourth bore", (t) => {
  for (const buffer of [specimen.referencePosition, specimen.position]) {
    const p = local(buffer);
    let air = 0,
      tissue = 0;
    function check(q: V, w: number) {
      assert.ok(
        Math.abs(winding(p, q) - w) < 1e-8,
        "wrong winding " + w + " at " + q,
      );
      if (w) tissue++;
      else air++;
    }
    check(polar(0.16), 1);
    for (const h of [1.29, 1.41, 1.6, 2.05]) check(polar(h), 0);
    const o4: V = [0.64, 0.09, -0.18],
      n4: V = [0.64, -0.48, -0.6],
      u4: V = [0.7593189305143975, 0.5146265818067299, 0.39823892710330705],
      v4 = cross(n4, u4);
    const fourth = (h: number, r = 0, b = 0) =>
      toFrame(
        add(
          o4,
          mul(
            add(
              mul(n4, h),
              mul(add(mul(u4, Math.cos(b)), mul(v4, Math.sin(b))), r),
            ),
            R,
          ),
        ),
      );
    const flapsLow = specimen.faceOwners.reduce((z, owner, i) => {
      if (!owner.startsWith(flap)) return z;
      return Math.min(
        z,
        ...Array.from(
          specimen.index.subarray(3 * i, 3 * i + 3),
          (j) => buffer[3 * j + 2],
        ),
      );
    }, Infinity);
    // The already checked fourth annulus and above-stigma passage lie
    // inside this bounding cylinder. No point of any new triangle enters it.
    const boreUpper =
      o4[2] + R * (0.82 * n4[2] + 0.6 * Math.hypot(u4[2], v4[2]));
    const fourthAirGap = flapsLow - boreUpper;
    assert.ok(
      fourthAirGap > 0.41,
      "third flap moves toward the certified fourth bore",
    );
    check(fourth(0.15), 1);
    const g = specimen.fourthGynoecium;
    assert.ok(g, "cannot witness tissue on the old empty fourth proof floor");
    for (const row of [g.style[3], g.stigma.rings[1]])
      check(
        mul(
          row.reduce((total, i) => add(total, p[i]), [0, 0, 0] as V),
          1 / row.length,
        ),
        1,
      );
    let fourthAir = 0;
    for (const h of [0.82, 0.95, 1.1, 1.235, 1.76])
      for (const r of [0.22, 0.6])
        for (const a of [0.27, 2.7, 4.46]) {
          check(fourth(h, r, a), 0);
          fourthAir++;
        }
    for (const h of [1.17, 1.25, 1.48, 1.78, 4.2])
      for (const r of [0, 0.15]) {
        check(fourth(h, r, 0.86), 0);
        fourthAir++;
      }
    for (const [k, s] of flaps.entries()) {
      const a = bearing(k);
      for (const i of [2, 5, 10])
        check(mid(p[s.top[i][3]], p[s.back[i][3]]), 1);
      check(add(p[s.top[5][3]], [0, 0, 0.019]), 0);
      check(add(p[s.top[10][3]], [0, 0, 0.019]), 0);
      check(polar(1.09, 0.69, a), 0);
      check(polar(1.57, 0.68, a), 0);
      check(polar(1.39, 0.68, a - Math.PI / 10), 0);
      for (const h of [0.88, 1.05, 1.19, 1.33, 1.49, 1.89])
        for (const r of [0.22, 0.41, 0.6]) check(polar(h, r, a), 0);
    }
    t.diagnostic(
      JSON.stringify({
        type: buffer.constructor.name,
        tissue,
        air,
        fourthAir,
        fourthAirGap,
      }),
    );
  }
});
test("flattening a real cup, corrupting backing and filling the lip notch fail different physical gates", () => {
  const s = flaps[3];
  const p = local(specimen.position);
  p[s.top[5][3]][2] = Math.min(p[s.top[5][1]][2], p[s.top[5][5]][2]);
  assert.throws(() => cups(p), /flattened cup/);
  const q = local(specimen.position);
  q[s.back[10][0]][2] = q[s.top[10][0]][2];
  assert.throws(() => cups(q), /collapsed/);
  const t = local(specimen.position),
    a = bearing(3),
    d = polar(0, 1, a);
  const i = s.top[10][3],
    j = s.top[10][6];
  // Shift both sides of the lip center to fill the radial notch,
  // preserving the inward backing tilt and axial tissue thickness.
  const step = mul(d, dot(t[j], d) - dot(t[i], d));
  t[i] = add(t[i], step);
  t[s.back[10][3]] = add(t[s.back[10][3]], step);
  assert.throws(() => cups(t), /lost notch/);
});
test("emitted faucal intrusion into the bore or the stamen sector fails continuous bounds", () => {
  const p = local(specimen.position),
    q = local(specimen.position),
    i = flaps[0].top[10][3];
  p[i] = polar(1.39, 0.55, bearing(0));
  assert.throws(() => clearance(p), /annular bore narrowed/);
  q[i] = polar(1.39, 0.708, bearing(0) - 0.24);
  assert.throws(() => clearance(q), /alternating direction lost/);
});
