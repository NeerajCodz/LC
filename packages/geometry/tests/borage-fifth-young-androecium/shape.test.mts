import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mesh,
  parent,
  pads,
  members,
  both,
  R,
  fresh,
  tube,
  at,
  plus,
  minus,
  times,
  dot,
  cross,
  norm,
  all,
  before,
  type P,
  type V,
} from "./mesh.mjs";
const unit = (x: V) => times(x, 1 / norm(x));
const mean = (q: V[]) => times(q.reduce(plus), 1 / q.length);
const O: V = [0.53, -0.04, 0.09],
  U: V = [0.1438703611927753, -0.32011205883432053, -0.936391792445402],
  N: V = [0.3201120588343208, -0.880308161794383, 0.350122564350038];
const O6: V = [0.34, -0.07, 0.04],
  U6: V = [-0.07949622520002136, 0.35998200134988717, 0.9295661939222389],
  N6: V = [-0.3599820013498871, -0.8799560032997257, 0.3099845011624023];
const offset: V = [0.02, -0.018, 0];
function local(p: P, o = O, u = U, n = N, shift: V = [0, 0, 0]) {
  const v = cross(n, u);
  return mesh.vertexIds.map((_, i) => {
    const d = times(minus(at(p, i), o), 1 / R);
    return minus([dot(d, u), dot(d, v), dot(d, n)], shift);
  });
}
const world = ([x, y, z]: V) =>
  plus(
    O,
    times(plus(plus(times(U, x), times(cross(N, U), y)), times(N, z)), R),
  );
const radial = ([x, y]: V) => Math.hypot(x, y);
const added = all.filter((_, i) => fresh(i)),
  outer = all.filter(
    (_, i) => !fresh(i) && !mesh.faceOwners[i].startsWith(tube),
  );
