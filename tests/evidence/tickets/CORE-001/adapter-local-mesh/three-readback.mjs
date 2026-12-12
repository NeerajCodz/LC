import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { BufferAttribute, BufferGeometry, REVISION } from "three";

function readCanonical(file, expectedSha256) {
  const bytes = readFileSync(file);
  const sourceSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(sourceSha256, expectedSha256, "fixture digest mismatch");

  const sample = JSON.parse(bytes);
  assert.equal(sample.schema, "lc-core-canonical-local-mesh-v1");
  assert.deepEqual(sample.frame, {
    handedness: "right",
    up: "+Y",
    forward: "+Z",
    lengthUnit: "m",
  });
  assert.equal(sample.calibration, "synthetic-not-measured");
  assert.equal(sample.assetStatus, "synthetic-no-asset");
  assert.deepEqual(sample.pose, {
    id: "authored-synthetic-rest",
    timeSeconds: 0,
    translation: [0, 0, 0],
    rotationXYZW: [0, 0, 0, 1],
  });

  assert.ok(Array.isArray(sample.positions) && sample.positions.length >= 3);
  for (const point of sample.positions) {
    assert.ok(
      Array.isArray(point) && point.length === 3,
      "expected a position triple",
    );
    for (const n of point) {
      assert.ok(
        Number.isFinite(n) && Math.fround(n) === n,
        "expected an exact finite Float32 coordinate",
      );
    }
  }
  assert.ok(Array.isArray(sample.triangles) && sample.triangles.length > 0);
  for (const triangle of sample.triangles) {
    assert.ok(
      Array.isArray(triangle) &&
        triangle.length === 3 &&
        new Set(triangle).size === 3,
      "expected an ordered non-repeated triangle",
    );
    for (const n of triangle) {
      assert.ok(
        Number.isInteger(n) &&
          n >= 0 &&
          n < sample.positions.length &&
          n <= 0xffff_ffff,
        "triangle index out of range",
      );
    }
  }
  return { sourceSha256, sample };
}

export function readLocalMeshWithThree(file, expectedSha256) {
  const { sourceSha256, sample } = readCanonical(file, expectedSha256);
  const mesh = new BufferGeometry();
  try {
    mesh.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(sample.positions.flat()), 3),
    );
    mesh.setIndex(
      new BufferAttribute(new Uint32Array(sample.triangles.flat()), 1),
    );

    const a = mesh.getAttribute("position");
    const i = mesh.getIndex();
    return {
      revision: REVISION,
      sourceSha256,
      readback: {
        positions: Array.from({ length: a.count }, (_, n) => [
          a.getX(n),
          a.getY(n),
          a.getZ(n),
        ]),
        triangles: Array.from({ length: i.count / 3 }, (_, n) => [
          i.getX(3 * n),
          i.getX(3 * n + 1),
          i.getX(3 * n + 2),
        ]),
      },
    };
  } finally {
    mesh.dispose();
  }
}
