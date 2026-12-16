import assert from "node:assert/strict";
import { test } from "node:test";
import { fifthNeutralSweepAllowance } from "../../src/borage/fifth-calyx-neutral-motion/interval.mjs";
import {
  staticMesh as m,
  pose,
  active,
  activity,
  moved,
  fixedRim,
  all,
  included,
  includedCorners,
  stamens,
  stamenCorners,
  sixthHead,
  sixthPads,
  sixthRoutes,
  sixthRouteSupport,
  sixthLocal,
  fromSixth,
  crestVolumes,
  sixthCorners,
  point,
  dot,
  cross,
  length,
  edge,
  sub,
  add,
  mul,
  local,
  toLocal,
  rays,
  section,
  chambers,
  winding,
  onRay,
  R,
  type V,
  type P,
  type T,
} from "./proof.mjs";
const a2 = (u: V, v: V) =>
  (Math.atan2(length(cross(u, v)), dot(u, v)) * 180) / Math.PI;
const area = (p: P, f: number) => {
  const [i, j, k] = all[f].map((i) => point(p, i));
  return cross(sub(j, i), sub(k, i));
};
interface Used {
  a: number;
  b: number;
  f: number;
  pair?: number;
}
const uses = new Map<number, Used>();
function topology() {
  const link = Array.from(
    { length: m.vertexIds.length },
    () => new Map<number, number>(),
  );
  for (const [f, q] of all.entries())
    for (const [j, a] of q.entries()) {
      const b = q[(j + 1) % 3],
        c = q[(j + 2) % 3],
        k = edge(a, b),
        o = uses.get(k);
      if (!o) uses.set(k, { a, b, f });
      else {
        assert.equal(o.a, b);
        assert.equal(o.b, a);
        assert.equal(o.pair, undefined);
        o.pair = f;
      }
      assert.ok(!link[a].has(b));
      link[a].set(b, c);
    }
  for (const row of link) {
    assert.ok(row.size >= 3);
    const first = row.keys().next().value!;
    let a = first;
    for (let k = 1; k <= row.size; k++) {
      a = row.get(a)!;
      assert.ok(a !== undefined && (a === first) === (k === row.size));
    }
  }
  const visited = new Set([0]);
  for (const i of visited) for (const j of link[i].keys()) visited.add(j);
  assert.equal(visited.size, link.length);
  assert.equal(link.length - uses.size + all.length, 2);
  assert.ok([...uses.values()].every((x) => x.pair !== undefined));
}
topology();
const nearby = [...uses.values()].filter(
  (x) => activity[x.f] || activity[x.pair!],
);
const collars = nearby.filter((x) => activity[x.f] !== activity[x.pair!]);
assert.equal(collars.length, 96);
assert.ok(collars.every((e) => fixedRim.has(e.a) && fixedRim.has(e.b)));
function quality(p: P) {
  const original = p instanceof Float64Array ? m.referencePosition : m.position;
  const normal = new Map<number, V>();
  function face(f: number) {
    let q = normal.get(f);
    if (!q) {
      q = area(p, f);
      normal.set(f, q);
    }
    return q;
  }
  let min = Infinity,
    alt = Infinity,
    angle = 0,
    weld = 0,
    small = "";
  for (const f of active) {
    const n = face(f),
      l = length(n),
      b = area(original, f);
    assert.ok(
      Number.isFinite(l) && l > 0 && dot(n, b) > 0,
      "inverted or degenerate active normal",
    );
    for (let k = 0; k < 3; k++) {
      const q = all[f],
        i = point(p, q[k]),
        x = sub(point(p, q[(k + 1) % 3]), i),
        y = sub(point(p, q[(k + 2) % 3]), i);
      const u = a2(x, y);
      if (u < min) {
        min = u;
        small = m.faceIds[f];
      }
      alt = Math.min(alt, l / length(x));
    }
  }
  for (const x of nearby) {
    const d = a2(face(x.f), face(x.pair!));
    if (activity[x.f] !== activity[x.pair!]) weld = Math.max(weld, d);
    else angle = Math.max(angle, d);
  }
  assert.ok(
    min > 12 && alt > 0.000085 && angle < 75 && weld < 55,
    "thinning/turn beyond precommitted limits " +
      JSON.stringify({ min, alt, angle, weld, small }),
  );
  return { min, alt, angle, weld, small };
}
function signedVolume(p: P) {
  let v = 0;
  for (const [i, j, k] of all)
    v += dot(point(p, i), cross(point(p, j), point(p, k))) / 6;
  assert.ok(v > 0 && Number.isFinite(v));
  return v;
}
function shape(p: P) {
  const q = local(p),
    chamber = chambers(q),
    slices = section(q),
    widths = rays(slices.rings),
    tipVolume = crestVolumes(q);
  let minActiveH = Infinity,
    includedH = -Infinity,
    stamenH = -Infinity,
    farSixthX = -Infinity,
    nearActiveX = Infinity;
  for (const i of moved) {
    minActiveH = Math.min(minActiveH, q[i][2]);
    nearActiveX = Math.min(nearActiveX, p[3 * i]);
  }
  for (const i of includedCorners) includedH = Math.max(includedH, q[i][2]);
  for (const i of stamenCorners) stamenH = Math.max(stamenH, q[i][2]);
  for (const i of sixthCorners) farSixthX = Math.max(farSixthX, p[3 * i]);
  // Check the entire incident patch as well as the points that move.
  for (const f of active)
    for (const i of all[f]) {
      minActiveH = Math.min(minActiveH, q[i][2]);
      nearActiveX = Math.min(nearActiveX, p[3 * i]);
    }
  assert.ok(
    minActiveH > 2.17 &&
      includedH > 1 &&
      includedH < 1.1 &&
      minActiveH - includedH > 1.02 &&
      stamenH > 0.8 &&
      stamenH < 0.87 &&
      minActiveH - stamenH > 1.3,
  );
  assert.ok(farSixthX > 0.3 && nearActiveX - farSixthX > 0.17);
  let air = 0,
    solid = 0;
  const check = (a: V, w: number) => {
    const x = winding(q, a);
    assert.ok(
      Math.abs(x - w) < 1e-8,
      "wrong signed witness " + a + " expected " + w + " actual " + x,
    );
    if (w) solid++;
    else air++;
  };
  for (const { a, near, far } of widths) {
    check(onRay((near + far) / 2, a, 2.76), 1);
    check(onRay(near * 0.7, a, 2.76), 0);
  }
  for (const h of [0.63, 1.06, 1.45, 2.2, 2.66, 2.91]) check([0.064, 0, h], 0);
  check([0.7, 0, 1.45], 0);
  check([0.003, -0.001, 0.31], 1);
  const mate = m.fourthFaucalScales[0];
  check(mul(add(q[mate.top[5][4]], q[mate.back[5][4]]), 0.5), 1);
  const sixN: V = [
      -0.3599820013498871, -0.8799560032997257, 0.3099845011624023,
    ],
    O6: V = [0.34, -0.07, 0.04];
  for (const h of [1.37, 2.23]) check(toLocal(add(O6, mul(sixN, R * h))), 0);
  return {
    chamber,
    body: slices.areas,
    cut: slices.minCut,
    thickness: widths.map((b) => b.span),
    air,
    solid,
    minActiveH,
    includedH,
    stamenH,
    tipVolume,
    sixthGap: nearActiveX - farSixthX,
  };
}
test("positive indexed shell, rooted signed air, two engraved collars and five true thickness sections at all 33 explicit poses", (t) => {
  assert.equal(uses.size, 140970);
  assert.equal(included.faces.length, 1948);
  assert.equal(stamens.faces.length, 1050);
  assert.equal(sixthHead.faces.length, 10010);
  assert.equal(sixthPads.faces.length, 510);
  assert.equal(active.length, 1056);
  let minAngle = Infinity,
    minAlt = Infinity,
    maxLocal = 0,
    maxWeld = 0,
    air = Infinity,
    slice = Infinity,
    cut = Infinity,
    sep = Infinity,
    stamenSep = Infinity,
    minimumCrestVolume = Infinity,
    maximumCrestVolume = 0;
  for (let j = 0; j < 33; j++) {
    const r = pose(j / 32);
    for (const p of [r.referencePosition, r.position]) {
      const a = quality(p),
        v = signedVolume(p),
        s = shape(p);
      minAngle = Math.min(minAngle, a.min);
      minAlt = Math.min(minAlt, a.alt);
      maxLocal = Math.max(maxLocal, a.angle);
      maxWeld = Math.max(maxWeld, a.weld);
      air = Math.min(air, s.chamber.axial);
      slice = Math.min(slice, ...s.thickness);
      cut = Math.min(cut, s.cut);
      sep = Math.min(sep, s.minActiveH - s.includedH);
      stamenSep = Math.min(stamenSep, s.minActiveH - s.stamenH);
      minimumCrestVolume = Math.min(minimumCrestVolume, ...s.tipVolume);
      maximumCrestVolume = Math.max(maximumCrestVolume, ...s.tipVolume);
      if (j === 0 || j === 12 || j === 32)
        t.diagnostic(
          JSON.stringify({
            encoding: p.constructor.name,
            sample: j,
            V: r.vertexIds.length,
            E: uses.size,
            F: r.faceIds.length,
            v,
            ...a,
            ...s,
          }),
        );
    }
  }
  t.diagnostic(
    JSON.stringify({
      poses: 33,
      encodings: 2,
      minAngle,
      minAlt,
      maxLocal,
      maxWeld,
      minCore: air,
      minTissue: slice,
      minCut: cut,
      minIncludedGap: sep,
      minStamenGap: stamenSep,
      minimumCrestVolume,
      maximumCrestVolume,
    }),
  );
});
test("actual intermediate facet inversion, sewn false mouth and pinched real lip cannot qualify", () => {
  const s = pose(0.5);
  for (const p of [s.referencePosition, s.position]) {
    const i = active.find((f) => all[f].every((v) => moved.has(v)))!;
    const [a, b, c] = all[i],
      r = p.slice();
    r.set(sub(add(point(p, a), point(p, b)), point(p, c)), 3 * c);
    assert.throws(() => quality(r), /inverted|degenerate/);
    const q = local(p);
    for (const v of m.youngBudFifth.inner[1]) {
      const a = q[v],
        r = Math.hypot(a[0], a[1]);
      q[v] = [(a[0] * 0.1) / r, (a[1] * 0.1) / r, a[2]];
    }
    assert.throws(() => chambers(q), /narrowed/);
    const old = local(p),
      ring = m.youngBudFifth.inner[2],
      vertex = old.length;
    const centerH = ring.reduce((h, i) => h + old[i][2], 0) / ring.length;
    old.push([0, 0, centerH]);
    const patch: T[] = ring.map((i, k) => [
      i,
      ring[(k + 1) % ring.length],
      vertex,
    ]);
    assert.throws(() => chambers(old, [...all, ...patch]), /narrowed/);
    const tips = local(p),
      peak = (-122.39 * Math.PI) / 180,
      halfSector = Math.cos((34 * Math.PI) / 180);
    let clipped = 0;
    for (const i of moved) {
      const [x, y, h] = tips[i];
      if (
        h <= 2.76 ||
        x * Math.cos(peak) + y * Math.sin(peak) < halfSector * Math.hypot(x, y)
      )
        continue;
      tips[i] = [x, y, 2.75];
      clipped++;
    }
    assert.ok(clipped > 5, "control failed to cut an actual distal crest");
    assert.throws(() => crestVolumes(tips), /crest/);
  }
});

