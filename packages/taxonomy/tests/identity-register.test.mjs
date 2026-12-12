import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const emitted = process.env.LC_TAXONOMY_EMITTED === "1";
const api = await import(emitted ? "../dist/index.js" : "../src/index.ts");
const load = (name) =>
  readFileSync(new URL("./fixtures/" + name + ".json", import.meta.url));
const fixture = JSON.parse(load("identity-register"));
const historic = () =>
  JSON.parse(load("source-qualified-records")).examples.map((x) => x.envelope);
const copy = structuredClone;
const invoke =
  (name) =>
  (...args) => {
    assert.equal(typeof api[name], "function", name + " absent");
    return api[name](...args);
  };
const read = invoke("readIdentityRegister"),
  migrate = invoke("migrateIdentityEnvelopeV1"),
  write = invoke("serializeIdentityRegister"),
  advance = invoke("validateIdentityRegisterTransition"),
  lookup = invoke("lookupIdentityRoute");
function archive() {
  const { bundle: roles } = JSON.parse(load("specimen-roles"));
  const {
    observationAddition: { individual, reference },
    ledger,
  } = JSON.parse(load("trait-evidence"));
  roles.envelope.history.revision++;
  roles.references.push(reference);
  roles.observedIndividuals.push(individual);
  return {
    ...JSON.parse(load("organ-corrections")).archive,
    ledger: { ...ledger, roles },
  };
}
function input() {
  const a = archive();
  const x = copy(migrate([...historic(), a.ledger.roles.envelope]));
  for (const [i, row] of x.treatmentLinks.entries())
    row.declarations.push(copy(fixture.dispositions[i]));
  x.aliases = copy(fixture.aliases);
  x.attachments.push(a);
  return x;
}
const declaration = (x, n) => x.treatmentLinks[n].declarations[0];
const rank = (x) => declaration(x, 3).rank;
const alias = (x) => x.aliases.rows[0];
const ambiguous = (x) => x.aliases.rows[1];
const attached = (x) => x.attachments[0];
function signed(x, value) {
  const r = attached(x).ledger.roles,
    v = r.variants[0];
  v.default = value;
  r.references.find((a) => a.id === v.specificationRef).claim.default = value;
}
function bump(x) {
  x.records[4].history.revision++;
  attached(x).ledger.roles.envelope.history.revision++;
}
test("version 1 persisted bytes migrate without assigning a rank, backbone, route or identity", () => {
  const v1 = historic(),
    before = copy(v1);
  assert.equal(
    createHash("sha256").update(load("source-qualified-records")).digest("hex"),
    fixture.predecessorSha256,
  );
  assert.equal(v1.length, 4);
  const r = migrate(v1);
  assert.equal(r.schema, "lc-taxonomy-identity-register/2");
  assert.equal(r.schema, api.IDENTITY_REGISTER_SCHEMA);
  assert.deepEqual(v1, before);
  assert.deepEqual(r.records, v1);
  assert.deepEqual(r.attachments, []);
  assert.deepEqual(r.aliases, { status: "not-recorded" });
  assert.equal(r.treatmentLinks.length, 3);
  for (const t of r.treatmentLinks) {
    assert.deepEqual(t.baseline, {
      backbone: "legacy-unclassified",
      edition: "not-recorded",
      rank: "not-recorded",
    });
    assert.deepEqual(t.declarations, []);
  }
  assert.deepEqual(
    r.treatmentLinks.map((t) => [t.ownerId, t.treatmentId, t.assertionId]),
    [
      [
        "specimen:example-003",
        "treatment:fixture-wfo",
        "assertion:fixture-wfo",
      ],
      [
        "specimen:example-003",
        "treatment:fixture-powo",
        "assertion:fixture-powo",
      ],
      ["target:synthetic", null, null],
    ],
  );
  for (const old of v1) assert.deepEqual(migrate(old).records, [old]);
  const bytes = write(r);
  assert.equal(write(JSON.parse(bytes)), bytes);
  assert.deepEqual(read(JSON.parse(bytes)), r);
  assert.deepEqual(JSON.parse(bytes).records, before);
  v1[2].history.assertions[0].statement = "obsolete";
  assert.deepEqual(r.records, before);
});
test("classification requires a separate declaration; disagreements remain disagreements", () => {
  const x = input(),
    before = copy(x),
    r = advance(migrate(x.records), x);
  assert.deepEqual(r, before);
  assert.deepEqual(r.records.slice(0, 4), historic());
  assert.deepEqual(
    r.records.slice(0, 3).map((e) => e.identity.status),
    ["unresolved", "unresolved", "conflicted"],
  );
  assert.equal(declaration(r, 0).edition.kind, "dataset-release");
  assert.equal(declaration(r, 1).edition.kind, "reviewed-as-of");
  assert.equal(declaration(r, 1).rank.status, "unknown");
  assert.equal(declaration(r, 2).rank.literal, "synthetic test group");
  assert.equal(rank(r).value, "variety");
  assert.equal(r.records[3].implemented, false);
  assert.equal(r.records[3].downloadable, false);
  assert.equal(r.records[4].history.assets.length, 2);
  assert.deepEqual(attached(r), api.readOrganCorrectionArchive(archive()));
  function frozen(v) {
    if (v && typeof v === "object") {
      assert(Object.isFrozen(v));
      Object.values(v).forEach(frozen);
    }
  }
  frozen(r);
  alias(x).alias = "else";
  rank(x).literal = "form";
  attached(x).sources[0].provenance = "else";
  assert.deepEqual(r, before);
});
test("lookup is exact, case-sensitive, local and does not pick a candidate", () => {
  const x = input();
  assert.deepEqual(lookup(x, "rose"), {
    status: "canonical",
    specimenId: "specimen:fixture-rose",
  });
  assert.deepEqual(lookup(x, "lily"), {
    status: "canonical",
    specimenId: "specimen:example-002",
  });
  assert.deepEqual(lookup(x, "legacy-sample"), {
    status: "resolved",
    specimenId: "specimen:fixture-rose",
  });
  const result = lookup(x, "legacy-pair");
  assert.deepEqual(result, {
    status: "ambiguous",
    candidates: ambiguous(x).candidates,
  });
  assert(Object.isFrozen(result) && Object.isFrozen(result.candidates));
  assert(!Object.hasOwn(result, "specimenId"));
  for (const route of [
    "Rose",
    "LEGACY-SAMPLE",
    "target:synthetic",
    "specimen:fixture-rose",
    "Agave amica",
    "Synthetic test alias",
    "legacy-sample ",
  ])
    assert.deepEqual(lookup(x, route), { status: "not-found" });
  assert.deepEqual(lookup(migrate(historic()), "legacy-sample"), {
    status: "not-found",
  });
});
test("signed zero survives register persistence in nested legacy role values but not neutral corrections", () => {
  const x = input();
  signed(x, JSON.parse("-0"));
  const bytes = write(x),
    reloaded = read(JSON.parse(bytes));
  assert.deepEqual(reloaded, x);
  assert.equal(write(reloaded), bytes);
  assert(Object.is(attached(reloaded).ledger.roles.variants[0].default, -0));
  assert.notDeepEqual(JSON.parse(JSON.stringify(x)), x);
  const next = copy(reloaded);
  bump(next);
  signed(next, 0);
  assert.deepEqual(read(next), next);
  assert.throws(() => advance(reloaded, next), TypeError);
});
test("typed child archives individually round-trip without copying evidence into identity", () => {
  for (const child of [(a) => a.ledger.roles, (a) => a.ledger, (a) => a]) {
    const x = input();
    x.attachments = [child(attached(x))];
    assert.deepEqual(read(JSON.parse(write(x))), x);
    const y = copy(x);
    y.records[4].history.revision++;
    const r = attached(y),
      roles = r.ledger?.roles ?? r.roles ?? r;
    roles.envelope.history.revision++;
    assert.deepEqual(advance(x, y), y);
  }
});
test("cross-schema calls fail; the public unversioned history is not a v1 envelope", () => {
  const old = historic(),
    v2 = migrate(old);
  for (const invalid of [
    [],
    Array(1),
    null,
    v2,
    old[0].history,
    { ...old[0], schema: "future" },
    { ...old[1], extra: true },
    [...old, v2],
    [old[0], old[0]],
    { ...old[3], implemented: true },
    JSON.parse(load("source-qualified-records")),
  ])
    assert.throws(() => migrate(invalid), TypeError);
  for (const invalid of [
    old,
    old[0],
    v2.records[0].history,
    { ...v2, schema: "future" },
    { ...v2, aliases: { status: "not-recorded", rows: [] } },
  ])
    assert.throws(() => read(invalid), TypeError);
});
test("deterministic field order and source-local keys do not become global lookup IDs", () => {
  const x = input();
  const flipped = (v) =>
    Array.isArray(v)
      ? v.map(flipped)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.entries(v)
              .reverse()
              .map(([k, a]) => [k, flipped(a)]),
          )
        : v;
  assert.equal(write(x), write(flipped(x)));
  const y = copy(x.records[3]);
  y.id = "target:second";
  x.records.push(y);
  x.treatmentLinks.push(...copy(migrate(y).treatmentLinks));
  assert.deepEqual(read(x), x);
});
const invalid = {
  "unsupported schema": (x) => (x.schema = "lc-taxonomy-identity-register/3"),
  "missing records": (x) => (x.records = []),
  "duplicate specimen": (x) => x.records.push(x.records[1]),
  "duplicate slug": (x) => (x.records[0].history.specimen.slug = "lily"),
  "canonical name takes prior stable target ID": (x) =>
    (x.records[0].history.specimen.slug = "target:synthetic"),
  "canonical name takes later stable target ID": (x) => {
    x.records.reverse();
    x.records.at(-1).history.specimen.slug = "target:synthetic";
  },
  "cross-owner ID": (x) =>
    (x.records[1].history.specimen.id = x.records[2].history.assertions[0].id),
  "silent normalization of canonical name": (x) =>
    (x.records[1].history.specimen.slug = " lily"),
  "dangling treatment": (x) => (x.treatmentLinks[0].treatmentId = "else"),
  "wrong linked owner": (x) =>
    (x.treatmentLinks[0].ownerId = x.records[1].history.specimen.id),
  "wrong linked assertion": (x) =>
    (x.treatmentLinks[0].assertionId = x.treatmentLinks[1].assertionId),
  "extra target assertion": (x) =>
    (x.treatmentLinks[2].assertionId = "invented"),
  "missing link": (x) => x.treatmentLinks.pop(),
  "duplicated link": (x) => (x.treatmentLinks[1] = x.treatmentLinks[0]),
  "link source": (x) => (x.treatmentLinks[0].source.identifier = "wrong"),
  "link provenance": (x) => (x.treatmentLinks[0].provenance = "wrong"),
  "rewrite legacy default": (x) =>
    (x.treatmentLinks[0].baseline.rank = "species"),
  "two values for same disposition": (x) =>
    x.treatmentLinks[2].declarations.push({ ...declaration(x, 2), id: "new" }),
  "duplicate declaration": (x) => (declaration(x, 3).id = declaration(x, 2).id),
  "foreign authority": (x) => (declaration(x, 0).source.authority = "POWO"),
  "identifier substitution": (x) =>
    (declaration(x, 1).source.identifier = "wfo-0001425429"),
  "version substitution": (x) =>
    (declaration(x, 1).source.version = "2026-10-14"),
  "changed provenance": (x) => (declaration(x, 0).provenance = "wrong"),
  "pinned as review": (x) =>
    (declaration(x, 0).edition.kind = "reviewed-as-of"),
  "review as release": (x) =>
    (declaration(x, 1).edition.kind = "dataset-release"),
  "wrong time": (x) => (declaration(x, 1).edition.value = "2026-10-31"),
  "wrong disposition": (x) => (declaration(x, 1).backbone = "pinned-inventory"),
  "synthetic release as real": (x) =>
    (declaration(x, 3).backbone = "separately-cited"),
  "unknown rank has a value": (x) => (declaration(x, 0).rank.value = "species"),
  "unknown rank lacks reason": (x) => (declaration(x, 0).rank.reason = ""),
  "rank lacks source": (x) => delete rank(x).source,
  "rank lacks locus": (x) => (rank(x).locus = " "),
  "rank crosses authority": (x) => (rank(x).source.authority = "WFO"),
  "rank crosses source ID": (x) => (rank(x).source.identifier = "else"),
  "rank crosses provenance": (x) => (rank(x).provenance = "else"),
  "known rank mismatched literal": (x) => (rank(x).literal = "species"),
  "cultivar not formal variety": (x) =>
    (rank(x).value = rank(x).literal = "cultivar"),
  "unmapped rank not guessed": (x) => (declaration(x, 2).rank.value = "family"),
  "unmapped cannot be empty": (x) => (declaration(x, 2).rank.literal = ""),
  "known literal cannot be marked unmapped": (x) =>
    (declaration(x, 2).rank.literal = "species"),
  "unrecorded aliases with rows": (x) => (x.aliases.status = "not-recorded"),
  "empty declared list": (x) => (x.aliases.rows = []),
  "alias equals canonical": (x) => (alias(x).alias = "lily"),
  "alias equals stable ID": (x) => (alias(x).alias = "specimen:fixture-rose"),
  "alias equals target": (x) => (alias(x).alias = "target:synthetic"),
  "alias equals alias ID": (x) => (alias(x).alias = ambiguous(x).id),
  "alias ID equals stable ID": (x) => (alias(x).id = "specimen:example-002"),
  "alias ID equals declaration": (x) => (alias(x).id = declaration(x, 0).id),
  "alias ID equals nested correction": (x) =>
    (alias(x).id = attached(x).corrections[0].id),
  "alias ID equals nested claim": (x) =>
    (alias(x).id = attached(x).ledger.claims[0].id),
  "alias ID equals nested observation": (x) =>
    (alias(x).id = attached(x).ledger.roles.observedIndividuals[0].id),
  "alias ID equals canonical": (x) => (alias(x).id = "lily"),
  "alias ID duplicate": (x) => (alias(x).id = ambiguous(x).id),
  "alias spelling duplicate": (x) => (alias(x).alias = ambiguous(x).alias),
  "alias lacks provenance": (x) => (alias(x).provenance = ""),
  "dangling resolution": (x) => (alias(x).specimenId = "missing"),
  "target resolution": (x) => (alias(x).specimenId = "target:synthetic"),
  "target candidate": (x) => (ambiguous(x).candidates[0] = "target:synthetic"),
  "unknown candidate": (x) => (ambiguous(x).candidates[1] = "ghost"),
  "duplicate candidate": (x) =>
    (ambiguous(x).candidates[1] = ambiguous(x).candidates[0]),
  "singleton ambiguity": (x) => ambiguous(x).candidates.pop(),
  "hidden winner": (x) => (ambiguous(x).specimenId = alias(x).specimenId),
  "ambiguous resolution": (x) =>
    (alias(x).candidates = ambiguous(x).candidates),
  "unknown alias status": (x) => (alias(x).status = "redirect"),
  "renderer in rank": (x) => (rank(x).mesh = {}),
  "renderer in route": (x) => (alias(x).renderer = {}),
  "unknown child": (x) => (attached(x).schema = "future"),
  "child has wrong specimen revision": (x) => x.records[4].history.revision++,
  "child has wrong envelope": (x) =>
    (attached(x).ledger.roles.envelope.history.specimen.slug = "different"),
  "second child tree for one owner": (x) =>
    x.attachments.push(attached(x).ledger),
  "noncanonical lower bound": (x) =>
    (attached(x).corrections[0].healthy.gainBounds[0] = -0),
  "noncanonical default": (x) =>
    (attached(x).corrections[0].healthy.defaults.organ = -0),
  "sparse array": (x) => delete x.treatmentLinks[1],
  "metadata getter": (x) =>
    Object.defineProperty(rank(x), "literal", {
      enumerable: true,
      get() {
        assert.fail("rank getter called");
      },
    }),
  "alias getter": (x) =>
    Object.defineProperty(alias(x), "status", {
      enumerable: true,
      get() {
        assert.fail("alias getter called");
      },
    }),
};
for (const spelling of [
  "",
  " ",
  " rose",
  "rose ",
  "rose\t",
  "..",
  ".",
  "x/y",
  "x\\y",
  "x?y",
  "x#y",
  "x%2Fy",
  "x\u0000y",
  "x\ny",
])
  invalid["unsafe route " + JSON.stringify(spelling)] = (x) =>
    (alias(x).alias = spelling);
