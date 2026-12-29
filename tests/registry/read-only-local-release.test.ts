import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import { promisify } from "node:util";
import { createLocalObjectStore } from "../../packages/registry/src/local-objects.js";
import {
  createLocalReleaseTransaction,
  openLocalReleasePointer,
  openReadOnlyLocalRelease,
  type CompatibilityOptions,
  type LocalReleaseTransaction,
} from "../../packages/registry/src/local-releases.js";
import type {
  Capabilities,
  PublishedArtifact,
} from "../../packages/registry/src/manifest-schema.js";
import type { PublishedArtifactRequest } from "../../packages/registry/src/resolve-published.js";
import { registryRecordsFixture } from "./registry-records.fixture.js";

const pointerDatabaseName = "release-pointer.sqlite";

const seed = registryRecordsFixture.published[0];
const { specimenId, version, format, variant } = seed;
const wanted = {
  specimenId,
  version,
  profile: "fixture-wanted",
  profileRevision: "1",
  format,
  variant,
} satisfies PublishedArtifactRequest;
const fallback = { ...wanted, profile: "fixture-backup" };
const wantedCapabilities = { ...seed.capabilities, wind: true };
const compatibility = {
  fallback: {
    request: fallback,
    requestedCapabilities: wantedCapabilities,
    allowCapabilityChanges: ["wind"],
  },
} satisfies CompatibilityOptions;

type FixturePublication = { record: PublishedArtifact; bytes: Uint8Array };

function publication(
  request: PublishedArtifactRequest,
  label: string,
  capabilities: Capabilities,
): FixturePublication {
  const bytes = new TextEncoder().encode(`Synthetic ${label} payload`);
  const identity = {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    byteLength: bytes.byteLength,
  };
  const record: PublishedArtifact = {
    ...seed,
    ...request,
    capabilities,
    artifact: { path: `fixtures/${label}.glb`, ...identity },
    receipt: { ...seed.receipt, ...request, ...identity },
  };
  return { record, bytes };
}

const exact = publication(wanted, "wanted", wantedCapabilities);
const backup = publication(fallback, "backup", seed.capabilities);

function snapshot(...entries: FixturePublication[]) {
  return {
    records: {
      ...registryRecordsFixture,
      published: entries.map(({ record }) => record),
    },
    payloads: new Map(
      entries.map(({ record, bytes }) => [record.artifact.sha256, bytes]),
    ),
  };
}

const initial = snapshot(backup);
const candidate = snapshot(exact, backup);
const expectedExact = {
  status: "resolved",
  mode: "exact",
  requested: wanted,
  selected: wanted,
  artifact: exact.record,
  capabilityChanges: [],
  bytes: exact.bytes,
};

async function diskFixture(t: TestContext) {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "lc-registry-read-only-"),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const options = {
    pointerRoot: join(root, "pointer"),
    objectsRoot: join(root, "artifacts"),
    manifestsRoot: join(root, "manifests"),
    maxObjectBytes: 1024,
    maxManifestBytes: 64 * 1024,
  };
  await mkdir(options.pointerRoot, { mode: 0o700 });

  async function withWriter<T>(
    run: (release: LocalReleaseTransaction) => Promise<T>,
  ): Promise<T> {
    const [objects, manifests] = await Promise.all([
      createLocalObjectStore({
        root: options.objectsRoot,
        maxObjectBytes: options.maxObjectBytes,
      }),
      createLocalObjectStore({
        root: options.manifestsRoot,
        maxObjectBytes: options.maxManifestBytes,
      }),
    ]);
    const pointer = openLocalReleasePointer({ root: options.pointerRoot });
    try {
      return await run(
        createLocalReleaseTransaction({ objects, manifests, pointer }),
      );
    } finally {
      pointer.close();
    }
  }

  return {
    root,
    options,
    withWriter,
    payloadPath: ({ artifact }: PublishedArtifact) =>
      join(options.objectsRoot, "objects-v1", artifact.sha256),
  };
}

