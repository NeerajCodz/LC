import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalObjectStore } from "@lc/registry/preview/local-objects";
import * as localReleases from "@lc/registry/preview/local-releases";

// Run in the detached consumer of the packed package.
assert.deepEqual(Object.keys(localReleases), [
  "createLocalReleaseTransaction",
  "openLocalReleasePointer",
  "openReadOnlyLocalRelease",
  "readSelectedLocalArtifact",
]);
const {
  createLocalReleaseTransaction,
  openLocalReleasePointer,
  openReadOnlyLocalRelease,
  readSelectedLocalArtifact,
} = localReleases;

// The invented records and inert bytes exercise integrity, not asset approval.
const wanted = {
  specimenId: "fixture-release-specimen",
  version: "0.0.0-fixture.1",
  profile: "fixture-wanted",
  profileRevision: "1",
  format: "glb",
  variant: "open",
};
const declared = { ...wanted, profile: "fixture-alternate" };
const noCapabilities = {
  master: false,
  glb: false,
  usd: false,
  react: false,
  bloom: false,
  wind: false,
  contact: false,
  wilting: false,
};
const alternateCapabilities = { ...noCapabilities, glb: true };
const wantedCapabilities = { ...alternateCapabilities, wind: true };
const compatibility = {
  fallback: {
    request: declared,
    requestedCapabilities: wantedCapabilities,
    allowCapabilityChanges: ["wind"],
  },
};
const sourceCommit = "85e6ea98d0980572fc2afe53013f65cc19507faf";
const inert = { status: "not-applicable", reason: "Inert detached fixture." };

function publication(request, label, capabilities) {
  const bytes = new TextEncoder().encode(`Synthetic ${label} payload`);
  const address = {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    byteLength: bytes.byteLength,
  };
  const binding = {
    ...request,
    masterRevision:
      "65db3fa11b21a9bda31e4391d559bd2493b19126853ec00304e850904c389be6",
    sourceCommit,
  };
  return {
    bytes,
    record: {
      ...binding,
      artifact: { path: `fixtures/${label}.glb`, ...address },
      rights: {
        license: "LicenseRef-LC-Registry-Fixture",
        attribution: "Synthetic registry test fixture; not LC material.",
      },
      receipt: {
        ...binding,
        ...address,
        checks: {
          anatomy: inert,
          geometry: inert,
          optics: inert,
          animation: inert,
          importer: inert,
          performance: inert,
          license: inert,
        },
      },
      capabilities,
    },
  };
}

function snapshot(...entries) {
  return {
    records: {
      schema: "lc.registry-records/1",
      targets: [
        {
          authority: "fixture-taxonomy",
          snapshot: "fixture-snapshot-1",
          taxonId: "fixture-taxon-unresolved",
          scientificName: "Fictiflora exemplaris",
          mapping: { status: "unresolved" },
        },
      ],
      authored: [
        {
          specimenId: wanted.specimenId,
          slug: "fixture-release",
          sourceCommit: "1b643cadf1bab2177b738243244ba8262debf04b",
          status: "authored",
          variants: ["open", "closed"],
          capabilities: noCapabilities,
        },
      ],
      published: entries.map(({ record }) => record),
    },
    payloads: new Map(
      entries.map(({ record, bytes }) => [record.artifact.sha256, bytes]),
    ),
  };
}

const alternate = publication(declared, "alternate", alternateCapabilities);
const exact = publication(wanted, "exact", wantedCapabilities);
const initial = snapshot(alternate);
const candidate = snapshot(exact, alternate);
const exactDigest = exact.record.artifact.sha256;
const corrupt = new Uint8Array(exact.bytes.byteLength);
const expectedFallback = {
  status: "resolved",
  mode: "fallback",
  requested: wanted,
  selected: declared,
  artifact: alternate.record,
  capabilityChanges: [{ capability: "wind", from: true, to: false }],
  bytes: alternate.bytes,
};

const root = await mkdtemp(
  join(await realpath(tmpdir()), "lc-registry-release-"),
);
const objectsRoot = join(root, "artifacts");
const manifestsRoot = join(root, "manifests");
const pointerRoot = join(root, "pointer");

