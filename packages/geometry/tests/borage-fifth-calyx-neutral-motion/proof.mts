import assert from "node:assert/strict";
import { buildBorageFifthYoungAndroecium } from "../../src/borage/fifth-young-androecium/index.mjs";
import { prepareBorageFifthCalyxNeutralSamples } from "../../src/borage/fifth-calyx-neutral-motion/index.mjs";

export type V = [number, number, number];
export type P = Float64Array | Float32Array;
export type T = [number, number, number];
export const staticMesh = buildBorageFifthYoungAndroecium(),
  { pose } = prepareBorageFifthCalyxNeutralSamples(staticMesh);
export const O: V = [0.53, -0.04, 0.09],
  U: V = [0.1438703611927753, -0.32011205883432053, -0.936391792445402],
  N: V = [0.3201120588343208, -0.880308161794383, 0.350122564350038],
  R = 0.0085;
export const calyx = "borage-original/cluster/5/calyx",
  young = "borage-original/cluster/5/young-corolla",
  stamen = "borage-original/cluster/5/young-androecium/",
  sixth = "borage-original/cluster/6/",
  pads = sixth + "immature-staminal-pad/";
export const bearing = [-122.39, -58.35, 4.37, 78.49, 158.83];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: V) => Math.hypot(...a);
const Y = cross(N, U);
export const onRay = (r: number, a: number, h: number): V => [
  r * Math.cos(a),
  r * Math.sin(a),
  h,
];
export const toLocal = (a: V): V => {
  const q = mul(sub(a, O), 1 / R);
  return [dot(q, U), dot(q, Y), dot(q, N)];
};
export const toWorld = (a: V): V =>
  add(O, mul(add(add(mul(U, a[0]), mul(Y, a[1])), mul(N, a[2])), R));
export const point = (p: P, i: number): V => [
  p[3 * i],
  p[3 * i + 1],
  p[3 * i + 2],
];
export const local = (p: P) =>
  Array.from({ length: p.length / 3 }, (_, i) => toLocal(point(p, i)));
export const indices = (p: Uint16Array, i: number): T => [
  p[3 * i],
  p[3 * i + 1],
  p[3 * i + 2],
];
export const all = staticMesh.faceIds.map((_, i) =>
  indices(staticMesh.index, i),
);
// Count every actual face corner, including vertices originally owned
// by the retained stalk/floor whose seam is shared by the newer organs.
export function corners(owner: string) {
  const faces = all.filter((_, f) =>
    staticMesh.faceOwners[f].startsWith(owner),
  );
  return { faces, points: new Set(faces.flat()) };
}
export const included = corners(young + "/"),
  stamens = corners(stamen),
  sixthHead = corners(sixth),
  sixthPads = corners(pads);
export const includedCorners = included.points,
  stamenCorners = stamens.points,
  sixthCorners = sixthHead.points,
  padCorners = sixthPads.points;
export const fixedRim = new Set([
  ...staticMesh.youngBudFifth.outer[10],
  ...staticMesh.youngBudFifth.inner[3],
]);
export const moved = new Set(
  [
    ...staticMesh.youngBudFifth.outer.slice(11, 18),
    ...staticMesh.youngBudFifth.inner.slice(0, 3),
  ].flat(),
);
export const activity = all.map((q) => q.some((i) => moved.has(i)));
export const active = all.map((_, i) => i).filter((i) => activity[i]);
export const parts = staticMesh.faceOwners
  .map((s, i) => ({ s, i }))
  .filter((x) => x.s.startsWith("borage-original/cluster/5/"))
  .map((x) => x.i);
export const tipVertices = [31, 40, 1, 11, 21].map(
  (i) => staticMesh.youngBudFifth.outer[17][i],
);
export const edge = (a: number, b: number) =>
  Math.min(a, b) * 65536 + Math.max(a, b);