test("the offline reader follows commits alongside a writer and reopens without unrelated bytes", async (t) => {
  const { options, withWriter, payloadPath } = await diskFixture(t);
  await withWriter(async (release) => {
    const first = await release.stage(initial.records, initial.payloads, null);
    const reader = await openReadOnlyLocalRelease(options);
    try {
      assert.deepEqual(await reader.read(wanted), {
        status: "unavailable",
        requested: wanted,
        alternatives: [fallback],
        reason: { code: "exact-unavailable" },
      });
      assert.deepEqual(await reader.read(wanted, { compatibility }), {
        status: "resolved",
        mode: "fallback",
        requested: wanted,
        selected: fallback,
        artifact: backup.record,
        capabilityChanges: [{ capability: "wind", from: true, to: false }],
        bytes: backup.bytes,
      });
      await release.stage(candidate.records, candidate.payloads, first);
      assert.deepEqual(
        await reader.read(wanted, { compatibility }),
        expectedExact,
      );
    } finally {
      reader.close();
    }
  });

  await unlink(payloadPath(backup.record));
  const reopened = await openReadOnlyLocalRelease(options);
  try {
    assert.deepEqual(
      await reopened.read(wanted, { compatibility }),
      expectedExact,
    );
  } finally {
    reopened.close();
  }
});

test("an aborted read returns no bytes and damaged selected bytes never fall back", async (t) => {
  const { options, withWriter, payloadPath } = await diskFixture(t);
  await withWriter((release) =>
    release.stage(candidate.records, candidate.payloads, null),
  );
  const reader = await openReadOnlyLocalRelease(options);
  try {
    await assert.rejects(
      reader.read(wanted, { compatibility, signal: AbortSignal.abort() }),
      { name: "AbortError" },
    );
    assert.deepEqual(
      await reader.read(wanted, { compatibility }),
      expectedExact,
    );

    // Only the selected object is damaged; the compatible alternate stays on disk.
    const path = payloadPath(exact.record);
    await writeFile(path, new Uint8Array(exact.bytes.byteLength));
    await assert.rejects(
      reader.read(wanted, { compatibility }),
      /expected SHA-256 digest/,
    );
    await unlink(path);
    await assert.rejects(
      reader.read(wanted, { compatibility }),
      /Missing selected local artifact payload/,
    );
  } finally {
    reader.close();
  }
});

test(
  "opening and reading a release preserves a same-process writer's POSIX lease",
  {
    skip:
      process.platform === "win32" &&
      "POSIX advisory file locks do not apply on Windows",
    timeout: 10_000,
  },
  async (t) => {
    const { options, withWriter } = await diskFixture(t);
    await withWriter((release) =>
      release.stage(candidate.records, candidate.payloads, null),
    );
    const databasePath = join(options.pointerRoot, pointerDatabaseName);
    const probeSource = `
      import { DatabaseSync } from "node:sqlite";
      const db = new DatabaseSync(process.argv[1], { timeout: 50 });
      try {
        db.exec("BEGIN IMMEDIATE");
        db.exec("ROLLBACK");
        process.stdout.write("acquired");
      } catch (error) {
        if (error?.errcode !== 5) throw error; // SQLITE_BUSY
        process.stdout.write("busy");
      } finally {
        db.close();
      }
    `;
    const run = promisify(execFile);
    const probe = () =>
      run(
        process.execPath,
        ["--input-type=module", "--eval", probeSource, "--", databasePath],
        { encoding: "utf8", signal: t.signal, timeout: 2_000 },
      );

    const writer = new DatabaseSync(databasePath);
    try {
      // Reserve the writer lock without changing a page or blocking readers.
      writer.exec("BEGIN IMMEDIATE");
      assert.equal((await probe()).stdout, "busy");

      const reader = await openReadOnlyLocalRelease(options);
      try {
        assert.deepEqual(await reader.read(wanted), expectedExact);
        assert.equal((await probe()).stdout, "busy");

        writer.exec("ROLLBACK");
        assert.equal((await probe()).stdout, "acquired");
      } finally {
        reader.close();
      }
    } finally {
      writer.close();
    }
  },
);

test("aborting a read blocked by an exclusive SQLite writer preserves the abort reason", async (t) => {
  const { options, withWriter } = await diskFixture(t);
  await withWriter((release) =>
    release.stage(candidate.records, candidate.payloads, null),
  );
  const reader = await openReadOnlyLocalRelease(options);
  try {
    const writer = new DatabaseSync(
      join(options.pointerRoot, pointerDatabaseName),
    );
    try {
      writer.exec("BEGIN EXCLUSIVE");
      const controller = new AbortController();
      const reason = new Error("cancel the contended fixture read");
      const pending = reader.read(wanted, { signal: controller.signal });
      queueMicrotask(() => controller.abort(reason));

      // Keep the writer locked so cancellation must win over the storage error.
      await assert.rejects(
        pending,
        (error) => error === controller.signal.reason,
      );
      writer.exec("ROLLBACK");
    } finally {
      writer.close();
    }
    assert.deepEqual(await reader.read(wanted), expectedExact);
  } finally {
    reader.close();
  }
});

