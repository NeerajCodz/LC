import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { readSnapshot } from "./reader.mjs";
const root = new URL("./", import.meta.url);
const bytes = (p) => readFileSync(new URL(p, root));
const hash = (b) => createHash("sha256").update(b).digest("hex");
const descriptor = JSON.parse(bytes("binary-layout-fixture.json"));
const payload = bytes("mesh.bin");
const run = spawnSync(
  process.execPath,
  [
    "--test",
    "--test-reporter=tap",
    fileURLToPath(new URL("test_readers.mjs", root)),
  ],
  { encoding: "utf8" },
);
assert.equal(run.status, 0, run.stdout + run.stderr);
assert.match(run.stdout, /# tests 119/);
assert.match(run.stdout, /# fail 0/);
const python = spawnSync(
  "python",
  [fileURLToPath(new URL("reader.py", root))],
  {
    input: JSON.stringify({ descriptor, payload: payload.toString("hex") }),
    encoding: "utf8",
  },
);
assert.equal(python.status, 0, python.stderr);
const node = readSnapshot(descriptor, payload),
  reference = JSON.parse(python.stdout).snapshot;
assert.deepEqual(node, reference);
const receipt = {
  status: "draft-only",
  node: process.version,
  python: spawnSync("python", ["--version"], {
    encoding: "utf8",
  }).stdout.trim(),
  files: Object.fromEntries(
    [
      "binary-layout-fixture.json",
      "mesh.bin",
      "reader.mjs",
      "reader.py",
      "test_readers.mjs",
      "make_fixture.py",
    ].map((p) => [p, hash(bytes(p))]),
  ),
  matchingSnapshot: node,
  tests: 119,
  passed: 119,
  failed: 0,
  closure: false,
  migrations: "not implemented",
  upstreamApproval: "pending",
};
writeFileSync(
  new URL("node-python-fixture-results.json", root),
  JSON.stringify(receipt, null, 2) + "\n",
);
writeFileSync(new URL("invalid-buffer-results.txt", root), run.stdout);
console.log(
  "119 checks passed; draft Node/Python snapshots match; receipt hashes written.",
);