test("the restaged flare leaves the seven actual sixth air routes and their true proof floor intact", (t) => {
  const fixed = all.filter((_, f) => !activity[f]),
    axis = sixthRoutes.flat(),
    xmax = Math.max(...axis.map((p) => fromSixth(p)[0])),
    partial = [pose(0), pose(1)],
    delta = fifthNeutralSweepAllowance;
  assert.equal(axis.length, 62);
  // Equal-height radial distance in the admitted sixth chart is at
  // least the world x-gap divided by R times the norm of its x row.
  // The norm is <1.001. Bound the moving patch by BOTH endpoints with
  // allowance for any rounding; path x maxima occur at its knots.
  let activeX = Infinity;
  for (const model of partial)
    for (const p of [model.referencePosition, model.position])
      for (const f of active)
        for (const i of all[f]) activeX = Math.min(activeX, p[3 * i]);
  const xGap = activeX - xmax - 2 * delta;
  assert.ok(xGap > 0.17);
  const guard = xGap / (1.001 * R);
  const lowerBounds = [
    0.06468, 0.22457, 0.0505, 0.06052, 0.0559, 0.05263, 0.05207,
  ];
  for (const p0 of [partial[0].referencePosition, partial[0].position]) {
    const a = sixthLocal(p0),
      baseline = sixthRouteSupport(a, fixed);
    assert.ok(baseline.every((x, i) => x > lowerBounds[i] && x < guard));
    assert.deepEqual(sixthRouteSupport(a), baseline);
    const p1 =
      p0 instanceof Float64Array
        ? partial[1].referencePosition
        : partial[1].position;
    const z = sixthLocal(p1);
    assert.deepEqual(sixthRouteSupport(z), baseline);
    const padMin = sixthRouteSupport(z, sixthPads.faces);
    assert.deepEqual(padMin, sixthRouteSupport(a, sixthPads.faces));
    assert.ok(
      padMin[0] > 0.23 &&
        padMin[1] > 0.232 &&
        padMin.slice(2).every((x) => x > 0.29),
    );
    for (const q of [a, z]) {
      for (const v of axis) assert.ok(Math.abs(winding(q, v)) < 1e-8);
      assert.ok(Math.abs(winding(q, [0.006, -0.005, 0.81]) - 1) < 1e-8);
    }
    const damaged = p1.slice();
    // A real active calyx corner is forced through the offset axial
    // route. The clipping/air check must not ignore that triangle.
    damaged.set(fromSixth(axis[1]), 3 * m.youngBudFifth.outer[17][1]);
    const breach = sixthRouteSupport(sixthLocal(damaged));
    assert.ok(breach[0] < 0.001);
    t.diagnostic(
      JSON.stringify({
        encoding: p0.constructor.name,
        minima: baseline,
        padMin,
        allRouteKnots: axis.length,
        movingPatchXGap: xGap,
        movingMinimumRadial: guard,
        actualErrantCalyxClearance: breach[0],
      }),
    );
  }
});
