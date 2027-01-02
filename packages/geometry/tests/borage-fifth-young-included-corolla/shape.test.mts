import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageSixthYoungBud } from "../../src/borage/sixth-young-bud/index.mjs";
import { buildBorageFifthYoungIncludedCorolla } from "../../src/borage/fifth-young-included-corolla/index.mjs";

type V = [number, number, number];
type F = V;
type P = Float64Array | Float32Array;
const model = buildBorageFifthYoungIncludedCorolla(),
  prior = buildBorageSixthYoungBud();
const corolla = model.fifthIncludedCorolla;
const head = "borage-original/cluster/5/",
  own = head + "young-corolla/";
const C = model.youngBudFifth.floor.center;
const O: V = [0.53, -0.04, 0.09];
const U: V = [0.1438703611927753, -0.32011205883432053, -0.936391792445402];
const N: V = [0.3201120588343208, -0.880308161794383, 0.350122564350038];
const R = 0.0085;
const plus = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const V5 = cross(N, U);
const radius = (p: V) => Math.hypot(p[0], p[1]);
const point = (r: number, a: number, h: number): V => [
  r * Math.cos(a),
  r * Math.sin(a),
  h,
];
const angles = Array.from({ length: 12 }, (_, i) => (2 * Math.PI * i) / 12);
function local(p: V): V {
  const d = mul(minus(p, O), 1 / R);
  return [dot(d, U), dot(d, V5), dot(d, N)];
}
function world(p: V): V {
  return plus(O, mul(plus(plus(mul(U, p[0]), mul(V5, p[1])), mul(N, p[2])), R));
}
const positions = (p: P) =>
  Array.from({ length: p.length / 3 }, (_, i) =>
    local([p[3 * i], p[3 * i + 1], p[3 * i + 2]]),
  );
const all = model.faceIds.map((_, i): F => [
  model.index[3 * i],
  model.index[3 * i + 1],
  model.index[3 * i + 2],
]);
const added = all.filter((_, f) => model.faceIds[f].startsWith(own));
const retained = all.filter((_, f) => !model.faceIds[f].startsWith(own));
const before = prior.faceIds.map((_, f): F => [
  prior.index[3 * f],
  prior.index[3 * f + 1],
  prior.index[3 * f + 2],
]);
const sixthFaces = all.filter((_, f) =>
  model.faceIds[f].startsWith("borage-original/cluster/6/"),
);

// The old tip section crosses the lip and its lining. Taking only the
// outer-calyx owner would discard 26 valid edges of the retained contour.
const ext = all.filter(
  (_, f) =>
    model.faceIds[f].startsWith(head) && !model.faceIds[f].startsWith(own),
);
const toeStrip = own + "outer/f/band/0/";
const beyondToe = all.filter(
  (_, f) =>
    model.faceIds[f].startsWith(own) && !model.faceIds[f].startsWith(toeStrip),
);
const flatHost = prior.faceIds.flatMap((id, i) =>
  id.startsWith(head + "receptacle/lining/f/inner/21/")
    ? [
        [
          prior.index[3 * i],
          prior.index[3 * i + 1],
          prior.index[3 * i + 2],
        ] as F,
      ]
    : [],
);
const trace = (a: V, b: V, h: number) =>
  plus(a, mul(minus(b, a), (h - a[2]) / (b[2] - a[2])));