async function withRelease(run) {
  const maxObjectBytes = 64 * 1024;
  const [objects, manifests] = await Promise.all([
    createLocalObjectStore({ root: objectsRoot, maxObjectBytes }),
    createLocalObjectStore({ root: manifestsRoot, maxObjectBytes }),
  ]);
  const pointer = openLocalReleasePointer({ root: pointerRoot });
  try {
    const release = createLocalReleaseTransaction({
      objects,
      manifests,
      pointer,
    });
    const read = (options, request = wanted) =>
      readSelectedLocalArtifact({
        release,
        objects,
        request,
        compatibility: options,
      });
    return await run({ pointer, release, read });
  } finally {
    pointer.close();
  }
}

try {
  await mkdir(pointerRoot, { mode: 0o700 });
  const first = await withRelease(async ({ release, read }) => {
    assert.deepEqual(await read(), { status: "no-selected-release" });
    return release.stage(initial.records, initial.payloads, null);
  });

  const next = await withRelease(async ({ pointer, release, read }) => {
    assert.deepEqual(await pointer.read(), first);
    const unavailable = {
      status: "unavailable",
      requested: wanted,
      alternatives: [declared],
    };
    assert.deepEqual(await read(), {
      ...unavailable,
      reason: { code: "exact-unavailable" },
    });
    assert.deepEqual(
      await read({
        fallback: {
          ...compatibility.fallback,
          request: { ...declared, profileRevision: "2" },
        },
      }),
      {
        ...unavailable,
        reason: { code: "fallback-unavailable" },
      },
    );
    assert.deepEqual(
      await read({
        fallback: { ...compatibility.fallback, allowCapabilityChanges: [] },
      }),
      {
        ...unavailable,
        reason: {
          code: "capability-change-not-allowed",
          capability: "wind",
          from: true,
          to: false,
        },
      },
    );
    assert.deepEqual(await read(compatibility), expectedFallback);

    const corruptPayloads = new Map(candidate.payloads).set(
      exactDigest,
      corrupt,
    );
    await assert.rejects(
      release.stage(candidate.records, corruptPayloads, first),
      /expected SHA-256 digest/,
    );
    assert.deepEqual(await pointer.read(), first);
    return release.stage(candidate.records, candidate.payloads, first);
  });

  await withRelease(async ({ pointer, release, read }) => {
    assert.deepEqual(await pointer.read(), next);
    const expectedExact = {
      status: "resolved",
      mode: "exact",
      requested: wanted,
      selected: wanted,
      artifact: exact.record,
      capabilityChanges: [],
      bytes: exact.bytes,
    };
    assert.deepEqual(await read(compatibility), expectedExact);

    const reader = await openReadOnlyLocalRelease({
      pointerRoot,
      objectsRoot,
      manifestsRoot,
      maxObjectBytes: 64 * 1024,
      maxManifestBytes: 64 * 1024,
    });
    try {
      assert.deepEqual(
        await reader.read(wanted, { compatibility }),
        expectedExact,
      );
    } finally {
      reader.close();
    }

    await assert.rejects(
      read(compatibility, { ...wanted, profileRevision: undefined }),
      /request\.profileRevision/,
    );

    // Corrupt only the test-owned selected body. The fallback remains intact.
    await writeFile(join(objectsRoot, "objects-v1", exactDigest), corrupt);
    await assert.rejects(read(compatibility), /expected SHA-256 digest/);
    await assert.rejects(
      release.select(
        { ...next, byteLength: next.byteLength + 1 },
        { ...first },
      ),
      /pointer conflict/,
    );
    assert.deepEqual(await pointer.read(), next);
    await release.select({ ...next }, { ...first });
  });

  await withRelease(async ({ pointer, release, read }) => {
    assert.deepEqual(await pointer.read(), first);
    await assert.rejects(
      release.select(first, next),
      /expected SHA-256 digest/,
    );
    assert.deepEqual(await pointer.read(), first);
    assert.deepEqual(await read(compatibility), expectedFallback);
  });
} finally {
  await rm(root, { recursive: true, force: true });
}
