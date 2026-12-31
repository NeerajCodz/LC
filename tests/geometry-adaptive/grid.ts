import assert from "node:assert/strict";
import type { Vec3 } from "../../lib/flowers/types";
import { keys, sha, type Fixture } from "./source";

export const sub = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const cross = ([a, b, c]: Vec3, [x, y, z]: Vec3): Vec3 => [
  b * z - c * y,
  c * x - a * z,
  a * y - b * x,
];
export const length = (x: Vec3) => Math.hypot(...x);
export const lerp = (a: Vec3, b: Vec3, f: number) =>
  a.map((x, i) => x + f * (b[i] - x)) as Vec3;
export type UV = [number, number];
export type Grid = {
  id: string;
  u: number[];
  v: number[];
  uv: UV[];
  uv32: Float32Array;
  indices: number[];
  scoutCalls: number;
};
export type Stage = { id: string; t: number; topology: string; xyz: Vec3[] };
const axis = (n: number, periodic = false) =>
  Array.from({ length: n + Number(!periodic) }, (_, i) => i / n);

// Memoize unique station evaluations, not just the winning row. Neither the
// withheld stage nor any reference/score probes are inputs to this function.
function planRows(s: Fixture) {
  const v = [...s.fixedV],
    cache = new Map<number, Vec3[]>();
  let scoutCalls = 0;
  function row(y: number) {
    if (!cache.has(y))
      cache.set(
        y,
        keys.flatMap((t) =>
          axis(4, s.periodic).map((u) => {
            scoutCalls++;
            return s.sample(u, y, t);
          }),
        ),
      );
    return cache.get(y)!;
  }
  while (v.length <= s.rows) {
    let best = -1,
      insert = 0;
    for (let i = 1; i < v.length; i++) {
      const left = row(v[i - 1]),
        right = row(v[i]),
        center = row((v[i - 1] + v[i]) / 2);
      const score = Math.max(
        ...center.map((p, k) => length(sub(p, lerp(left[k], right[k], 0.5)))),
      );
      assert.ok(Number.isFinite(score));
      if (score > best) {
        best = score;
        insert = i;
      } // exact ties: lower v wins
    }
    v.splice(insert, 0, (v[insert - 1] + v[insert]) / 2);
  }
  return { v, scoutCalls };
}

export function makeGrid(
  s: Fixture,
  adaptive: boolean,
  uniformRows = s.rows,
): Grid {
  const u = axis(s.columns, s.periodic),
    stride = u.length;
  const { v, scoutCalls } = adaptive
    ? planRows(s)
    : { v: axis(uniformRows), scoutCalls: 0 };
  const uv: UV[] = v.flatMap((y) => u.map((x) => [x, y] as UV));
  const indices: number[] = [];
  for (let j = 0; j < v.length - 1; j++)
    for (let i = 0; i < s.columns; i++) {
      const a = j * stride + i,
        b = j * stride + ((i + 1) % stride);
      indices.push(a, b, b + stride, a, b + stride, a + stride);
    }
  return {
    id: s.id,
    u,
    v,
    uv,
    indices,
    uv32: Float32Array.from(uv.flat()),
    scoutCalls,
  };
}
function signature(g: Grid) {
  return sha(
    JSON.stringify([g.id, g.u, g.v, g.uv, Array.from(g.uv32), g.indices]),
  );
}