const linkKey = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);
function contour(p: V[], h: number, faces = added) {
  // Intersection vertices are interior points of actual indexed edges,
  // not merged rounded locations. A valid plane cut traverses real tissue.
  const adjacent = new Map<string, { xy: V; neighbors: string[] }>();
  for (const f of faces) {
    const hits: string[] = [];
    for (const [j, i] of f.entries()) {
      const k = f[(j + 1) % 3],
        a = p[i],
        b = p[k];
      assert.ok(a[2] !== h && b[2] !== h, "section touches a vertex");
      if (a[2] < h === b[2] < h) continue;
      const key = linkKey(i, k);
      if (!adjacent.has(key))
        adjacent.set(key, { xy: trace(a, b, h), neighbors: [] });
      hits.push(key);
    }
    if (!hits.length) continue;
    assert.equal(hits.length, 2);
    adjacent.get(hits[0])!.neighbors.push(hits[1]);
    adjacent.get(hits[1])!.neighbors.push(hits[0]);
  }
  const cycles: { area: number; center: V; vertices: V[] }[] = [];
  while (adjacent.size) {
    const first = adjacent.keys().next().value!;
    const polygon: V[] = [];
    let i = first,
      previous = "";
    do {
      const x = adjacent.get(i);
      assert.ok(
        x && x.neighbors.length === 2 && x.neighbors[0] !== x.neighbors[1],
        "section is not a simple cycle",
      );
      polygon.push(x.xy);
      const next =
        x.neighbors[0] === previous ? x.neighbors[1] : x.neighbors[0];
      adjacent.delete(i);
      previous = i;
      i = next;
    } while (i !== first);
    let a = 0,
      x = 0,
      y = 0;
    for (const [k, p] of polygon.entries()) {
      const q = polygon[(k + 1) % polygon.length];
      const c = p[0] * q[1] - q[0] * p[1];
      x += (p[0] + q[0]) * c;
      y += (p[1] + q[1]) * c;
      a += c;
    }
    assert.ok(Math.abs(a) > 1e-6);
    cycles.push({
      area: Math.abs(a) / 2,
      center: [x / (3 * a), y / (3 * a), h],
      vertices: polygon,
    });
  }
  return cycles;
}

function crown(p: V[], h: number) {
  const link = new Map<number, Set<number>>();
  for (const f of added)
    for (const [k, a] of f.entries()) {
      if (p[a][2] <= h) continue;
      let dst = link.get(a);
      if (!dst) link.set(a, (dst = new Set()));
      for (const b of [f[(k + 1) % 3], f[(k + 2) % 3]])
        if (p[b][2] > h) dst.add(b);
    }
  const peak: V[] = [];
  while (link.size) {
    const k = link.keys().next().value!,
      queue = [k];
    let a = p[k];
    while (queue.length) {
      const i = queue.pop()!,
        neighbors = link.get(i);
      if (!neighbors) continue;
      if (p[i][2] > a[2]) a = p[i];
      link.delete(i);
      for (const j of neighbors) if (link.has(j)) queue.push(j);
    }
    peak.push(a);
  }
  return peak;
}

