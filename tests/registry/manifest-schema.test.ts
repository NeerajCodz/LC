import assert from "node:assert/strict";
import test from "node:test";
import {
  parseRegistryRecords,
  type PublishedArtifact,
} from "../../packages/registry/src/manifest-schema";
import {
  authoredOnlyRecordsFixture,
  registryRecordsFixture,
  targetOnlyRecordsFixture,
} from "./registry-records.fixture";

const [target] = targetOnlyRecordsFixture.targets;
const [authored, currentReleaseSource] = registryRecordsFixture.authored;
const [release] = registryRecordsFixture.published;

function parseJson(metadata: unknown) {
  const input: unknown = JSON.parse(JSON.stringify(metadata));
  return parseRegistryRecords(input);
}

function parseRelease(record: unknown) {
  return parseJson({ ...registryRecordsFixture, published: [record] });
}

test("target-only JSON preserves unresolved taxonomy without creating a specimen or release", () => {
  assert.deepEqual(
    parseJson(targetOnlyRecordsFixture),
    targetOnlyRecordsFixture,
  );
});

test("authored-only JSON preserves multiple declared variants without creating a release", () => {
  assert.deepEqual(
    parseJson(authoredOnlyRecordsFixture),
    authoredOnlyRecordsFixture,
  );
});

test("published JSON preserves the historical source and its own receipt alongside current authorship", () => {
  assert.deepEqual(parseJson(registryRecordsFixture), registryRecordsFixture);
});

const receiptDrift = {
  specimenId: authored.specimenId,
  version: "0.0.0-fixture.2",
  profile: "other-fixture-profile",
  profileRevision: "fixture-profile-rev-2",
  format: "usd",
  variant: "closed",
  // Digest of UTF-8 `alternate fixture master bytes; not LC material`, without a newline.
  masterRevision:
    "92d058208a99aaec7a4a3c578054e0346d30b073cefdef4bde14b8bf3d4f0fde",
  sourceCommit: authored.sourceCommit,
  // Digest of UTF-8 `not the inert LC fixture payload`, without a newline.
  sha256: "74f0c4c2e12b490cadb695bbb690c444bdaf4530dde327bdf319b2888d7e12be",
  byteLength: release.receipt.byteLength + 1,
} satisfies Omit<PublishedArtifact["receipt"], "checks">;

for (const [field, value] of Object.entries(receiptDrift)) {
  test(`rejects a receipt with mismatched ${field}`, () => {
    assert.throws(
      () =>
        parseRelease({
          ...release,
          receipt: { ...release.receipt, [field]: value },
        }),
      new RegExp(`\\.receipt\\.${field}:`),
    );
  });
}

for (const [kind, binding] of Object.entries({
  "unknown authored specimen": { specimenId: "fixture-unregistered-specimen" },
  "undeclared variant": { variant: "fixture-undeclared-variant" },
})) {
  test(`rejects a release referencing an ${kind} even with a matching receipt`, () => {
    assert.throws(() =>
      parseRelease({
        ...release,
        ...binding,
        receipt: { ...release.receipt, ...binding },
      }),
    );
  });
}

test("rejects invalid master digests even when the receipt repeats them", () => {
  for (const masterRevision of ["fixture-master-rev-1", "0".repeat(64)]) {
    assert.throws(
      () =>
        parseRelease({
          ...release,
          masterRevision,
          receipt: { ...release.receipt, masterRevision },
        }),
      /registry\.published\[0\]\.masterRevision:/,
    );
  }
});

for (const path of [
  "fixtures/CON.glb",
  "fixtures/../not-lc-material.glb",
  "fixtures\\not-lc-material.glb",
  "fixtures%2fnot-lc-material.glb",
]) {
  test(`rejects nonportable artifact path ${path}`, () => {
    assert.throws(
      () =>
        parseRelease({
          ...release,
          artifact: { ...release.artifact, path },
        }),
      /\.artifact\.path:/,
    );
  });
}

