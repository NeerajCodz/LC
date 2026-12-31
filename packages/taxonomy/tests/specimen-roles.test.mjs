import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
const api = await import(
  process.env.LC_TAXONOMY_EMITTED === "1"
    ? "../dist/index.js"
    : "../src/index.ts"
);
const fixture = JSON.parse(
  readFileSync(
    new URL("./fixtures/specimen-roles.json", import.meta.url),
    "utf8",
  ),
);
const previousBytes = readFileSync(
  new URL("./fixtures/source-qualified-records.json", import.meta.url),
);
const previous = JSON.parse(previousBytes);
const bundle = fixture.bundle;
const copy = (x) => structuredClone(x);
function read(value) {
  assert.equal(
    typeof api.readSpecimenRoleBundle,
    "function",
    "separate specimen-role reader is not implemented",
  );
  return api.readSpecimenRoleBundle(value);
}
function transition(before, after) {
  assert.equal(
    typeof api.validateSpecimenRoleTransition,
    "function",
    "append-only role transition is not implemented",
  );
  return api.validateSpecimenRoleTransition(before, after);
}
function wrap(envelope) {
  return {
    schema: "lc-taxonomy-specimen-roles/1",
    envelope,
    references: [],
    designations: [],
    variants: [],
    observedIndividuals: [],
    assetDetails: [],
  };
}

// Break caught: conflating a named cultivar, botanical rank, variation,
// observed plant, runtime instance or compiled artifact into one identity.
test("preserves distinct synthetic roles and exact history-asset enrichment", () => {
  const result = read(bundle);
  assert.deepEqual(result, bundle);
  assert.equal(result.designations[0].kind, "cultivar");
  assert.equal("rank" in result.designations[0], false);
  assert.equal(result.designations[1].kind, "botanical-variety");
  assert.equal(result.designations[1].rank, "variety");
  assert.equal(result.variants[0].status, "authored");
  assert.deepEqual(result.variants[0].bounds, [-0.1, 0.1]);
  assert.equal(result.observedIndividuals[0].id, "individual:synthetic");
  assert.notEqual(
    result.observedIndividuals[0].id,
    result.envelope.history.specimen.id,
  );
  assert.deepEqual(
    result.assetDetails.map((x) => x.id),
    ["asset:synthetic-text", "asset:synthetic-json"],
  );
  assert.deepEqual(
    result.assetDetails.map((x) => x.buildProfile.format),
    ["synthetic-text", "synthetic-json"],
  );
});

test("real-source fixture remains untouched with no inferred designation, individual or artifact", () => {
  assert.equal(
    createHash("sha256").update(previousBytes).digest("hex"),
    fixture.priorEnvelopeFixture.sha256,
  );
  for (const item of previous.examples.slice(0, 3)) {
    const value = wrap(item.envelope);
    const result = read(value);
    assert.deepEqual(result.envelope, item.envelope);
    for (const field of [
      "references",
      "designations",
      "variants",
      "observedIndividuals",
      "assetDetails",
    ])
      assert.deepEqual(result[field], []);
  }
  assert.equal(
    read(wrap(previous.examples[0].envelope)).envelope.identity.status,
    "unresolved",
  );
  assert.equal(
    read(wrap(previous.examples[2].envelope)).envelope.identity.status,
    "conflicted",
  );
});

test("unknown conditions, accessions and permissions stay explicit rather than becoming grants", () => {
  const result = read(bundle);
  assert.equal(result.observedIndividuals[0].conditions.status, "unknown");
  assert.equal(result.observedIndividuals[0].accession, null);
  assert.ok(result.references.every((r) => r.permission.status === "unknown"));
});

test("documented synthetic conditions and accession require the exact observation declaration", () => {
  const value = copy(bundle);
  const ref = value.references.find((x) => x.id === "ref:observation");
  ref.claim.conditions = {
    status: "documented",
    description: "Invented fixture-only controlled conditions, no capture.",
  };
  ref.claim.accession = "synthetic:accession-one";
  Object.assign(value.observedIndividuals[0], copy(ref.claim));
  assert.deepEqual(
    read(value).observedIndividuals[0].conditions,
    ref.claim.conditions,
  );
  assert.equal(
    read(value).observedIndividuals[0].accession,
    "synthetic:accession-one",
  );
});

