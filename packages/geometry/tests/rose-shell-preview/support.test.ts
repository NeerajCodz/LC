import assert from "node:assert/strict";
import test from "node:test";
import * as preview from "../../src/rose/legacy-shell-preview/index";
import { legacySupportShell } from "./support-oracle";

const kinds = ["sepal", "leaf-blade"] as const;
const qualities = ["overview", "low", "medium", "high", "ultra"] as const;
const buffers = [
  "positions",
  "normals",
  "uvs",
  "colors",
  "indices",
  "closedPositions",
  "closedNormals",
] as const;

test("bounded support-shell API exists without changing the six-layer selector", () => {
  assert.equal(typeof preview.createLegacyRoseSupportShellPreview, "function");
  assert.throws(() => preview.createLegacyRoseShellPreview(6, 0), RangeError);
});

// Catches wrong authored profiles/seeds, resized whorl substitutions, roundness,
// inherited defaults, tooth-driven rows, and any open/closed numerical differences.
for (const kind of kinds) {
  for (const quality of qualities) {
    test(`${kind}/${quality}: seven buffers byte-match original frozen caller`, () => {
      const expected = legacySupportShell[kind](quality);
      try {
        const actual = preview.createLegacyRoseSupportShellPreview(
          kind,
          quality,
        );
        for (const [name, reference] of [
          ["positions", expected.getAttribute("position").array],
          ["normals", expected.getAttribute("normal").array],
          ["uvs", expected.getAttribute("uv").array],
          ["colors", expected.getAttribute("color").array],
          ["indices", expected.getIndex()!.array],
          ["closedPositions", expected.morphAttributes.position![0].array],
          ["closedNormals", expected.morphAttributes.normal![0].array],
        ] as const) {
          assert.deepEqual(
            Buffer.from(actual[name].buffer),
            Buffer.from(reference.buffer),
            name,
          );
          assert.ok(
            Array.from(actual[name]).every(Number.isFinite),
            `${name}: finite`,
          );
        }
        assert.equal(actual.coordinateSpace, "legacy-unmeasured");
        assert.equal(
          actual.sourceRevision,
          "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
        );
        assert.equal(actual.supportKind, kind);
        assert.equal(actual.sourceSeed, kind === "sepal" ? 32 : 73);
        assert.ok(!Object.hasOwn(actual, "sourceLayerIndex"));
        if (kind === "leaf-blade")
          assert.equal(actual.rows, quality === "overview" ? 45 : 90);
        assert.equal(
          actual.positions.length,
          2 * (actual.columns + 1) * (actual.rows + 1) * 3,
        );
        assert.ok(
          actual.indices.every((index) => index < actual.positions.length / 3),
        );
      } finally {
        expected.dispose();
      }
    });
  }
}

test("support selector rejects arbitrary profiles, seeds and unsupported quality values", () => {
  for (const kind of [
    "rose",
    "leaf",
    "constructor",
    "__proto__",
    "",
    0,
    32,
    null,
    undefined,
    {},
    [],
  ]) {
    assert.throws(
      () => preview.createLegacyRoseSupportShellPreview(kind as "sepal"),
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
    73,
    {},
    [],
  ]) {
    assert.throws(
      () =>
        preview.createLegacyRoseSupportShellPreview("sepal", quality as "high"),
      RangeError,
    );
  }
});

test("support quality defaults to high and every buffer is fresh caller-owned storage", () => {
  for (const kind of kinds) {
    const actual = preview.createLegacyRoseSupportShellPreview(kind);
    const again = preview.createLegacyRoseSupportShellPreview(kind, "high");
    assert.deepEqual(actual, again);
    for (const name of buffers) {
      assert.notEqual(actual[name].buffer, again[name].buffer, name);
      actual[name].fill(0);
      assert.notDeepEqual(actual[name], again[name], name);
    }
    assert.deepEqual(preview.createLegacyRoseSupportShellPreview(kind), again);
  }
});