test("rejects a matching placeholder hash on the artifact and receipt", () => {
  const sha256 = "0".repeat(64);
  assert.throws(() =>
    parseRelease({
      ...release,
      artifact: { ...release.artifact, sha256 },
      receipt: { ...release.receipt, sha256 },
    }),
  );
});

for (const role of Object.keys(release.receipt.checks)) {
  test(`rejects a receipt missing its ${role} check`, () => {
    assert.throws(() =>
      parseRelease({
        ...release,
        receipt: {
          ...release.receipt,
          checks: { ...release.receipt.checks, [role]: undefined },
        },
      }),
    );
  });
}

for (const [field, rights] of Object.entries({
  rights: undefined,
  license: { attribution: release.rights.attribution },
  attribution: { license: release.rights.license },
})) {
  test(`rejects a release missing ${field}`, () => {
    assert.throws(() => parseRelease({ ...release, rights }));
  });
}

test("requires a nonblank reason for a not-applicable check", () => {
  for (const reason of [undefined, "", " \t"]) {
    assert.throws(() =>
      parseRelease({
        ...release,
        receipt: {
          ...release.receipt,
          checks: {
            ...release.receipt.checks,
            optics: { status: "not-applicable", reason },
          },
        },
      }),
    );
  }
});

const duplicateRecords = {
  "taxonomy target": {
    targets: [target, { ...target, scientificName: "Fictiflora alternata" }],
  },
  "authored specimen ID": {
    authored: [
      ...registryRecordsFixture.authored,
      { ...authored, slug: "other-fixture-slug" },
    ],
  },
  "authored slug": {
    authored: [
      ...registryRecordsFixture.authored,
      { ...authored, specimenId: "other-fixture-specimen" },
    ],
  },
  "authored variant": {
    authored: [
      { ...authored, variants: ["open", "closed", "open"] },
      currentReleaseSource,
    ],
  },
  "published artifact selector": {
    published: [
      release,
      {
        ...release,
        rights: {
          ...release.rights,
          attribution: "Another fixture attribution.",
        },
      },
    ],
  },
};

for (const [kind, records] of Object.entries(duplicateRecords)) {
  test(`rejects a duplicate ${kind}`, () => {
    assert.throws(() => parseJson({ ...registryRecordsFixture, ...records }));
  });
}

test("rejects a getter-bearing taxonomy mapping without invoking the getter", () => {
  let reads = 0;
  const mapping = {
    get status() {
      reads++;
      return "unresolved";
    },
  };

  assert.throws(
    () =>
      parseRegistryRecords({
        ...targetOnlyRecordsFixture,
        targets: [{ ...target, mapping }],
      }),
    /registry\.targets\[0\]\.mapping\.status:/,
  );
  assert.equal(reads, 0);
});

test("takes an independent snapshot of caller-owned arrays and nested receipt data", () => {
  const variants = [...currentReleaseSource.variants];
  const checks: Record<string, unknown> = { ...release.receipt.checks };
  const published = [{ ...release, receipt: { ...release.receipt, checks } }];
  const parsed = parseRegistryRecords({
    ...registryRecordsFixture,
    authored: [authored, { ...currentReleaseSource, variants }],
    published,
  });

  variants.pop();
  checks.optics = { status: "pass" };
  published.pop();

  assert.deepEqual(parsed, registryRecordsFixture);
});

test("rejects an unknown registry schema version", () => {
  assert.throws(() =>
    parseJson({ ...registryRecordsFixture, schema: "lc.registry-records/2" }),
  );
});

test("rejects taxonomy-only target status on an authored specimen", () => {
  assert.throws(() =>
    parseJson({
      ...authoredOnlyRecordsFixture,
      authored: [{ ...authored, status: "target" }],
    }),
  );
});

test("does not infer capabilities from lifecycle status or a different record's capabilities", () => {
  const metadata = {
    ...registryRecordsFixture,
    authored: [
      { ...authored, capabilities: { ...authored.capabilities, master: true } },
      { ...currentReleaseSource, status: "runtime-validated" },
    ],
  };
  assert.deepEqual(parseJson(metadata), metadata);
});
