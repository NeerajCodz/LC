import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  publicBase,
  verifyPublicBase,
  verifyPublicInputs,
} from "./public-inputs.mts";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const require = createRequire(import.meta.url);
test("exact public #612 base, #604 ancestry and committed runtime are intact", () => {
  assert.equal(verifyPublicBase(root), root);
});
test("public input trees, all regular files and complete notice match exact Git bytes", () => {
  assert.equal(verifyPublicInputs(root).length, 3);
});
test("retained calyx notice includes the full locked Three r185 license", () => {
  const installed = resolve(dirname(require.resolve("three")), "..");
  assert.equal(
    JSON.parse(readFileSync(resolve(installed, "package.json"), "utf8"))
      .version,
    "0.185.0",
  );
  const license = readFileSync(resolve(installed, "LICENSE"), "utf8").trim();
  const notice = readFileSync(
    resolve(root, "packages/species/rose-calyx-preview/THIRD_PARTY_NOTICES.md"),
    "utf8",
  );
  assert.ok(
    notice.includes(license),
    "full installed Three.js r185 license must be retained verbatim",
  );
});
test("public package manifest and frozen lockfile remain unchanged", () => {
  for (const path of ["package.json", "pnpm-lock.yaml"])
    assert.deepEqual(
      readFileSync(resolve(root, path)),
      execFileSync(
        "git",
        ["--no-replace-objects", "show", `${publicBase}:${path}`],
        {
          cwd: root,
          env: {
            ...process.env,
            GIT_NO_LAZY_FETCH: "1",
            GIT_TERMINAL_PROMPT: "0",
          },
        },
      ),
    );
  const manifest = JSON.parse(
    readFileSync(resolve(root, "package.json"), "utf8"),
  );
  assert.equal(manifest.packageManager, "pnpm@10.28.2");
  assert.equal(manifest.dependencies.three, "0.185.0");
});