function clip(poly: V[], h: number, keepAbove: boolean) {
  const out: V[] = [];
  const keep = (a: V) => (keepAbove ? a[2] >= h : a[2] <= h);
  for (const [i, a] of poly.entries()) {
    const b = poly[(i + 1) % poly.length];
    if (keep(a)) out.push(a);
    if (keep(a) !== keep(b))
      out.push(plus(a, times(minus(b, a), (h - a[2]) / (b[2] - a[2]))));
  }
  return out;
}
// Project entire trimmed convex polygons. A triangle may straddle the
// protected axis even when all three endpoints are outside the cylinder.
function support(
  p: V[],
  faces: V[],
  lo: number,
  hi = Infinity,
  center?: (height: number) => V,
) {
  let minimum = Infinity;
  for (const q of faces) {
    if (q.every((i) => p[i][2] < lo) || q.every((i) => p[i][2] > hi)) continue;
    let poly = clip(
      clip(
        q.map((i) => p[i]),
        lo,
        true,
      ),
      hi,
      false,
    );
    if (center) poly = poly.map((x) => minus(x, center(x[2])));
    let positive = false,
      negative = false;
    for (const [k, a] of poly.entries()) {
      const b = poly[(k + 1) % poly.length],
        s = a[0] * b[1] - a[1] * b[0];
      positive ||= s > 0;
      negative ||= s < 0;
      const [x, y] = minus(b, a),
        l = x * x + y * y,
        t = l ? Math.min(1, Math.max(0, -(a[0] * x + a[1] * y) / l)) : 0;
      minimum = Math.min(minimum, Math.hypot(a[0] + t * x, a[1] + t * y));
    }
    if (positive !== negative) return 0;
  }
  if (!center) assert.ok(Number.isFinite(minimum), "no clipped evidence");
  return minimum;
}
function winding(p: V[], a: V, faces = all) {
  let sum = 0;
  for (const [i, j, k] of faces) {
    const x = minus(p[i], a),
      y = minus(p[j], a),
      z = minus(p[k], a);
    const X = norm(x),
      Y = norm(y),
      Z = norm(z);
    sum += Math.atan2(
      dot(x, cross(y, z)),
      X * Y * Z + dot(x, y) * Z + dot(y, z) * X + dot(z, x) * Y,
    );
  }
  return sum / (2 * Math.PI);
}
function assertAir(p: V[]) {
  const core = support(p, all, 0.53),
    chamber = support(p, all, 1.12, 1.85),
    turn = support(p, all, 1.106, 1.12);
  assert.ok(
    core > 0.15 && chamber > 0.76 && turn > 0.9,
    "protected air blocked",
  );
  assert.equal(core, support(p, before, 0.53));
  assert.equal(chamber, support(p, before, 1.12, 1.85));
  assert.equal(turn, support(p, before, 1.106, 1.12));
  const flank = support(p, outer, 0.72, 1.115),
    inside = support(p, added, 0.53);
  const q = added.flat().map((i) => p[i]),
    minH = Math.min(...q.map((x) => x[2])),
    maxH = Math.max(...q.map((x) => x[2])),
    maxR = Math.max(...q.map(radial));
  assert.ok(
    flank > 0.57 &&
      inside > 0.1931 &&
      maxR < 0.309 &&
      maxH < 0.87 &&
      minH > 0.74,
    "misplaced young tissue",
  );
  return { core, chamber, turn, flank, inside, minH, maxH, maxR };
}
test("continuous clearance from the actual low core, high chamber, turn, lateral escape and sixth offset bore", (t) => {
  for (const data of both) {
    const p = local(data),
      six = local(data, O6, U6, N6, offset);
    const b6 = [
      [1.12, Infinity, 0.064],
      [0.907, 1.12, 0.045],
      [1.12, 1.58, 0.222],
    ].map(([lo, hi, threshold]) => {
      const r = support(six, all, lo, hi);
      assert.equal(r, support(six, before, lo, hi));
      assert.ok(r > threshold);
      return r;
    });
    for (const [points, probes] of [
      [
        p,
        [
          [0, 0, 0.53],
          [0.145, 0, 0.77],
          [0, 0, 1.115],
          [0.52, 0, 1.115],
          [0.52, 0, 0.82],
          [0.739, 0, 1.4],
        ],
      ],
      [
        six,
        [
          [0, 0, 0.907],
          [0, 0, 1.12],
          [0.176, 0, 1.37],
          [0, 0, 2.43],
        ],
      ],
    ] as [V[], V[]][])
      for (const q of probes) assert.ok(Math.abs(winding(points, q)) < 1e-8);
    for (const a of [0, 1.2, 2.4, 3.6, 4.8])
      assert.ok(
        Math.abs(
          winding(p, [0.379 * Math.cos(a), 0.379 * Math.sin(a), 0.9]) - 1,
        ) < 1e-8,
      );
    assert.ok(Math.abs(winding(p, [0.002, -0.0015, 0.31]) - 1) < 1e-8);
    assert.ok(Math.abs(winding(six, minus([0, 0, 0.71], offset)) - 1) < 1e-8);
    t.diagnostic(
      JSON.stringify({ type: data.constructor.name, ...assertAir(p), b6 }),
    );
  }
});
test("a real tip intruding to radius .117 cuts the protected axis cylinder", () => {
  for (const data of both) {
    const bad = data.slice(),
      i = members[0].tip,
      [x, y, h] = local(data)[i],
      r = Math.hypot(x, y);
    bad.set(world([(x * 0.117) / r, (y * 0.117) / r, h]), 3 * i);
    const p = local(bad);
    assert.ok(Math.abs(radial(p[i]) - 0.117) < 4e-6);
    assert.throws(() => assertAir(p), /protected air blocked/);
  }
});

