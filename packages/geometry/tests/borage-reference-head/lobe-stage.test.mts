import assert from "node:assert/strict";
import { test } from "node:test";
import { pointAt, verifyBractContacts } from "../../src/borage/first-cyme-bract/contacts.mjs";
import {
  assembleBorageReferenceLobeStage,
  prepareBorageReferenceLobeStage,
} from "../../src/borage/reference-head/lobe-stage.mjs";
import { buildBorageReferencePortraitBristles } from "../../src/borage/reference-shoot/portrait-bristles.mjs";
import { buildBorageReferencePortrait } from "../../src/borage/reference-shoot/portrait.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../../src/borage/rooted-fork/path.mjs";

type Points = Float64Array | Float32Array;
type Index = Uint16Array | Uint32Array;
type Pair = { inner: number; outer: number };
type Face = { f: number; vertices: [number, number, number]; skin: boolean };

const verticesOf = (row: readonly Pair[]) => row.flatMap(({ inner, outer }) => [inner, outer]);
const corners = (index: Index, f: number): Face["vertices"] => [index[3 * f], index[3 * f + 1], index[3 * f + 2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const midpoint = (p: Points, { inner, outer }: Pair) => mul(add(pointAt(p, inner), pointAt(p, outer)), 0.5);

function assertSkin(p: Points, open: Points, rows: readonly Pair[][], chart: readonly Face[], ids: readonly string[]) {
  const outward = new Map<number, Vec>();
  const rounding = p instanceof Float32Array ? 2 ** -24 : Number.EPSILON;
  for (const row of rows) for (const { inner, outer } of row) {
    const a = pointAt(p, inner), b = pointAt(p, outer);
    const separation = sub(b, a), thickness = Math.hypot(...separation);
    assert.ok(Number.isFinite(thickness) && thickness > 0, `nonpositive thickness at ${inner}/${outer}`);
    const originalA = pointAt(open, inner), originalB = pointAt(open, outer);
    // Both endpoints of both streams contribute to the physical length's rounding bound.
    const bound = rounding * (Math.hypot(...a) + Math.hypot(...b) + Math.hypot(...originalA) + Math.hypot(...originalB));
    assert.ok(Math.abs(thickness - Math.hypot(...sub(originalB, originalA))) <= bound,
      `paired thickness changed at ${inner}/${outer}`);
    outward.set(inner, mul(separation, -1));
    outward.set(outer, separation);
  }
  for (const { f, vertices, skin } of chart) {
    const [a, b, c] = vertices.map((v) => pointAt(p, v));
    const n = cross(sub(b, a), sub(c, a));
    const area = Math.hypot(...n);
    assert.ok(Number.isFinite(area) && area > 0, `collapsed ${ids[f]}`);
    if (skin) for (const v of vertices) assert.ok(dot(n, outward.get(v)!) > 0, `inverted ${ids[f]} at ${v}`);
  }
}

type Int = [bigint, bigint, bigint];
type Fraction = [numerator: bigint, denominator: bigint];
const dyadic = ([x, y, z]: Vec): Int => [BigInt(x * 2 ** 128), BigInt(y * 2 ** 128), BigInt(z * 2 ** 128)];
const subInt = (a: Int, b: Int): Int => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dotInt = (a: Int, b: Int) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossInt = (a: Int, b: Int): Int => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const compare = ([a, b]: Fraction, [c, d]: Fraction) => a * d - c * b;

// Exact clipping against the plane and all three side halfspaces includes
// coplanar entry and ties at indexed edges, not just interior plane crossings.
function firstParameter(a: Int, b: Int, c: Int, start: Int, end: Int) {
  const n = crossInt(subInt(b, a), subInt(c, a));
  assert.ok(n[0] !== 0n || n[1] !== 0n || n[2] !== 0n, "collapsed aperture candidate");
  let lo: Fraction = [0n, 1n], hi: Fraction = [1n, 1n];
  function clip(x: bigint, y: bigint) {
    if (x < 0n) {
      if (y < 0n) return false;
      const entry: Fraction = [-x, y - x];
      if (compare(entry, lo) > 0n) lo = entry;
    } else if (y < 0n) {
      const exit: Fraction = [x, x - y];
      if (compare(exit, hi) < 0n) hi = exit;
    }
    return compare(lo, hi) <= 0n;
  }
  const x = dotInt(n, subInt(start, a)), y = dotInt(n, subInt(end, a));
  if (!clip(x, y) || !clip(-x, -y)) return;
  for (const [u, v] of [[a, b], [b, c], [c, a]]) {
    const side = crossInt(n, subInt(v, u));
    if (!clip(dotInt(side, subInt(start, u)), dotInt(side, subInt(end, u)))) return;
  }
  return lo;
}

function firstHeadFaces(p: Points, index: Index, from: Vec, to: Vec, faceStart: number, faceEnd: number) {
  const hits: number[] = [];
  let nearest: Fraction | undefined;
  const start = dyadic(from), end = dyadic(to);
  const min = from.map((x, k) => Math.min(x, to[k])), max = from.map((x, k) => Math.max(x, to[k]));
  for (let f = faceStart; f < faceEnd; f++) {
    const [a, b, c] = corners(index, f).map((v) => pointAt(p, v));
    if (min.some((x, k) => Math.max(a[k], b[k], c[k]) < x || Math.min(a[k], b[k], c[k]) > max[k])) continue;
    const t = firstParameter(dyadic(a), dyadic(b), dyadic(c), start, end);
    if (!t) continue;
    const order = nearest ? compare(t, nearest) : -1n;
    if (order < 0n) { nearest = t; hits.length = 0; }
    if (order <= 0n) hits.push(f);
  }
  return hits;
}

test("one attached pointed corolla lobe retains its original shell, welds and bristle bindings at three discrete keys", async (t) => {
  const portrait = buildBorageReferencePortrait();
  const head = portrait.heads.find(({ id }) => id === "apex-front-shoulder");
  assert.ok(head?.stage === "mature" && head.contour === "pointed");
  const corolla = `${head.owner}/borage-original/cluster/1/corolla`;
  const owner = `${corolla}/petal/0`, tube = `${corolla}/tube`, scale = `${corolla}/faucal-scale/0`;
  const end = head.faceStart + head.faceCount;
  const open = {
    referencePosition: portrait.referencePosition.slice(), position: portrait.position.slice(),
    index: portrait.index.slice(), normals: portrait.normals.slice(),
    vertexIds: portrait.vertexIds.slice(), vertexOwners: portrait.vertexOwners.slice(),
    faceIds: portrait.faceIds.slice(), faceOwners: portrait.faceOwners.slice(), faceRoles: portrait.faceRoles.slice(),
  };
  const { index, vertexIds, faceIds, faceOwners } = open;
  const mounted = new Map(vertexIds.map((id, v) => [id, v]));
  function vertex(id: string) {
    const v = mounted.get(id);
    assert.ok(v !== undefined, id);
    return v;
  }
  const rows: Pair[][] = Array.from({ length: 20 }, (_, r) => Array.from({ length: 5 }, (_, c) => r === 0 ? {
    inner: vertex(`${tube}/v/inner/7/${4 + c}`), outer: vertex(`${tube}/v/outer/4/${4 + c}`),
  } : {
    inner: vertex(`${owner}/v/inner/${r - 1}/${c}`), outer: vertex(`${owner}/v/outer/${r - 1}/${c}`),
  }));
  const chart: Face[] = [];
  for (let f = head.faceStart; f < end; f++) {
    if (faceOwners[f] !== owner) continue;
    const id = faceIds[f];
    chart.push({ f, vertices: corners(index, f), skin: id.startsWith(`${owner}/f/inner/`) || id.startsWith(`${owner}/f/outer/`) });
  }
  assert.equal(chart.length, 388);
  assert.deepEqual(new Set(chart.flatMap(({ vertices }) => vertices)), new Set(rows.flatMap(verticesOf)));
  const ordinals = chart.map(({ f }) => f), chartFaces = new Set(ordinals);
  const moving = new Set(rows.slice(2).flatMap(verticesOf));
  assert.equal(moving.size, 180);

  // Every blade edge must have its original opposite incidence. At the
  // outlet this includes two faucal edges on the inner tube row, not just tube edges.
  const edge = (a: number, b: number) => Math.min(a, b) * vertexIds.length + Math.max(a, b);
  const incidence = new Map<number, { f: number; a: number; b: number }[]>();
  for (const { vertices: [a, b, c] } of chart) {
    incidence.set(edge(a, b), []);
    incidence.set(edge(b, c), []);
    incidence.set(edge(c, a), []);
  }
  for (let f = 0; f < faceIds.length; f++) {
    let a = index[3 * f + 2];
    for (let k = 0; k < 3; k++) {
      const b = index[3 * f + k];
      if (moving.has(b)) assert.ok(chartFaces.has(f), `unrelated face uses a moving pin: ${faceIds[f]}`);
      incidence.get(edge(a, b))?.push({ f, a, b });
      a = b;
    }
  }
  const welds = new Map<number, string>();
  for (const [key, faces] of incidence) {
    assert.equal(faces.length, 2, `blade edge ${key} must be closed`);
    const [a, b] = faces;
    assert.ok(a.a === b.b && a.b === b.a, `blade edge ${key} lost its opposite winding`);
    const other = faceOwners[chartFaces.has(a.f) ? b.f : a.f];
    if (other !== owner) {
      assert.ok(!moving.has(a.a) && !moving.has(a.b), `weld ${key} uses a moving pin`);
      welds.set(key, other);
    }
  }
  const outlet = rows[0], last = outlet.length - 1;
  const expectedWelds = new Map([[edge(outlet[0].inner, outlet[0].outer), tube], [edge(outlet[last].inner, outlet[last].outer), tube]]);
  for (let c = 0; c < last; c++) {
    expectedWelds.set(edge(outlet[c].outer, outlet[c + 1].outer), tube);
    expectedWelds.set(edge(outlet[c].inner, outlet[c + 1].inner), c === 1 || c === 2 ? scale : tube);
  }
  assert.equal(welds.size, 10);
  assert.deepEqual(welds, expectedWelds);

  const hairs = buildBorageReferencePortraitBristles(portrait);
  assert.ok(hairs.faceIndices.some((f) => f >= head.faceStart && f < end), "actual bindings on the fixed part of this head");
  for (const f of hairs.faceIndices) assert.ok(!faceOwners[f].includes("/corolla/petal/"), `blade bristle at ${faceIds[f]}`);
  const pilot = prepareBorageReferenceLobeStage(portrait);
  assert.equal(pilot.head, head);
  assert.equal(pilot.owner, owner);
  assert.deepEqual(pilot.faces, ordinals);
  assert.deepEqual(pilot.rows, rows);

  const { center, axis, u, v, radius } = head.mount;
  const origin = sub(midpoint(open.referencePosition, rows[0][2]), center);
  const radial = unit(sub(origin, mul(axis, dot(origin, axis))));
  const tip = rows.at(-1)![2], belowTip = rows.at(-2)![2];
  const spread = (p: Points) => dot(sub(midpoint(p, tip), center), radial);
  const heading = (p: Points) => dot(unit(sub(midpoint(p, tip), midpoint(p, belowTip))), radial);
  const throat = add(center, add(mul(u, 0.013 * radius), mul(v, 0.021 * radius)));
  const above = add(throat, mul(axis, 12 * radius));
  const previous: Points[] = [open.referencePosition, open.position];

  for (const name of ["open", "intermediate", "folded"] as const) await t.test(name, () => {
    const patch = pilot.pose(name);
    const posed = assembleBorageReferenceLobeStage(portrait, patch);
    assert.equal(patch.referencePosition.length, 3 * patch.vertices.length);
    if (name === "open") {
      assert.equal(patch.vertices.length, 0);
      assert.equal(posed.referencePosition, portrait.referencePosition);
      assert.equal(posed.position, portrait.position);
    } else {
      assert.equal(patch.vertices.length, moving.size);
      assert.deepEqual(new Set(patch.vertices), moving);
      for (const [i, v] of patch.vertices.entries()) for (let k = 0; k < 3; k++) {
        const x = patch.referencePosition[3 * i + k];
        assert.equal(posed.referencePosition[3 * v + k], x, vertexIds[v]);
        assert.equal(posed.position[3 * v + k], Math.fround(x), vertexIds[v]);
      }
      assert.deepEqual(buildBorageReferencePortraitBristles({ ...portrait, ...posed }), hairs,
        "rest-face ordinals, barycentrics, paths and radii are unchanged");
    }
    for (const key of Object.keys(open) as (keyof typeof open)[]) assert.deepEqual(portrait[key], open[key], key);

    for (const [j, key] of (["referencePosition", "position"] as const).entries()) {
      const p = posed[key], original = open[key];
      assert.equal(p.length, original.length);
      for (let v = 0; v < vertexIds.length; v++) {
        const k = 3 * v;
        const changed = !Object.is(p[k], original[k]) || !Object.is(p[k + 1], original[k + 1]) || !Object.is(p[k + 2], original[k + 2]);
        if (changed !== (name !== "open" && moving.has(v))) assert.fail(`wrong motion at ${vertexIds[v]} in ${key}`);
      }
      assertSkin(p, original, rows, chart, faceIds);
      const hits = firstHeadFaces(p, index, above, throat, head.faceStart, end);
      assert.ok(hits.length > 0 && hits.every((f) => faceOwners[f] === `${head.owner}/borage-original/cluster/1/gynoecium/stigma`),
        `aperture first hits ${hits.map((f) => faceIds[f]).join(", ") || "nothing"} in ${key}`);
      if (name !== "open") {
        assert.ok(spread(p) < spread(previous[j]) && heading(p) < heading(previous[j]),
          `tip does not draw inward and turn farther toward the axis in ${key}`);
      }
      if (name === "folded") assert.ok(heading(p) < 0, `folded tip still points outward in ${key}`);
      previous[j] = p;
    }
    // The full blade (skins and side/tip walls) must clear itself and every
    // other face in the portrait, excluding only real shared simplices.
    verifyBractContacts(posed.referencePosition, posed.position, index, faceIds, ordinals);
  });
});
