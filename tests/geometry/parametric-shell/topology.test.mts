import assert from "node:assert/strict";
import { test } from "node:test";
import {
  sampleParametricShell,
  type ShellOptions,
} from "../../../packages/geometry/src/parametric-shell/index.mjs";
import { cuff, plane, strip } from "./controls.mjs";

for (const [id, control] of [
  ["petal-strip", strip],
  ["lobed-closed-cuff", cuff],
] as const) {
  test(id + ": two opposed skins close at the actual perimeter", () => {
    const { index, position, closedPosition, uv, metadata } =
      sampleParametricShell(id, control);
    const { columns: c, rows: r, periodic } = control;
    const layer = (c + (periodic ? 0 : 1)) * (r + 1);
    const walls = periodic ? 4 * c : 4 * (c + r);
    const faces = 4 * c * r + walls;
    assert.equal(position.length, 6 * layer);
    assert.equal(index.length, 3 * faces);
    assert.equal(metadata.vertices, 2 * layer);
    const mates = new Map<number, number>();
    const occupied = new Set<number>();
    let flatUV = 0,
      wraps = 0;
    for (let offset = 0; offset < index.length; offset += 3) {
      const [a, b, d] = index.subarray(offset, offset + 3);
      for (const [i, j] of [
        [a, b],
        [b, d],
        [d, a],
      ]) {
        assert.ok(i < 2 * layer && i !== j);
        occupied.add(i);
        assert.ok(!mates.has(i * 2 * layer + j), "repeated directed edge");
        mates.set(i * 2 * layer + j, j * 2 * layer + i);
      }
      const wall = Math.min(a, b, d) < layer && Math.max(a, b, d) >= layer;
      assert.equal(wall, offset >= 12 * c * r);
      const areaUV =
        (uv[b * 2] - uv[a * 2]) * (uv[d * 2 + 1] - uv[a * 2 + 1]) -
        (uv[b * 2 + 1] - uv[a * 2 + 1]) * (uv[d * 2] - uv[a * 2]);
      if (areaUV === 0) flatUV++;
      assert.equal(
        areaUV === 0,
        wall,
        "a zero UV wall is intentional, not a zero 3D face",
      );
      const seam =
        Math.max(uv[2 * a], uv[2 * b], uv[2 * d]) -
          Math.min(uv[2 * a], uv[2 * b], uv[2 * d]) >
        0.5;
      if (seam && !wall) wraps++;
      if (!wall) {
        const front = a < layer;
        assert.equal(areaUV > 0, seam ? !front : front);
        for (const xyz of [position, closedPosition]) {
          const edge = (j: number) =>
            [0, 1, 2].map((k) => xyz[3 * j + k] - xyz[3 * a + k]);
          const [x, y, z] = edge(b),
            [l, m, n] = edge(d);
          const outward = edge(front ? a + layer : a - layer);
          assert.ok(
            outward[0] * (y * n - z * m) +
              outward[1] * (z * l - x * n) +
              outward[2] * (x * m - y * l) <
              0,
          );
        }
      }
    }
    assert.equal(occupied.size, 2 * layer);
    for (const [i, j] of mates)
      assert.equal(mates.get(j), i, "unmatched boundary");
    assert.equal(occupied.size - mates.size / 2 + faces, periodic ? 0 : 2);
    assert.equal(flatUV, walls);
    assert.equal(wraps, periodic ? 4 * r : 0);
    assert.equal(metadata.meshId, id + "/shell");
    assert.equal(metadata.units, "legacy-unmeasured");
    assert.equal(metadata.legacyToSI, null);
    assert.equal(metadata.sourceUnitScale, null);
    assert.equal(metadata.axes, "right-handed +Y up +Z front");
    assert.deepEqual(JSON.parse(JSON.stringify(metadata)), metadata);
    assert.equal(metadata.indices, "u16");
  });
}

test("offset tapers across V and the second layer is opposite the first", () => {
  const shell = sampleParametricShell("flat", plane);
  const delta = [0, 1, 2, 3].map((i) => shell.position[i * 3 + 2]);
  assert.deepEqual(delta, [
    0.0625,
    0.0625,
    Math.fround(0.05),
    Math.fround(0.05),
  ]);
  for (let i = 0; i < 4; i++)
    assert.equal(shell.position[(4 + i) * 3 + 2], -delta[i]);
  assert.deepEqual(shell.closedPosition, shell.position);
  assert.notEqual(shell.closedPosition.buffer, shell.position.buffer);
});

test("finite differences cross the U seam only for periodic controls", () => {
  for (const control of [cuff, strip]) {
    const openValues = new Set<number>();
    let leastU = 1;
    const observed: ShellOptions = {
      ...control,
      sample(u, v, o) {
        assert.ok(v >= 0 && v <= 1);
        openValues.add(o);
        leastU = Math.min(u, leastU);
        return control.sample(u, v, o);
      },
    };
    sampleParametricShell("probe", observed);
    assert.deepEqual([...openValues], [1, 0]);
    assert.equal(leastU, control.periodic ? -1e-4 : 0);
  }
});

test("keep the reserved restart value out of U16 indices", () => {
  const low = sampleParametricShell("u16", {
    ...plane,
    columns: 150,
    rows: 216,
  }); // 32767 per skin
  assert.equal(low.position.length / 3, 65534);
  assert.ok(low.index instanceof Uint16Array);
  const high = sampleParametricShell("u32", {
    ...plane,
    columns: 255,
    rows: 127,
  });
  assert.equal(high.position.length / 3, 65536);
  assert.ok(high.index instanceof Uint32Array);
  assert.ok(high.index.includes(65535));
});
