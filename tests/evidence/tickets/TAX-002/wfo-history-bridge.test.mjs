import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { auditHistoricalWfoBindings as bridge } from "./wfo-history-bridge.mjs";

const emitted = process.env.LC_TAXONOMY_EMITTED === "1";
const api = await import(
  emitted
    ? "../../../../packages/taxonomy/dist/index.js"
    : "../../../../packages/taxonomy/src/index.ts"
);
const historicalCatalog = JSON.parse(
  readFileSync(new URL("../BAS-001/inventory.json", import.meta.url), "utf8"),
).catalog.map(({ slug }) => slug);

const route = "tax002-private-synthetic-specimen";
const specimenId = "fixture-only:lc-stable-specimen-v1";
const alias = "tax002-private-synthetic-legacy";
const proof = "fixture://tax002-wholly-synthetic-source";
const first = {
  authority: "WFO",
  version: "synthetic-wfo-v1",
  identifier: "fixture-only:wfo-route-a",
};
const second = {
  authority: "POWO",
  version: "synthetic-powo-v1",
  identifier: "fixture-only:powo-route-b",
};

function envelope(revision) {
  const assertions = [
    {
      id: "fixture-wfo-assertion",
      source: first,
      statement:
        "Invented WFO treatment; not a taxonomic assertion about a real plant.",
      provenance: proof,
    },
    {
      id: "fixture-powo-assertion",
      source: second,
      statement:
        "Invented POWO treatment; not a taxonomic assertion about a real plant.",
      provenance: proof,
    },
  ].slice(0, revision);
  const treatments = assertions.map((a, i) => ({
    id: "fixture-treatment-" + i,
    assertion: a.id,
    source: a.source,
    versionMeaning: "synthetic-release",
    acceptedName:
      i === 0 ? "Invented treatment alpha" : "Invented treatment beta",
    synonyms: {
      status: "unknown",
      reason: "Synthetic treatment has no real synonym evidence.",
    },
    provenance: proof,
  }));
  const conflicts =
    revision === 1
      ? []
      : [
          {
            id: "fixture-unresolved-conflict",
            assertions: assertions.map((a) => a.id),
            status: "unresolved",
            reason:
              "Different synthetic source treatments, with no selected authority.",
          },
        ];
  return {
    schema: api.IDENTITY_ENVELOPE_SCHEMA,
    kind: "authored-specimen",
    history: {
      revision,
      specimen: { id: specimenId, slug: route },
      assertions,
      conflicts,
      assets: [],
    },
    treatments,
    identity:
      revision === 1
        ? { status: "source-qualified", treatments: [treatments[0].id] }
        : { status: "conflicted", conflicts: [conflicts[0].id] },
  };
}

function version(revision) {
  const raw = structuredClone(
    api.migrateIdentityEnvelopeV1(envelope(revision)),
  );
  raw.aliases = {
    status: "declared",
    rows: [
      {
        id: "fixture-historical-alias",
        alias,
        status: "resolved",
        specimenId,
        provenance: proof,
      },
    ],
  };
  return JSON.parse(api.serializeIdentityRegister(raw));
}

function input() {
  return {
    previous: version(1),
    current: version(2),
    assignments: [{ slug: route, specimenId }],
    candidateSlugs: [route, ...historicalCatalog],
  };
}

test("reads the supplied historical register with the actual TAX-001 API", () => {
  const i = input();
  const a = api.readIdentityRegister(i.previous);
  const b = api.validateIdentityRegisterTransition(i.previous, i.current);
  assert.equal(
    api.serializeIdentityRegister(a),
    api.serializeIdentityRegister(i.previous),
  );
  assert.equal(
    api.serializeIdentityRegister(b),
    api.serializeIdentityRegister(i.current),
  );
  assert.equal(b.records[0].identity.status, "conflicted");
  assert.equal(
    a.records[0].history.specimen.id,
    b.records[0].history.specimen.id,
  );
});

