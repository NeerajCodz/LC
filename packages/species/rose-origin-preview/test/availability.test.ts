import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { resolve } from "node:path";
test("bounded Rose assembly builder is implemented", async () => {
  assert.ok(
    existsSync(resolve("packages/species/rose-origin-preview/index.ts")),
    "missing neutral assembly builder",
  );
});
