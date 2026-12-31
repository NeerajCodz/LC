import assert from "node:assert/strict";
import test from "node:test";
import { evaluateFrozenCalyx } from "./frozen-oracle";

test("oracle executes pinned V1 and obtains a real collar and shared sepal geometry", () => {
  const result = evaluateFrozenCalyx("overview", false, 1);
  assert.equal(result.collar.geometry.getAttribute("position").count, 602);
  assert.equal(result.collar.geometry.getIndex()?.count, 3600);
  assert.equal(result.prototype.seed, 32);
  assert.equal(result.prototype.quality, "overview");
  assert.equal(result.sepals.length, 5);
  assert.ok(
    result.sepals.every((mesh) => mesh.geometry === result.prototype.geometry),
  );
  assert.ok(
    result.sepals.every((mesh) => mesh.morphTargetInfluences?.[0] === 0),
  );
});