test("retains the explicit synthetic ID, route, alias and separate source triples", () => {
  const i = input();
  const before = structuredClone(i);
  const result = bridge(i);
  assert.deepEqual(i, before);
  assert.equal(result.schema, "lc-tax002-historical-binding-witness/1");
  const declared = result.routes.find((x) => x.slug === route);
  assert.equal(declared.specimenId, specimenId);
  assert.equal(declared.status, "explicit-historical-binding");
  assert.deepEqual(declared.previousSources, [first]);
  assert.deepEqual(declared.currentSources, [first, second]);
  assert.deepEqual(
    [declared.previousIdentity, declared.currentIdentity],
    ["source-qualified", "conflicted"],
  );
  assert.deepEqual(result.retainedAliases, [
    {
      alias,
      lookup: { status: "resolved", specimenId },
    },
  ]);
});

test("all baseline catalog routes stay explicit and unbound, distinct from the synthetic route", () => {
  const i = input();
  assert.equal(historicalCatalog.length, 87);
  assert(
    !historicalCatalog.includes(route) && !historicalCatalog.includes(alias),
  );
  const result = bridge(i);
  assert.equal(result.routes.length, 88);
  for (const slug of historicalCatalog) {
    assert.deepEqual(
      result.routes.find((entry) => entry.slug === slug),
      {
        slug,
        status: "unbound-no-verified-stable-lc-id",
        specimenId: null,
      },
    );
  }
  const reordered = { ...i, candidateSlugs: [...i.candidateSlugs].reverse() };
  assert.deepEqual(bridge(reordered), result);
});

test("does not normalize, mint or substitute an identifier on unmatched explicit assignments", () => {
  for (const binding of [
    { slug: route, specimenId: "fixture-only:other" },
    { slug: alias, specimenId },
    { slug: "rose", specimenId },
    { slug: route.toUpperCase(), specimenId },
  ]) {
    const i = input();
    i.assignments = [binding];
    assert.throws(
      () => bridge(i),
      /canonical|candidate slug|explicit historical/,
    );
  }
});

test("rejects missing historical assignment, duplicate assignment and repeated candidate route", () => {
  const i = input();
  assert.throws(
    () => bridge({ ...i, assignments: [] }),
    /missing explicit historical assignment/,
  );
  assert.throws(
    () => bridge({ ...i, assignments: [...i.assignments, ...i.assignments] }),
    /duplicate assignment/,
  );
  assert.throws(
    () =>
      bridge({
        ...i,
        assignments: [...i.assignments, { slug: "rose", specimenId }],
      }),
    /duplicate assignment/,
  );
  assert.throws(
    () => bridge({ ...i, candidateSlugs: [...i.candidateSlugs, route] }),
    /duplicate candidate slug/,
  );
  assert.throws(
    () =>
      bridge({
        ...i,
        candidateSlugs: [...i.candidateSlugs].filter((x) => x !== route),
      }),
    /candidate slug/,
  );
});

test("rejects individually well-formed rewrites of earlier source, slug or alias history", () => {
  const edits = [
    (i) => {
      const spelling = "fixture-only:rewritten-wfo";
      i.current.records[0].history.assertions[0].source.identifier = spelling;
      i.current.records[0].treatments[0].source.identifier = spelling;
      i.current.treatmentLinks[0].source.identifier = spelling;
    },
    (i) => {
      i.current.records[0].history.specimen.slug = "fixture-rewritten-route";
    },
    (i) => {
      i.current.aliases.rows[0].alias = "fixture-rewritten-alias";
    },
  ];
  for (const edit of edits) {
    const i = input();
    edit(i);
    assert(api.readIdentityRegister(i.current));
    assert.throws(() => bridge(i), TypeError);
  }
});

test("rejects removal or substitution of the historical specimen despite new valid data", () => {
  const missing = input();
  missing.current.records[0].history.specimen.id = "fixture-only:substitute";
  missing.current.treatmentLinks.forEach((link) => {
    link.ownerId = "fixture-only:substitute";
  });
  missing.current.aliases.rows[0].specimenId = "fixture-only:substitute";
  assert(api.readIdentityRegister(missing.current));
  assert.throws(() => bridge(missing), /missing or retyped identity/);
});
