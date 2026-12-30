import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import * as preview from "@lc/registry/preview";
import * as local from "@lc/registry/preview/local-objects";

// This file runs from the detached consumer of the tarball, not the workspace.
// These are the only runtime exports; the pure leaf exposes no storage or rendering.
assert.deepEqual(Object.keys(preview), [
  "parseRegistryRecords",
  "resolvePublishedArtifact",
]);
assert.deepEqual(Object.keys(local), [
  "createLocalObjectStore",
  "planCacheReachability",
]);
for (const specifier of [
  "@lc/registry",
  "@lc/registry/package.json",
  "@lc/registry/dist/preview.js",
  "@lc/registry/src/manifest-schema.js",
  "@lc/registry/src/local-object-store.js",
  "@lc/registry/preview/cache-reachability-plan",
]) {
  await assert.rejects(import(specifier), {
    code: "ERR_PACKAGE_PATH_NOT_EXPORTED",
  });
}

const { parseRegistryRecords, resolvePublishedArtifact } = preview;
const { createLocalObjectStore, planCacheReachability } = local;
const addressOf = (bytes) => ({
  sha256: createHash("sha256").update(bytes).digest("hex"),
  byteLength: bytes.byteLength,
});

// Inert test bytes and invented IDs. This is not geometry or approval evidence.
const fixtureBytes = Buffer.from("abc");
const changedBytes = Buffer.from("abd");
const masterBytes = Buffer.from("synthetic pinned bytes");
const spareBytes = Buffer.from("synthetic spare bytes");
const address = addressOf(fixtureBytes);
const masterAddress = addressOf(masterBytes);
const spareAddress = addressOf(spareBytes);
const request = {
  specimenId: "detached-fixture",
  version: "0.0.0-fixture.1",
  profile: "fixture-profile",
  profileRevision: "fixture-profile-r1",
  format: "glb",
  variant: "open",
};
const targetOnly = {
  schema: "lc.registry-records/1",
  targets: [
    {
      authority: "fixture-taxonomy",
      snapshot: "fixture-snapshot",
      taxonId: request.specimenId,
      scientificName: "Fictiflora exemplaris",
      mapping: { status: "unresolved" },
    },
  ],
  authored: [],
  published: [],
};
assert.deepEqual(
  resolvePublishedArtifact(parseRegistryRecords(targetOnly), request),
  {
    status: "unavailable",
    alternatives: [],
  },
);

const capabilities = {
  master: false,
  glb: false,
  usd: false,
  react: false,
  bloom: false,
  wind: false,
  contact: false,
  wilting: false,
};
const binding = {
  ...request,
  masterRevision: masterAddress.sha256,
  sourceCommit: "85e6ea98d0980572fc2afe53013f65cc19507faf",
};
const inertCheck = {
  status: "not-applicable",
  reason: "Inert detached fixture.",
};
const fixturePath = "fixture/inert.glb";
const release = {
  ...binding,
  artifact: { path: fixturePath, ...address },
  rights: {
    license: "LicenseRef-Synthetic-Fixture",
    attribution: "Synthetic detached fixture.",
  },
  receipt: {
    ...binding,
    ...address,
    checks: {
      anatomy: inertCheck,
      geometry: inertCheck,
      optics: inertCheck,
      animation: inertCheck,
      importer: inertCheck,
      performance: inertCheck,
      license: inertCheck,
    },
  },
  capabilities: { ...capabilities, glb: true },
};
const input = {
  ...targetOnly,
  authored: [
    {
      specimenId: request.specimenId,
      slug: request.specimenId,
      sourceCommit: binding.sourceCommit,
      status: "authored",
      variants: ["open", "closed"],
      capabilities,
    },
  ],
  published: [release],
};
assert.throws(
  () =>
    parseRegistryRecords({
      ...input,
      published: [
        {
          ...release,
          receipt: { ...release.receipt, sha256: spareAddress.sha256 },
        },
      ],
    }),
  /receipt\.sha256.*does not match artifact/,
);
const records = parseRegistryRecords(input);
const exact = resolvePublishedArtifact(records, request);
assert.deepEqual(exact, { status: "resolved", artifact: release });
assert.throws(() => {
  exact.artifact.artifact.path = "changed.glb";
}, TypeError);
assert.throws(() => {
  records.published.pop();
}, TypeError);
release.artifact.path = "changed.glb";
assert.deepEqual(exact.artifact.artifact, { path: fixturePath, ...address });
for (const field of Object.keys(request)) {
  const different = field === "variant" ? "closed" : `${request[field]}-other`;
  assert.deepEqual(
    resolvePublishedArtifact(records, { ...request, [field]: different }),
    {
      status: "unavailable",
      alternatives:
        field === "specimenId" || field === "version" ? [] : [request],
    },
  );
}

