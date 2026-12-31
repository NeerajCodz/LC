import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { createLocalObjectStore } from "../../packages/registry/src/local-object-store.js";

const fixture = Buffer.from("abc", "ascii");
const changed = Buffer.from("abd", "ascii");
// SHA-256 known-answer digest for the exact three ASCII fixture bytes.
const expected = {
  sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  byteLength: fixture.byteLength,
};

async function tempParent(t: TestContext): Promise<string> {
  const parent = await mkdtemp(
    join(await realpath(tmpdir()), "lc-registry-object-store-"),
  );
  t.after(() => rm(parent, { recursive: true, force: true }));
  return parent;
}

function open(root: string, maxObjectBytes = expected.byteLength) {
  return createLocalObjectStore({ root, maxObjectBytes });
}

function objects(root: string): string {
  return join(root, "objects-v1");
}

function assertFixture(value: Uint8Array | null): void {
  assert.ok(value);
  assert.deepEqual(Buffer.from(value), fixture);
}

test("exact bytes persist by digest and are readable by a fresh client", async (t) => {
  const root = join(await tempParent(t), "store");
  const writer = await open(root);
  assert.equal(await writer.read(expected), null);
  await writer.put(expected, fixture);

  const reader = await open(root);
  assertFixture(await reader.read(expected));
  assert.deepEqual(await readdir(objects(root)), [expected.sha256]);
  assertFixture(await readFile(join(objects(root), expected.sha256)));
});

test("incorrect digests, changed bytes, and a wrong length never publish an object", async (t) => {
  const root = join(await tempParent(t), "store");
  const store = await open(root);
  const malformed = { ...expected, sha256: "not-a-digest" };
  const otherDigest = { ...expected, sha256: "0".repeat(64) };
  const wrongLength = { ...expected, byteLength: fixture.byteLength - 1 };

  await assert.rejects(store.read(malformed));
  await assert.rejects(store.put(malformed, fixture));
  await assert.rejects(store.put(otherDigest, fixture));
  await assert.rejects(store.put(expected, changed));
  await assert.rejects(store.put(wrongLength, fixture));
  assert.equal(await store.read(expected), null);
  assert.equal(await store.read(otherDigest), null);
  assert.deepEqual(await readdir(objects(root)), []);

  await store.put(expected, fixture);
  await assert.rejects(store.read(wrongLength));
  assertFixture(await store.read(expected));
});

test("the byte budget applies even to an object verified by another client", async (t) => {
  const root = join(await tempParent(t), "store");
  const limited = await open(root, fixture.byteLength - 1);
  await assert.rejects(limited.put(expected, fixture));
  assert.deepEqual(await readdir(objects(root)), []);

  const writer = await open(root);
  await writer.put(expected, fixture);
  await assert.rejects(limited.read(expected));
  assertFixture(await writer.read(expected));
});

test("aborting a write before publication leaves no object", async (t) => {
  const root = join(await tempParent(t), "store");
  const store = await open(root);
  const controller = new AbortController();

  const pending = store.put(expected, fixture, { signal: controller.signal });
  controller.abort();

  await assert.rejects(pending, { name: "AbortError" });
  await assert.rejects(store.read(expected, { signal: controller.signal }), {
    name: "AbortError",
  });
  assert.equal(await store.read(expected), null);
  assert.deepEqual(await readdir(objects(root)), []);
});

test(
  "independent Node clients can publish the same digest concurrently",
  { timeout: 10_000 },
  async (t) => {
    const root = join(await tempParent(t), "store");
    const reader = await open(root);
    const entry = fileURLToPath(
      new URL("./local-object-store.writer.mts", import.meta.url),
    );
    const writers = Array.from({ length: 2 }, () => {
      const child = fork(
        entry,
        [root, expected.sha256, fixture.toString("base64")],
        {
          execArgv: ["--import", "tsx"],
          signal: t.signal,
        },
      );
      const exited = once(child, "exit").then(([code, signal]) => {
        assert.equal(
          code,
          0,
          `writer exited with code ${code}, signal ${signal}`,
        );
      });
      const ready = Promise.race([
        once(child, "message").then(([message]) =>
          assert.equal(message, "ready"),
        ),
        exited.then(() => assert.fail("writer exited before it was ready")),
      ]);
      return { child, exited, ready };
    });

    try {
      await Promise.all(writers.map(({ ready }) => ready));
      await Promise.all(
        writers.map(async ({ child, exited }) => {
          const {
            promise: sent,
            resolve,
            reject,
          } = Promise.withResolvers<void>();
          child.send("put", (error) => {
            if (error) reject(error);
            else resolve();
          });
          await sent;
          await exited;
        }),
      );
    } finally {
      for (const { child } of writers) {
        if (child.exitCode === null && child.signalCode === null) child.kill();
      }
      await Promise.allSettled(writers.map(({ exited }) => exited));
    }

    assertFixture(await reader.read(expected));
    assert.deepEqual(await readdir(objects(root)), [expected.sha256]);
  },
);

test("a same-length corrupt file at the digest path is rejected on every read", async (t) => {
  const root = join(await tempParent(t), "store");
  const store = await open(root);
  await store.put(expected, fixture);
  assertFixture(await store.read(expected));
  await writeFile(join(objects(root), expected.sha256), changed);

  await assert.rejects(store.read(expected));
  const reopened = await open(root);
  await assert.rejects(reopened.read(expected));
});

test("an existing unrelated root is refused without changing its sentinel", async (t) => {
  const root = join(await tempParent(t), "unrelated");
  const sentinel = join(root, "sentinel");
  await mkdir(root);
  await writeFile(sentinel, fixture);

  await assert.rejects(open(root));
  assert.deepEqual(await readdir(root), ["sentinel"]);
  assertFixture(await readFile(sentinel));
});

test("a symlink is refused as the store root", async (t) => {
  const parent = await tempParent(t);
  const target = join(parent, "target");
  const link = join(parent, "link");
  const store = await open(target);
  await store.put(expected, fixture);

  try {
    await symlink(target, link, "dir");
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (
      code &&
      ["EACCES", "EPERM", "ENOSYS", "ENOTSUP", "EOPNOTSUPP"].includes(code)
    ) {
      t.skip(`host cannot create a directory symlink (${code})`);
      return;
    }
    throw error;
  }

  await assert.rejects(open(link));
  assertFixture(await store.read(expected));
});