for (const [label, mutate] of Object.entries(invalid))
  test("register rejects " + label, () => {
    const x = input();
    mutate(x);
    assert.throws(() => read(x), TypeError);
    assert.throws(() => write(x), TypeError);
  });
const rewrites = {
  "dropped envelope": (y) => y.records.splice(1, 1),
  "target changed": (y) => (y.records[3].treatment.acceptedName = "Changed"),
  "renamed slug": (y) => {
    y.records[0].history.revision++;
    y.records[0].history.specimen.slug = "different";
  },
  "statement edited": (y) => {
    y.records[2].history.revision++;
    y.records[2].history.assertions[0].statement = "different";
  },
  "declaration removed": (y) => (y.treatmentLinks[1].declarations = []),
  "declaration replaced": (y) => (declaration(y, 1).id = "new"),
  "rank rewritten": (y) => (rank(y).value = rank(y).literal = "form"),
  "unmapped spelling rewritten": (y) =>
    (declaration(y, 2).rank.literal = "other"),
  "alias removed": (y) => y.aliases.rows.pop(),
  "all aliases removed": (y) => (y.aliases = { status: "not-recorded" }),
  "resolution repointed": (y) => (alias(y).specimenId = "specimen:example-002"),
  "alias spelling": (y) => (alias(y).alias = "renamed"),
  "alias provenance": (y) => (alias(y).provenance = "new"),
  "candidate order": (y) => ambiguous(y).candidates.reverse(),
  "candidate set": (y) => (ambiguous(y).candidates[1] = "specimen:example-003"),
  "winner manufactured": (y) => {
    const a = ambiguous(y);
    a.status = "resolved";
    a.specimenId = a.candidates[0];
    delete a.candidates;
  },
  "archive removed": (y) => (y.attachments = []),
  "archive downgraded": (y) => (y.attachments = [attached(y).ledger]),
  "base source edited": (y) => {
    bump(y);
    attached(y).sources[0].provenance = "new";
  },
  "legacy asset rewritten": (y) => {
    bump(y);
    y.records[4].history.assets[0].revision = "edited";
    attached(y).ledger.roles.envelope.history.assets[0].revision = "edited";
    attached(y).ledger.roles.assetDetails[0].revision = "edited";
  },
};
for (const [label, mutate] of Object.entries(rewrites))
  test("valid current data cannot rewrite retained history: " + label, () => {
    const x = input(),
      y = copy(x);
    if (label === "dropped envelope") y.aliases.rows.pop();
    // Both states must be valid alone. An attached variety now forbids "form" outright.
    if (label === "rank rewritten") {
      x.attachments = [];
      y.attachments = [];
    }
    mutate(y);
    assert.deepEqual(read(y), y);
    assert.throws(() => advance(x, y), TypeError);
  });