const parent = await mkdtemp(
  join(await realpath(tmpdir()), "lc-registry-host-"),
);
try {
  const root = join(parent, "owned-cache");
  const source = join(parent, "caller-owned-input");
  const options = {
    root,
    maxObjectBytes: Math.max(
      address.byteLength,
      masterAddress.byteLength,
      spareAddress.byteLength,
    ),
  };
  const store = await createLocalObjectStore(options);
  const selected = exact.artifact.artifact;
  await writeFile(source, fixtureBytes);
  await assert.rejects(
    store.put(selected, changedBytes),
    /expected SHA-256 digest/,
  );
  assert.equal(await store.read(selected), null);
  await store.put(selected, await readFile(source));
  await store.put(masterAddress, masterBytes);
  await store.put(spareAddress, spareBytes);

  const reader = await createLocalObjectStore(options);
  const expectBytes = async (key, expected) => {
    const bytes = await reader.read(key);
    assert.ok(bytes instanceof Uint8Array);
    assert.deepEqual(Buffer.from(bytes), expected);
  };
  await expectBytes(selected, fixtureBytes);
  const plan = {
    root,
    installedDigests: [selected.sha256],
    pinnedMasterDigests: [exact.artifact.masterRevision],
    maxEntries: 3,
  };
  assert.deepEqual(await planCacheReachability(plan), {
    retained: [selected.sha256, masterAddress.sha256].sort(),
    unreachable: [spareAddress.sha256],
  });
  // A plan must not remove either retained or unreachable bytes.
  await expectBytes(selected, fixtureBytes);
  await expectBytes(masterAddress, masterBytes);
  await expectBytes(spareAddress, spareBytes);
  assert.deepEqual(await readFile(source), fixtureBytes);

  const invalidKey = `../${selected.sha256}`;
  const invalidAddress = { ...address, sha256: invalidKey };
  const invalidDigest = { name: "TypeError", message: /lowercase hexadecimal/ };
  await assert.rejects(reader.put(invalidAddress, fixtureBytes), invalidDigest);
  await assert.rejects(reader.read(invalidAddress), invalidDigest);
  await assert.rejects(
    planCacheReachability({ ...plan, installedDigests: [invalidKey] }),
    invalidDigest,
  );

  const unrelated = join(parent, "unrelated");
  const sentinel = join(unrelated, "sentinel");
  await mkdir(unrelated);
  await writeFile(sentinel, "not part of a store");
  await assert.rejects(
    createLocalObjectStore({ ...options, root: unrelated }),
    /root is not empty/,
  );
  await assert.rejects(
    planCacheReachability({ ...plan, root: unrelated }),
    /Missing object store marker/,
  );
  await assert.rejects(
    planCacheReachability({ ...plan, root: parent }),
    /Missing object store marker/,
  );
  await assert.rejects(
    planCacheReachability({ ...plan, root: `${root}${sep}.${sep}` }),
    /path aliases/,
  );
  assert.deepEqual(await readdir(unrelated), ["sentinel"]);
  assert.equal(await readFile(sentinel, "utf8"), "not part of a store");

  const object = join(root, "objects-v1", selected.sha256);
  await writeFile(object, changedBytes);
  await assert.rejects(reader.read(selected), /expected SHA-256 digest/);
  assert.deepEqual(await readFile(object), changedBytes);
  const extra = join(root, "not-a-store-entry");
  await writeFile(extra, "exclusive store roots cannot have unrelated entries");
  await assert.rejects(
    planCacheReachability(plan),
    /Unrecognized object store root entry/,
  );
  await expectBytes(spareAddress, spareBytes);
} finally {
  await rm(parent, { recursive: true, force: true });
}