test("two nested walls rise into five actual asymmetric curled crest sections under the host", (t) => {
  for (const q of [model.referencePosition, model.position]) {
    const p = positions(q);
    const base = contour(p, 0.9).sort((a, b) => a.area - b.area);
    assert.equal(base.length, 2);
    const thickness =
      Math.min(...base[1].vertices.map(radius)) -
      Math.max(...base[0].vertices.map(radius));
    assert.ok(thickness > 0.026, "paper-thin section or no real return");
    const apex = crown(p, 1).sort(
      (a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]),
    );
    const loops = contour(p, 1.0);
    assert.equal(apex.length, 5);
    assert.equal(loops.length, 5);
    assert.ok(loops.every((l) => l.area > 0.01 && l.area < 0.026));
    assert.equal(contour(p, 1.105).length, 0);
    assert.equal(
      contour(p, 2.76, ext).length,
      5,
      "the original outer sepals no longer match",
    );
    const intended = [-161.8, -90.4, -27.0, 41.4, 118.7];
    const bearings = apex.map((a) => (Math.atan2(a[1], a[0]) * 180) / Math.PI);
    const peaks = apex.map((a) => a[2]);
    assert.ok(bearings.every((a, i) => Math.abs(a - intended[i]) < 9.5));
    assert.ok(peaks.every((h) => h > 1.022 && h < 1.091));
    assert.ok(
      Math.max(...peaks) - Math.min(...peaks) > 0.014,
      "copied equal crests",
    );
    let turn = Infinity,
      tip = Infinity;
    for (const [i, idx] of corolla.lip[0].entries()) {
      const top = p[corolla.lip[3][i]],
        outer = p[idx],
        inner = p[corolla.lip[6][i]];
      turn = Math.min(turn, radius(outer) - radius(inner));
      tip = Math.min(tip, top[2] - Math.max(outer[2], inner[2]));
    }
    assert.ok(
      turn > 0.08 && tip > 0.028,
      "upper lip fails the real inward turn",
    );
    t.diagnostic(
      JSON.stringify({
        type: q.constructor.name,
        bearings,
        peaks,
        areas: loops.map((x) => x.area),
        thickness,
        turn,
        tip,
      }),
    );
  }
});
function clip(poly: V[], h: number, above: boolean) {
  const output: V[] = [];
  const pass = (q: V) => (above ? q[2] >= h : q[2] <= h);
  for (const [i, a] of poly.entries()) {
    const b = poly[(i + 1) % poly.length];
    if (pass(a)) output.push(a);
    if (pass(a) !== pass(b)) output.push(trace(a, b, h));
  }
  return output;
}
function support(poly: V[]) {
  let value = Infinity,
    positive = false,
    negative = false,
    area = 0;
  for (const [i, a] of poly.entries()) {
    const b = poly[(i + 1) % poly.length],
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    const k = dx * dx + dy * dy;
    const t = k ? Math.min(1, Math.max(0, -(a[0] * dx + a[1] * dy) / k)) : 0;
    const s = a[0] * b[1] - a[1] * b[0];
    area += s;
    positive ||= s > 0;
    negative ||= s < 0;
    value = Math.min(value, Math.hypot(a[0] + t * dx, a[1] + t * dy));
  }
  // A convex projected face meeting the vertical axis can contain the
  // origin in its interior even if all its vertices miss a cylinder.
  if (Math.abs(area) > 1e-15 && !(positive && negative)) return 0;
  return value;
}

function clippedSupport(p: V[], faces: F[], from: number, to?: number) {
  let min = Infinity,
    max = -Infinity,
    count = 0;
  for (const f of faces) {
    let q = clip(
      f.map((i) => p[i]),
      from,
      true,
    );
    if (to !== undefined) q = clip(q, to, false);
    if (!q.length) continue;
    count++;
    min = Math.min(min, support(q));
    max = Math.max(max, ...q.map(radius));
  }
  assert.ok(count > 0, "empty section cannot prove protected support");
  return { min, max, count };
}
function protectedVolume(p: V[]) {
  const young = added.flatMap((f) => f.map((i) => p[i]));
  const maxH = Math.max(...young.map((x) => x[2])),
    outerRadius = Math.max(...young.map(radius));
  assert.ok(
    maxH < 1.1 && outerRadius < 0.5,
    "new corolla exceeds its protected height/radius",
  );
  const core = clippedSupport(p, all, 0.53);
  const newCore = clippedSupport(p, added, 0.53);
  const chamber = clippedSupport(p, all, 1.12, 1.85);
  assert.ok(
    core.min > 0.15 && newCore.min > 0.18 && chamber.min > 0.76,
    "fifth axial or chamber air lost",
  );
  const turn = clippedSupport(p, all, 1.106, 1.12);
  const oldPath = clippedSupport(p, retained, 0.72, 1.115);
  // Exact piecewise planar surface does not meet the core cylinder,
  // connecting horizontal disk, or any vertical line at radius .52 here.
  // The witnesses below identify that connected complement as the outside.
  assert.ok(
    turn.min > 0.6 && oldPath.min > 0.57 && outerRadius < 0.5,
    "air route around the folded crown disappeared",
  );
  const envelope = [
    [0.54, 0.56, 0.29],
    [0.56, 0.6, 0.305],
    [0.6, 0.72, 0.365],
    [0.72, 0.92, 0.46],
    [0.92, 1.1, 0.5],
  ];
  // The first strip descends from the *inherited* larger A rim into
  // the constrained toe. Do not apply the post-toe cap to that exact pin.
  assert.equal(added.length - beyondToe.length, 48);
  assert.ok(Math.max(...corolla.mount.outer.map((i) => radius(p[i]))) < 0.335);
  assert.ok(Math.max(...corolla.outer[0].map((i) => radius(p[i]))) < 0.29);
  const bandRadii = envelope.map(
    ([lo, hi]) => clippedSupport(p, beyondToe, lo, hi).max,
  );
  assert.ok(
    bandRadii.every((r, j) => r < envelope[j][2]),
    "new collar outgrew host band after the toe: " + bandRadii,
  );
  return {
    maxH,
    outerRadius,
    core,
    newCore,
    chamber,
    turn,
    oldPath,
    bandRadii,
  };
}
test("trimmed facets, not points alone, protect the axial and lateral continuous airflow routes", (t) => {
  for (const q of [model.referencePosition, model.position])
    t.diagnostic(
      JSON.stringify({
        type: q.constructor.name,
        ...protectedVolume(positions(q)),
      }),
    );
});

