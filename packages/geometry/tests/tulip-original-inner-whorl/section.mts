import assert from "node:assert/strict";
import {
  tri,
  xyz,
  edge,
  dot,
  sub,
  size,
  angle,
  winding,
  type V,
  type P,
} from "../tulip-original-rooted/audit.mjs";
import {
  axes,
  basis,
  arcEntrances,
  arcExits,
  envelope,
  type Geometry,
} from "./fixture.mjs";

type Segment = [V, V];
export const mix = (a: V, b: V, t: number): V =>
  a.map((x, i) => x + (b[i] - x) * t) as V;
export const crossXY = (a: V, b: V) => a[0] * b[1] - a[1] * b[0];
export const radial = (x: V) => Math.hypot(x[0], x[1]);
function clip(points: V[], toward: (p: V) => number) {
  const out: V[] = [];
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length],
      u = toward(a),
      v = toward(b);
    if (u >= 0) out.push(a);
    if (u >= 0 !== v >= 0) out.push(mix(a, b, u / (u - v)));
  }
  return out;
}
export const below = (points: V[], h: number) => clip(points, (p) => h - p[2]);
export const above = (points: V[], h: number) => clip(points, (p) => p[2] - h);
export function clipTriangle(a: V[], b: V[]) {
  let q = a;
  for (const [i, u] of b.entries()) {
    const v = b[(i + 1) % b.length];
    q = clip(q, (p) => crossXY(sub(v, u), sub(p, u)));
  }
  return q;
}
export const area = (q: V[]) =>
  q.reduce((sum, p, i) => sum + crossXY(p, q[(i + 1) % q.length]), 0) / 2;