export function winding(p: V[], a: V, faces = all) {
  let w = 0;
  for (const [i, j, k] of faces) {
    const x = sub(p[i], a),
      y = sub(p[j], a),
      z = sub(p[k], a),
      u = length(x),
      v = length(y),
      t = length(z);
    w +=
      2 *
      Math.atan2(
        dot(x, cross(y, z)),
        u * v * t + dot(x, y) * t + dot(x, z) * v + dot(y, z) * u,
      );
  }
  return w / (4 * Math.PI);
}
export function clip(t: V[], h: number, up: boolean) {
  const kept: V[] = [];
  for (const [i, a] of t.entries()) {
    const b = t[(i + 1) % t.length];
    const x = up ? a[2] >= h : a[2] <= h,
      y = up ? b[2] >= h : b[2] <= h;
    if (x) kept.push(a);
    if (x !== y) kept.push(add(a, mul(sub(b, a), (h - a[2]) / (b[2] - a[2]))));
  }
  return kept;
}
export function projectedDistance(poly: V[]) {
  let lo = Infinity,
    hi = 0,
    neg = false,
    pos = false,
    area = 0;
  for (const [i, a] of poly.entries()) {
    const b = poly[(i + 1) % poly.length],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      d = dx * dx + dy * dy,
      t = d ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / d)) : 0;
    const s = a[0] * b[1] - a[1] * b[0];
    area += s;
    neg ||= s < 0;
    pos ||= s > 0;
    lo = Math.min(lo, Math.hypot(a[0] + t * dx, a[1] + t * dy));
    hi = Math.max(hi, Math.hypot(a[0], a[1]));
  }
  return { lo: Math.abs(area) > 1e-14 && !(neg && pos) ? 0 : lo, hi };
}
/** Whole F64/F32 triangle-supported germane fifth axis/room, not just
 * vertices or chosen organ ids. Bounds are local h slabs only. */
export function chambers(p: V[], faces = all) {
  let axial = Infinity,
    lower = Infinity,
    coreCount = 0,
    lowerCount = 0;
  for (const q of faces) {
    const v = q.map((i) => p[i]);
    if (v.every((a) => a[2] < 0.58) || v.every((a) => a[2] > 3.1)) continue;
    // Entire high-radius projected triangles cannot affect either narrow
    // radius; support is a lower bound including their interiors.
    const up = clip(clip(v, 0.58, true), 3.1, false);
    if (up.length) {
      axial = Math.min(axial, projectedDistance(up).lo);
      coreCount++;
    }
    const down = clip(clip(v, 1.12, true), 1.85, false);
    if (down.length) {
      lower = Math.min(lower, projectedDistance(down).lo);
      lowerCount++;
    }
  }
  assert.ok(
    axial > 0.145 && lower > 0.74,
    "narrowed fifth axial air or lower chamber: " + [axial, lower],
  );
  return { axial, lower, coreCount, lowerCount };
}
export function section(p: V[], h = 2.76) {
  const edges = new Map<number, { P: V; neighbor: number[] }>();
  let minCut = Infinity;
  for (const f of parts) {
    const q = all[f],
      clipped: number[] = [];
    for (const [j, i] of q.entries()) {
      const k = q[(j + 1) % 3],
        a = p[i],
        b = p[k];
      minCut = Math.min(minCut, Math.abs(a[2] - h));
      assert.ok(
        Math.abs(a[2] - h) > 1e-7 && Math.abs(b[2] - h) > 1e-7,
        "cut at a vertex",
      );
      if (a[2] < h === b[2] < h) continue;
      const g = edge(i, k);
      if (!edges.has(g))
        edges.set(g, {
          P: add(a, mul(sub(b, a), (h - a[2]) / (b[2] - a[2]))),
          neighbor: [],
        });
      clipped.push(g);
    }
    if (!clipped.length) continue;
    assert.equal(clipped.length, 2);
    edges.get(clipped[0])!.neighbor.push(clipped[1]);
    edges.get(clipped[1])!.neighbor.push(clipped[0]);
  }
  const rings: V[][] = [];
  while (edges.size) {
    const root = edges.keys().next().value!,
      p: V[] = [];
    let a = root,
      old = -1;
    do {
      const b = edges.get(a);
      assert.ok(
        b && b.neighbor.length === 2 && b.neighbor[0] !== b.neighbor[1],
        "noncyclic calyx section",
      );
      p.push(b.P);
      const c = b.neighbor.find((i) => i !== old)!;
      edges.delete(a);
      old = a;
      a = c;
    } while (a !== root);
    rings.push(p);
  }
  assert.equal(rings.length, 5, "not five original tissue loops");
  const areas = rings.map(
    (p) =>
      Math.abs(
        p.reduce(
          (s, a, i) =>
            s +
            a[0] * p[(i + 1) % p.length][1] -
            a[1] * p[(i + 1) % p.length][0],
          0,
        ),
      ) / 2,
  );
  assert.ok(
    areas.every((a) => a > 0.018 && a < 0.09),
    "nonpositive or collapsed slice",
  );
  return { rings, areas, minCut };
}
export function rays(rings: V[][]) {
  return bearing.map((beta) => {
    const a = (beta * Math.PI) / 180,
      ux = Math.cos(a),
      uy = Math.sin(a),
      hits: number[] = [];
    for (const ring of rings)
      for (const [j, x] of ring.entries()) {
        const y = ring[(j + 1) % ring.length],
          f = ux * x[1] - uy * x[0],
          g = ux * y[1] - uy * y[0];
        assert.ok(
          Math.abs(f) > 1e-8 && Math.abs(g) > 1e-8,
          "crest ray at a contour knot",
        );
        if (f > 0 === g > 0) continue;
        const z = add(x, mul(sub(y, x), f / (f - g))),
          r = ux * z[0] + uy * z[1];
        if (r > 0) hits.push(r);
      }
    hits.sort((a, b) => a - b);
    assert.equal(hits.length, 2, "crest ray not transverse twice at " + beta);
    assert.ok(hits[1] - hits[0] > 0.2, "crest tissue width <.20R");
    return { a, near: hits[0], far: hits[1], span: hits[1] - hits[0] };
  });
}

