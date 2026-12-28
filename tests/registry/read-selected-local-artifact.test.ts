import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  createLocalObjectStore,
  type LocalObjectStore,
} from "../../packages/registry/src/local-object-store.js";
import { openLocalReleasePointer } from "../../packages/registry/src/local-release-pointer.js";
import {
  createLocalReleaseTransaction,
  type LocalReleasePointer,
  type LocalReleaseTransaction,
} from "../../packages/registry/src/local-release-transaction.js";
import type {
  Capabilities,
  PublishedArtifact,
  RegistryRecords,
} from "../../packages/registry/src/manifest-schema.js";
import { readSelectedLocalArtifact } from "../../packages/registry/src/read-selected-local-artifact.js";
import type { CompatibilityOptions } from "../../packages/registry/src/resolve-compatible.js";
import type { PublishedArtifactRequest } from "../../packages/registry/src/resolve-published.js";
import { registryRecordsFixture } from "./registry-records.fixture.js";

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
const declared = { ...wanted, profile: "fixture-alternate" };
const unconsented = { ...declared, profileRevision: "2" };
const compatibility = {
  fallback: {
    request: declared,
    requestedCapabilities: { ...seed.capabilities, wind: true },
    allowCapabilityChanges: ["wind"],
  },
} satisfies CompatibilityOptions;

type FixturePublication = { record: PublishedArtifact; bytes: Uint8Array };

function publication(
  slot: PublishedArtifactRequest,
  label: string,
  capabilities: Capabilities = seed.capabilities,
): FixturePublication {
  const bytes = new TextEncoder().encode(`Synthetic ${label} payload`);
  const identity = {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    byteLength: bytes.byteLength,
  };
  const record: PublishedArtifact = {
    ...seed,
    ...slot,
    capabilities,
    artifact: { path: `fixtures/${label}.glb`, ...identity },
    receipt: { ...seed.receipt, ...slot, ...identity },
  };
  return { record, bytes };
}

const alternate = publication(declared, "declared");
const otherRevision = publication(unconsented, "other-revision", {
  ...seed.capabilities,
  contact: true,
});
const fresh = publication(wanted, "fresh", {
  ...seed.capabilities,
  wind: true,
});

function snapshot(...entries: FixturePublication[]) {
  const records: RegistryRecords = {
    ...registryRecordsFixture,
    published: entries.map(({ record }) => record),
  };
  const payloads = new Map(
    entries.map(({ record, bytes }) => [record.artifact.sha256, bytes]),
  );
  return { records, payloads };
}

type LocalFixture = {
  objects: LocalObjectStore;
  pointer: LocalReleasePointer;
  release: LocalReleaseTransaction;
};

function readWanted(
  { objects, release }: LocalFixture,
  options?: CompatibilityOptions,
) {
  return readSelectedLocalArtifact({
    release,
    objects,
    request: wanted,
    ...(options ? { compatibility: options } : {}),
  });
}

async function diskFixture(t: TestContext) {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "lc-registry-selected-"),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const objectsRoot = join(root, "artifacts");
  const manifestsRoot = join(root, "manifests");
  const pointerRoot = join(root, "pointer");
  await mkdir(pointerRoot, { mode: 0o700 });

  async function withRelease<T>(
    run: (local: LocalFixture) => Promise<T>,
  ): Promise<T> {
    const maxObjectBytes = 64 * 1024;
    const [objects, manifests] = await Promise.all([
      createLocalObjectStore({ root: objectsRoot, maxObjectBytes }),
      createLocalObjectStore({ root: manifestsRoot, maxObjectBytes }),
    ]);
    const pointer = openLocalReleasePointer({ root: pointerRoot });
    try {
      const release = createLocalReleaseTransaction({ objects, manifests, pointer });
      return await run({ objects, pointer, release });
    } finally {
      pointer.close();
    }
  }

  return {
    withRelease,
    roots: [objectsRoot, manifestsRoot, pointerRoot],
    payloadPath: ({ artifact }: PublishedArtifact) =>
      join(objectsRoot, "objects-v1", artifact.sha256),
  };
}

