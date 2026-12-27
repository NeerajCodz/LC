import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateRose,
  evaluateRoseFixedBasalRims,
} from "../../packages/species/src/rose/index.mjs";
import {
  auditKeys,
  auditMeshPair,
  fractions,
} from "./rose-interpolation-audit.mjs";

function triangle() {
  return {
    id: "organ",
    role: "leaf",
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uv: new Float32Array([0, 0, 1, 0, 0, 1]),
    indices: new Uint32Array([0, 1, 2]),
  };
}

test("ordered face and interpolated corner normals expose reversals and degeneration", () => {
  const a = triangle(),
    b = triangle();
  assert.equal(auditMeshPair(a, b, 0.5).failingFaces, 0);
  b.normals[2] = -3;
  const reversed = auditMeshPair(a, b, 0.5);
  assert.equal(reversed.failingFaces, 1);
  assert.equal(reversed.nonpositiveCorners, 1);
  assert.deepEqual(reversed.examples[0].corners, [{ vertex: 0, u: 0, v: 0 }]);
  b.positions[7] = -1;
  const collapsed = auditMeshPair(a, b, 0.5);
  assert.equal(collapsed.degenerateFaces, 1);
  assert.equal(collapsed.nonpositiveCorners, 3);
});

test("paired skin distance reflects vector interpolation, not endpoint distance interpolation", () => {
  const a = triangle(),
    b = triangle();
  a.role = b.role = "petal";
  a.positions = new Float32Array([0, 0, 0, 1, 0, 0]);
  b.positions = new Float32Array([0, 0, 0, 0, 1, 0]);
  a.normals = b.normals = new Float32Array(6);
  a.uv = b.uv = new Float32Array([0, 0, 0, 0]);
  a.indices = b.indices = new Uint32Array();
  const thickness = auditMeshPair(a, b, 0.5).thickness;
  assert.equal(thickness.stations, 1);
  assert.equal(thickness.min, Math.SQRT1_2);
  assert.equal(thickness.worst.deviation, Math.SQRT1_2 - 1);
});

test("correspondence failures and missing identities are not silently blended", () => {
  const a = triangle(),
    b = triangle();
  b.uv[0] = 0.25;
  assert.equal(auditMeshPair(a, b, 0.5).correspondence.uv, false);
  b.indices[1] = 2;
  assert.equal(auditMeshPair(a, b, 0.5).correspondence.topology, false);
  b.id = "other";
  const [segment] = auditKeys(
    [
      { bloom: 0, meshes: [a] },
      { bloom: 1, meshes: [b] },
    ],
    [0.5],
  );
  assert.deepEqual(segment.missingLeft, ["other"]);
  assert.deepEqual(segment.missingRight, ["organ"]);
});

test("both source variants retain exact-key correspondence without enabling intermediate evaluation", () => {
  assert.ok(fractions.includes(5 / 16));
  for (const evaluate of [evaluateRose, evaluateRoseFixedBasalRims]) {
    assert.throws(() => evaluate({ bloom: 5 / 32 }), RangeError);
    const keys = [0, 0.5, 1].map((bloom) => evaluate({ bloom }));
    for (const segment of auditKeys(keys, [5 / 16])) {
      assert.deepEqual(segment.missingLeft, []);
      assert.deepEqual(segment.missingRight, []);
      assert.deepEqual(segment.duplicateIds, [0, 0]);
      assert.deepEqual(segment.samples[0].correspondenceFailures, []);
      assert.ok(segment.samples[0].faces > 0);
    }
  }
});