// Clip the real oriented upper crests to a transverse plane. Close the
// resulting open boundary in that plane: with z=0 at the cut its cap
// contributes exactly zero to the signed volume integral.
export function crestVolumes(p: V[], h = 2.76) {
  const group = new Map<number, { root: number; volume: number }>();
  function find(k: number): number {
    const q = group.get(k);
    if (!q) {
      group.set(k, { root: k, volume: 0 });
      return k;
    }
    if (q.root !== k) q.root = find(q.root);
    return q.root;
  }
  const planeEdge = 2 ** 32;
  for (const f of parts) {
    const q = all[f],
      poly: { key: number; v: V }[] = [];
    for (const [j, i] of q.entries()) {
      const k = q[(j + 1) % 3],
        a = p[i],
        b = p[k],
        d = a[2] - h,
        e = b[2] - h;
      assert.ok(d !== 0 && e !== 0, "crest-volume cut at a knot");
      if (d > 0) poly.push({ key: i, v: [a[0], a[1], d] });
      if (d > 0 === e > 0) continue;
      const t = d / (d - e);
      poly.push({
        key: planeEdge + edge(i, k),
        v: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0],
      });
    }
    if (!poly.length) continue;
    assert.ok(poly.length === 3 || poly.length === 4);
    const root = find(poly[0].key),
      g = group.get(root)!;
    for (const { key } of poly.slice(1)) {
      const k = find(key);
      if (k === root) continue;
      const tag = group.get(k)!;
      tag.root = root;
      g.volume += tag.volume;
    }
    for (let j = 1; j + 1 < poly.length; j++)
      g.volume += dot(poly[0].v, cross(poly[j].v, poly[j + 1].v)) / 6;
  }
  const cap = [...group.entries()]
    .filter(([key, q]) => key === q.root)
    .map(([, q]) => q.volume);
  assert.equal(cap.length, 5, "crest-volume slice does not have five tips");
  assert.ok(
    cap.every((x) => x > 1e-5 && x < 0.1),
    "collapsed, inverted or oversized crest portion",
  );
  return cap;
}

export const O6: V = [0.34, -0.07, 0.04],
  N6: V = [-0.3599820013498871, -0.8799560032997257, 0.3099845011624023],
  U6: V = [-0.07949622520002136, 0.35998200134988717, 0.9295661939222389];
const B6 = cross(N6, U6);
export const fromSixth = ([x, y, h]: V): V =>
  add(O6, mul(add(add(mul(U6, x), mul(B6, y)), mul(N6, h)), R));
export const sixthLocal = (p: P) =>
  Array.from({ length: p.length / 3 }, (_, i): V => {
    const q = mul(sub(point(p, i), O6), 1 / R);
    return [dot(q, U6), dot(q, B6), dot(q, N6)];
  });
// Identical previously accepted piecewise route centres: axial, basin
// and five inter-fold sectors. These are proof-space, not rig controls.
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
const sixthSide = Array.from({ length: 5 }, (_, i): V[] => {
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
  ].map(([h, r]) => onRay(r, a, h));
});
export const sixthRoutes = [sixthAxis, sixthBasin, ...sixthSide];
export function sixthRouteSupport(p: V[], faces = all) {
  return sixthRoutes.map((route) => {
    let min = Infinity;
    const segments = route.slice(1);
    for (const ids of faces) {
      const q = ids.map((i) => p[i]),
        lo = Math.min(q[0][2], q[1][2], q[2][2]),
        hi = Math.max(q[0][2], q[1][2], q[2][2]);
      for (const [j, b] of segments.entries()) {
        const a = route[j];
        if (hi < a[2] || lo > b[2]) continue;
        const v = sub(b, a),
          poly = clip(clip(q, a[2], true), b[2], false);
        if (!poly.length) continue;
        min = Math.min(
          min,
          projectedDistance(
            poly.map((x) => sub(x, add(a, mul(v, (x[2] - a[2]) / v[2])))),
          ).lo,
        );
      }
    }
    assert.ok(Number.isFinite(min), "sixth route had no clipped evidence");
    return min;
  });
}
