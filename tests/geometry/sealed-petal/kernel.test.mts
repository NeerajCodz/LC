import assert from "node:assert/strict";
import { test } from "node:test";
import { job, scroll } from "./controls.mjs";
import * as api from "../../../packages/geometry/src/sealed-petal/index.mjs";

test("one caller-seeded prepare, one sample per grid site, two skins with independent storage", () => {
  assert.equal(
    typeof api.samplePetal,
    "function",
    "need a renderer-independent petal producer",
  );
  let calls = 0,
    seeds = 0;
  const result = api.samplePetal(job, {
    ...scroll,
    prepare(seed) {
      seeds++;
      assert.equal(seed, job.seed);
      const f = scroll.prepare(seed);
      return (u, v) => {
        calls++;
        return f(u, v);
      };
    },
  });
  assert.equal(seeds, 1);
  assert.equal(calls, 14 * 29);
  assert.deepEqual(result, api.samplePetal(job, scroll));
  const changed = api.samplePetal({ ...job, seed: 72 }, scroll);
  assert.notDeepEqual(result.position, changed.position);
  assert.deepEqual(result.foldedPosition, changed.foldedPosition);
  assert.equal(result.metadata.profileId, "scroll.v1");
  assert.equal(result.metadata.organId, job.organId);
  assert.equal(result.metadata.sourceUnitScale, null);
  assert.equal(result.metadata.axes, "RH_Y_UP_Z_FRONT");
  assert.equal(result.metadata.morph, "absolute-folded");
  assert.equal(result.metadata.tangent, null);
  assert.deepEqual(
    result.metadata,
    JSON.parse(JSON.stringify(result.metadata)),
  );
  assert.equal(
    new Set(
      Object.values(result)
        .filter(ArrayBuffer.isView)
        .map((v) => v.buffer),
    ).size,
    7,
  );
  assert.notEqual(
    result.position.buffer,
    api.samplePetal(job, scroll).position.buffer,
  );
  api.assertPetal(structuredClone(result));
});
test("canonical surface, real walls, and single cyclic link per vertex", () => {
  const mesh = api.samplePetal(job, scroll);
  const { columns: C, rows: R, vertices: V, triangles: F } = mesh.metadata;
  assert.equal(V, 2 * (C + 1) * (R + 1));
  assert.equal(F, 4 * (C * R + C + R));
  const edges = new Set<number>();
  const links = Array.from({ length: V }, () => new Map<number, number>());
  const halfV = V / 2;
  let walls = 0;
  for (let i = 0; i < mesh.index.length; i += 3) {
    const corners = Array.from(mesh.index.subarray(i, i + 3));
    const a = corners[0]!,
      b = corners[1]!,
      c = corners[2]!;
    for (const [x, y, z] of [
      [a, b, c],
      [b, c, a],
      [c, a, b],
    ] as const) {
      assert.ok(x >= 0 && x < V);
      assert.notEqual(x, y);
      assert.ok(!edges.has(x * V + y));
      edges.add(x * V + y);
      links[x]!.set(y, z);
    }
    if (Math.min(a, b, c) < halfV && Math.max(a, b, c) >= halfV) {
      walls++;
      // Walls share the UVs of paired opposite points: not a tangent-ready chart.
      assert.equal(new Set(corners.map((k) => k % halfV)).size, 2);
    }
  }
  assert.equal(walls, 4 * (C + R));
  assert.equal(V - edges.size / 2 + F, 2);
  for (const key of edges)
    assert.ok(edges.has((key % V) * V + Math.floor(key / V)));
  for (const link of links) {
    const [start] = link.keys();
    assert.notEqual(start, undefined);
    let p = start!;
    let length = 0;
    do {
      p = link.get(p)!;
      assert.ok(Number.isInteger(p));
      assert.ok(++length <= link.size);
    } while (p !== start);
    assert.equal(length, link.size);
  }
});
test("quality and tooth minima control grid, checked U32 dispatch", () => {
  for (const [quality, cols, rows] of [
    ["overview", 6, 8],
    ["low", 20, 28],
    ["medium", 30, 44],
    ["high", 42, 64],
    ["ultra", 56, 88],
  ] as const) {
    const { metadata: m } = api.samplePetal(
      { ...job, quality },
      { ...scroll, width: 1 },
    );
    assert.deepEqual([m.columns, m.rows], [cols, rows]);
  }
  const teeth = api.samplePetal(
    { ...job, quality: "overview" },
    { ...scroll, marginTeeth: 7 },
  );
  assert.equal(teeth.metadata.rows, 21);
  const big = api.samplePetal(
    { ...job, quality: "ultra" },
    { ...scroll, marginTeeth: 96, width: 1 },
  );
  assert.equal(big.metadata.vertices, 65778);
  assert.ok(big.index instanceof Uint32Array);
  assert.equal(
    api.samplePetal(job, { ...scroll, width: 0.0001 }).metadata.columns,
    12,
  );
});
test("oblique midsurfaces use their own pre-normal, and F64 parameters drive shoulder falloff", () => {
  const flat = api.samplePetal(job, {
    ...scroll,
    prepare: () => (u, v) => ({
      open: [u, v, 0],
      folded: [u, 0, -v],
      color: [0.9, 0.2, 0],
    }),
  });
  const { columns, rows, vertices, thickness } = flat.metadata;
  let differs = 0;
  for (let i = 0; i < vertices; i++) {
    const j = i % (vertices / 2);
    const s = (j % (columns + 1)) / columns,
      t = Math.floor(j / (columns + 1)) / rows;
    const half = (u: number, v: number) =>
      Math.fround(
        (i < vertices / 2 ? 0.5 : -0.5) *
          thickness *
          (0.65 + 0.35 * Math.sin(Math.PI * v)) *
          (1 - 0.56 * (2 * u - 1) ** 4),
      );
    const d = half(s, t);
    if (d !== half(flat.uv[2 * i]!, flat.uv[2 * i + 1]!)) differs++;
    assert.equal(flat.position[3 * i + 2], d);
    assert.equal(flat.foldedPosition[3 * i + 1], d);
  }
  assert.ok(differs > 0, "profile must distinguish pre-rounded UVs");
  assert.ok(Math.abs(flat.normal[0]!) > 0, "perimeter alters the final normal");
  assert.notDeepEqual(flat.foldedNormal, flat.normal);
});
test("position and direction are evaluated after sampling rather than by posing the profile again", () => {
  let called = 0;
  const panel = api.samplePetal(job, {
    ...scroll,
    prepare(seed) {
      const point = scroll.prepare(seed);
      return (u, t) => {
        called++;
        return point(u, t);
      };
    },
  });
  const before = structuredClone(panel);
  const pose = api.evaluatePetalPose(panel, 5 / 16);
  assert.equal(called, panel.metadata.vertices / 2);
  for (let k = 0; k < pose.position.length; k++) {
    assert.ok(
      Math.abs(
        pose.position[k]! -
          (panel.position[k]! * 11 + panel.foldedPosition[k]! * 5) / 16,
      ) < 1e-12,
    );
  }
  pose.position[0] = 0;
  pose.normal[0] = 0;
  assert.deepEqual(panel, before);
});
