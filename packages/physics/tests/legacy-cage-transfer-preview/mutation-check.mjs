// Test-only fault injection against an already-emitted runtime. Never edits source.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
const source = readFileSync(process.argv[2], "utf8");
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const test = fileURLToPath(new URL("./transfer.test.mts", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "lc-cage-mutants-"));
const mutations = [
  ["bilinear weight", "weights[k + 1] = x * (1 - y);", "weights[k + 1] = 0;"],
  ["normal delta", "target[n] = nx - rx;", "target[n] = 0;"],
  ["signed skin offset", "const side = binding.sides[i];", "const side = 0;"],
];
try {
  for (const [name, before, after] of mutations) {
    assert.equal(
      source.split(before).length,
      2,
      `exactly one mutation target: ${name}`,
    );
    const path = resolve(dir, "index.cjs");
    writeFileSync(path, source.replace(before, after));
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--test",
        "--test-name-pattern=synthetic open grid 8 identity",
        test,
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, LC_CAGE_RUNTIME: pathToFileURL(path).href },
        timeout: 30000,
      },
    );
    assert.ifError(result.error);
    assert.notEqual(result.status, 0, `mutant survived: ${name}`);
    const output = result.stdout + result.stderr;
    assert.match(
      output,
      /fail\s+[1-9]|not ok/,
      "test assertions must reject mutant",
    );
    assert.doesNotMatch(
      output,
      /Cannot find module|TransformError|SyntaxError/,
      "a loader error is not a killed mutant",
    );
    console.log(`rejected: ${name}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
