import assert from "node:assert/strict";
import test from "node:test";
import { Matrix3, Matrix4, Vector3 } from "three";
import {
  createLegacyRoseCalyxPreview,
  type LegacyRoseCalyxPreview,
} from "../index";
import { evaluateFrozenCalyx } from "./frozen-oracle";

const qualities = ["overview", "low", "medium", "high", "ultra"] as const;

function near(
  label: string,
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  tolerance: number,
) {
  assert.equal(a.length, b.length, label);
  let max = 0;
  let worst = 0;
  for (let i = 0; i < a.length; i++) {
    const delta = Math.abs(a[i] - b[i]);
    assert.ok(Number.isFinite(delta), `${label} must be finite at ${i}`);
    if (delta > max) {
      max = delta;
      worst = i;
    }
  }
  assert.ok(
    max <= tolerance,
    `${label} delta ${max} > ${tolerance} at ${worst}`,
  );
}

test("neutral collar matches frozen capped topology, normals, position, and vertex color", () => {
  const { collar } = createLegacyRoseCalyxPreview();
  const oracle = evaluateFrozenCalyx("high", true, 1);
  const expected = oracle.collar.geometry;
  assert.deepEqual(Object.keys(expected.attributes).sort(), [
    "color",
    "normal",
    "position",
  ]);
  assert.deepEqual(Object.keys(expected.morphAttributes), []);
  assert.equal(collar.position.length / 3, 602);
  assert.equal(collar.indices.length / 3, 1200);
  assert.ok(collar.position instanceof Float32Array);
  assert.ok(collar.normal instanceof Float32Array);
  assert.ok(collar.linearRgb instanceof Float32Array);
  assert.ok(collar.indices instanceof Uint16Array);
  assert.deepEqual(collar.indices, expected.getIndex()?.array);
  near(
    "collar positions",
    collar.position,
    expected.getAttribute("position").array,
    1e-8,
  );
  near(
    "collar normals",
    collar.normal,
    expected.getAttribute("normal").array,
    2e-7,
  );
  near(
    "collar linear RGB",
    collar.linearRgb,
    expected.getAttribute("color").array,
    1e-8,
  );
  near(
    "collar head-local identity",
    collar.headFromLocal,
    oracle.headFromMesh(oracle.collar).elements,
    0,
  );
});

for (const quality of qualities) {
  test(`frozen Rose calyx retains five ${quality} placements at zero fold with or without Stem`, () => {
    const preview = createLegacyRoseCalyxPreview(quality);
    assert.equal(preview.units, "legacy-unmeasured");
    assert.equal(preview.coordinateSpace, "head-local");
    assert.equal(
      preview.sourceRevision,
      "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
    );
    assert.equal(preview.sepalPrototype.geometryStatus, "not-generated");
    assert.equal(
      preview.sepalPrototype.componentSource,
      "components/flowers/Calyx.tsx",
    );
    assert.equal(
      preview.sepalPrototype.generatorSource,
      "lib/three/geometry.ts#createPetalGeometry",
    );
    assert.equal(preview.sepalPrototype.animation, "none");
    assert.equal("geometry" in preview.sepalPrototype, false);
    assert.equal(preview.sepals.length, 5);
    assert.deepEqual(preview.collar, createLegacyRoseCalyxPreview().collar);
    for (const [stem, bloom] of [
      [true, 0],
      [true, 1],
      [false, 0],
      [false, 1],
    ] as const) {
      const oracle = evaluateFrozenCalyx(quality, stem, bloom);
      const prototype = oracle.prototype;
      assert.equal(preview.sepalPrototype.seed, prototype.seed);
      assert.equal(preview.sepalPrototype.quality, prototype.quality);
      assert.deepEqual(preview.sepalPrototype.profile, prototype.profile);
      assert.deepEqual(Object.keys(prototype.geometry.attributes).sort(), [
        "color",
        "normal",
        "position",
        "uv",
      ]);
      assert.ok(prototype.geometry.getIndex());
      assert.deepEqual(Object.keys(prototype.geometry.morphAttributes).sort(), [
        "normal",
        "position",
      ]);
      assert.equal(prototype.geometry.morphTargetsRelative, false);
      assert.equal(oracle.sepals.length, 5);
      verifyPlacements(preview, oracle);
    }
  });
}