// Reuse the previously admitted route coordinates, not the old mesh.
// Each piecewise station is clipped and sheared in its own triangle slab.
const sixthAxis: V[] = [
  [0.009, -0.006, 0.909],
  [0.011, -0.009, 1.39],
  [0.016, -0.015, 1.7],
  [0.02, -0.018, 1.99],
  [0.02, -0.018, 2.432],
];
const sixthBasin: V[] = [
  [0.008, -0.006, 1.12],
  [0.016, -0.014, 1.58],
];
const sixthSides = Array.from({ length: 5 }, (_, i): V[] => {
  const a = ((2 * i + 1) * Math.PI) / 5;
  return [
    [1.11, 0.63],
    [1.2, 0.635],
    [1.3, 0.63],
    [1.43, 0.58],
    [1.56, 0.52],
    [1.68, 0.46],
    [1.79, 0.39],
    [1.9, 0.33],
    [2.02, 0.29],
    [2.135, 0.27],
    [2.43, 0.3],
  ].map(([h, r]) => [r * Math.cos(a), r * Math.sin(a), h]);
});
function pathMin(p: V[], faces: V[], path: V[]) {
  const min = Math.min(
    ...path.slice(1).map((b, j) => {
      const a = path[j],
        d = minus(b, a);
      return support(p, faces, a[2], b[2], (h) =>
        plus(a, times(d, (h - a[2]) / d[2])),
      );
    }),
  );
  assert.ok(Number.isFinite(min), "no clipped path evidence");
  return min;
}
test("the full assembly keeps the admitted sixth axis, basin and all five lateral routes with the pads present", (t) => {
  const paths = [sixthAxis, sixthBasin, ...sixthSides];
  const bounds = [0.06468, 0.22457, 0.0505, 0.06052, 0.0559, 0.05263, 0.05207];
  const padFaces = all.filter((_, f) => mesh.faceOwners[f].startsWith(pads));
  assert.equal(padFaces.length, 510);
  for (const data of both) {
    const p = local(data, O6, U6, N6);
    const minima = paths.map((path) => pathMin(p, all, path));
    assert.deepEqual(
      minima,
      paths.map((path) => pathMin(p, before, path)),
    );
    for (const [i, min] of minima.entries())
      assert.ok(min > bounds[i], "actual sixth clearance lost");
    const padMin = paths.map((path) => pathMin(p, padFaces, path));
    assert.deepEqual(
      padMin,
      paths.map((path) =>
        pathMin(
          p,
          before.filter((_, f) => parent.faceOwners[f].startsWith(pads)),
          path,
        ),
      ),
    );
    assert.ok(
      padMin[0] > 0.23 &&
        padMin[1] > 0.232 &&
        padMin.slice(2).every((x) => x > 0.29),
    );
    const probes = paths.flat();
    assert.equal(probes.length, 62);
    const worst = Math.max(...probes.map((x) => Math.abs(winding(p, x))));
    assert.ok(worst < 1e-8);
    assert.ok(Math.abs(winding(p, [0.006, -0.005, 0.81]) - 1) < 1e-8);
    t.diagnostic(
      JSON.stringify({
        type: data.constructor.name,
        minima,
        padMin,
        air: probes.length,
        worst,
      }),
    );
  }
});
test("a fifth tip moved into the actual sixth central path is detected by the all-triangle check", () => {
  const [x, y, h] = sixthAxis[1];
  const target = plus(
    O6,
    times(plus(plus(times(U6, x), times(cross(N6, U6), y)), times(N6, h)), R),
  );
  for (const p of both) {
    const damaged = p.slice();
    damaged.set(target, 3 * members[0].tip);
    assert.ok(
      pathMin(local(damaged, O6, U6, N6), all, sixthAxis) < 0.001,
      "mutated sixth obstruction was missed",
    );
  }
});

