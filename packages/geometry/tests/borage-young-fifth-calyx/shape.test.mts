import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFifthYoungCalyx } from "../../src/borage/young-fifth-calyx/index.mjs";

type V = [number, number, number];
type F = [number, number, number];
type P = Float64Array | Float32Array;
const model = buildBorageFifthYoungCalyx();
const bud = model.youngBudFifth;
const head = "borage-original/cluster/5/";
const O: V = [0.53, -0.04, 0.09],
  U: V = [0.1438703611927753, -0.32011205883432053, -0.936391792445402],
  N: V = [0.3201120588343208, -0.880308161794383, 0.350122564350038],
  R = 0.0085;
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
const theta = (i: number, n = 12) => (i * 2 * Math.PI) / n;
function local(a: V): V {
  const q = mul(minus(a, O), 1 / R);
  return [dot(q, U), dot(q, V5), dot(q, N)];
}
function world(a: V): V {
  return plus(O, mul(plus(plus(mul(U, a[0]), mul(V5, a[1])), mul(N, a[2])), R));
}
const positions = (a: P): V[] =>
  Array.from({ length: a.length / 3 }, (_, i) =>
    local([a[3 * i], a[3 * i + 1], a[3 * i + 2]]),
  );
const all = model.faceIds.map((_, i): F => [
  model.index[3 * i],
  model.index[3 * i + 1],
  model.index[3 * i + 2],
]);
const added = all.filter((_, f) => model.faceOwners[f].startsWith(head));
const outerVertices = [...bud.outer.flat(), ...bud.inner.flat()];
const angles = Array.from({ length: 12 }, (_, k) => theta(k));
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
function ordinaryBand(p: V[], min: number, max: number) {
  const links = new Map<number, Map<number, number>>();
  for (const f of added)
    for (const [k, a] of f.entries()) {
      if (p[a][2] < min || p[a][2] > max) continue;
      if (!links.has(a)) links.set(a, new Map());
      const link = links.get(a)!;
      const u = f[(k + 1) % 3],
        v = f[(k + 2) % 3];
      assert.ok(!link.has(u), "nonmanifold tip link");
      link.set(u, v);
    }
  let smallest = Infinity;
  for (const [a, linksAt] of links) {
    const first = linksAt.keys().next().value!;
    const flags: boolean[] = [];
    let i = first;
    do {
      const gap = p[i][2] - p[a][2];
      assert.ok(Math.abs(gap) > 1e-9, "tied tip link");
      smallest = Math.min(smallest, Math.abs(gap));
      flags.push(gap > 0);
      i = linksAt.get(i)!;
      assert.ok(i !== undefined && flags.length <= linksAt.size);
    } while (i !== first);
    assert.equal(flags.length, linksAt.size);
    assert.equal(
      flags.filter((z, k) => z !== flags[(k + 1) % flags.length]).length,
      2,
      "critical tip level",
    );
  }
  return { vertices: links.size, smallest };
}
test("five unequal live sepal tips rise above a thick, twice-sectioned chamber", (t) => {
  for (const q of [model.referencePosition, model.position]) {
    const p = positions(q);
    const five = contour(p, 2.76);
    const peaks = crown(p, 2.76).sort(
      (a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]),
    );
    const regular = ordinaryBand(p, 2.71, 2.87);
    const radii = (line: ReturnType<typeof contour>[number]) =>
      line.vertices.map(radius);
    assert.equal(five.length, 5);
    assert.ok(five.every((loop) => loop.area > 0.035 && loop.area < 0.065));
    assert.equal(peaks.length, 5);
    assert.deepEqual(contour(p, 2.67).length, 2);
    assert.deepEqual(contour(p, 2.93).length, 0);
    assert.ok(regular.vertices > 210);
    const ref = [-122.39, -58.35, 4.37, 78.49, 158.83];
    const heights = peaks.map((a) => a[2]);
    const directions = peaks.map(
      (a) => (Math.atan2(a[1], a[0]) * 180) / Math.PI,
    );
    assert.ok(heights.every((h) => h > 2.87 && h < 2.93));
    assert.ok(Math.max(...heights) - Math.min(...heights) > 0.03);
    assert.ok(directions.every((a, i) => Math.abs(a - ref[i]) < 2.5));
    const body = contour(p, 1.4).sort((a, b) => a.area - b.area);
    assert.equal(body.length, 2);
    const thin = Math.min(...radii(body[1])) - Math.max(...radii(body[0]));
    assert.ok(thin > 0.25, "the hollow body is paper thin");
    assert.ok(Math.max(...outerVertices.map((i) => radius(p[i]))) < 1.53);
    t.diagnostic(
      JSON.stringify({
        precision: q.constructor.name,
        heights,
        directions,
        areas: five.map((f) => f.area),
        bodyThickness: thin,
        regular,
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
function clearance(p: V[]) {
  let bore = Infinity,
    chamber = Infinity,
    countBore = 0,
    countChamber = 0;
  for (const f of added) {
    const q = f.map((i) => p[i]);
    const b = clip(q, 0.58, true),
      c = clip(clip(q, 1.12, true), 1.85, false);
    if (b.length) {
      bore = Math.min(bore, support(b));
      countBore++;
    }
    if (c.length) {
      chamber = Math.min(chamber, support(c));
      countChamber++;
    }
  }
  assert.ok(countBore > 3000 && countChamber > 700);
  assert.ok(
    bore > 0.15 && chamber > 0.76,
    "bore or chamber narrowed: " + [bore, chamber],
  );
  return { bore, chamber, countBore, countChamber };
}
test("the entire inner surface stays away from the continuous axial core and wider chamber", (t) => {
  for (const q of [model.referencePosition, model.position])
    t.diagnostic(
      JSON.stringify({
        precision: q.constructor.name,
        ...clearance(positions(q)),
      }),
    );
});

test("the transition follows all 24 inherited stalk tangents before a progressive fold and descending return", (t) => {
  for (const q of [model.referencePosition, model.position]) {
    const p = positions(q);
    let deviation = 0,
      minRise = Infinity,
      maxRise = -Infinity,
      leastFold = Infinity,
      mostFold = -Infinity,
      minReturn = Infinity,
      maxReturn = -Infinity;
    for (const [k, a] of bud.mount.entries()) {
      const w = model.vertexIds.indexOf(
        "borage-preview/stalk/5/v/upper/15/" + ((k + 10) % 24),
      );
      assert.ok(w >= 0);
      const v = minus(p[a], p[w]),
        forward = minus(p[bud.neck[k]], p[a]);
      assert.ok(forward[2] > 0.16799 && forward[2] < 0.16801);
      const angle =
        (Math.atan2(Math.hypot(...cross(v, forward)), dot(v, forward)) * 180) /
        Math.PI;
      deviation = Math.max(deviation, angle);
    }
    for (let i = 1; i < bud.outer.length; i++)
      for (const [j, k] of bud.outer[i].entries()) {
        const a = p[k],
          b = p[bud.outer[i - 1][j]];
        const rise = a[2] - b[2];
        minRise = Math.min(minRise, rise);
        maxRise = Math.max(maxRise, rise);
        if (i < 8) continue;
        const fold = (radius(a) - radius(b)) / rise;
        leastFold = Math.min(leastFold, fold);
        mostFold = Math.max(mostFold, fold);
      }
    const rows = [bud.outer.at(-1)!, ...bud.inner];
    for (let i = 1; i < rows.length; i++)
      for (const [j, k] of rows[i].entries()) {
        const previous = rows[i - 1][(j * rows[i - 1].length) / rows[i].length];
        const dh = p[previous][2] - p[k][2];
        minReturn = Math.min(minReturn, dh);
        maxReturn = Math.max(maxReturn, dh);
      }
    assert.ok(deviation < 0.02 && minRise > 0.011 && maxRise < 0.225);
    assert.ok(
      leastFold > -3.36 && mostFold < -0.23,
      "upper sepals did not fold inward",
    );
    assert.ok(
      minReturn > 0.0079 && maxReturn < 0.211,
      "lip fails to return into a deep pocket",
    );
    t.diagnostic(
      JSON.stringify({
        precision: q.constructor.name,
        deviation,
        minRise,
        maxRise,
        leastFold,
        mostFold,
        minReturn,
        maxReturn,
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
test("full-shell winding sees real open bud air, intervening tissue, and intact older flap chambers", (t) => {
  for (const q of [model.referencePosition, model.position]) {
    const p = positions(q);
    let air = 0,
      solid = 0,
      worst = 0;
    const check = (x: V, want: number) => {
      const z = Math.abs(winding(p, x) - want);
      worst = Math.max(worst, z);
      assert.ok(z < 1e-8, "wrong winding at " + x + "; want " + want);
      if (want) solid++;
      else air++;
    };
    for (const h of [0.58, 0.8, 1.12, 1.48, 1.85, 2.35, 2.67, 2.76, 2.96]) {
      check(point(0, 0, h), 0);
      for (const a of angles) check(point(0.145, a, h), 0);
    }
    for (const h of [1.12, 1.4, 1.85])
      for (const a of angles) check(point(0.739, a, h), 0);
    for (const a of angles) check(point(1.2, a, 1.4), 1);
    check([0.002, -0.0015, 0.31], 1);
    check([0.002, -0.0015, 0.53], 0);
    for (const f of contour(p, 2.76)) check(f.center, 1);
    for (const [g, list] of [
      model.thirdFaucalScales,
      model.fourthFaucalScales,
    ].entries())
      for (const cup of list) {
        const s = g ? 4 : 3;
        check(mul(plus(p[cup.top[5][s]], p[cup.back[5][s]]), 0.5), 1);
      }
    for (const a of [0, 2.7, 4.46]) {
      check(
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
      check(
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
      JSON.stringify({ precision: q.constructor.name, air, solid, worst }),
    );
  }
});
test("a real sealed return, uniformized axial folds, and an actual narrowed lip are rejected", () => {
  for (const q of [model.referencePosition, model.position]) {
    const sealed = q.slice(),
      flat = q.slice(),
      closed = q.slice();
    const p = positions(q),
      lip = bud.inner[2];
    const h = lip.reduce((s, i) => s + p[i][2], 0) / lip.length;
    sealed.set(world([0.01, -0.01, h]), 3 * bud.floor.center);
    const withoutReturn = all.filter((_, f) => {
      const name = model.faceIds[f];
      if (!name.startsWith(head)) return true;
      return (
        !name.startsWith(head + "receptacle/lining/") &&
        !name.startsWith(head + "receptacle/chamber-floor/") &&
        !name.startsWith(head + "calyx/f/inner/3/")
      );
    });
    withoutReturn.push(
      ...lip.map((i, j): F => [bud.floor.center, i, lip[(j + 1) % lip.length]]),
    );
    const blocked = winding(positions(sealed), [0.07, 0, 1.6], withoutReturn);
    assert.ok(
      Math.abs(blocked - 1) < 1e-8,
      "sealed topology did not fill the chamber",
    );
    for (const ring of [...bud.outer, ...bud.inner]) {
      const average = ring.reduce((s, i) => s + p[i][2], 0) / ring.length;
      for (const i of ring) flat.set(world([p[i][0], p[i][1], average]), 3 * i);
    }
    const cycles = contour(positions(flat), 2.76);
    assert.notEqual(
      cycles.length,
      5,
      "cosmetic in-plane folds wrongly qualify as five tips",
    );
    closed.set(world([0.09, 0, 2.6]), 3 * bud.inner[3][0]);
    assert.throws(
      () => clearance(positions(closed)),
      /bore or chamber narrowed/,
    );
  }
});