function angle(a: V, b: V) {
  return (180 / Math.PI) * Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));
}
test("the outer collar and floor-based heel inherit different tangents and oppose the real return normals", (t) => {
  for (const q of [model.referencePosition, model.position]) {
    const p = positions(q);
    let outerTangent = 0,
      innerTangent = 0,
      forward = Infinity,
      returned = Infinity;
    for (const [k, i] of corolla.mount.outer.entries()) {
      const j = model.youngBudFifth.inner[19][k];
      const a = p[i],
        b = p[corolla.outer[0][k]];
      outerTangent = Math.max(outerTangent, angle(minus(b, a), minus(a, p[j])));
    }
    for (const [k, i] of corolla.mount.inner.entries()) {
      const a = p[i],
        b = p[corolla.inner[0][k]];
      innerTangent = Math.max(innerTangent, angle(minus(b, a), minus(a, p[C])));
    }
    for (const [i, id] of model.faceIds.entries()) {
      const front = id.startsWith(own + "outer/f/band/7/");
      if (!front && !id.startsWith(own + "return/f/band/7/")) continue;
      const [a, b, c] = all[i].map((j) => p[j]),
        n = cross(minus(b, a), minus(c, a));
      const x = plus(plus(a, b), c),
        r: V = [x[0], x[1], 0];
      const score = dot(n, r) / (Math.hypot(...n) * radius(r));
      if (front) forward = Math.min(forward, score);
      else returned = Math.min(returned, -score);
    }
    assert.ok(
      outerTangent < 0.025 && innerTangent < 0.035,
      "old tissue derivatives were not preserved",
    );
    assert.ok(
      forward > 0.5 && returned > 0.5 && Number.isFinite(forward + returned),
      "false inner/outer surface",
    );
    t.diagnostic(
      JSON.stringify({
        type: q.constructor.name,
        outerTangent,
        innerTangent,
        forward,
        returned,
      }),
    );
  }
});
function winding(p: V[], a: V, faces = all) {
  let t = 0;
  for (const [i, j, k] of faces) {
    const x = minus(p[i], a),
      y = minus(p[j], a),
      z = minus(p[k], a);
    const X = Math.hypot(...x),
      Y = Math.hypot(...y),
      Z = Math.hypot(...z);
    t += Math.atan2(
      dot(x, cross(y, z)),
      X * Y * Z + dot(x, y) * Z + dot(y, z) * X + dot(z, x) * Y,
    );
  }
  return t / (2 * Math.PI);
}
function headPoint(O: V, N: V, U: V, r: number, a: number, h: number) {
  const F = cross(N, U);
  return local(
    plus(
      O,
      mul(
        plus(mul(N, h), plus(mul(U, r * Math.cos(a)), mul(F, r * Math.sin(a)))),
        R,
      ),
    ),
  );
}

