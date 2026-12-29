import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { runDownloadWitness } from "../evidence/tickets/SDK-002/private-cli-download-host.mjs";

const entry = fileURLToPath(
  new URL("../../packages/cli/bin/lc.mjs", import.meta.url),
);
const evidence = fileURLToPath(
  new URL(
    "../evidence/tickets/SDK-002/private-cli-download-host.mjs",
    import.meta.url,
  ),
);
const execFileAsync = promisify(execFile);

test("private download resolves only exact offline bytes and never clobbers an output", async (t) => {
  const { symlinkParent } = await runDownloadWitness({
    entry,
    outputParent: tmpdir(),
  });
  if (symlinkParent !== "refused") {
    assert.match(symlinkParent, /^unsupported:/u);
    t.diagnostic(`Symlink checks unavailable: ${symlinkParent}`);
  }
});

test("the detached download witness rejects an installed-looking workspace link", async (t) => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "lc download link "),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const outputParent = join(root, "private output");
  const scope = join(root, "node_modules", "@lc");
  await Promise.all([
    mkdir(outputParent, { mode: 0o700 }),
    mkdir(scope, { recursive: true }),
  ]);

  const packagePath = join(scope, "cli");
  try {
    await symlink(
      dirname(dirname(entry)),
      packagePath,
      process.platform === "win32" ? "junction" : "dir",
    );
  } catch (error) {
    if (!["EPERM", "EACCES", "ENOSYS", "ENOTSUP"].includes(error.code))
      throw error;
    t.skip(`Workspace links unavailable: ${error.code}`);
    return;
  }

  await assert.rejects(
    execFileAsync(
      process.execPath,
      [
        evidence,
        "--entry",
        join(packagePath, "bin", "lc.mjs"),
        "--output-parent",
        outputParent,
      ],
      { cwd: root, timeout: 5_000, windowsHide: true },
    ),
    {
      code: 1,
      stdout: "",
      stderr: /CLI must be installed, not linked to checkout sources/u,
    },
  );
  assert.deepEqual(await readdir(outputParent), []);
});
