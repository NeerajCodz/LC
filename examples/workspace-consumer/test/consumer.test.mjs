import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("the linked package resolves only its explicit preview export", async () => {
  const preview = await import("@lc/core/preview");
  const linked = fileURLToPath(import.meta.resolve("@lc/core/preview"));
  const expected = fileURLToPath(
    new URL("../../../packages/core/dist/index.js", import.meta.url),
  );
  assert.equal(realpathSync(linked), realpathSync(expected));
  assert.equal(typeof preview.parseOrganGraph, "function");
  for (const path of [
    "@lc/core",
    "@lc/core/src/index.ts",
    "@lc/core/dist/index.js",
    "@lc/core/ids",
  ]) {
    await assert.rejects(import(path), {
      code: "ERR_PACKAGE_PATH_NOT_EXPORTED",
    });
  }
});

for (const [kind, entry] of [
  ["source", "../src/index.ts"],
  ["emitted", "../dist/index.js"],
]) {
  test(`${kind} consumer runs the merged graph API through the package link`, async () => {
    const { probeCore } = await import(entry);
    assert.deepEqual(probeCore(), {
      order: ["axis/1", "petal/1"],
      key: '["fixture/1","petal/1"]',
      frozen: true,
    });
  });
}
