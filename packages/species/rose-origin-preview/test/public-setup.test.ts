import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  materializePublicInputs,
  verifyPublicInputs,
  publicInputs,
} from "./public-inputs.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const base = "b4fe287079f7e68c0b46d20aff09350c1c73fee9";
function disposable(run: (worktree: string) => void) {
  const worktree = mkdtempSync(resolve(tmpdir(), "lc-public-input-test-"));
  execFileSync("git", ["worktree", "add", "--detach", worktree, base], {
    cwd: root,
    stdio: "pipe",
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
  });
  try {
    run(worktree);
  } finally {
    execFileSync("git", ["worktree", "remove", "--force", worktree], {
      cwd: root,
      stdio: "pipe",
      env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
    });
  }
}
const notice = (root: string) =>
  resolve(root, "packages/species/rose-calyx-preview/THIRD_PARTY_NOTICES.md");
test("public setup restores only exact untracked regular subtrees in a disposable worktree", () =>
  disposable((worktree) => {
    assert.doesNotThrow(() => materializePublicInputs(worktree));
    assert.doesNotThrow(() => verifyPublicInputs(worktree));
    for (const input of publicInputs)
      assert.ok(lstatSync(resolve(worktree, input.path)).isDirectory());
    assert.equal(
      execFileSync("git", ["diff", "--name-only"], {
        cwd: worktree,
      }).toString(),
      "",
    );
    assert.match(
      readFileSync(notice(worktree), "utf8"),
      /Copyright © 2010-2026 three.js authors/,
    );
  }));
test("public setup refuses existing destinations without replacing files", () =>
  disposable((worktree) => {
    materializePublicInputs(worktree);
    const before = readFileSync(notice(worktree));
    assert.throws(() => materializePublicInputs(worktree), /absent|exists/);
    assert.deepEqual(readFileSync(notice(worktree)), before);
  }));
for (const alteration of ["missing", "wrong", "stripped"] as const)
  test(`public verification rejects ${alteration} required Three notice`, () =>
    disposable((worktree) => {
      materializePublicInputs(worktree);
      const path = notice(worktree);
      if (alteration === "missing") unlinkSync(path);
      else if (alteration === "wrong") writeFileSync(path, "Wrong notice\n");
      else
        writeFileSync(
          path,
          readFileSync(path, "utf8").replace(
            /Permission is hereby granted[\s\S]*?(?=THE SOFTWARE IS PROVIDED)/,
            "",
          ),
        );
      assert.throws(
        () => verifyPublicInputs(worktree),
        /THIRD_PARTY_NOTICES\.md|notice/,
      );
    }));
test("public verification rejects drift and extra files", () =>
  disposable((worktree) => {
    materializePublicInputs(worktree);
    const path = resolve(worktree, publicInputs[0].path, "index.ts"),
      bytes = readFileSync(path);
    writeFileSync(path, Buffer.concat([bytes, Buffer.from("\n// drift\n")]));
    assert.throws(() => verifyPublicInputs(worktree), /blob|byte|drift/);
    writeFileSync(path, bytes);
    const extra = resolve(worktree, publicInputs[0].path, "unexpected.txt");
    writeFileSync(extra, "extra");
    assert.throws(() => verifyPublicInputs(worktree), /unexpected|inventory/);
  }));
test("public setup refuses symlink destinations before writing any dependency", () =>
  disposable((worktree) => {
    const outside = mkdtempSync(resolve(tmpdir(), "lc-public-input-outside-"));
    try {
      writeFileSync(resolve(outside, "sentinel"), "unchanged");
      mkdirSync(resolve(worktree, "packages/species"), { recursive: true });
      symlinkSync(outside, resolve(worktree, publicInputs[0].path), "dir");
      assert.throws(
        () => materializePublicInputs(worktree),
        /symlink|absent|exists/,
      );
      assert.equal(
        readFileSync(resolve(outside, "sentinel"), "utf8"),
        "unchanged",
      );
      assert.ok(!existsSync(resolve(worktree, publicInputs[1].path)));
      assert.ok(!existsSync(resolve(worktree, publicInputs[2].path)));
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  }));

test("public setup fails closed without the exact public Git objects", () => {
  const empty = mkdtempSync(resolve(tmpdir(), "lc-public-missing-object-"));
  try {
    execFileSync("git", ["init", empty], { stdio: "pipe" });
    assert.throws(
      () => materializePublicInputs(empty),
      /missing exact public commit/,
    );
    assert.ok(!existsSync(resolve(empty, "packages")));
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});
test("public verification rejects executable and special file-mode drift", () =>
  disposable((worktree) => {
    materializePublicInputs(worktree);
    const path = resolve(worktree, publicInputs[0].path, "index.ts");
    for (const mode of [0o755, 0o4644]) {
      chmodSync(path, mode);
      assert.throws(() => verifyPublicInputs(worktree), /regular file mode/);
    }
  }));
test("public verification refuses a symlink inside a restored subtree", () =>
  disposable((worktree) => {
    materializePublicInputs(worktree);
    const path = resolve(worktree, publicInputs[0].path, "index.ts");
    unlinkSync(path);
    symlinkSync(notice(worktree), path);
    assert.throws(() => verifyPublicInputs(worktree), /symlink/);
  }));
