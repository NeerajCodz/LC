import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import {
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { openLocalReleasePointer } from "../../packages/registry/src/local-release-pointer.js";

const first = { sha256: "a".repeat(64), byteLength: 23 };
const second = { sha256: "b".repeat(64), byteLength: 47 };

async function privateRoot(t: TestContext): Promise<string> {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "lc-registry-release-pointer-"),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("the local pointer starts empty and compares the full identity by value", async (t) => {
  const root = await privateRoot(t);
  const pointer = openLocalReleasePointer({ root });
  try {
    assert.equal(await pointer.read(), null);
    assert.equal(await pointer.compareAndSwap(first, second), false);
    assert.equal(await pointer.read(), null);
    assert.equal(await pointer.compareAndSwap(null, first), true);
    assert.deepEqual(await pointer.read(), first);

    for (const stale of [
      null,
      { ...first, sha256: second.sha256 },
      { ...first, byteLength: second.byteLength },
    ]) {
      assert.equal(await pointer.compareAndSwap(stale, second), false);
      assert.deepEqual(await pointer.read(), first);
    }
    assert.equal(await pointer.compareAndSwap({ ...first }, second), true);
  } finally {
    pointer.close();
  }

  const reopened = openLocalReleasePointer({ root });
  try {
    assert.deepEqual(await reopened.read(), second);
    assert.equal(await reopened.compareAndSwap(first, first), false);
    assert.deepEqual(await reopened.read(), second);
  } finally {
    reopened.close();
  }
});

test(
  "independent Node writers racing from the same pointer have exactly one winner",
  { timeout: 10_000 },
  async (t) => {
    const root = await privateRoot(t);
    const pointer = openLocalReleasePointer({ root });
    try {
      assert.equal(await pointer.compareAndSwap(null, first), true);
    } finally {
      pointer.close();
    }

    const candidates = [second, { sha256: "c".repeat(64), byteLength: 61 }];
    const entry = new URL(
      "./local-release-pointer.writer.mts",
      import.meta.url,
    );
    const writers = candidates.map((next) => {
      const child = fork(
        entry,
        [root, JSON.stringify(first), JSON.stringify(next)],
        { execArgv: ["--import", "tsx"], signal: t.signal },
      );
      const exited = once(child, "close");
      const ready = Promise.race([
        once(child, "message").then(([message]) =>
          assert.equal(message, "ready"),
        ),
        exited.then(([code, signal]) =>
          assert.fail(`writer exited before readiness (${code}, ${signal})`),
        ),
      ]);
      return { child, exited, ready, next };
    });

    try {
      await Promise.all(writers.map(({ ready }) => ready));
      const results = await Promise.all(
        writers.map(async ({ child, exited, next }) => {
          const result = Promise.race([
            once(child, "message").then(([message]) => message),
            exited.then(([code, signal]) =>
              assert.fail(
                `writer exited without a result (${code}, ${signal})`,
              ),
            ),
          ]);
          const {
            promise: sent,
            resolve,
            reject,
          } = Promise.withResolvers<void>();
          child.send("swap", (error) => (error ? reject(error) : resolve()));
          const [swapped, [code, signal]] = await Promise.all([
            result,
            exited,
            sent,
          ]);
          assert.equal(
            code,
            0,
            `writer exited with code ${code}, signal ${signal}`,
          );
          assert.equal(typeof swapped, "boolean");
          return { next, swapped };
        }),
      );
      const winners = results.filter(({ swapped }) => swapped === true);
      assert.equal(winners.length, 1);
      const reader = openLocalReleasePointer({ root });
      try {
        assert.deepEqual(await reader.read(), winners[0].next);
      } finally {
        reader.close();
      }
    } finally {
      for (const { child } of writers) {
        if (child.exitCode === null && child.signalCode === null) child.kill();
      }
      await Promise.allSettled(writers.map(({ exited }) => exited));
    }
  },
);

test("an unrecognized nonempty directory is refused without changing its sentinel", async (t) => {
  const root = await privateRoot(t);
  const sentinel = join(root, "sentinel.txt");
  await writeFile(sentinel, "unrelated local data\n");

  assert.throws(() => openLocalReleasePointer({ root }).close());
  assert.deepEqual(await readdir(root), ["sentinel.txt"]);
  assert.equal(await readFile(sentinel, "utf8"), "unrelated local data\n");
});