test("a new alias, declaration and envelope can be appended without normalizing prior decisions", () => {
  const x = input(),
    y = copy(x);
  x.treatmentLinks[2].declarations = [];
  x.aliases.rows.pop();
  y.records.push({
    ...copy(y.records[0]),
    history: {
      ...copy(y.records[0].history),
      specimen: { id: "specimen:another", slug: "another" },
    },
  });
  assert.deepEqual(advance(x, y), y);
  assert.deepEqual(advance(x, x), x);
});
test("typed consumer separates targets, unresolved routes and evidence without inferred authority", () => {
  const ts = createRequire(import.meta.url)("typescript");
  const file = fileURLToPath(
    new URL("../register-consumer.mts", import.meta.url),
  );
  const specifier = emitted ? "./dist/index.js" : "./src/index.ts";
  const code = `import {migrateIdentityEnvelopeV1,readIdentityRegister,serializeIdentityRegister,validateIdentityRegisterTransition,lookupIdentityRoute,type IdentityRegister,type IdentityEnvelope} from '${specifier}';
 declare const raw:unknown;const old:IdentityRegister=migrateIdentityEnvelopeV1(raw);
 const current:IdentityRegister=readIdentityRegister(raw);
 const bytes:string=serializeIdentityRegister(validateIdentityRegisterTransition(old,current));void bytes;
 for(const e of current.records){
  const row:IdentityEnvelope=e;void row;
  // @ts-expect-error standalone targets have no authored history
  if(e.kind==="taxonomy-target")e.history;
 }
 const found=lookupIdentityRoute(current,"legacy-pair");
 if(found.status==="ambiguous"){
  const ids:readonly string[]=found.candidates;void ids;
  // @ts-expect-error no winner
  found.specimenId;
  // @ts-expect-error decisions cannot be repointed
  found.candidates.push("else");
 }
 for(const link of current.treatmentLinks)for(const d of link.declarations){
  // @ts-expect-error unknown or unmapped rank has no guessed value
  if(d.rank.status!=="known")d.rank.value;
  // @ts-expect-error no inferred publication grant
  d.permission;
 }
 `;
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    lib: ["lib.es2022.d.ts"],
    types: [],
    strict: true,
    noUncheckedIndexedAccess: true,
    exactOptionalPropertyTypes: true,
    skipLibCheck: false,
    noEmit: true,
    allowImportingTsExtensions: true,
  };
  const host = ts.createCompilerHost(options),
    loadFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, ...args) =>
    name === file
      ? ts.createSourceFile(name, code, version, true)
      : loadFile(name, version, ...args);
  const program = ts.createProgram([file], options, host);
  assert(
    program.getSourceFile(
      fileURLToPath(
        new URL(
          emitted ? "../dist/index.d.ts" : "../src/index.ts",
          import.meta.url,
        ),
      ),
    ),
  );
  if (emitted)
    assert(
      !program.getSourceFile(
        fileURLToPath(new URL("../src/index.ts", import.meta.url)),
      ),
    );
  assert.deepEqual(
    ts
      .getPreEmitDiagnostics(program)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
    [],
  );
});

