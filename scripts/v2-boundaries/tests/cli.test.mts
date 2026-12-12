import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { fixture } from "./fixtures.mts";
const cli = fileURLToPath(new URL("../cli.mts", import.meta.url));
const run = (...args: string[]) => {
  const processResult = spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.equal(processResult.error, undefined);
  assert.equal(processResult.stderr, "");
  return {
    status: processResult.status,
    body: JSON.parse(processResult.stdout) as {
      status: string;
      problems: { code: string }[];
    },
  };
};
const snapshot = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((x) => x.isFile())
    .map((x) => [
      path.relative(root, path.join(x.parentPath, x.name)),
      readFileSync(path.join(x.parentPath, x.name), "hex"),
    ]);
test("CLI emits JSON and honest 0/1/2 outcomes without writing audited files", () => {
  const f = fixture();
  const dir = f.unit("core");
  try {
    f.put("manifest.json", JSON.stringify(f.manifest));
    const before = snapshot(f.root);
    let r = run(f.root, path.join(f.root, "manifest.json"));
    assert.equal(r.status, 0);
    assert.equal(r.body.status, "allow");
    assert.deepEqual(snapshot(f.root), before);
    f.external("react");
    f.put(`${dir}/index.ts`, `export {value} from 'react';`);
    r = run(f.root, path.join(f.root, "manifest.json"));
    assert.equal(r.status, 1);
    assert.equal(r.body.status, "deny");
    r = run(f.root, path.join(f.root, "manifest.json"), "--resolve-only");
    assert.equal(r.status, 0);
    assert.equal(r.body.status, "resolved");
    rmSync(path.join(f.root, "node_modules/react"), { recursive: true });
    r = run(f.root, path.join(f.root, "manifest.json"));
    assert.equal(r.status, 2);
    assert.equal(r.body.status, "incomplete");
  } finally {
    f.cleanup();
  }
});
test("CLI rejects malformed/oversized input and unknown arguments with JSON exit 2", () => {
  const f = fixture();
  f.unit("core");
  try {
    f.put("manifest.json", "invalid json");
    let r = run(f.root, path.join(f.root, "manifest.json"));
    assert.equal(r.status, 2);
    assert.equal(r.body.status, "invalid");
    f.put("manifest.json", " ".repeat(262145));
    r = run(f.root, path.join(f.root, "manifest.json"));
    assert.equal(r.status, 2);
    assert.equal(r.body.status, "invalid");
    r = run(f.root, path.join(f.root, "manifest.json"), "--ignore-errors");
    assert.equal(r.status, 2);
    assert.equal(r.body.status, "invalid");
    r = run();
    assert.equal(r.status, 2);
    assert.equal(r.body.status, "invalid");
  } finally {
    f.cleanup();
  }
});
