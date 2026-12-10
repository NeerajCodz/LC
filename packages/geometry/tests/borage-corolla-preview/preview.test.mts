import assert from "node:assert/strict";
import { test } from "node:test";
import {
  oracle,
  type Quality,
  sourceOrdinals,
  analyticLobePoint,
} from "./oracle.mts";

const moduleUrl =
  process.env.BORAGE_PREVIEW_MODULE ??
  new URL("../../src/borage/legacy-corolla-preview/index.mts", import.meta.url)
    .href;
const runtime: typeof import("../../src/borage/legacy-corolla-preview/index.mts") =
  await import(moduleUrl);
test("provides an executable renderer-free corolla preview", () => {
  assert.equal(typeof runtime.evaluateBorageCorollaPreview, "function");
});
const qualities: Quality[] = ["overview", "low", "medium", "high", "ultra"];
for (const quality of qualities) {
  test(`${quality}: preserves all six frozen endpoint shells and indexed attributes`, () => {
    const actual = runtime.evaluateBorageCorollaPreview(quality, 1);
    const expected = oracle(quality, 1);
    assert.equal(actual.coordinateSpace, "first-mature-flower-local");
    assert.equal(actual.units, "legacy-authored-units-unresolved");
    assert.deepEqual(
      actual.surfaces.map(
        (s: { sourceSurfaceOrdinal: number }) => s.sourceSurfaceOrdinal,
      ),
      sourceOrdinals,
    );
    for (let i = 0; i < expected.length; i++) {
      for (const key of [
        "sourceSurfaceOrdinal",
        "name",
        "role",
        "periodic",
        "thickness",
        "bloomStart",
      ] as const)
        assert.equal(actual.surfaces[i][key], expected[i][key], `${i}/${key}`);
      for (const key of [
        "index",
        "uv",
        "color",
        "tissueSide",
        "position",
        "normal",
        "closedPosition",
        "closedNormal",
      ] as const)
        assert.deepEqual(
          actual.surfaces[i][key],
          expected[i][key],
          `${i}/${key}`,
        );
    }
  });
}

for (const quality of qualities) {
  for (const bloom of [0, 0.003, 0.016, 0.25, 0.5, 0.75, 1]) {
    test(`${quality}/${bloom}: matches actual frozen unposed ambient CPU morph`, () => {
      const actual = runtime.evaluateBorageCorollaPreview(quality, bloom);
      const expected = oracle(quality, bloom);
      for (let i = 0; i < expected.length; i++) {
        assert.deepEqual(
          actual.surfaces[i].evaluatedPosition,
          expected[i].evaluatedPosition,
          `${i}/morphed position`,
        );
        assert.deepEqual(
          actual.surfaces[i].evaluatedNormal,
          expected[i].evaluatedNormal,
          `${i}/morphed normal`,
        );
      }
    });
  }
}

test("rejects unsupported qualities instead of inherited object properties or coercion", () => {
  for (const quality of [
    "unknown",
    "HIGH",
    "__proto__",
    "constructor",
    "toString",
    "",
    null,
    undefined,
    0,
    {},
    [],
  ]) {
    assert.throws(
      () => runtime.evaluateBorageCorollaPreview(quality as Quality, 0.5),
      { name: "RangeError" },
    );
  }
});

test("rejects non-finite, out-of-domain and nonnumeric bloom inputs", () => {
  for (const bloom of [
    NaN,
    Infinity,
    -Infinity,
    -Number.MIN_VALUE,
    1 + Number.EPSILON,
    null,
    undefined,
    "0.5",
    {},
    [],
  ]) {
    assert.throws(
      () => runtime.evaluateBorageCorollaPreview("overview", bloom as number),
      { name: "RangeError" },
    );
  }
});