export function slice(
  m: Geometry,
  p: P,
  h: number,
  owner: string,
  toLocal: (p: V) => V,
) {
  const chain = new Map<number, number[]>(),
    lines: Segment[] = [];
  function attach(a: number, b: number) {
    const x = chain.get(a) ?? [];
    x.push(b);
    chain.set(a, x);
  }
  for (const [f, o] of m.faceOwners.entries()) {
    if (o !== owner) continue;
    const v = tri(m.index, f),
      q = v.map((i) => toLocal(xyz(p, i)));
    const points: V[] = [],
      keys: number[] = [];
    for (const [i, a] of q.entries()) {
      assert.notEqual(a[2], h, "choose section away from a knot");
      const j = (i + 1) % 3,
        b = q[j];
      if (a[2] < h === b[2] < h) continue;
      keys.push(edge(v[i], v[j]));
      const [start, end] = v[i] < v[j] ? [a, b] : [b, a];
      points.push(mix(start, end, (h - start[2]) / (end[2] - start[2])));
    }
    if (keys.length === 0) continue;
    assert.equal(keys.length, 2);
    assert.ok(size(sub(points[0], points[1])) > 0, "collapsed section edge");
    attach(keys[0], keys[1]);
    attach(keys[1], keys[0]);
    lines.push([points[0], points[1]]);
  }
  assert.ok(lines.length > 20, "missing real tissue section");
  const seen = new Set([chain.keys().next().value!]);
  for (const i of seen) {
    const mates = chain.get(i)!;
    assert.equal(mates.length, 2);
    for (const n of mates) seen.add(n);
  }
  assert.equal(seen.size, chain.size, "section must be one closed loop");
  return lines;
}
export function profiles(
  m: Geometry,
  p: P,
  h: number,
  owner: string,
  rim: number[],
  inner: boolean,
) {
  const { local, world } = axes(m, p, rim),
    lines = slice(m, p, h, owner, local),
    lateral = lines.flat().map((p) => p[1]);
  const lo = Math.min(...lateral),
    hi = Math.max(...lateral),
    width = hi - lo;
  assert.ok(
    width > (inner ? 0.385 : 0.48),
    "missing actual blade breadth " + width,
  );
  const three = [-0.8, 0, 0.8].map((k) => {
    const y = (lo + hi + k * width) / 2;
    const xs = lines
      .flatMap(([a, b]) =>
        a[1] < y !== b[1] < y ? [mix(a, b, (y - a[1]) / (b[1] - a[1]))[0]] : [],
      )
      .sort((a, b) => a - b);
    assert.equal(xs.length, 2, "expected two tissue skins");
    const [v, u] = xs;
    const w = u - v,
      x = (u + v) / 2;
    return { x, y, w };
  });
  const sag = three[1].x - (three[0].x + three[2].x) / 2,
    wall = three.map((t) => t.w);
  assert.ok(sag > (inner ? 0.025 : 0.035), "flat cup " + sag);
  assert.ok(
    wall.every((d) => d > 0.014 && d < (inner ? 0.06 : 0.065)),
    "pinched radial wall " + JSON.stringify(wall),
  );
  for (const { x, y, w } of three) {
    assert.ok(
      Math.abs(1 - winding(m, p, world(x, y, h))) < 1e-7,
      "missing solid tissue",
    );
    for (const k of [-1, 1])
      assert.ok(
        Math.abs(winding(m, p, world(x + k * w, y, h))) < 1e-7,
        "blocked adjacent air",
      );
  }
  return { width, sag, wall, lateral: (lo + hi) / 2, edges: lines.length };
}
function minRadius(a: V, b: V) {
  const d = sub(b, a),
    t = -(a[0] * d[0] + a[1] * d[1]) / (d[0] * d[0] + d[1] * d[1]);
  return Math.min(
    radial(a),
    radial(b),
    Number.isFinite(t) && t > 0 && t < 1 ? radial(mix(a, b, t)) : Infinity,
  );
}
export function rayD(array: Segment[][], theta: number) {
  const d: V = [Math.cos(theta), Math.sin(theta), 0],
    hits = new Set<number>();
  for (const [a, b] of array.flat()) {
    const u = crossXY(d, a),
      v = crossXY(d, b);
    if (u === 0 && v === 0) {
      assert.ok(
        Math.max(dot(a, d), dot(b, d)) < 0,
        "coincident segment in radial vent",
      );
      continue;
    }
    // Include positive ray tangencies as contacts. Section edges always
    // compute a shared chain point in the same direction, so the same
    // exact endpoint is counted only once.
    if (u === 0 || v === 0) {
      const r = dot(d, u === 0 ? a : b);
      if (r >= 0) hits.add(r);
      continue;
    }
    if (u < 0 === v < 0) continue;
    const r = dot(d, mix(a, b, u / (u - v)));
    if (r >= 0) hits.add(r);
  }
  return [...hits].sort((a, b) => a - b);
}
export function pathways(m: Geometry, p: P, h: number, witness: boolean) {
  const { local, world } = basis(m);
  const old = m.tepals.map((t) => slice(m, p, h, t.owner, local));
  const grown = m.innerTepals.map((t) => slice(m, p, h, t.owner, local));
  const radius = envelope(h) + 0.011;
  const minimumOuter = Math.min(...old.flat().map(([a, b]) => minRadius(a, b)));
  const maximumInner = Math.max(...grown.flat().flat().map(radial));
  let entranceClearance = Infinity;
  for (const phase of arcEntrances) {
    const v: V = [Math.cos(phase), Math.sin(phase), 0];
    for (const t of m.innerTepals) {
      const a = axes(m, p, t.rim).phase,
        u: V = [Math.cos(a), Math.sin(a), 0];
      // Exact adjacent centers put one entrance 55.9747° from a center.
      // The resulting clearance outside the entire 46° wedge is still 9.9747°.
      entranceClearance = Math.min(entranceClearance, angle(v, u) - 46);
    }
    assert.ok(rayD(grown, phase).length === 0, "inner entrance blocked");
    assert.ok(
      rayD(old, phase).every((r) => r > radius),
      "outer wall blocks radial entry",
    );
  }
  assert.ok(entranceClearance > 9.9, "entry not in proven inter-inner wedge");
  // Full circle safety is stronger than checking the three needed arcs.
  // Extremal distances of the straight cross-section segments include any
  // interior foot on outer segments; endpoints alone would miss a notch.
  assert.ok(
    minimumOuter - radius > 0.011 && radius - maximumInner > 0.011,
    "crossover annulus blocked",
  );
  const widths = [];
  for (const [k, exit] of arcExits.entries()) {
    const bentTo = arcEntrances[k],
      hits = rayD(grown, exit);
    assert.deepEqual(rayD(old, exit), [], "old exit blocked by outer tepal");
    assert.equal(
      hits.length,
      2,
      "old straight exit must meet both inner skins",
    );
    const [l, r] = hits;
    assert.ok(r > l && l > 0 && r < radius && radius < 1.1);
    widths.push(r - l);
    if (witness) {
      const q = (phase: number, r: number) =>
        winding(m, p, world(r * Math.cos(phase), r * Math.sin(phase), h));
      assert.ok(
        Math.abs(q(exit, (l + r) / 2) - 1) < 1e-7,
        "crossed section must be solid",
      );
      const halfway = (exit + bentTo) / 2;
      for (const [a, radiusAt] of [
        [exit, 0.7 * l],
        [exit, r + 0.004],
        [bentTo, 0.5 * radius],
        [bentTo, radius],
        [halfway, radius],
        [exit, radius],
        [exit, 1.1],
        [exit, 0],
      ])
        assert.ok(
          Math.abs(q(a, radiusAt)) < 1e-7,
          "bend witness entered tissue",
        );
    }
  }
  return {
    crossover: radius,
    minimumOuter,
    maximumInner,
    entranceClearance,
    oldRayWalls: widths,
  };
}