test("finite authored variant defaults at either inclusive bound are accepted", () => {
  for (const value of [-0.1, 0.1]) {
    const input = copy(bundle);
    input.variants[0].default = value;
    input.references.find((x) => x.id === "ref:variant").claim.default = value;
    assert.equal(read(input).variants[0].default, value);
  }
});

test("outputs detach and freeze all nested role data without modifying inputs", () => {
  const input = copy(bundle);
  const output = read(input);
  input.variants[0].bounds[0] = -10;
  input.references[0].claim.designation = "changed";
  input.assetDetails[0].inputs[0].sourceRevision = "changed";
  assert.deepEqual(output, bundle);
  function frozen(value) {
    if (value && typeof value === "object") {
      assert.equal(Object.isFrozen(value), true);
      Object.values(value).forEach(frozen);
    }
  }
  frozen(output);
});

const invalid = [
  [
    "target promoted to authored role bundle",
    (x) => {
      x.envelope = copy(previous.examples[3].envelope);
    },
  ],
  [
    "unsupported role schema",
    (x) => {
      x.schema = "lc-taxonomy-specimen-roles/2";
    },
  ],
  [
    "nested renderer state",
    (x) => {
      x.references[0].claim.renderer = {};
    },
  ],
  [
    "global state",
    (x) => {
      x.camera = {};
    },
  ],
  [
    "cultivar represented as rank",
    (x) => {
      x.designations[0].rank = "cultivar";
    },
  ],
  [
    "variety rank inferred from text",
    (x) => {
      delete x.designations[1].rank;
      x.designations[1].designation = "Example var. something";
    },
  ],
  [
    "unsupported variety rank",
    (x) => {
      x.designations[1].rank = "subspecies";
    },
  ],
  [
    "missing variety source treatment",
    (x) => {
      delete x.designations[1].treatment;
    },
  ],
  [
    "dangling variety treatment",
    (x) => {
      x.designations[1].treatment = "missing";
    },
  ],
  [
    "variety name unlike its treatment",
    (x) => {
      x.designations[1].designation = "Other named variety";
    },
  ],
  [
    "missing identification refs",
    (x) => {
      x.designations[0].identificationRefs = [];
    },
  ],
  [
    "dangling identification ref",
    (x) => {
      x.designations[0].identificationRefs = ["missing"];
    },
  ],
  [
    "duplicate identification ref",
    (x) => {
      x.designations[0].identificationRefs.push("ref:cultivar");
    },
  ],
  [
    "wrong reference subject",
    (x) => {
      x.references[0].subject = "designation:variety";
    },
  ],
  [
    "wrong designation claim",
    (x) => {
      x.references[0].claim.designation = "Some other garden form";
    },
  ],
  [
    "wrong designation kind",
    (x) => {
      x.references[0].claim.kind = "botanical-variety";
    },
  ],
  [
    "wrong variety claim rank",
    (x) => {
      x.references[1].claim.rank = "species";
    },
  ],
  [
    "wrong variety claim treatment",
    (x) => {
      x.references[1].claim.treatment = "missing";
    },
  ],
  [
    "E1 label without exact naming claim",
    (x) => {
      delete x.references[0].claim;
    },
  ],
  [
    "E0 inspiration supports naming",
    (x) => {
      x.references[0].evidenceGrade = "E0";
    },
  ],
  [
    "E2-only imagery supports naming",
    (x) => {
      x.references[0].evidenceGrade = "E2";
    },
  ],
  [
    "E3 calibration alone supports naming",
    (x) => {
      x.references[0].evidenceGrade = "E3";
    },
  ],
  [
    "E4 calibration alone supports naming",
    (x) => {
      x.references[0].evidenceGrade = "E4";
    },
  ],
  [
    "missing evidence source revision",
    (x) => {
      delete x.references[0].sourceRevision;
    },
  ],
  [
    "blank evidence provenance",
    (x) => {
      x.references[0].provenance = " ";
    },
  ],
  [
    "foreign evidence specimen",
    (x) => {
      x.references[0].specimen = "other";
    },
  ],
  [
    "future evidence specimen revision",
    (x) => {
      x.references[0].specimenRevision = 2;
    },
  ],
  [
    "reference ID collides with specimen",
    (x) => {
      x.references[0].id = x.envelope.history.specimen.id;
    },
  ],
  [
    "role ID collides with treatment",
    (x) => {
      x.designations[0].id = x.envelope.treatments[0].id;
    },
  ],
  [
    "role ID collides with historical asset",
    (x) => {
      x.variants[0].id = x.envelope.history.assets[0].id;
    },
  ],
  [
    "duplicate role across kinds",
    (x) => {
      x.observedIndividuals[0].id = x.designations[0].id;
    },
  ],
  [
    "duplicate reference ID",
    (x) => {
      x.references.push(copy(x.references[0]));
    },
  ],
  [
    "unreferenced mismatched evidence",
    (x) => {
      x.references.push({ ...copy(x.references[0]), id: "ref:orphan" });
    },
  ],
  [
    "unknown permission promoted to grant",
    (x) => {
      x.references[0].permission = { status: "granted", reason: "assumed" };
    },
  ],
  [
    "foreign designation specimen",
    (x) => {
      x.designations[0].specimen = "other";
    },
  ],
  [
    "foreign variant specimen",
    (x) => {
      x.variants[0].specimen = "other";
    },
  ],
  [
    "future variant revision",
    (x) => {
      x.variants[0].specimenRevision = 2;
    },
  ],
  [
    "variant represented as measured biology",
    (x) => {
      x.variants[0].status = "measured";
    },
  ],
  [
    "unsupported variant parameter",
    (x) => {
      x.variants[0].parameter = "vertex-jitter";
    },
  ],
  [
    "unsupported variant units",
    (x) => {
      x.variants[0].units = "degrees";
    },
  ],
  [
    "variant spec wrong purpose",
    (x) => {
      x.variants[0].specificationRef = "ref:observation";
    },
  ],
  [
    "variant ref differs from declared bounds",
    (x) => {
      x.references[2].claim.bounds = [-0.2, 0.2];
    },
  ],
  [
    "foreign individual specimen study",
    (x) => {
      x.observedIndividuals[0].specimen = "other";
    },
  ],
  [
    "missing individual observation",
    (x) => {
      delete x.observedIndividuals[0].observationRef;
    },
  ],
  [
    "seed used as individual observation",
    (x) => {
      x.references[3].basis = "procedural-seed";
    },
  ],
  [
    "runtime instance used as observation",
    (x) => {
      x.observedIndividuals[0].instanceId = "instance:fixture";
    },
  ],
  [
    "wrong observed individual",
    (x) => {
      x.references[3].subject = "individual:someone-else";
    },
  ],
  [
    "unbacked accession",
    (x) => {
      x.observedIndividuals[0].accession = "made-up-accession";
    },
  ],
  [
    "unbacked conditions",
    (x) => {
      x.observedIndividuals[0].conditions = {
        status: "documented",
        description: "invented",
      };
    },
  ],
  [
    "asset details are a new unrelated ID",
    (x) => {
      x.assetDetails[0].id = "asset-detail:new-id";
    },
  ],
  [
    "duplicate asset detail enrichment",
    (x) => {
      x.assetDetails.push(copy(x.assetDetails[0]));
    },
  ],
  [
    "foreign asset specimen",
    (x) => {
      x.assetDetails[0].specimen = "other";
    },
  ],
  [
    "asset origin revision rewritten",
    (x) => {
      x.assetDetails[0].specimenRevision = 2;
    },
  ],
  [
    "artifact revision rewritten",
    (x) => {
      x.assetDetails[0].revision = "different";
    },
  ],
  [
    "missing build profile revision",
    (x) => {
      delete x.assetDetails[0].buildProfile.revision;
    },
  ],
  [
    "empty build format",
    (x) => {
      x.assetDetails[0].buildProfile.format = "";
    },
  ],
  [
    "unversioned build input",
    (x) => {
      delete x.assetDetails[0].inputs[0].sourceRevision;
    },
  ],
  [
    "build input revision mismatch",
    (x) => {
      x.assetDetails[0].inputs[0].sourceRevision = "wrong";
    },
  ],
  [
    "build input wrong subject",
    (x) => {
      x.assetDetails[0].inputs[0].reference = "ref:input-1";
    },
  ],
  [
    "no build inputs",
    (x) => {
      x.assetDetails[0].inputs = [];
    },
  ],
  [
    "missing artifact integrity",
    (x) => {
      delete x.assetDetails[0].integrity;
    },
  ],
  [
    "unsupported integrity algorithm",
    (x) => {
      x.assetDetails[0].integrity.algorithm = "none";
    },
  ],
  [
    "malformed digest declaration",
    (x) => {
      x.assetDetails[0].integrity.digest = "not-a-hash";
    },
  ],
  [
    "negative byte declaration",
    (x) => {
      x.assetDetails[0].integrity.bytes = -1;
    },
  ],
  [
    "download or publication inferred",
    (x) => {
      x.assetDetails[0].downloadable = true;
    },
  ],
];
for (const [name, mutate] of invalid)
  test(`rejects ${name}`, () => {
    const value = copy(bundle);
    mutate(value);
    assert.throws(() => read(value), TypeError);
  });