for (const quality of qualities) {
  test(`${quality}: closed surfaces have opposing directed edge pairs and finite unit normals`, () => {
    for (const surface of runtime.evaluateBorageCorollaPreview(quality, 0.5)
      .surfaces) {
      const edges = new Map<string, number[]>();
      const count = surface.position.length / 3;
      for (let i = 0; i < surface.index.length; i += 3) {
        const triangle = Array.from(surface.index.subarray(i, i + 3));
        assert.equal(new Set(triangle).size, 3);
        for (let j = 0; j < 3; j++) {
          const a = triangle[j],
            b = triangle[(j + 1) % 3];
          assert.ok(a >= 0 && a < count);
          const key = `${Math.min(a, b)}/${Math.max(a, b)}`;
          const orientations = edges.get(key) ?? [];
          orientations.push(a < b ? 1 : -1);
          edges.set(key, orientations);
        }
      }
      for (const orientations of edges.values()) {
        assert.equal(orientations.length, 2);
        assert.equal(orientations[0] + orientations[1], 0);
      }
      for (const array of [
        surface.position,
        surface.closedPosition,
        surface.evaluatedPosition,
      ])
        assert.ok(array.every(Number.isFinite));
      for (const array of [
        surface.normal,
        surface.closedNormal,
        surface.evaluatedNormal,
      ]) {
        assert.ok(array.every(Number.isFinite));
        for (let i = 0; i < array.length; i += 3)
          assert.ok(
            Math.abs(Math.hypot(array[i], array[i + 1], array[i + 2]) - 1) <
              1e-6,
          );
      }
      // Periodic tube wraps its last angular sample without a duplicate u=1 seam.
      const stride = surface.periodic ? surface.columns : surface.columns + 1;
      assert.equal(count, 2 * stride * (surface.rows + 1));
      assert.equal(
        surface.uv[(stride - 1) * 2],
        surface.periodic ? Math.fround((stride - 1) / surface.columns) : 1,
      );
    }
  });
}

test("retains global ordinals at each Float32 bloom threshold", () => {
  const starts = oracle("overview", 0).map((s) => s.bloomStart);
  for (const start of starts) {
    for (const bloom of [Math.max(0, start - 1e-5), start, start + 1e-5]) {
      const actual = runtime.evaluateBorageCorollaPreview("overview", bloom);
      const expected = oracle("overview", bloom);
      for (let i = 0; i < expected.length; i++) {
        assert.deepEqual(
          actual.surfaces[i].evaluatedPosition,
          expected[i].evaluatedPosition,
        );
        assert.deepEqual(
          actual.surfaces[i].evaluatedNormal,
          expected[i].evaluatedNormal,
        );
      }
    }
  }
});

test("does not replace the production endpoint morph with analytic stage resampling", () => {
  const surface = runtime.evaluateBorageCorollaPreview("medium", 0.5)
    .surfaces[1];
  const stride = 21,
    count = 21 * 25,
    vertex = 12 * stride + 10;
  const middle = [0, 1, 2].map(
    (axis) =>
      (surface.evaluatedPosition[vertex * 3 + axis] +
        surface.evaluatedPosition[(vertex + count) * 3 + axis]) /
      2,
  );
  const t = (0.5 - surface.bloomStart) / (1 - surface.bloomStart);
  const analytic = analyticLobePoint(t * t * (3 - 2 * t));
  assert.ok(Math.hypot(...middle.map((x, i) => x - analytic[i])) > 0.01);
});

test("returns deterministic caller-owned buffers with no cross-call or endpoint aliasing", () => {
  const a = runtime.evaluateBorageCorollaPreview("overview", 0.5);
  const b = runtime.evaluateBorageCorollaPreview("overview", 0.5);
  assert.deepEqual(a, b);
  const buffers = a.surfaces.flatMap((s) => [
    s.index,
    s.uv,
    s.color,
    s.tissueSide,
    s.position,
    s.normal,
    s.closedPosition,
    s.closedNormal,
    s.evaluatedPosition,
    s.evaluatedNormal,
  ]);
  assert.equal(new Set(buffers.map((x) => x.buffer)).size, buffers.length);
  a.surfaces[1].position.fill(NaN);
  a.surfaces[0].evaluatedNormal.fill(0);
  assert.deepEqual(runtime.evaluateBorageCorollaPreview("overview", 0.5), b);
  assert.deepEqual(
    runtime.evaluateBorageCorollaPreview("overview", -0).surfaces,
    runtime.evaluateBorageCorollaPreview("overview", 0).surfaces,
  );
});
