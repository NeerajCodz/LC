import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { BufferGeometry, Matrix4 } from "three";
import { runFrozenStem, three } from "./frozen-oracle.js";

const oracles = (["overview", "low", "medium", "high", "ultra"] as const).map(
  (quality) => runFrozenStem(quality),
);
after(() => oracles.forEach((oracle) => oracle.dispose()));

function close(
  actual: ArrayLike<number>,
  expected: ArrayLike<number>,
  epsilon: number,
  label: string,
) {
  assert.equal(actual.length, expected.length, `${label} length`);
  for (let i = 0; i < expected.length; i++) {
    assert.ok(
      Number.isFinite(actual[i]) &&
        Math.abs(actual[i] - expected[i]) <= epsilon,
      `${label}[${i}]: ${actual[i]} vs ${expected[i]} (tolerance ${epsilon})`,
    );
  }
}

function attribute(geometry: BufferGeometry, name: string) {
  return geometry.getAttribute(name).array;
}

function matrix(expected: Matrix4, actual: Float64Array, label: string) {
  close(actual, expected.elements, 3e-15, label);
}

function landmarks(
  expected: Matrix4,
  actual: Float64Array,
  points: readonly (readonly [number, number, number])[],
  label: string,
) {
  const actualMatrix = new three.Matrix4().fromArray(actual);
  for (const p of points) {
    close(
      new three.Vector3(...p).applyMatrix4(actualMatrix).toArray(),
      new three.Vector3(...p).applyMatrix4(expected).toArray(),
      3e-15,
      `${label} @ ${p.join(",")}`,
    );
  }
}

test("the real Stem frame changes all three mounted sprigs", () => {
  for (const oracle of oracles) {
    assert.equal(oracle.afterFrame.length, 3);
    for (let i = 0; i < 3; i++) {
      const before = oracle.beforeFrame[i];
      const after = oracle.afterFrame[i];
      assert.equal(
        before.nodeToStem.elements[12],
        0,
        "JSX node is on the stem axis",
      );
      assert.ok(
        after.nodeToStem.elements[12] > 0.05,
        "evaluated node follows the bowed stem",
      );
      assert.equal(before.sprigToNode.elements[5], 1, "JSX sprig has no pitch");
      assert.ok(after.sprigToNode.elements[5] < 0.6, "evaluated sprig tilts out");
      assert.equal(after.leaflets.length, 5);
    }
  }
});

test("the indexed mature Rose stem preserves all vertices, normals, UVs and uncapped triangles", async () => {
  const { createLegacyRoseStemPreview } = await import("../index.js");
  const { stem, units } = createLegacyRoseStemPreview();
  assert.equal(units, "legacy-unmeasured");
  assert.equal(stem.positions.length / 3, 319);
  assert.equal(stem.indices.length / 3, 560);
  assert.ok(
    stem.positions instanceof Float32Array &&
      stem.normals instanceof Float32Array,
  );
  assert.ok(
    stem.uvs instanceof Float32Array && stem.indices instanceof Uint16Array,
  );
  // Stem geometry and frame are independent of the LeafSprig quality prop.
  const oracle = oracles[3];
  close(
    stem.positions,
    attribute(oracle.stem, "position"),
    0,
    "stem positions",
  );
  close(
    stem.normals,
    attribute(oracle.stem, "normal"),
    2e-7,
    "evaluated stem normals",
  );
  close(stem.uvs, attribute(oracle.stem, "uv"), 0, "stem UVs");
  assert.deepEqual(stem.indices, oracle.stem.getIndex()!.array);
});

test("the single shared Rose rachis preserves profiles, both caps and linear vertex colors", async () => {
  const { createLegacyRoseStemPreview } = await import("../index.js");
  const { rachis } = createLegacyRoseStemPreview();
  assert.equal(rachis.positions.length / 3, 212);
  assert.equal(rachis.indices.length / 3, 420);
  for (const oracle of oracles) {
    for (const sprig of oracle.afterFrame) {
      const expected = sprig.rachis;
      close(
        rachis.positions,
        attribute(expected, "position"),
        2e-8,
        "rachis positions",
      );
      close(
        rachis.normals,
        attribute(expected, "normal"),
        3e-7,
        "rachis normals",
      );
      close(
        rachis.colors,
        attribute(expected, "color"),
        2e-8,
        "linear rachis colors",
      );
      assert.deepEqual(rachis.indices, expected.getIndex()!.array);
    }
  }
});

test("all 3 evaluated sprigs and 15 leaflet mounts preserve real hierarchy and stem-space landmarks", async () => {
  const { createLegacyRoseStemPreview } = await import("../index.js");
  const { sprigs } = createLegacyRoseStemPreview();
  assert.equal(sprigs.length, 3);
  for (const oracle of oracles) {
    for (const [i, sprig] of sprigs.entries()) {
      const expected = oracle.afterFrame[i];
      assert.equal(sprig.leaflets.length, 5, `sprig ${i} mounts`);
      matrix(expected.nodeToStem, sprig.nodeToStem, `node ${i}`);
      matrix(expected.sprigToNode, sprig.sprigToNode, `sprig local ${i}`);
      matrix(expected.rachisToStem, sprig.toStem, `rachis ${i}`);
      landmarks(
        expected.rachisToStem,
        sprig.toStem,
        [
          [0, 0, 0],
          [0, 0.56, 0.02],
          [0.004, 0.18, 0.01],
        ],
        `rachis ${i}`,
      );
      for (const [j, leaf] of sprig.leaflets.entries()) {
        matrix(
          expected.leaflets[j].localToSprig,
          leaf.localToSprig,
          `leaf local ${i}/${j}`,
        );
        matrix(expected.leaflets[j].toStem, leaf.toStem, `leaf ${i}/${j}`);
        landmarks(
          expected.leaflets[j].toStem,
          leaf.toStem,
          [
            [0, 0, 0],
            [0, 0.43, 0],
            [0.13, 0.22, 0.03],
          ],
          `leaf ${i}/${j}`,
        );
      }
    }
  }
});

test("the preview returns caller-owned buffers without sharing across builds", async () => {
  const { createLegacyRoseStemPreview } = await import("../index.js");
  const first = createLegacyRoseStemPreview();
  const second = createLegacyRoseStemPreview();
  first.stem.positions[0] = 444;
  first.rachis.colors[0] = 444;
  first.sprigs[0].toStem[0] = 444;
  first.sprigs[0].leaflets[0].localToSprig[0] = 444;
  assert.notEqual(second.stem.positions[0], 444);
  assert.notEqual(second.rachis.colors[0], 444);
  assert.notEqual(second.sprigs[0].toStem[0], 444);
  assert.notEqual(second.sprigs[0].leaflets[0].localToSprig[0], 444);
  assert.notEqual(first.sprigs[1].leaflets[0].localToSprig[0], 444);
});