function verifyPlacements(
  preview: LegacyRoseCalyxPreview,
  oracle: ReturnType<typeof evaluateFrozenCalyx>,
) {
  assert.equal(
    preview.sepals.length,
    oracle.sepals.length,
    "calyx sepal count",
  );
  for (const [i, mesh] of oracle.sepals.entries()) {
    const placement = preview.sepals[i];
    assert.equal(placement.sourceSepalIndex, i);
    assert.equal(mesh.geometry, oracle.prototype.geometry);
    assert.deepEqual(mesh.morphTargetInfluences, [
      preview.sepalPrototype.foldedWeight,
    ]);
    const extracted = new Matrix4().fromArray(placement.headFromLocal);
    const actual = oracle.headFromMesh(mesh);
    near(
      `sepal ${i} head-local placement`,
      extracted.elements,
      actual.elements,
      1e-14,
    );
    compareTransformedSepal(mesh, extracted, actual);
  }
}

function compareTransformedSepal(
  mesh: ReturnType<typeof evaluateFrozenCalyx>["sepals"][number],
  extracted: Matrix4,
  actual: Matrix4,
) {
  const position = mesh.geometry.getAttribute("position");
  const normal = mesh.geometry.getAttribute("normal");
  const nA = new Matrix3().getNormalMatrix(extracted);
  const nB = new Matrix3().getNormalMatrix(actual);
  const a = new Vector3();
  const b = new Vector3();
  let vertexError = 0;
  let normalError = 0;
  for (let vertex = 0; vertex < position.count; vertex++) {
    a.fromBufferAttribute(position, vertex).applyMatrix4(extracted);
    mesh.getVertexPosition(vertex, b).applyMatrix4(actual);
    vertexError = Math.max(vertexError, a.distanceTo(b));
    a.fromBufferAttribute(normal, vertex).applyNormalMatrix(nA);
    b.fromBufferAttribute(normal, vertex).applyNormalMatrix(nB);
    normalError = Math.max(normalError, a.distanceTo(b));
  }
  assert.ok(vertexError <= 1e-14, `posed sepal vertex delta: ${vertexError}`);
  assert.ok(normalError <= 1e-14, `posed sepal normal delta: ${normalError}`);
}

test("source comparisons reject X/Y order reversal, forced fold, and stem-gated omission", () => {
  const oracle = evaluateFrozenCalyx("high", false, 1);
  const preview = createLegacyRoseCalyxPreview();
  const mesh = oracle.sepals[1];
  const expected = oracle.headFromMesh(mesh);
  const wrongOrder = new Matrix4()
    .makeTranslation(0, -0.045, 0)
    .multiply(new Matrix4().makeRotationX(1.8))
    .multiply(new Matrix4().makeRotationY((Math.PI * 2) / 5));
  const realized = new Matrix4().fromArray(preview.sepals[1].headFromLocal);
  compareTransformedSepal(mesh, realized, expected);
  assert.throws(
    () => compareTransformedSepal(mesh, wrongOrder, expected),
    /posed sepal vertex delta/,
  );
  mesh.morphTargetInfluences![0] = 1;
  assert.throws(
    () => compareTransformedSepal(mesh, realized, expected),
    /posed sepal vertex delta/,
  );
  // A candidate tied to the absent stem would omit the whole sepal set.
  assert.throws(
    () => verifyPlacements({ ...preview, sepals: [] }, oracle),
    /calyx sepal count/,
  );
});

test("quality errors fail explicitly and mutable arrays are fresh on every call", () => {
  assert.throws(
    () => createLegacyRoseCalyxPreview("maximum" as "high"),
    RangeError,
  );
  const a = createLegacyRoseCalyxPreview();
  const b = createLegacyRoseCalyxPreview("high");
  assert.deepEqual(a, b);
  a.collar.position[0] = 12;
  a.collar.normal[0] = 12;
  a.collar.linearRgb[0] = 12;
  a.collar.indices[0] = 12;
  a.collar.headFromLocal[0] = 12;
  a.sepals[0].headFromLocal[0] = 12;
  assert.deepEqual(b, createLegacyRoseCalyxPreview());
});