for (const [name, mutate] of [
  [
    "nonfinite lower bound",
    (x) => {
      x.bounds[0] = NaN;
    },
  ],
  [
    "infinite upper bound",
    (x) => {
      x.bounds[1] = Infinity;
    },
  ],
  [
    "reversed bounds",
    (x) => {
      x.bounds = [0.1, -0.1];
    },
  ],
  [
    "out-of-range default",
    (x) => {
      x.default = 0.2;
    },
  ],
  [
    "nonfinite default",
    (x) => {
      x.default = NaN;
    },
  ],
])
  test(`rejects ${name} even when evidence repeats it`, () => {
    const value = copy(bundle);
    mutate(value.variants[0]);
    Object.assign(value.references[2].claim, {
      bounds: copy(value.variants[0].bounds),
      default: value.variants[0].default,
    });
    assert.throws(() => read(value), TypeError);
  });

test("advancing identity retains old artifact origins and every prior role/ref", () => {
  const after = copy(bundle);
  const source = {
    authority: "synthetic-later-authority",
    version: "example-2",
    identifier: "synthetic:later",
  };
  const assertion = {
    id: "assertion:synthetic-later",
    source,
    statement: "Invented later conflicting treatment, no authority winner.",
    provenance: "fixture://synthetic-later",
  };
  const conflict = {
    id: "conflict:synthetic-later",
    assertions: ["assertion:synthetic-variety", assertion.id],
    status: "unresolved",
    reason:
      "Explicit synthetic disagreement, old roles remain historical declarations.",
  };
  after.envelope.history = api.appendIdentityRevision(bundle.envelope.history, {
    assertions: [assertion],
    conflicts: [conflict],
    assets: [],
  });
  after.envelope.treatments.push({
    id: "treatment:synthetic-later",
    assertion: assertion.id,
    source,
    versionMeaning: "synthetic-release",
    acceptedName: "Synthetic later name",
    synonyms: { status: "unknown", reason: "No synonym claim." },
    provenance: assertion.provenance,
  });
  after.envelope.identity = { status: "conflicted", conflicts: [conflict.id] };
  const saved = transition(bundle, after);
  assert.equal(saved.envelope.history.revision, 2);
  assert.equal(saved.envelope.identity.status, "conflicted");
  assert.equal(
    saved.envelope.treatments[1].acceptedName,
    "Synthetic later name",
  );
  assert.equal(saved.envelope.history.specimen.slug, "synthetic-study");
  assert.ok(saved.assetDetails.every((a) => a.specimenRevision === 1));
  for (const key of [
    "references",
    "designations",
    "variants",
    "observedIndividuals",
    "assetDetails",
  ])
    assert.deepEqual(saved[key], bundle[key]);
});
for (const field of [
  "references",
  "designations",
  "variants",
  "observedIndividuals",
  "assetDetails",
]) {
  test(`rejects historical ${field} removal during a transition`, () => {
    const after = copy(bundle);
    after.envelope.history.revision++;
    const removed = after[field].pop();
    if (field === "references") {
      for (const key of [
        "designations",
        "variants",
        "observedIndividuals",
        "assetDetails",
      ])
        after[key] = after[key].filter((x) => x.id !== removed.subject);
    } else
      after.references = after.references.filter(
        (x) => x.subject !== removed.id,
      );
    assert.deepEqual(read(after), after);
    assert.throws(() => transition(bundle, after), TypeError);
  });
}
test("historical role rewrite is rejected even when its matching reference is rewritten too", () => {
  const after = copy(bundle);
  after.envelope.history.revision++;
  after.designations[0].designation = "New synthetic name";
  after.references[0].claim.designation = "New synthetic name";
  assert.deepEqual(
    read(after).designations[0].designation,
    "New synthetic name",
  );
  assert.throws(() => transition(bundle, after), TypeError);
});
test("role ordering may change without changing history values", () => {
  const after = copy(bundle);
  after.envelope.history.revision++;
  for (const key of [
    "references",
    "designations",
    "variants",
    "observedIndividuals",
    "assetDetails",
  ])
    after[key].reverse();
  assert.deepEqual(transition(bundle, after), after);
});
test("digest witnesses are explicitly tiny synthetic bytes, not published botanical exports", () => {
  const parsed = read(bundle);
  for (const payload of fixture.syntheticArtifactPayloads) {
    const data = Buffer.from(payload.utf8);
    const detail = parsed.assetDetails.find((a) => a.id === payload.asset);
    assert.equal(detail.integrity.bytes, data.length);
    assert.equal(
      detail.integrity.digest,
      createHash("sha256").update(data).digest("hex"),
    );
  }
  assert.equal(fixture.synthetic, true);
});
test("variant keeps pinned synthetic bounds and units without claiming biology or schema migration", () => {
  const pin = fixture.authoredVariantPlan;
  const cwd = fileURLToPath(new URL("../../../", import.meta.url));
  const bytes = execFileSync(
    "git",
    ["--no-replace-objects", "show", `${pin.commit}:${pin.path}`],
    { cwd },
  );
  assert.equal(
    createHash("sha1")
      .update(`blob ${bytes.length}\0`)
      .update(bytes)
      .digest("hex"),
    pin.blob,
  );
  const original = JSON.parse(
    execFileSync(
      "python",
      [
        "-c",
        'import ast,json,sys;t=ast.parse(sys.stdin.read());f=next(x for x in t.body if isinstance(x,ast.FunctionDef) and x.name=="fixture");r=next(x for x in f.body if isinstance(x,ast.Return));d={k.value:v for k,v in zip(r.value.keys,r.value.values)};print(json.dumps(ast.literal_eval(d["variant"])))',
      ],
      { input: bytes, encoding: "utf8" },
    ),
  );
  const variant = read(bundle).variants[0];
  assert.deepEqual(variant.bounds, original.bounds);
  assert.equal(variant.units, original.units);
  assert.equal(variant.default, 0);
  assert.equal(variant.status, "authored");
});

