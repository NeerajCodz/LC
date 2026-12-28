import assert from "node:assert/strict";
import test from "node:test";
import {
  parseRegistryRecords,
  type Capabilities,
  type PublishedArtifact,
} from "../../packages/registry/src/manifest-schema.js";
import {
  resolveCompatiblePublishedArtifact,
  type CompatibilityOptions,
} from "../../packages/registry/src/resolve-compatible.js";
import type { PublishedArtifactRequest } from "../../packages/registry/src/resolve-published.js";
import { registryRecordsFixture } from "./registry-records.fixture.js";

const release = registryRecordsFixture.published[0];
const { specimenId, version, profile, profileRevision, format, variant } =
  release;
const exact: PublishedArtifactRequest = {
  specimenId,
  version,
  profile,
  profileRevision,
  format,
  variant,
};
const requested = { ...exact, profileRevision: `${profileRevision}-missing` };
const selected = {
  ...exact,
  profile: `${profile}-alternative`,
  profileRevision: `${profileRevision}-alternative`,
};

function publication(
  request: PublishedArtifactRequest,
  capabilities: Capabilities = release.capabilities,
): PublishedArtifact {
  return {
    ...release,
    ...request,
    capabilities,
    receipt: { ...release.receipt, ...request },
  };
}

function recordsWith(...published: PublishedArtifact[]) {
  return parseRegistryRecords({ ...registryRecordsFixture, published });
}

const alternative = publication(selected, {
  ...release.capabilities,
  contact: true,
  master: true,
  react: true,
  wilting: true,
});
const alternativeRecords = recordsWith(alternative);
const options = {
  fallback: {
    request: selected,
    requestedCapabilities: {
      ...release.capabilities,
      wind: true,
      usd: true,
      glb: false,
      bloom: true,
    },
    allowCapabilityChanges: [
      "wind",
      "wilting",
      "usd",
      "react",
      "master",
      "glb",
      "contact",
      "bloom",
    ],
  },
} satisfies CompatibilityOptions;

test("an advertised alternative does not enable fallback by default", () => {
  const configurations = [
    undefined,
    { requireCapabilities: ["glb"] },
  ] satisfies readonly (CompatibilityOptions | undefined)[];
  for (const configuration of configurations) {
    assert.deepEqual(
      resolveCompatiblePublishedArtifact(
        alternativeRecords,
        requested,
        configuration,
      ),
      {
        status: "unavailable",
        requested,
        alternatives: [selected],
        reason: { code: "exact-unavailable" },
      },
    );
  }
});

test("a configured fallback never replaces an available exact request", () => {
  const records = recordsWith(alternative, release);
  assert.deepEqual(
    resolveCompatiblePublishedArtifact(records, exact, options),
    {
      status: "resolved",
      mode: "exact",
      requested: exact,
      selected: exact,
      artifact: release,
      capabilityChanges: [],
    },
  );

  // The alternate advertises contact but it must not replace the exact release.
  const result = resolveCompatiblePublishedArtifact(records, exact, {
    ...options,
    requireCapabilities: ["contact"],
  });
  assert.equal(result.status, "unavailable");
  assert.deepEqual(result.reason, {
    code: "required-capability-unavailable",
    capability: "contact",
  });
});

const otherIdentity = {
  specimenId: registryRecordsFixture.authored[0].specimenId,
  version: `${version}-other`,
  format: "usd",
  variant: "closed",
};

for (const [field, value] of Object.entries(otherIdentity)) {
  test(`a published fallback cannot change ${field}`, () => {
    const forbidden = { ...selected, [field]: value };
    const capabilities =
      field === "format"
        ? { ...release.capabilities, glb: false, usd: true }
        : release.capabilities;
    const records = recordsWith(publication(forbidden, capabilities));
    const result = resolveCompatiblePublishedArtifact(records, requested, {
      fallback: {
        request: forbidden,
        requestedCapabilities: release.capabilities,
        allowCapabilityChanges: ["glb", "usd"],
      },
    });
    assert.equal(result.status, "unavailable");
    assert.deepEqual(result.reason, { code: "fallback-mismatch", field });
  });
}

for (const field of ["profile", "profileRevision"] as const) {
  test(`a fallback may change only ${field} without changing capabilities`, () => {
    const request = { ...requested, [field]: selected[field] };
    const artifact = publication(request);
    assert.deepEqual(
      resolveCompatiblePublishedArtifact(recordsWith(artifact), requested, {
        fallback: {
          request,
          requestedCapabilities: release.capabilities,
          allowCapabilityChanges: [],
        },
      }),
      {
        status: "resolved",
        mode: "fallback",
        requested,
        selected: request,
        artifact,
        capabilityChanges: [],
      },
    );
  });
}