const expectedFallback = {
  status: "resolved",
  mode: "fallback",
  requested: wanted,
  selected: declared,
  artifact: alternate.record,
  capabilityChanges: [{ capability: "wind", from: true, to: false }],
  bytes: alternate.bytes,
};

test(
  "a reopened local consumer follows the SQLite selection and only the declared alternate",
  { timeout: 10_000 },
  async (t) => {
    const { withRelease, roots, payloadPath } = await diskFixture(t);
    const initial = snapshot(otherRevision, alternate);
    const first = await withRelease(async (local) => {
      assert.deepEqual(await readWanted(local, compatibility), {
        status: "no-selected-release",
      });
      return local.release.stage(initial.records, initial.payloads, null);
    });

    await withRelease(async (local) => {
      const unavailable = {
        status: "unavailable",
        requested: wanted,
        alternatives: [declared, unconsented],
      };
      assert.deepEqual(await readWanted(local), {
        ...unavailable,
        reason: { code: "exact-unavailable" },
      });
      assert.deepEqual(
        await readWanted(local, compatibility),
        expectedFallback,
      );
      assert.deepEqual(
        await readWanted(local, {
          ...compatibility,
          requireCapabilities: ["contact"],
        }),
        {
          ...unavailable,
          reason: {
            code: "required-capability-unavailable",
            capability: "contact",
          },
        },
      );
    });

    const candidate = snapshot(fresh, alternate);
    const next = await withRelease(({ release }) =>
      release.stage(candidate.records, candidate.payloads, first),
    );
    await withRelease(async (local) => {
      assert.deepEqual(await local.pointer.read(), next);
      assert.deepEqual(await readWanted(local, compatibility), {
        status: "resolved",
        mode: "exact",
        requested: wanted,
        selected: wanted,
        artifact: fresh.record,
        capabilityChanges: [],
        bytes: fresh.bytes,
      });
      await local.release.select(next, first);
    });

    await withRelease(async (local) => {
      const { pointer, release } = local;
      const path = payloadPath(fresh.record);
      await writeFile(path, new Uint8Array(fresh.bytes.byteLength));
      await assert.rejects(
        release.select(first, next),
        /expected SHA-256 digest/,
      );
      assert.deepEqual(await pointer.read(), first);
      assert.deepEqual(
        await readWanted(local, compatibility),
        expectedFallback,
      );

      await unlink(path);
      await assert.rejects(
        release.select(first, next),
        /Missing local release object/,
      );
      assert.deepEqual(await pointer.read(), first);
      assert.deepEqual(
        await readWanted(local, compatibility),
        expectedFallback,
      );
    });

    const entry = fileURLToPath(
      new URL("./read-selected-local-artifact.reader.mts", import.meta.url),
    );
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        "--import",
        "tsx",
        entry,
        ...roots,
        JSON.stringify(wanted),
        JSON.stringify(compatibility),
      ],
      { encoding: "utf8", signal: t.signal },
    );
    assert.deepEqual(JSON.parse(stdout), {
      ...expectedFallback,
      bytes: Array.from(alternate.bytes),
    });
  },
);

for (const damage of ["missing", "corrupt"] as const) {
  test(`a payload that goes ${damage} after selection is not returned or substituted`, async (t) => {
    const { withRelease, payloadPath } = await diskFixture(t);
    const selected = snapshot(fresh, alternate);
    await withRelease(({ release }) =>
      release.stage(selected.records, selected.payloads, null),
    );

    await withRelease(async ({ release, objects }) => {
      let reads = 0;
      await assert.rejects(
        readSelectedLocalArtifact({
          release: {
            async read() {
              const records = await release.read();
              if (++reads === 1) {
                // Damage only the test-owned object after the snapshot was verified.
                const path = payloadPath(fresh.record);
                if (damage === "missing") await unlink(path);
                else
                  await writeFile(path, new Uint8Array(fresh.bytes.byteLength));
              }
              return records;
            },
          },
          objects,
          request: wanted,
          compatibility,
        }),
        new RegExp(fresh.record.artifact.sha256),
      );
      assert.equal(reads, 1);
    });
  });
}
