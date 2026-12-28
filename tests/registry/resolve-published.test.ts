import assert from "node:assert/strict";
import test from "node:test";
import { parseRegistryRecords } from "../../packages/registry/src/manifest-schema.js";
import {
  resolvePublishedArtifact,
  type PublishedArtifactRequest,
} from "../../packages/registry/src/resolve-published.js";
import {
  authoredOnlyRecordsFixture,
  registryRecordsFixture,
  targetOnlyRecordsFixture,
} from "./registry-records.fixture.js";

const release = registryRecordsFixture.published[0];
const { specimenId, version, profile, profileRevision, format, variant } =
  release;
const key: PublishedArtifactRequest = {
  specimenId,
  version,
  profile,
  profileRevision,
  format,
  variant,
};
const neighbors = {
  specimenId: { ...key, specimenId: `${specimenId}-other` },
  version: { ...key, version: `${version}-other` },
  profile: { ...key, profile: `${profile}-other` },
  profileRevision: { ...key, profileRevision: `${profileRevision}-other` },
  format: { ...key, format: `${format}-other` },
  variant: { ...key, variant: variant === "open" ? "closed" : "open" },
};

function linkedAuthor() {
  const authored = registryRecordsFixture.authored.find(
    (entry) => entry.specimenId === specimenId,
  );
  assert.ok(authored);
  return authored;
}

function withPublished(keys: readonly PublishedArtifactRequest[]) {
  const authored = linkedAuthor();
  return parseRegistryRecords({
    ...registryRecordsFixture,
    authored: [
      ...registryRecordsFixture.authored,
      {
        ...authored,
        specimenId: neighbors.specimenId.specimenId,
        slug: `${authored.slug}-other`,
      },
    ],
    published: keys.map((entry) => ({
      ...release,
      ...entry,
      receipt: { ...release.receipt, ...entry },
    })),
  });
}

test("target-only and authored-only records never resolve as published releases", () => {
  const target = targetOnlyRecordsFixture.targets[0];
  const author = authoredOnlyRecordsFixture.authored[0];
  const alternatives = { status: "unavailable", alternatives: [] };

  assert.deepEqual(
    resolvePublishedArtifact(parseRegistryRecords(targetOnlyRecordsFixture), {
      ...key,
      specimenId: target.taxonId,
    }),
    alternatives,
  );
  assert.deepEqual(
    resolvePublishedArtifact(parseRegistryRecords(authoredOnlyRecordsFixture), {
      ...key,
      specimenId: author.specimenId,
      variant: author.variants[0],
    }),
    alternatives,
  );
});

test("the full key selects the pinned historical release over each one-field neighbor", () => {
  const records = withPublished([...Object.values(neighbors), key]);
  assert.notEqual(linkedAuthor().sourceCommit, release.sourceCommit);
  assert.deepEqual(resolvePublishedArtifact(records, key), {
    status: "resolved",
    artifact: release,
  });
});

test("unavailable requests offer stable exact alternatives only for the same specimen and version", () => {
  const keys = [key, ...Object.values(neighbors)];
  const records = withPublished(keys);
  const reversed = withPublished([...keys].reverse());
  const variants =
    variant === "open" ? [neighbors.variant, key] : [key, neighbors.variant];
  const unavailable = {
    status: "unavailable",
    alternatives: [
      ...variants,
      neighbors.format,
      neighbors.profileRevision,
      neighbors.profile,
    ],
  };

  // Each dimension is offered, but this exact profile/revision pair is absent.
  const mixedProfile = {
    ...neighbors.profile,
    profileRevision: neighbors.profileRevision.profileRevision,
  };
  assert.deepEqual(
    resolvePublishedArtifact(records, mixedProfile),
    unavailable,
  );
  assert.deepEqual(
    resolvePublishedArtifact(reversed, mixedProfile),
    unavailable,
  );

  for (const field of [
    "profile",
    "profileRevision",
    "format",
    "variant",
  ] as const) {
    assert.deepEqual(
      resolvePublishedArtifact(records, { ...key, [field]: "unsupported" }),
      unavailable,
    );
  }
  assert.deepEqual(
    resolvePublishedArtifact(records, { ...key, version: "latest" }),
    {
      status: "unavailable",
      alternatives: [],
    },
  );
  assert.deepEqual(
    resolvePublishedArtifact(records, {
      ...key,
      specimenId: linkedAuthor().slug,
    }),
    {
      status: "unavailable",
      alternatives: [],
    },
  );
});

test("missing or malformed key fields fail rather than choosing a release", () => {
  const records = withPublished([key, ...Object.values(neighbors)]);
  const resolve = (request: unknown) =>
    resolvePublishedArtifact(records, request as PublishedArtifactRequest);
  assert.throws(() => resolve(null), {
    name: "TypeError",
    message: /request must be an object/,
  });
  assert.throws(() => resolve([]), {
    name: "TypeError",
    message: /request must be an object/,
  });

  for (const field of Object.keys(
    neighbors,
  ) as (keyof PublishedArtifactRequest)[]) {
    const missing: Partial<Record<keyof PublishedArtifactRequest, string>> = {
      ...key,
    };
    delete missing[field];
    const error = {
      name: "TypeError",
      message: new RegExp(`request\\.${field}\\b`),
    };
    assert.throws(() => resolve(missing), error);
    assert.throws(() => resolve({ ...key, [field]: 1 }), error);
    assert.throws(() => resolve({ ...key, [field]: " " }), error);
    for (const control of ["\u0000", "\u001f", "\u007f"]) {
      assert.throws(
        () => resolve({ ...key, [field]: `before${control}after` }),
        error,
      );
    }
  }
});
