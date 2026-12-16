import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const entry = process.env.BORAGE_PREVIEW_MODULE;
assert.ok(entry?.startsWith("file:"), "Provide an emitted file: module URL");
const directory = new URL(".", entry).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    assert.ok(
      specifier.startsWith("file:") || specifier.startsWith("./"),
      `Unexpected runtime dependency: ${specifier}`,
    );
    const resolved = nextResolve(specifier, context);
    assert.ok(
      resolved.url.startsWith(directory),
      `Runtime escaped emitted directory: ${resolved.url}`,
    );
    return resolved;
  },
});
try {
  assert.equal(typeof globalThis.document, "undefined");
  assert.equal(typeof globalThis.window, "undefined");
  const { evaluateBorageCorollaPreview, evaluateBorageCymePreview } =
    await import(entry);
  const output = evaluateBorageCorollaPreview("medium", 0.5);
  assert.equal(output.surfaces.length, 6);
  assert.equal(output.surfaces[0].position.length / 3, 1000);
  assert.equal(output.surfaces[1].position.length / 3, 1050);
  assert.equal(output.units, "legacy-authored-units-unresolved");
  for (const shell of output.surfaces) {
    assert.ok(shell.evaluatedPosition instanceof Float32Array);
    assert.ok(shell.evaluatedNormal.every(Number.isFinite));
  }
  const p = evaluateBorageCymePreview("medium", 0.5);
  assert.equal(p.clusters.length, 7);
  assert.equal(p.pedicels.length, 6);
  const owner = p.clusters[1];
  assert.equal(p.firstCorolla.clusterId, owner.id);
  assert.equal(p.pedicels[0].tipClusterId, owner.id);
  assert.deepEqual(p.pedicels[0].points[3], owner.position);
  assert.equal(p.firstCorolla.surfaces.length, 6);
  const [a, b, c] = owner.basis;
  for (const [i, shell] of p.firstCorolla.surfaces.entries()) {
    const local = output.surfaces[i];
    assert.equal(shell.sourceSurfaceOrdinal, local.sourceSurfaceOrdinal);
    const [x, y, z] = local.evaluatedPosition;
    for (let j = 0; j < 3; j++)
      assert.equal(
        shell.position[j],
        Math.fround(a[j] * x + b[j] * y + c[j] * z + owner.position[j]),
      );
    assert.ok(shell.normal.every(Number.isFinite));
  }
  console.log(
    "PASS: emitted preview executes with all external imports denied",
  );
} finally {
  hooks.deregister();
}
