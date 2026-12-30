import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { tsImport } from "tsx/esm/api";
import * as taxonomy from "../src/index.ts";

const emitted = process.env.LC_TAXONOMY_EMITTED === "1";
const view = emitted
  ? await import("../dist/catalog-views.js")
  : await tsImport("../src/catalog-views.ts", import.meta.url);

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const encode = (value) => Buffer.from(JSON.stringify(value) + "\n", "ascii");
const alpha = "fixture-tax003-authored-alpha";
const beta = "fixture-tax003-authored-beta";
const identityId = "fixture-only:tax003-authored-alpha";
const alphaAlias = "fixture-tax003-original-alpha";
const sharedAlias = "fixture-tax003-ambiguous";
const proof = "fixture://tax003-identity";
const oldSource = {
  authority: "WFO",
  version: "fixture-release-alpha",
  identifier: "fixture-only:wfo-remapped",
};
const newSource = {
  authority: "POWO",
  version: "fixture-release-beta",
  identifier: "fixture-only:powo-candidate",
};

function row(slug = alpha) {
  return {
    kind: "authored",
    slug,
    displayName: "Fixture label",
    authoredScientificLabel: "Wholly invented source label",
    authoredFamilyLabel: "Fixture family",
    entrypoint: {
      kind: "legacy-v1-module",
      path: `fixture-only/${slug}.tsx`,
      exportName: "Fixture",
    },
  };
}

function register(revision) {
  const identity = (slug, id, withHistory) => {
    const assertions = (
      withHistory ? [oldSource, newSource].slice(0, revision) : []
    ).map((source, i) => ({
      id: `fixture-assertion-${i}`,
      source,
      statement: "No botanical assertion.",
      provenance: proof,
    }));
    const treatments = assertions.map((claim, i) => ({
      id: `fixture-treatment-${i}`,
      assertion: claim.id,
      source: claim.source,
      versionMeaning: "synthetic-release",
      acceptedName: `Unrelated fixture vocabulary ${i}`,
      synonyms: { status: "unknown", reason: "Only synthetic proof" },
      provenance: proof,
    }));
    const conflicts =
      withHistory && revision === 2
        ? [
            {
              id: "fixture-source-conflict",
              assertions: assertions.map((row) => row.id),
              status: "unresolved",
              reason: "No authority chosen.",
            },
          ]
        : [];
    return {
      schema: taxonomy.IDENTITY_ENVELOPE_SCHEMA,
      kind: "authored-specimen",
      history: {
        revision: withHistory ? revision : 1,
        specimen: { id, slug },
        assertions,
        conflicts,
        assets: [],
      },
      treatments,
      identity: conflicts.length
        ? { status: "conflicted", conflicts: [conflicts[0].id] }
        : withHistory
          ? { status: "source-qualified", treatments: [treatments[0].id] }
          : { status: "unresolved", reason: "No taxonomic evidence" },
    };
  };
  const other = "fixture-only:tax003-authored-beta";
  const r = structuredClone(
    taxonomy.migrateIdentityEnvelopeV1([
      identity(alpha, identityId, true),
      identity(beta, other, false),
    ]),
  );
  r.aliases = {
    status: "declared",
    rows: [
      {
        id: "fixture-route-old",
        alias: alphaAlias,
        status: "resolved",
        specimenId: identityId,
        provenance: proof,
      },
      {
        id: "fixture-route-ambiguity",
        alias: sharedAlias,
        status: "ambiguous",
        candidates: [identityId, other],
        provenance: proof,
      },
    ],
  };
  return taxonomy.readIdentityRegister(r);
}

const assignments = [{ slug: alpha, specimenId: identityId }];
const targetTrust = {
  source: {
    authority: "WFO",
    version: "synthetic-fixture-edition",
    archiveSha256: hash(Buffer.from("fixture archive")),
    documentSha256: hash(Buffer.from("fixture document")),
  },
  sha256: hash,
};
const targetOne = { taxonId: "wfo-9988776601", rank: "species" };
const targetTwo = { taxonId: "wfo-9988776602", rank: "unclassified-to-LC" };
function targetDocument(targets) {
  return {
    schema: "lc-tax003-target-index/1",
    source: targetTrust.source,
    count: targets.length,
    membershipSha256: hash(
      Buffer.from(
        targets.map(({ taxonId, rank }) => `${taxonId}\t${rank}\n`).join(""),
        "utf8",
      ),
    ),
    targets,
  };
}

function trustMembers(document) {
  return {
    ...targetTrust,
    count: document.count,
    membershipSha256: document.membershipSha256,
  };
}

