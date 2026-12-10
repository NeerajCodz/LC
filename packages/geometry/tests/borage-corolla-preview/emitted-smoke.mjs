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
  const { evaluateBorageCorollaPreview } = await import(entry);
  const output = evaluateBorageCorollaPreview("medium", 0.5);
  assert.equal(output.surfaces.length, 6);
  assert.equal(output.surfaces[0].position.length / 3, 1000);
  assert.equal(output.surfaces[1].position.length / 3, 1050);
  assert.equal(output.units, "legacy-authored-units-unresolved");
  for (const shell of output.surfaces) {
    assert.ok(shell.evaluatedPosition instanceof Float32Array);
    assert.ok(shell.evaluatedNormal.every(Number.isFinite));
  }
  console.log(
    "PASS: emitted preview executes with all external imports denied",
  );
} finally {
  hooks.deregister();
}
