import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, realpath, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createLocalObjectStore } from "../../packages/registry/src/local-object-store.js";
import {
  createLocalReleaseTransaction,
  type LocalReleaseIdentity,
  type LocalReleasePointer,
} from "../../packages/registry/src/local-release-transaction.js";
import type { RegistryRecords } from "../../packages/registry/src/manifest-schema.js";
import { registryRecordsFixture } from "./registry-records.fixture.js";

const firstRelease = registryRecordsFixture.published[0];
const firstBytes = Buffer.from("fixture artifact bytes; not LC material");
const firstObjects = new Map([[firstRelease.artifact.sha256, firstBytes]]);

function identify(bytes: Uint8Array): LocalReleaseIdentity {
  return {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    byteLength: bytes.byteLength,
  };
}

function laterFixture(revision: number) {
  const bytes = Buffer.from(
    `synthetic fixture revision ${revision}; not LC material`,
  );
  const identity = identify(bytes);
  const version = `0.0.0-fixture.${revision}`;
  const records: RegistryRecords = {
    ...registryRecordsFixture,
    published: [
      firstRelease,
      {
        ...firstRelease,
        version,
        artifact: {
          path: `fixtures/not-lc-material-${revision}.glb`,
          ...identity,
        },
        receipt: { ...firstRelease.receipt, version, ...identity },
      },
    ],
  };
  return {
    bytes,
    identity,
    records,
    objects: new Map([...firstObjects, [identity.sha256, bytes]]),
  };
}

async function setup(t: TestContext) {
  const parent = await mkdtemp(
    join(await realpath(tmpdir()), "lc-registry-publish-transaction-"),
  );
  t.after(() => rm(parent, { recursive: true, force: true }));
  const objectsRoot = join(parent, "artifacts");
  const manifestsRoot = join(parent, "manifests");
  const objects = await createLocalObjectStore({
    root: objectsRoot,
    maxObjectBytes: 64 * 1024,
  });
  const manifests = await createLocalObjectStore({
    root: manifestsRoot,
    maxObjectBytes: 64 * 1024,
  });
  let selected: LocalReleaseIdentity | null = null;
  type Swap = (next: LocalReleaseIdentity) => boolean | Promise<boolean>;
  let beforeNextSwap: Swap | undefined;
  const pointer: LocalReleasePointer = {
    async read() {
      return selected === null ? null : { ...selected };
    },
    async compareAndSwap(expected, next) {
      const beforeSwap = beforeNextSwap;
      beforeNextSwap = undefined;
      if (beforeSwap && !(await beforeSwap(next))) return false;
      if (
        expected?.sha256 !== selected?.sha256 ||
        expected?.byteLength !== selected?.byteLength
      ) {
        return false;
      }
      selected = { ...next };
      return true;
    },
  };
  const options = { objects, manifests, pointer };
  return {
    options,
    transaction: createLocalReleaseTransaction(options),
    reader: createLocalReleaseTransaction(options),
    beforeNextSwap(swap: Swap) {
      beforeNextSwap = swap;
    },
    artifactPath: (identity: LocalReleaseIdentity) =>
      join(objectsRoot, "objects-v1", identity.sha256),
    manifestPath: (identity: LocalReleaseIdentity) =>
      join(manifestsRoot, "objects-v1", identity.sha256),
  };
}

