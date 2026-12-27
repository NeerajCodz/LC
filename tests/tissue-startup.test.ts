import assert from "node:assert/strict";
import test from "node:test";
import { createPetalMaterial } from "../lib/three/materials";
import { prepareTissueAtlas, tissueUniforms } from "../lib/gpu/tissue-atlas";
import { getOptionalBakeState } from "../lib/gpu/bake-queue";
import { createTissueFallback } from "../lib/gpu/tissue-fallback";

test("the first floral material has complete shared tissue before any asynchronous bake", () => {
  const texture = tissueUniforms.uTissueAtlas.value;
  const a = createPetalMaterial("#ff6688", 0.7, 0.2);
  assert.equal(tissueUniforms.uTissueReady.value, true);
  assert.ok(texture.image.width >= 512);
  assert.deepEqual(
    texture.image.data,
    createTissueFallback(texture.image.width),
  );
  const field = texture.image.data;
  const b = createPetalMaterial("#ffeecc", 0.5, 0.1);
  assert.equal(tissueUniforms.uTissueAtlas.value, texture);
  assert.equal(texture.image.data, field);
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
    const original = tissueUniforms.uTissueAtlas.value.image.data;
    assert.equal(await prepare, "webgl");
    assert.equal(getOptionalBakeState("tissue"), "unsupported");
    assert.equal(prepareTissueAtlas(), prepare);
    assert.equal(tissueUniforms.uTissueAtlas.value.image.data, original);
    assert.equal(requests, 1);
  } finally {
    if (descriptor) Object.defineProperty(navigator, "gpu", descriptor);
    else Reflect.deleteProperty(navigator, "gpu");
  }
});