test("an extra source-valid target changes only target membership and never creates authorship or a release", () => {
  assert.equal(
    typeof view.readTargetCatalog,
    "function",
    "missing target catalog",
  );
  const authored = view.createAuthoredCatalog();
  const originalAuthored = JSON.stringify(authored.entries);
  const original = targetDocument([targetOne]);
  const revised = targetDocument([targetOne, targetTwo]);
  const first = view.readTargetCatalog(
    encode(original),
    trustMembers(original),
  );
  const second = view.readTargetCatalog(encode(revised), trustMembers(revised));
  assert.throws(
    () => view.readTargetCatalog(encode(revised), trustMembers(original)),
    /trusted.*membership/i,
  );
  assert.equal(first.count, 1);
  assert.equal(second.count, 2);
  assert.notEqual(first.membershipSha256, second.membershipSha256);
  assert.deepEqual(second.lookup(targetTwo.taxonId), {
    kind: "taxonomy-target",
    ...targetTwo,
    source: targetTrust.source,
    implemented: false,
    downloadable: false,
  });
  assert.equal(first.lookup(targetTwo.taxonId), null);
  assert.equal(authored.lookup(targetTwo.taxonId).status, "not-found");
  assert.equal(authored.lookup("rose").identity, null);
  assert.equal(JSON.stringify(authored.entries), originalAuthored);
  assert.deepEqual(view.publishedArtifacts, []);
});

test("target source, membership, count, order and uniqueness are checked, not inferred", () => {
  const corruptions = [
    [{ ...targetDocument([targetOne]), count: 2 }, /count/i],
    [
      { ...targetDocument([targetOne]), membershipSha256: "0".repeat(64) },
      /membership digest/i,
    ],
    [
      {
        ...targetDocument([targetOne]),
        source: { ...targetTrust.source, version: "unapproved" },
      },
      /source/i,
    ],
    [targetDocument([targetTwo, targetOne]), /strict ordinal/i],
    [targetDocument([targetOne, targetOne]), /strict ordinal/i],
    [targetDocument([{ ...targetOne, rank: " species " }]), /rank/i],
    [targetDocument([{ ...targetOne, implemented: true }]), /target row/i],
  ];
  for (const [input, error] of corruptions) {
    assert.throws(
      () => view.readTargetCatalog(encode(input), trustMembers(input)),
      error,
    );
  }
});

test("uses exact TAX-001 alias and stable-ID history across a source conflict", () => {
  assert.equal(
    typeof view.createAuthoredCatalog,
    "function",
    "missing authored resolver",
  );
  const first = register(1);
  const next = register(2);
  const current = view.createAuthoredCatalog([row(), row(beta)], {
    register: next,
    previous: first,
    bindings: assignments,
  });
  const before = view.createAuthoredCatalog([row(), row(beta)], {
    register: first,
    bindings: assignments,
  });
  const initially = before.lookup(alpha);
  const now = current.lookup(alpha);
  assert.equal(initially.identity.specimenId, identityId);
  assert.equal(now.identity.specimenId, identityId);
  assert.equal(now.identity.revision, 2);
  assert.equal(now.identity.taxonomicIdentity.status, "conflicted");
  assert.equal(initially.identity.taxonomicIdentity.status, "source-qualified");
  assert.deepEqual(current.lookup(alphaAlias), {
    ...now,
    via: "historical-alias",
  });
  assert.deepEqual(current.lookup(sharedAlias), {
    status: "ambiguous-alias",
    candidates: [identityId, "fixture-only:tax003-authored-beta"],
  });
  const resolvedUnreviewedTaxon = view.createAuthoredCatalog([row(beta)], {
    register: next,
    bindings: [{ slug: beta, specimenId: "fixture-only:tax003-authored-beta" }],
  });
  assert.equal(
    resolvedUnreviewedTaxon.lookup(beta).identity.taxonomicIdentity.status,
    "unresolved",
  );
  assert.equal(current.lookup(beta).identity, null);
  assert.equal(current.lookup(alpha.toUpperCase()).status, "not-found");
  assert.throws(
    () =>
      view.createAuthoredCatalog([row()], {
        register: next,
        bindings: [{ slug: alpha, specimenId: "invented" }],
      }),
    /canonical.*binding/i,
  );
  assert.throws(
    () =>
      view.createAuthoredCatalog([row(), row(alphaAlias)], {
        register: next,
        bindings: assignments,
      }),
    /alias.*canonical/i,
  );
  assert.throws(
    () =>
      view.createAuthoredCatalog([row()], {
        register: next,
        bindings: [...assignments, ...assignments],
      }),
    /duplicate.*binding/i,
  );
});