test(
  "the first local release is readable only after CAS with all exact bytes available",
  { timeout: 10_000 },
  async (t) => {
    const { options, transaction, reader, beforeNextSwap } = await setup(t);
    const reachedSwap = Promise.withResolvers<LocalReleaseIdentity>();
    const releaseSwap = Promise.withResolvers<boolean>();
    beforeNextSwap((next) => {
      reachedSwap.resolve(next);
      return releaseSwap.promise;
    });

    assert.equal(await reader.read(), null);
    const pending = transaction.stage(
      registryRecordsFixture,
      firstObjects,
      null,
    );
    let first: LocalReleaseIdentity;
    try {
      const proposed = await Promise.race([
        reachedSwap.promise,
        pending.then(() =>
          assert.fail("stage returned without attempting CAS"),
        ),
      ]);
      const manifest = await options.manifests.read(proposed);
      assert.ok(manifest);
      assert.deepEqual(identify(manifest), proposed);
      const artifact = await options.objects.read(firstRelease.artifact);
      assert.ok(artifact);
      assert.deepEqual(Buffer.from(artifact), firstBytes);
      assert.equal(await reader.read(), null);
    } finally {
      releaseSwap.resolve(true);
      first = await pending;
    }
    assert.deepEqual(await options.pointer.read(), first);
    assert.deepEqual(await reader.read(), registryRecordsFixture);

    const repeated = await transaction.stage(
      registryRecordsFixture,
      firstObjects,
      first,
    );
    assert.deepEqual(repeated, first);
    assert.deepEqual(await reader.read(), registryRecordsFixture);
  },
);

test("an interrupted manifest write leaves the prior release selected and allows retry", async (t) => {
  const { options, transaction, reader } = await setup(t);
  const first = await transaction.stage(
    registryRecordsFixture,
    firstObjects,
    null,
  );
  const second = laterFixture(2);
  const interrupted = new Error(
    "synthetic interruption after immutable manifest write",
  );
  const interruptedWriter = createLocalReleaseTransaction({
    ...options,
    manifests: {
      read: options.manifests.read,
      async put(address, bytes, operationOptions) {
        await options.manifests.put(address, bytes, operationOptions);
        throw interrupted;
      },
    },
  });

  await assert.rejects(
    interruptedWriter.stage(second.records, second.objects, first),
  );
  assert.deepEqual(await options.pointer.read(), first);
  assert.deepEqual(await reader.read(), registryRecordsFixture);
  assert.deepEqual(
    await options.objects.read(second.identity),
    new Uint8Array(second.bytes),
  );

  const retry = await transaction.stage(second.records, second.objects, first);
  assert.deepEqual(await options.pointer.read(), retry);
  assert.deepEqual(await reader.read(), second.records);
});

test(
  "a stale writer cannot overwrite a release selected while it waits at CAS",
  { timeout: 10_000 },
  async (t) => {
    const { options, transaction, reader, beforeNextSwap } = await setup(t);
    const first = await transaction.stage(
      registryRecordsFixture,
      firstObjects,
      null,
    );
    const stale = laterFixture(2);
    const winner = laterFixture(3);
    const reachedSwap = Promise.withResolvers<LocalReleaseIdentity>();
    const releaseSwap = Promise.withResolvers<boolean>();
    beforeNextSwap((next) => {
      reachedSwap.resolve(next);
      return releaseSwap.promise;
    });
    const pending = transaction.stage(stale.records, stale.objects, first);
    let staleIdentity: LocalReleaseIdentity;
    let selected: LocalReleaseIdentity;
    try {
      staleIdentity = await Promise.race([
        reachedSwap.promise,
        pending.then(() =>
          assert.fail("stage returned without attempting CAS"),
        ),
      ]);
      assert.deepEqual(await reader.read(), registryRecordsFixture);
      selected = await createLocalReleaseTransaction(options).stage(
        winner.records,
        winner.objects,
        first,
      );
      assert.deepEqual(await reader.read(), winner.records);
    } finally {
      releaseSwap.resolve(true);
      await assert.rejects(pending);
    }
    await assert.rejects(transaction.select(first, staleIdentity));
    assert.deepEqual(await options.pointer.read(), selected);
    assert.deepEqual(await reader.read(), winner.records);
  },
);