test("a pointer switched to WAL after opening is refused without creating sidecars", async (t) => {
  const { options, withWriter } = await diskFixture(t);
  await withWriter((release) =>
    release.stage(candidate.records, candidate.payloads, null),
  );
  const reader = await openReadOnlyLocalRelease(options);
  try {
    assert.deepEqual(await reader.read(wanted), expectedExact);

    const databasePath = join(options.pointerRoot, pointerDatabaseName);
    const writer = new DatabaseSync(databasePath);
    try {
      assert.equal(
        writer.prepare("PRAGMA journal_mode = WAL").get()?.journal_mode,
        "wal",
      );
    } finally {
      writer.close();
    }

    const entries = (await readdir(options.pointerRoot)).sort();
    assert.ok(!entries.includes(`${pointerDatabaseName}-wal`));
    assert.ok(!entries.includes(`${pointerDatabaseName}-shm`));
    const before = await readFile(databasePath);
    await assert.rejects(reader.read(wanted));
    assert.deepEqual((await readdir(options.pointerRoot)).sort(), entries);
    assert.deepEqual(await readFile(databasePath), before);
  } finally {
    reader.close();
  }
});

test("opening empty or missing local roots never provisions them", async (t) => {
  const { root, options, withWriter } = await diskFixture(t);
  await withWriter(async () => {});
  const empty = join(root, "empty");
  const missing = join(root, "missing");
  await mkdir(empty, { mode: 0o700 });
  const footprint = async () =>
    (await readdir(root, { recursive: true })).sort();
  const before = await footprint();

  for (const key of ["pointerRoot", "objectsRoot", "manifestsRoot"] as const) {
    for (const path of [empty, missing]) {
      await assert.rejects(async () => {
        const reader = await openReadOnlyLocalRelease({
          ...options,
          [key]: path,
        });
        reader.close();
      }, `${key}: ${path}`);
      assert.deepEqual(await footprint(), before);
    }
  }

  const reader = await openReadOnlyLocalRelease(options);
  try {
    assert.deepEqual(await reader.read(wanted), {
      status: "no-selected-release",
    });
    const controller = new AbortController();
    const pending = reader.read(wanted, { signal: controller.signal });
    queueMicrotask(() => controller.abort());
    await assert.rejects(pending, { name: "AbortError" });
  } finally {
    reader.close();
  }
  assert.deepEqual(await footprint(), before);
});

test("authentic local release roots must be distinct and non-overlapping", async (t) => {
  const { options, withWriter } = await diskFixture(t);
  await withWriter(async () => {});
  const bucket = join(options.objectsRoot, "objects-v1");
  const nestedManifest = join(bucket, "nested-manifests");
  const nestedPointer = join(bucket, "nested-pointer");
  await createLocalObjectStore({
    root: nestedManifest,
    maxObjectBytes: options.maxManifestBytes,
  });
  await mkdir(nestedPointer, { mode: 0o700 });
  openLocalReleasePointer({ root: nestedPointer }).close();

  // Both nested roots can be opened when the containing store is not in use.
  const independent = await openReadOnlyLocalRelease({
    ...options,
    pointerRoot: nestedPointer,
    objectsRoot: options.manifestsRoot,
    manifestsRoot: nestedManifest,
  });
  try {
    assert.deepEqual(await independent.read(wanted), {
      status: "no-selected-release",
    });
  } finally {
    independent.close();
  }

  for (const overlapping of [
    { manifestsRoot: options.objectsRoot },
    { manifestsRoot: nestedManifest },
    { objectsRoot: nestedManifest, manifestsRoot: options.objectsRoot },
    { pointerRoot: nestedPointer },
    {
      pointerRoot: nestedPointer,
      objectsRoot: options.manifestsRoot,
      manifestsRoot: options.objectsRoot,
    },
  ]) {
    await assert.rejects(async () => {
      const reader = await openReadOnlyLocalRelease({
        ...options,
        ...overlapping,
      });
      reader.close();
    }, /distinct|overlap/i);
  }
});
