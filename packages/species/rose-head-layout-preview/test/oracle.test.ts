import assert from "node:assert/strict";
import test from "node:test";
import { evaluateFrozenHead, noise } from "./frozen-oracle";

test("unmodified frozen callbacks expose 42 head-local instances and signed full-bloom morphs", () => {
  assert.equal(noise.hashString("rose"), 272766982);
  const oracle = evaluateFrozenHead(1);
  try {
    assert.deepEqual(
      oracle.whorls.map((w) => w.layer.count),
      [7, 8, 7, 8, 7, 5],
    );
    assert.deepEqual(
      oracle.whorls.map((w) => w.seed),
      [272766982, 272767109, 272767236, 272767363, 272767490, 272767617],
    );
    const weights = oracle.whorls.flatMap((w) => Array.from(w.weights));
    assert.equal(weights.length, 42);
    assert.ok(weights.some((w) => w < 0));
    assert.ok(weights.some((w) => w > 0));
    for (const whorl of oracle.whorls)
      assert.ok(Array.from(whorl.matrices).every(Number.isFinite));
  } finally {
    oracle.dispose();
  }
});