test("an explicit CAS refusal preserves selection; rollback and restore select exact manifests", async (t) => {
  const { options, transaction, reader, beforeNextSwap } = await setup(t);
  const first = await transaction.stage(
    registryRecordsFixture,
    firstObjects,
    null,
  );
  const second = laterFixture(2);
  beforeNextSwap(() => false);
  await assert.rejects(
    transaction.stage(second.records, second.objects, first),
  );
  assert.deepEqual(await options.pointer.read(), first);
  assert.deepEqual(await reader.read(), registryRecordsFixture);

  const next = await transaction.stage(second.records, second.objects, first);
  assert.notDeepEqual(next, first);
  beforeNextSwap(() => false);
  await assert.rejects(transaction.select(next, first));
  assert.deepEqual(await options.pointer.read(), next);
  assert.deepEqual(await reader.read(), second.records);

  await transaction.select(next, first);
  assert.deepEqual(await options.pointer.read(), first);
  assert.deepEqual(await reader.read(), registryRecordsFixture);
  await transaction.select(first, next);
  assert.deepEqual(await options.pointer.read(), next);
  assert.deepEqual(await reader.read(), second.records);
});

test("stage refuses missing digest keys, changed bytes, and mismatched receipt pins", async (t) => {
  const { options, transaction, reader } = await setup(t);
  const first = await transaction.stage(
    registryRecordsFixture,
    firstObjects,
    null,
  );
  const second = laterFixture(2);
  const release = second.records.published[1];
  assert.ok(release);
  const changed = Buffer.from(second.bytes);
  changed[0] = 0;
  const wrongKey = new Map([
    ...firstObjects,
    [release.artifact.path, second.bytes],
  ]);
  const wrongBytes = new Map([
    ...firstObjects,
    [release.artifact.sha256, changed],
  ]);
  const wrongReceipt = {
    ...second.records,
    published: [
      firstRelease,
      {
        ...release,
        receipt: { ...release.receipt, sha256: firstRelease.artifact.sha256 },
      },
    ],
  };

  for (const [records, objects] of [
    [second.records, wrongKey],
    [second.records, wrongBytes],
    [wrongReceipt, second.objects],
  ] as const) {
    await assert.rejects(transaction.stage(records, objects, first));
    assert.deepEqual(await options.pointer.read(), first);
    assert.deepEqual(await reader.read(), registryRecordsFixture);
  }
  assert.equal(await options.objects.read(second.identity), null);
});

test("select refuses missing or changed artifacts and a corrupt manifest without changing selection", async (t) => {
  const { options, transaction, reader, artifactPath, manifestPath } =
    await setup(t);
  const first = await transaction.stage(
    registryRecordsFixture,
    firstObjects,
    null,
  );
  const second = laterFixture(2);
  const next = await transaction.stage(second.records, second.objects, first);
  await transaction.select(next, first);

  const changed = Buffer.from(second.bytes);
  changed[0] = 0;
  const path = artifactPath(second.identity);
  await writeFile(path, changed);
  await assert.rejects(transaction.select(first, next));
  assert.deepEqual(await options.pointer.read(), first);
  await unlink(path);
  await assert.rejects(transaction.select(first, next));
  assert.deepEqual(await options.pointer.read(), first);
  await options.objects.put(second.identity, second.bytes);

  const malformed = Buffer.from(
    JSON.stringify({ ...second.records, approved: true }),
  );
  const malformedIdentity = identify(malformed);
  await options.manifests.put(malformedIdentity, malformed);
  await assert.rejects(transaction.select(first, malformedIdentity));
  assert.deepEqual(await options.pointer.read(), first);

  const manifest = await options.manifests.read(next);
  assert.ok(manifest);
  manifest[0] = 0;
  await writeFile(manifestPath(next), manifest);
  await assert.rejects(transaction.select(first, next));
  assert.deepEqual(await options.pointer.read(), first);
  assert.deepEqual(await reader.read(), registryRecordsFixture);

  // Damage to an already selected manifest must also fail closed on read.
  await writeFile(manifestPath(first), Buffer.alloc(first.byteLength));
  await assert.rejects(reader.read());
  assert.deepEqual(await options.pointer.read(), first);
});