test("a new revision can append an explicitly identified role and its exact support without rewriting old roles", () => {
  const after = copy(bundle);
  after.envelope.history.revision++;
  const variant = {
    ...copy(bundle.variants[0]),
    id: "variant:synthetic-later",
    specimenRevision: 2,
    default: 0.05,
    specificationRef: "ref:variant-later",
  };
  const reference = {
    ...copy(bundle.references[2]),
    id: "ref:variant-later",
    subject: variant.id,
    specimenRevision: 2,
    sourceRevision: "example-2",
    claim: {
      parameter: variant.parameter,
      units: variant.units,
      bounds: variant.bounds,
      default: variant.default,
    },
  };
  after.variants.push(variant);
  after.references.push(reference);
  const result = transition(bundle, after);
  assert.deepEqual(
    result.variants.map((x) => x.id),
    ["variant:synthetic", "variant:synthetic-later"],
  );
  assert.equal(result.variants[1].default, 0.05);
  assert.deepEqual(result.variants[0], bundle.variants[0]);
});

for (const [field, mutate] of [
  [
    "reference provenance",
    (x) => {
      x.references[0].provenance = "fixture://rewritten";
    },
  ],
  [
    "variant specification",
    (x) => {
      x.variants[0].default = 0.05;
      x.references[2].claim.default = 0.05;
    },
  ],
  [
    "observed conditions",
    (x) => {
      const c = {
        status: "documented",
        description: "New synthetic conditions",
      };
      x.observedIndividuals[0].conditions = c;
      x.references[3].claim.conditions = copy(c);
    },
  ],
  [
    "build profile",
    (x) => {
      x.assetDetails[0].buildProfile.revision = "example-2";
    },
  ],
  [
    "integrity declaration",
    (x) => {
      x.assetDetails[0].integrity.digest = "0".repeat(64);
    },
  ],
  [
    "signed zero",
    (x) => {
      x.variants[0].default = -0;
      x.references[2].claim.default = -0;
    },
  ],
])
  test(`rejects individually valid historical ${field} rewrites`, () => {
    const after = copy(bundle);
    after.envelope.history.revision++;
    mutate(after);
    assert.deepEqual(read(after), after);
    assert.throws(() => transition(bundle, after), TypeError);
  });