test("actual signed winding measures young tissue between both walls without filling the real host pocket or older passages", (t) => {
  for (const q of [model.referencePosition, model.position]) {
    const p = positions(q);
    let air = 0,
      solid = 0,
      worst = 0;
    const verify = (x: V, target: number) => {
      const d = Math.abs(winding(p, x) - target);
      worst = Math.max(worst, d);
      assert.ok(
        d < 1e-8,
        "wrong young solid/air at " + x + " expected " + target,
      );
      if (target) solid++;
      else air++;
    };
    for (const h of [
      0.53, 0.72, 0.9, 1.0, 1.115, 1.12, 1.45, 1.85, 2.76, 3.1,
    ]) {
      verify([0, 0, h], 0);
      for (const a of angles) verify(point(0.145, a, h), 0);
    }
    for (const a of angles) {
      for (const h of [0.72, 0.82, 0.95, 1.115]) verify(point(0.52, a, h), 0);
      verify(point(0.739, a, 1.4), 0);
      verify(point(0.379, a, 0.9), 1);
      verify(point(1.2, a, 1.4), 1);
    }
    verify([0.002, -0.0015, 0.31], 1);
    verify([0.002, -0.0015, 0.53], 0);
    for (const l of contour(p, 1)) verify(l.center, 1);
    for (const lists of [
      model.thirdFaucalScales,
      model.fourthFaucalScales,
    ].entries()) {
      const [lane, scales] = lists;
      const j = lane ? 4 : 3;
      for (const x of scales)
        verify(mul(plus(p[x.top[5][j]], p[x.back[5][j]]), 0.5), 1);
    }
    for (const a of [0.2, 2.7, 4.46]) {
      verify(
        headPoint(
          [0.6, 0.22, 0.24],
          [0.719856043185605, -0.4599080275908032, 0.5198960311896037],
          [-0.665635355754274, -0.6697585672595123, 0.3291702215455802],
          0.6,
          a,
          1.25,
        ),
        0,
      );
      verify(
        headPoint(
          [0.64, 0.09, -0.18],
          [0.64, -0.48, -0.6],
          [0.7593189305143975, 0.5146265818067299, 0.39823892710330705],
          0.6,
          a,
          1.23,
        ),
        0,
      );
    }
    t.diagnostic(
      JSON.stringify({ type: q.constructor.name, air, solid, worst }),
    );
  }
});
test("the old flat seat does not qualify; real closure, plastic height clone and excessive growth are detected", () => {
  for (const q of [model.referencePosition, model.position]) {
    const p = positions(q),
      seal = q.slice(),
      clone = q.slice(),
      tall = q.slice();
    assert.equal(contour(p, 1, flatHost).length, 0);
    const ring = corolla.lip[6];
    const h = ring.reduce((s, i) => s + p[i][2], 0) / ring.length;
    seal.set(world([0, 0, h]), 3 * C);
    const f = all.filter((_, i) => {
      const id = model.faceIds[i];
      return (
        !id.startsWith(own + "return/") &&
        !id.startsWith(head + "receptacle/chamber-floor/")
      );
    });
    f.push(...ring.map((a, k): F => [C, a, ring[(k + 1) % ring.length]]));
    const sealed = positions(seal);
    assert.ok(
      Math.abs(winding(sealed, [0.07, 0, 0.72], f) - 1) < 1e-8,
      "sewn disk mutant did not block real airflow",
    );
    assert.ok(
      clippedSupport(sealed, f, 0.53).min < 1e-6,
      "sewn disk did not intersect protected core",
    );
    for (const row of [...corolla.outer, ...corolla.lip, ...corolla.inner]) {
      const v = row.reduce((s, i) => s + p[i][2], 0) / row.length;
      for (const i of row) clone.set(world([p[i][0], p[i][1], v]), 3 * i);
    }
    assert.notEqual(
      contour(positions(clone), 1).length,
      5,
      "uniform height is not a real folded crown",
    );
    const i = corolla.lip[3][0];
    tall.set(world([p[i][0], p[i][1], 1.137]), 3 * i);
    assert.throws(() => protectedVolume(positions(tall)), /protected height/);
  }
});