// A rank on a treatment is a declaration, not something to infer from the role.
for (const [kind, select] of Object.entries({
  roles: (a) => a.ledger.roles,
  ledger: (a) => a.ledger,
  correction: (a) => a,
})) {
  function fixtureWithChild() {
    const x = input();
    x.attachments = [select(attached(x))];
    return x;
  }
  for (const value of ["family", "genus", "species", "subspecies", "form"]) {
    test(
      "variety rank agreement: " +
        kind +
        " cannot contradict its exact treatment with " +
        value,
      () => {
        const x = fixtureWithChild();
        rank(x).literal = rank(x).value = value;
        const beforeRank = copy(x),
          beforeAttachment = copy(x);
        beforeRank.treatmentLinks[3].declarations = [];
        beforeAttachment.attachments = [];
        assert.deepEqual(read(beforeRank), beforeRank);
        assert.deepEqual(read(beforeAttachment), beforeAttachment);
        assert.throws(() => advance(beforeRank, x), TypeError);
        assert.throws(() => advance(beforeAttachment, x), TypeError);
        assert.throws(() => read(x), TypeError);
        assert.throws(() => write(x), TypeError);
      },
    );
  }
  test(
    "variety rank agreement: " +
      kind +
      " never promotes absent, unknown or unmapped ranks",
    () => {
      const old = fixtureWithChild();
      old.treatmentLinks[3].declarations = [];
      assert.deepEqual(read(JSON.parse(write(old))), old);
      for (const status of ["known", "unknown", "unmapped"]) {
        const x = fixtureWithChild();
        if (status === "unknown")
          declaration(x, 3).rank = {
            status,
            reason: "No formal citation supplied.",
          };
        if (status === "unmapped") {
          delete rank(x).value;
          rank(x).status = status;
          rank(x).literal = "invented source rank";
        }
        assert.deepEqual(advance(old, x), x);
        assert.deepEqual(read(JSON.parse(write(x))), x);
      }
    },
  );
}
test("variety rank agreement: a different authority and treatment retain a conflicting rank without a winner", () => {
  const old = input(),
    x = copy(old);
  bump(x);
  const e = x.records[4];
  const source = {
    ...e.treatments[0].source,
    authority: "fixture-second-authority",
  };
  const provenance = "fixture://second-source";
  const assertion = "assertion:second-authority";
  const treatment = "treatment:second-authority";
  const conflict = "conflict:second-authority";
  e.history.assertions.push({
    id: assertion,
    source,
    statement: "Synthetic second authority only.",
    provenance,
  });
  e.treatments.push({
    ...copy(e.treatments[0]),
    id: treatment,
    assertion,
    source,
    provenance,
  });
  e.history.conflicts.push({
    id: conflict,
    assertions: [e.treatments[0].assertion, assertion],
    status: "unresolved",
    reason: "Independent invented concepts; no preferred source.",
  });
  e.identity = { status: "conflicted", conflicts: [conflict] };
  attached(x).ledger.roles.envelope = copy(e);
  const next = copy(migrate(e).treatmentLinks[1]);
  next.declarations.push({
    ...copy(declaration(x, 3)),
    id: "declaration:second-authority",
    source,
    provenance,
    rank: {
      ...copy(rank(x)),
      literal: "species",
      value: "species",
      source,
      provenance,
    },
  });
  x.treatmentLinks.unshift(next);
  assert.deepEqual(advance(old, x), x);
  assert.deepEqual(read(JSON.parse(write(x))), x);
});
test("variety rank agreement: cultivar and observed individual do not assign a botanical rank", () => {
  const x = input();
  const roles = attached(x).ledger.roles;
  const variety = roles.designations.find(
    (d) => d.kind === "botanical-variety",
  );
  roles.designations = roles.designations.filter((d) => d !== variety);
  roles.references = roles.references.filter(
    (r) => !variety.identificationRefs.includes(r.id),
  );
  assert(roles.designations.some((d) => d.kind === "cultivar"));
  assert(roles.observedIndividuals.length > 0);
  rank(x).literal = rank(x).value = "species";
  assert.deepEqual(read(JSON.parse(write(x))), x);
});