test("the explicitly selected fallback reports every changed capability once in key order", () => {
  const records = recordsWith(release, alternative);
  assert.deepEqual(
    resolveCompatiblePublishedArtifact(records, requested, {
      fallback: {
        ...options.fallback,
        allowCapabilityChanges: [
          ...options.fallback.allowCapabilityChanges,
          "wind",
        ],
      },
      requireCapabilities: ["glb", "contact"],
    }),
    {
      status: "resolved",
      mode: "fallback",
      requested,
      selected,
      artifact: alternative,
      capabilityChanges: [
        { capability: "bloom", from: true, to: false },
        { capability: "contact", from: false, to: true },
        { capability: "glb", from: false, to: true },
        { capability: "master", from: false, to: true },
        { capability: "react", from: false, to: true },
        { capability: "usd", from: true, to: false },
        { capability: "wilting", from: false, to: true },
        { capability: "wind", from: true, to: false },
      ],
    },
  );
});

test("both capability gains and losses require permission", () => {
  for (const [capability, from, to] of [
    ["bloom", true, false],
    ["contact", false, true],
  ] as const) {
    const result = resolveCompatiblePublishedArtifact(
      alternativeRecords,
      requested,
      {
        fallback: {
          ...options.fallback,
          allowCapabilityChanges:
            options.fallback.allowCapabilityChanges.filter(
              (key) => key !== capability,
            ),
        },
      },
    );
    assert.equal(result.status, "unavailable");
    assert.deepEqual(result.reason, {
      code: "capability-change-not-allowed",
      capability,
      from,
      to,
    });
  }
});

test("selected publication must advertise every required capability, even when absence is allowed", () => {
  for (const [capability, baseline] of [
    ["wind", true],
    ["usd", false],
  ] as const) {
    const result = resolveCompatiblePublishedArtifact(
      alternativeRecords,
      requested,
      {
        fallback: {
          ...options.fallback,
          requestedCapabilities: {
            ...options.fallback.requestedCapabilities,
            [capability]: baseline,
          },
        },
        requireCapabilities: ["glb", "contact", capability],
      },
    );
    assert.equal(result.status, "unavailable");
    assert.deepEqual(result.reason, {
      code: "required-capability-unavailable",
      capability,
    });
  }
});

test("fallback rejects missing, inherited, non-boolean, or unknown baseline capabilities", () => {
  const { requestedCapabilities } = options.fallback;

  function rejectsBaseline(baseline: unknown, description: string) {
    assert.throws(
      () =>
        resolveCompatiblePublishedArtifact(alternativeRecords, requested, {
          fallback: {
            ...options.fallback,
            requestedCapabilities: baseline as Capabilities,
          },
        }),
      { name: "TypeError", message: /fallback\.requestedCapabilities\b/ },
      description,
    );
  }

  rejectsBaseline(undefined, "no baseline");
  for (const key of Object.keys(requestedCapabilities)) {
    const incomplete = { ...requestedCapabilities };
    Reflect.deleteProperty(incomplete, key);
    rejectsBaseline(incomplete, `missing ${key}`);
  }
  const inherited = { ...requestedCapabilities };
  Reflect.deleteProperty(inherited, "usd");
  rejectsBaseline(
    Object.assign(Object.create({ usd: requestedCapabilities.usd }), inherited),
    "inherited usd capability",
  );
  rejectsBaseline(
    { ...requestedCapabilities, usd: 0 },
    "non-boolean capability",
  );
  rejectsBaseline(
    { ...requestedCapabilities, extra: false },
    "unknown capability",
  );
});

test("an unpublished fallback key cannot be approximated from an available profile", () => {
  assert.deepEqual(
    resolveCompatiblePublishedArtifact(alternativeRecords, requested, {
      fallback: {
        ...options.fallback,
        request: { ...selected, profileRevision: requested.profileRevision },
      },
    }),
    {
      status: "unavailable",
      requested,
      alternatives: [selected],
      reason: { code: "fallback-unavailable" },
    },
  );
});

test("malformed exact requests preserve the exact resolver error with fallback configured", () => {
  assert.throws(
    () =>
      resolveCompatiblePublishedArtifact(
        alternativeRecords,
        { ...requested, profile: " " },
        options,
      ),
    { name: "TypeError", message: /request\.profile\b/ },
  );
});
