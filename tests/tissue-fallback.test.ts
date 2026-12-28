import assert from "node:assert/strict";
import test from "node:test";
import { createTissueFallback } from "../lib/gpu/tissue-fallback";
import {
  getTissueSnapshot,
  prepareTissueAtlas,
  subscribeTissueSnapshot,
  type TissueSnapshot,
} from "../lib/gpu/tissue-atlas";

test("fallback pixels are deterministic, opaque, and retain all three tissue scales", () => {
  const pixels = createTissueFallback(32);
  assert.deepEqual(pixels, createTissueFallback(32));
  assert.equal(pixels.length, 32 * 32 * 4);
  for (let i = 3; i < pixels.length; i += 4) assert.equal(pixels[i], 255);
  for (let channel = 0; channel < 3; channel++) {
    const values = new Set(pixels.filter((_, i) => i % 4 === channel));
    assert.ok(
      values.size > 100,
      `channel ${channel} lost its tissue variation`,
    );
  }
});

test("fallback allocation rejects invalid or unbounded sizes", () => {
  for (const size of [0, -1, 1.5, Infinity, 2048])
    assert.throws(() => createTissueFallback(size), RangeError);
});

test("WebGL publishes one complete shared field before adapter discovery", async () => {
  assert.equal(getTissueSnapshot(), undefined);
  const updates: TissueSnapshot[] = [];
  const unsubscribe = subscribeTissueSnapshot((next) => {
    assert.equal(getTissueSnapshot(), next);
    updates.push(next);
  });
  try {
    const first = prepareTissueAtlas();
    const original = getTissueSnapshot();
    assert.ok(original);
    assert.equal(updates[0], original);
    assert.equal(original.width, 512);
    assert.equal(original.height, 512);
    assert.deepEqual(original.data, createTissueFallback(512));
    assert.equal(prepareTissueAtlas(), first);
    assert.equal(await first, "webgl");
    assert.equal(getTissueSnapshot(), original);
    assert.equal(updates.length, 1);
  } finally {
    unsubscribe();
  }
});
