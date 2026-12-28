import assert from "node:assert/strict";
import test from "node:test";
import { createPetalMaterial } from "../lib/three/materials";
import { getTissueSnapshot, prepareTissueAtlas } from "../lib/gpu/tissue-atlas";
import { getOptionalBakeState } from "../lib/gpu/bake-queue";
import { createTissueFallback } from "../lib/gpu/tissue-fallback";

test("the first floral material has complete shared tissue before any asynchronous bake", () => {
  const a = createPetalMaterial("#ff6688", 0.7, 0.2);
  const field = getTissueSnapshot();
  assert.ok(field);
  assert.ok(field.width >= 512);
  assert.equal(field.height, field.width);
  assert.deepEqual(field.data, createTissueFallback(field.width));
  const b = createPetalMaterial("#ffeecc", 0.5, 0.1);
  assert.equal(getTissueSnapshot(), field);
  assert.equal(getOptionalBakeState("tissue"), "idle");
  a.dispose();
  b.dispose();
});

test("a null adapter response retains the CPU tissue field and settles unsupported", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "gpu");
  let requests = 0;
  Object.defineProperty(navigator, "gpu", {
    configurable: true,
    value: {
      async requestAdapter() {
        requests++;
        return null;
      },
    },
  });
  try {
    const prepare = prepareTissueAtlas();
    const original = getTissueSnapshot();
    assert.ok(original);
    assert.equal(await prepare, "webgl");
    assert.equal(getOptionalBakeState("tissue"), "unsupported");
    assert.equal(prepareTissueAtlas(), prepare);
    assert.equal(getTissueSnapshot(), original);
    assert.equal(requests, 1);
  } finally {
    if (descriptor) Object.defineProperty(navigator, "gpu", descriptor);
    else Reflect.deleteProperty(navigator, "gpu");
  }
});