// Independent mouth frame: polygon area vector, not the author's disk
// triangulation. All measurements are dimensionless in the fifth frame.
function frame(p: V[], k: number) {
  const { rim } = members[k],
    q = rim.map((i) => p[i]),
    C = mean(q);
  const n = unit(
    q.map((x, j) => cross(minus(x, C), minus(q[(j + 1) % 6], C))).reduce(plus),
  );
  const b = unit(cross(n, minus(q[2], q[0]))),
    t = cross(b, n);
  const project = (x: V): V => {
    const d = minus(x, C);
    return [dot(d, t), dot(d, b), dot(d, n)];
  };
  const place = ([x, y, z]: V) =>
    plus(C, plus(plus(times(t, x), times(b, y)), times(n, z)));
  return { project, place, C, n, b };
}
function section(p: V[], k: number) {
  const { stalk, head, tip } = members[k],
    { project, place, C, n, b } = frame(p, k);
  const row = (r: number[]) => r.map((i) => project(p[i]));
  const neck = row(stalk[2]),
    crown = row(head[2]),
    axis = project(p[tip])[2];
  const width = (q: V[]) =>
    Math.max(...q.map((x) => x[0])) - Math.min(...q.map((x) => x[0]));
  const H = width(crown),
    W = width(neck),
    ratio = H / W;
  const thickness =
    Math.max(...neck.map((x) => x[1])) - Math.min(...neck.map((x) => x[1]));
  const bridge = crown[7][1] - crown[1][1];
  const left = crown[8][1] - crown[7][1],
    right = crown[6][1] - crown[7][1];
  const relief = Math.min(left, right),
    difference = Math.abs(right - left);
  const shift = mean(neck)[0];
  assert.ok(
    n[2] > 0.42 &&
      n[2] < 0.45 &&
      C[2] > 0.77 &&
      C[2] < 0.79 &&
      radial(C) > 0.28 &&
      radial(C) < 0.3,
    "incorrect mouth tilt",
  );
  assert.ok(
    axis > 0.104 &&
      axis < 0.113 &&
      ratio > 1.7 &&
      thickness > 0.016 &&
      bridge > 0.01 &&
      Math.abs(shift) > 0.0028,
    "flat or missing neck and bridge",
  );
  assert.ok(relief > 0.0043 && difference > 0.0012, "unpaired or sealed head");
  // Two opposite cleft columns identify the centre, the transverse
  // sector pair determines width. Sample *between* the two real rows.
  const mid = (j: number) => {
    const q = row(head[j]);
    return times(plus(q[1], q[7]), 0.5);
  };
  const c = plus(mid(1), times(minus(mid(2), mid(1)), (0.735 - 0.65) / 0.09));
  const probe = (u: number, v: number) =>
    place(plus(c, [(u * H) / 2, (v * bridge) / 0.8, 0]));
  const solid = [
    place(mean(neck)),
    probe(-0.5, 0.58),
    probe(0.5, 0.58),
    probe(0, 0.06),
  ];
  return {
    axis,
    H,
    W,
    ratio,
    thickness,
    bridge,
    relief,
    difference,
    shift,
    solid,
    groove: probe(0, 0.66),
    b,
  };
}
function distinct(p: V[]) {
  const sections = members.map((_, k) => section(p, k));
  for (const [k, a] of sections.entries())
    for (const b of sections.slice(0, k)) {
      assert.ok(Math.abs(a.axis - b.axis) > 0.0006, "cloned local head");
    }
  return sections;
}
test("four solid witnesses per stalk replace air; five unequal distal pairs retain open grooves", (t) => {
  for (const data of both) {
    const p = local(data),
      sections = distinct(p);
    let error = 0;
    for (const s of sections) {
      for (const x of [...s.solid, s.groove]) {
        error = Math.max(
          error,
          Math.abs(winding(p, x, before)),
          Math.abs(winding(p, x) - (x === s.groove ? 0 : 1)),
        );
      }
    }
    assert.ok(
      error < 1e-8,
      "wrong physical neck, paired shoulders, bridge or groove",
    );
    assert.ok(
      sections.some((s) => s.shift < 0) && sections.some((s) => s.shift > 0),
    );
    t.diagnostic(
      JSON.stringify({
        type: data.constructor.name,
        solid: 20,
        grooves: 5,
        error,
        shape: sections.map(
          ({ axis, ratio, thickness, bridge, relief, difference, shift }) => ({
            axis,
            ratio,
            thickness,
            bridge,
            relief,
            difference,
            shift,
          }),
        ),
      }),
    );
  }
});
test("a real filled groove turns solid; a missing neck and a second copy of one local profile fail", () => {
  for (const data of both) {
    const p = local(data),
      { groove, b, bridge } = section(p, 0);
    const sealed = data.slice(),
      clone = data.slice(),
      flat = data.slice();
    for (const j of [1, 2, 3]) {
      const i = members[0].head[j][7];
      sealed.set(world(plus(p[i], times(b, 0.76 * bridge))), 3 * i);
    }
    const closed = local(sealed);
    assert.ok(Math.abs(winding(closed, groove) - 1) < 1e-8);
    assert.throws(() => section(closed, 0), /sealed head/);
    const ids = (k: number) => [
      ...members[k].stalk.flat(),
      ...members[k].head.flat(),
      members[k].tip,
    ];
    const one = frame(p, 0),
      two = frame(p, 1);
    const target = ids(1);
    for (const [k, i] of ids(0).entries())
      clone.set(world(two.place(one.project(p[i]))), 3 * target[k]);
    assert.throws(() => distinct(local(clone)), /cloned/);
    for (const i of members[0].stalk[2]) flat.set(world(one.C), 3 * i);
    assert.throws(() => section(local(flat), 0), /neck/);
  }
});