const O6: V = [0.34, -0.07, 0.04];
const N6: V = [-0.3599820013498871, -0.8799560032997257, 0.3099845011624023];
const U6: V = [-0.07949622520002136, 0.35998200134988717, 0.9295661939222389];
const V6 = cross(N6, U6);
const offsetSixth: V = [0.02, -0.018, 0];
function atSixth(p: P): V[] {
  return Array.from({ length: p.length / 3 }, (_, i) => {
    const q = mul(minus([p[3 * i], p[3 * i + 1], p[3 * i + 2]], O6), 1 / R);
    return [dot(q, U6), dot(q, V6), dot(q, N6)];
  });
}
test("the same actual sixth floor, offset bore, nested cavity and tissue persist beside the folded fifth", (t) => {
  const s = model.sixthYoungBud;
  assert.equal(s.proofFloor.center, 25929);
  assert.equal(sixthFaces.length, 9520);
  for (const p of [model.referencePosition, model.position]) {
    const physical = atSixth(p),
      q = physical.map((x) => minus(x, offsetSixth));
    const bore = clippedSupport(q, all, 1.12);
    const lower = clippedSupport(q, all, 0.907, 1.12);
    const cavity = clippedSupport(q, all, 1.12, 1.58);
    // Full newest geometry must keep the same closest clipped support
    // despite retaining all the new source's independently measured folds.
    for (const [a, b, value] of [
      [1.12, undefined, bore.min],
      [0.907, 1.12, lower.min],
      [1.12, 1.58, cavity.min],
    ] as const)
      assert.equal(value, clippedSupport(q, before, a, b).min);
    assert.ok(bore.min > 0.064 && lower.min > 0.045 && cavity.min > 0.222);
    const ring = s.corolla.aperture.map((i) => q[i]);
    const aperture = Math.min(
      ...ring.map((p, i) => support([p, ring[(i + 1) % ring.length]])),
    );
    assert.ok(aperture > 0.063 && aperture < 0.066);
    assert.ok(
      physical[s.proofFloor.center][2] > 0.82 &&
        physical[s.proofFloor.center][2] < 0.89,
    );
    let air = 0,
      solid = 0,
      worst = 0;
    function check(point: V, state: number) {
      const error = Math.abs(winding(physical, point) - state);
      worst = Math.max(worst, error);
      assert.ok(error < 1e-8, "actual B6 air/tissue changed at " + point);
      if (state) solid++;
      else air++;
    }
    for (const h of [-0.23, 0.18, 0.71, 0.82]) check([0, 0, h], 1);
    for (const h of [0.907, 1.11, 1.3, 1.58, 1.86, 2.012, 2.06, 2.16, 2.43])
      check(plus([0, 0, h], offsetSixth), 0);
    for (const i of [0, 1, 2, 3, 4]) {
      const a = (2 * Math.PI * (i + 0.25)) / 5;
      check(point(0.64, a, 1.37), 0);
      check(point(0.86, a, 1.43), 1);
      check(point(0.37, a, 1.23), 1);
      for (const h of [1.12, 1.37, 1.58])
        check(plus(point(0.176, a, h), offsetSixth), 0);
    }
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        bore,
        lower,
        cavity,
        aperture,
        air,
        solid,
        worst,
      }),
    );
  }
});
