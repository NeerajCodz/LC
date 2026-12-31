import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("the named authored-scene entry resolves to its own emitted module", async () => {
  const entry = "@lc/core/preview/authored-scene";
  const api = await import(entry);
  const path = fileURLToPath(import.meta.resolve(entry));
  const expected = fileURLToPath(
    new URL(
      "../../../packages/core/dist/authored-scene/index.js",
      import.meta.url,
    ),
  );
  assert.equal(realpathSync(path), realpathSync(expected));
  assert.equal(typeof api.readScene, "function");
  assert.equal(typeof api.migrateScene, "function");
  for (const privatePath of [
    "@lc/core",
    "@lc/core/preview/authored-scene/index.js",
    "@lc/core/src/authored-scene/index.ts",
    "@lc/core/dist/authored-scene/index.js",
  ]) {
    await assert.rejects(import(privatePath), {
      code: "ERR_PACKAGE_PATH_NOT_EXPORTED",
    });
  }
});