function release() {
  const artifactBytes = Buffer.from("fixture artifact bytes; not LC material");
  const manifest = {
    schema: "lc-tax003-artifact-manifest/1",
    slug: alpha,
    specimenId: identityId,
    identityRevision: 2,
    sourceRevision: "f".repeat(40),
    compilerVersion: "fixture-compiler-v1",
    artifactVersion: "fixture-artifact-v1",
    profile: "fixture-only-profile",
    artifactSha256: hash(artifactBytes),
    artifactByteLength: artifactBytes.length,
    rightsReceipt: "fixture-only:rights-receipt",
    channel: "fixture-only:approval-channel",
  };
  const manifestBytes = encode(manifest);
  const approval = {
    status: "approved",
    manifestSha256: hash(manifestBytes),
    sourceRevision: manifest.sourceRevision,
    compilerVersion: manifest.compilerVersion,
    artifactVersion: manifest.artifactVersion,
    profile: manifest.profile,
    rightsReceipt: manifest.rightsReceipt,
    channel: manifest.channel,
  };
  const authored = view.createAuthoredCatalog([row()], {
    register: register(2),
    bindings: assignments,
    sourceRevision: manifest.sourceRevision,
  });
  return {
    manifest,
    input: { authored, manifestBytes, artifactBytes, approval, sha256: hash },
  };
}

test("synthetic approved artifact requires exact bytes, matching approval and verified authored identity", () => {
  assert.equal(
    typeof view.resolveApprovedRelease,
    "function",
    "missing independent release gate",
  );
  const { manifest, input } = release();
  const result = view.resolveApprovedRelease(input);
  assert.equal(result.kind, "published-artifact");
  assert.equal(result.specimenId, identityId);
  assert.equal(result.artifactSha256, manifest.artifactSha256);
  assert.equal(result.manifestSha256, input.approval.manifestSha256);
  assert.equal(result.profile, manifest.profile);
  assert.deepEqual(view.publishedArtifacts, []);
  assert.throws(
    () => view.resolveApprovedRelease({ ...input, approval: undefined }),
    /approval/i,
  );
  assert.throws(
    () =>
      view.resolveApprovedRelease({
        ...input,
        manifestBytes: Buffer.concat([input.manifestBytes, Buffer.from(" ")]),
      }),
    /manifest digest/i,
  );
  const changed = Buffer.from(input.artifactBytes);
  changed[0] ^= 1;
  assert.throws(
    () => view.resolveApprovedRelease({ ...input, artifactBytes: changed }),
    /artifact digest/i,
  );
  assert.throws(
    () =>
      view.resolveApprovedRelease({
        ...input,
        authored: view.createAuthoredCatalog([row()]),
      }),
    /verified authored identity/i,
  );
});

test("single exact digest cannot authorize a wrong profile, rights, channel or target-only identity", () => {
  const { manifest, input } = release();
  for (const [field, value, error] of [
    ["profile", "other-profile", /profile/i],
    ["compilerVersion", "other-compiler", /compilerVersion/i],
    ["artifactVersion", "other-version", /artifactVersion/i],
    ["rightsReceipt", "no-rights", /rightsReceipt/i],
    ["channel", "not-approved", /channel/i],
    ["sourceRevision", "a".repeat(40), /sourceRevision/i],
    ["identityRevision", 1, /verified authored identity/i],
    ["specimenId", "target-only", /verified authored identity/i],
    ["slug", targetOne.taxonId, /verified authored identity/i],
    ["slug", alphaAlias, /verified authored identity/i],
  ]) {
    const bytes = encode({ ...manifest, [field]: value });
    const approval = { ...input.approval, manifestSha256: hash(bytes) };
    assert.throws(
      () =>
        view.resolveApprovedRelease({
          ...input,
          approval,
          manifestBytes: bytes,
        }),
      error,
    );
  }
});

test("approval source must match the validated authored snapshot and not a forged lookup", () => {
  const { input } = release();
  const stale = view.createAuthoredCatalog([row()], {
    register: register(2),
    bindings: assignments,
    sourceRevision: "d".repeat(40),
  });
  assert.throws(
    () => view.resolveApprovedRelease({ ...input, authored: stale }),
    /sourceRevision.*authored/i,
  );
  assert.throws(
    () =>
      view.resolveApprovedRelease({
        ...input,
        authored: { ...input.authored },
      }),
    /identity projection/i,
  );
});

test("an authored source revision must be a primitive exact digest", () => {
  const revision = "a".repeat(40);
  const evidence = { register: register(2), bindings: assignments };
  for (const sourceRevision of [
    [revision],
    new String(revision),
    { toString: () => revision },
  ]) {
    assert.throws(
      () =>
        view.createAuthoredCatalog([row()], { ...evidence, sourceRevision }),
      /sourceRevision.*exact source digest/i,
    );
  }
  assert.equal(
    view.createAuthoredCatalog([row()], {
      ...evidence,
      sourceRevision: revision,
    }).sourceRevision,
    revision,
  );
});