test("source and emitted declarations preserve role discriminants and readonly identity boundaries", () => {
  const ts = createRequire(import.meta.url)("typescript");
  const file = fileURLToPath(
    new URL("../specimen-role-consumer.mts", import.meta.url),
  );
  const specifier =
    process.env.LC_TAXONOMY_EMITTED === "1"
      ? "./dist/index.js"
      : "./src/index.ts";
  const code = `import {readSpecimenRoleBundle,type SpecimenRoleBundle,type TaxonomyTargetEnvelope} from '${specifier}';
 declare const raw:unknown; const result:SpecimenRoleBundle=readSpecimenRoleBundle(raw);
 for(const designation of result.designations){
   if(designation.kind==='cultivar'){
     // @ts-expect-error Cultivar is not a taxonomic rank.
     designation.rank;
   }else{const rank:'variety'=designation.rank;void rank;}
 }
 declare const target:TaxonomyTargetEnvelope;
 // @ts-expect-error A taxonomy target is not an authored specimen role bundle.
 const invalid:SpecimenRoleBundle={...result,envelope:target};void invalid;
 // @ts-expect-error Observed individuals are not core runtime instances.
 result.observedIndividuals[0]!.instanceId;
 // @ts-expect-error Bounds are immutable.
 result.variants[0]!.bounds[0]=0;
 // @ts-expect-error Artifact origin is immutable.
 result.assetDetails[0]!.specimenRevision=2;
 for(const reference of result.references){if(reference.purpose==='designation-identification'){const grade:'E1'=reference.evidenceGrade;void grade;}}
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
    skipLibCheck: true,
    noEmit: true,
    allowImportingTsExtensions: true,
  };
  const host = ts.createCompilerHost(options);
  const original = host.getSourceFile.bind(host);
  host.getSourceFile = (name, languageVersion, ...args) =>
    name === file
      ? ts.createSourceFile(name, code, languageVersion, true)
      : original(name, languageVersion, ...args);
  const diagnostics = ts.getPreEmitDiagnostics(
    ts.createProgram([file], options, host),
  );
  assert.deepEqual(
    diagnostics.map((d) =>
      ts.flattenDiagnosticMessageText(d.messageText, "\n"),
    ),
    [],
  );
});
