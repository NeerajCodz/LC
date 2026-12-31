import assert from "node:assert/strict";
import test from "node:test";
import { createLegacyRoseShellPreview } from "../../src/rose/legacy-shell-preview/index";
import { legacyShell, roseLayers } from "./oracle";

test("generates the genuine outer Rose shell, not an empty or synthetic stand-in", () => {
  const expected = legacyShell(roseLayers[0].profile, 1607, "overview");
  try {
    const actual = createLegacyRoseShellPreview(0, 1607, "overview");
    assert.ok(actual, "missing renderer-neutral shell output");
    assert.deepEqual(actual.positions, expected.getAttribute("position").array);
  } finally {
    expected.dispose();
  }
});

const qualities = ["overview", "low", "medium", "high", "ultra"] as const;
const seeds = [0, 1607, 0x80000000, 0xffffffff];
// Changing sample order, float32 rounding, triangle winding, seed draws, thickness,
// UV/color fields or folded correspondence must fail this direct legacy comparison.
for (let layer = 0; layer < 6; layer++) {
  for (const quality of qualities) {
    for (const seed of seeds) {
      test(`layer ${layer}, ${quality}, seed ${seed}: all ordered buffers match frozen oracle`, () => {
        const expected = legacyShell(roseLayers[layer].profile, seed, quality);
        try {
          const actual = createLegacyRoseShellPreview(layer, seed, quality);
          assert.ok(actual);
          for (const [name, reference] of [
            ["positions", expected.getAttribute("position").array],
            ["normals", expected.getAttribute("normal").array],
            ["uvs", expected.getAttribute("uv").array],
            ["colors", expected.getAttribute("color").array],
            ["indices", expected.getIndex()!.array],
            ["closedPositions", expected.morphAttributes.position![0].array],
            ["closedNormals", expected.morphAttributes.normal![0].array],
          ] as const) {
            assert.deepEqual(actual[name], reference, name);
            assert.ok(
              Array.from(actual[name]).every(Number.isFinite),
              `${name}: finite`,
            );
          }
          assert.equal(actual.coordinateSpace, "legacy-unmeasured");
          assert.equal(actual.sourceLayerIndex, layer);
          assert.equal(
            actual.positions.length,
            2 * (actual.columns + 1) * (actual.rows + 1) * 3,
          );
          assert.ok(
            actual.indices.every(
              (index) => index < actual.positions.length / 3,
            ),
          );
        } finally {
          expected.dispose();
        }
      });
    }
  }
}

test("six shell profiles do not claim 42 placement instances or a whole Rose", () => {
  assert.equal(roseLayers.length, 6);
  assert.equal(
    roseLayers.reduce((sum, layer) => sum + layer.count, 0),
    42,
  );
  assert.throws(() => createLegacyRoseShellPreview(6, 0, "high"), RangeError);
});

test("deterministic fresh buffers preserve seed variation without changing topology or closed pose", () => {
  const first = createLegacyRoseShellPreview(2, 1607, "low");
  const again = createLegacyRoseShellPreview(2, 1607, "low");
  const changed = createLegacyRoseShellPreview(2, 1608, "low");
  assert.deepEqual(first, again);
  assert.notDeepEqual(first.positions, changed.positions);
  assert.deepEqual(first.indices, changed.indices);
  assert.deepEqual(first.closedPositions, changed.closedPositions);
  first.positions.fill(0);
  first.closedNormals.fill(0);
  assert.notDeepEqual(first.positions, again.positions);
  assert.notDeepEqual(first.closedNormals, again.closedNormals);
  assert.deepEqual(createLegacyRoseShellPreview(2, 1607, "low"), again);
});

test("rejects unsupported source layers, qualities and seeds before generating buffers", () => {
  for (const layer of [-1, 6, 0.5, NaN, Infinity, "0", null, undefined]) {
    assert.throws(
      () => createLegacyRoseShellPreview(layer as number, 0, "high"),
      RangeError,
    );
  }
  for (const seed of [-1, 2 ** 32, 0.5, NaN, Infinity, "0", null, undefined]) {
    assert.throws(
      () => createLegacyRoseShellPreview(0, seed as number, "high"),
      RangeError,
    );
  }
  for (const quality of [
    "constructor",
    "__proto__",
    "medium ",
    "",
    null,
    1,
    {},
    [],
  ]) {
    assert.throws(
      () => createLegacyRoseShellPreview(0, 0, quality as "high"),
      RangeError,
    );
  }
});

test("negative zero seed matches zero; negative zero layer retains its sign", () => {
  const zero = createLegacyRoseShellPreview(0, 0, "overview");
  assert.deepEqual(createLegacyRoseShellPreview(0, -0, "overview"), zero);
  assert.deepEqual(createLegacyRoseShellPreview(-0, 0, "overview"), {
    ...zero,
    sourceLayerIndex: -0,
  });
});

test("default quality is legacy high", () => {
  assert.deepEqual(
    createLegacyRoseShellPreview(0, 0),
    createLegacyRoseShellPreview(0, 0, "high"),
  );
});