// Check the emitted topology, not just the budgets: a single shared tensor
// plus consistent hand and incidence rules out per-strip T-junctions.
export function checkGrid(s: Fixture, g: Grid, rows = s.rows) {
  const { u, v, uv, indices } = g,
    stride = s.columns + Number(!s.periodic);
  assert.equal(s.id, g.id, "identity");
  assert.ok(
    u.length - Number(!s.periodic) >= s.floor[0] && v.length - 1 >= s.floor[1],
    "sampling floor",
  );
  assert.deepEqual(
    [u.length, v.length, uv.length, g.uv32.length, indices.length],
    [
      stride,
      rows + 1,
      stride * (rows + 1),
      2 * stride * (rows + 1),
      rows * s.columns * 6,
    ],
    "work budget",
  );
  assert.ok(
    s.fixedU.every((x) => u.includes(x)) &&
      s.fixedV.every((y) => v.includes(y)),
    "landmark",
  );
  assert.deepEqual(u, axis(s.columns, s.periodic), "U axis");
  assert.ok(
    v[0] === 0 &&
      v[rows] === 1 &&
      v.every((y, j) => !j || Math.fround(y) > Math.fround(v[j - 1])),
    "ordered V rows",
  );
  for (let k = 0; k < uv.length; k++) {
    const [x, y] = uv[k];
    assert.ok(
      x === u[k % stride] && y === v[Math.floor(k / stride)],
      "nonconforming UV",
    );
    assert.ok(
      Math.fround(x) === g.uv32[2 * k] && Math.fround(y) === g.uv32[2 * k + 1],
      "first cast UV",
    );
  }
  const edges = new Map<number, number>();
  for (let i = 0; i < indices.length; i += 6) {
    const cell = i / 6,
      row = Math.floor(cell / s.columns),
      col = cell % s.columns;
    const a = row * stride + col,
      b = col === stride - 1 ? row * stride : a + 1;
    assert.deepEqual(
      indices.slice(i, i + 6),
      [a, b, b + stride, a, b + stride, a + stride],
      "wrap, incidence or winding",
    );
    for (let k = 0; k < 6; k++) {
      const from = indices[i + k],
        to = indices[i + (k % 3 === 2 ? k - 2 : k + 1)];
      const edge = Math.min(from, to) * uv.length + Math.max(from, to);
      const direction = from < to ? 1 : -1;
      if (edges.has(edge))
        assert.equal(edges.get(edge), -direction, "edge incidence");
      edges.set(edge, edges.has(edge) ? 0 : direction);
    }
  }
  let boundary = 0,
    wrap = 0;
  for (const [edge, direction] of edges) {
    const a = Math.floor(edge / uv.length),
      b = edge % uv.length;
    const [x, y] = uv[a],
      [X, Y] = uv[b];
    const rim =
      (y === Y && (y === 0 || y === 1)) ||
      (!s.periodic && x === X && (x === 0 || x === 1));
    assert.equal(direction !== 0, rim, "edge incidence");
    if (rim) boundary++;
    if (s.periodic && x === 0 && X === 0) wrap++;
  }
  assert.equal(boundary, 2 * (s.columns + (s.periodic ? 0 : rows)));
  assert.equal(wrap, s.periodic ? rows : 0);
  return {
    digest: signature(g),
    boundary,
    wrap,
    interior: edges.size - boundary,
  };
}

export function emit(s: Fixture, g: Grid, t: number): Stage {
  const xyz = g.uv.map(([u, v]) => s.sample(u, v, t).map(Math.fround) as Vec3);
  return { id: s.id, t, topology: signature(g), xyz };
}
export function verifyStage(
  s: Fixture,
  g: Grid,
  topology: ReturnType<typeof checkGrid>,
  stage: Stage,
  t: number,
) {
  assert.ok(
    stage.id === s.id &&
      stage.t === t &&
      stage.xyz.length === g.uv.length &&
      stage.topology === topology.digest &&
      signature(g) === topology.digest,
    "stage identity or topology drift",
  );
  let castMax = 0,
    seamMax = 0,
    lockedMax = 0,
    seamCalls = 0,
    locked = 0;
  for (const [i, [u, v]] of g.uv.entries()) {
    const expected = s.sample(u, v, t);
    const actual = stage.xyz[i];
    assert.ok(
      actual.length === 3 &&
        actual.every(
          (x, k) =>
            Number.isFinite(x) && Object.is(x, Math.fround(expected[k])),
        ),
      "position or first cast",
    );
    const e = length(sub(actual, expected));
    castMax = Math.max(castMax, e);
    if (s.fixedU.includes(u) || s.fixedV.includes(v)) {
      locked++;
      lockedMax = Math.max(lockedMax, e);
    }
    if (s.periodic && u === 0) {
      seamMax = Math.max(seamMax, length(sub(s.sample(1, v, t), expected)));
      seamCalls++;
    }
  }
  assert.ok(castMax <= s.castBudget, "first cast tolerance");
  if (s.periodic) assert.ok(seamMax <= 1e-15, "periodic source crack");
  let minArea2 = Infinity;
  for (let i = 0; i < g.indices.length; i += 3) {
    const a = stage.xyz[g.indices[i]],
      b = stage.xyz[g.indices[i + 1]],
      c = stage.xyz[g.indices[i + 2]];
    minArea2 = Math.min(minArea2, length(cross(sub(b, a), sub(c, a))));
  }
  assert.ok(minArea2 > 0, "first cast collapsed a triangle");
  return {
    t,
    id: stage.id,
    topology: stage.topology,
    vertices: g.uv.length,
    faces: g.indices.length / 3,
    locked,
    lockedMax,
    castMax,
    minArea2,
    seamMax: s.periodic ? seamMax : null,
    checkCalls: g.uv.length + seamCalls,
    positionSha256: sha(
      new Uint8Array(Float32Array.from(stage.xyz.flat()).buffer),
    ),
  };
}
