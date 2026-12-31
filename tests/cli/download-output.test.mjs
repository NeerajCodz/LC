import assert from "node:assert/strict";
import { readdirSync, writeFileSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import test from "node:test";
import {
  DownloadOutputError,
  publishOfflineDownload,
} from "../../packages/cli/src/commands/download-output.mjs";

const bytes = Uint8Array.of(0, 255, 0, 127);
const refuses = (code) => (error) =>
  error instanceof DownloadOutputError && error.code === code;

async function fixture(t) {
  const base = await mkdtemp(
    join(await realpath(tmpdir()), "lc-download-output-"),
  );
  t.after(() => rm(base, { recursive: true, force: true }));
  const protectedRoot = join(base, "release");
  const directory = join(base, "release-copies");
  const output = join(directory, "result.glb");
  await Promise.all([mkdir(protectedRoot), mkdir(directory)]);
  const sentinel = join(protectedRoot, "input.glb");
  await writeFile(sentinel, "release input");
  const publish = (options) =>
    publishOfflineDownload({
      output,
      protectedRoots: [protectedRoot],
      bytes,
      ...options,
    });
  return { directory, output, protectedRoot, publish, sentinel };
}

test("publication copies exact bytes to a new sibling of a protected root", async (t) => {
  const { directory, output, publish, sentinel } = await fixture(t);
  assert.equal(await publish(), output);
  assert.deepEqual(await readFile(output), Buffer.from(bytes));
  assert.deepEqual(await readdir(directory), ["result.glb"]);
  assert.equal(await readFile(sentinel, "utf8"), "release input");
});

test("abort after the private stage is created leaves no published bytes or stage", async (t) => {
  const { directory, publish, sentinel } = await fixture(t);
  const controller = new AbortController();
  const result = publish({ signal: controller.signal });
  // Publication has prepared the stage in this turn and yielded to file I/O.
  const prepared = readdirSync(directory, { withFileTypes: true });
  controller.abort();
  await assert.rejects(result, refuses("ABORTED"));
  assert.equal(prepared.length, 1);
  assert.equal(prepared[0].isDirectory(), true);
  assert.deepEqual(await readdir(directory), []);
  assert.equal(await readFile(sentinel, "utf8"), "release input");
});

test("no-replace publication preserves a competing file created after staging starts", async (t) => {
  const { directory, output, publish } = await fixture(t);
  const result = publish();
  writeFileSync(output, "competing output", { flag: "wx" });
  await assert.rejects(result, refuses("OUTPUT_EXISTS"));
  assert.equal(await readFile(output, "utf8"), "competing output");
  assert.deepEqual(await readdir(directory), ["result.glb"]);
});

test("unsafe output paths cannot create files or directories", async (t) => {
  const { directory, protectedRoot, publish, sentinel } = await fixture(t);
  const invalidPaths = [
    protectedRoot,
    join(protectedRoot, "new.glb"),
    join(directory, "missing-parent", "result.glb"),
    `${directory}${sep}.${sep}result.glb`,
    `${directory}${sep}..${sep}result.glb`,
    `${directory}${sep}${sep}result.glb`,
  ];
  if (process.platform === "win32") {
    invalidPaths.push(
      join(directory, "result.glb:stream"),
      join(directory, "COM¹.glb"),
      join(directory, "NUL .glb"),
      join(directory, "result.glb."),
    );
  }
  for (const output of invalidPaths) {
    await assert.rejects(publish({ output }), refuses("UNSAFE_OUTPUT"), output);
  }
  assert.deepEqual(await readdir(directory), []);
  assert.deepEqual(await readdir(protectedRoot), ["input.glb"]);
  assert.equal(await readFile(sentinel, "utf8"), "release input");
});
