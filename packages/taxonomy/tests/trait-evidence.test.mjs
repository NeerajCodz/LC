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
const fixture = JSON.parse(load("trait-evidence"));
const roleBytes = load("specimen-roles");
const { bundle } = JSON.parse(roleBytes);
const copy = structuredClone;
function makeLedger() {
  const roles = copy(bundle);
  roles.envelope.history.revision++;
  roles.observedIndividuals.push(copy(fixture.observationAddition.individual));
  roles.references.push(copy(fixture.observationAddition.reference));
  return { ...copy(fixture.ledger), roles };
}
function read(x) {
  assert.equal(
    typeof api.readTraitEvidenceLedger,
    "function",
    "trait ledger reader is absent",
  );
  return api.readTraitEvidenceLedger(x);
}
function advance(a, b) {
  assert.equal(
    typeof api.validateTraitEvidenceTransition,
    "function",
    "trait ledger transition is absent",
  );
  return api.validateTraitEvidenceTransition(a, b);
}
const claim = (x, key) => x.claims.find((row) => row.id === "claim:" + key);
const ref = (x, key) =>
  x.references.find((row) => row.id === "evidence:" + key);
const only = (key) => {
  const x = makeLedger();
  const c = claim(x, key);
  x.claims = [c];
  x.references = x.references.filter((r) => r.claim === c.id);
  return x;
};
function negative(name, mutate, setup = makeLedger) {
  test("rejects " + name, () => {
    const x = setup();
    mutate(x);
    assert.throws(() => read(x), TypeError);
  });
}

test("AC2 role fixture and its append-only synthetic observation remain isolated from the ledger", () => {
  assert.equal(
    createHash("sha256").update(roleBytes).digest("hex"),
    fixture.ac2Sha256,
  );
  const x = makeLedger();
  assert.deepEqual(
    api.validateSpecimenRoleTransition(bundle, x.roles),
    x.roles,
  );
  assert.deepEqual(read(x).roles, x.roles);
  assert.deepEqual(JSON.parse(roleBytes).bundle, bundle);
});
test("all five statuses and E0 through E4 are distinct claim-source pairs, not a specimen grade", () => {
  const x = makeLedger(),
    r = read(x);
  assert.equal(r.schema, api.TRAIT_EVIDENCE_SCHEMA);
  assert.deepEqual(r, x);
  assert.deepEqual([...new Set(r.claims.map((c) => c.status))].sort(), [
    "authored",
    "inferred",
    "measured",
    "source-backed",
    "unknown",
  ]);
  assert.deepEqual([...new Set(r.references.map((s) => s.grade))].sort(), [
    "E0",
    "E1",
    "E2",
    "E3",
    "E4",
  ]);
  assert.equal(claim(r, "conflict").value, null);
  assert.equal(claim(r, "conflict").support.length, 0);
  assert.equal(claim(r, "conflict").context.length, 2);
  assert.equal(claim(r, "unknown").subject.individual, null);
  assert.equal(claim(r, "authored").uncertainty, null);
  assert.equal(claim(r, "interpretation").support.length, 0);
  assert.equal(ref(r, "possible-outline").value.term, "rounded");
  assert.equal(claim(r, "interpretation").value.term, "tapered");
});
test("frozen detached data includes protocol, sampling, references, certainty and subject", () => {
  const x = makeLedger(),
    before = copy(x),
    r = read(x);
  function check(v) {
    if (!v || typeof v !== "object") return;
    assert(Object.isFrozen(v));
    Object.values(v).forEach(check);
  }
  check(r);
  ref(x, "scale").protocol.target.reference = "fixture://different";
  claim(x, "length").uncertainty.magnitude = 0;
  assert.deepEqual(r, before);
  assert.throws(() => {
    ref(r, "instrument").protocol.repeatability.count = 77;
  }, TypeError);
});
test("unknown can stand alone without a citation, unit, individual, uncertainty, invented value, or supporting claim", () => {
  const x = only("unknown");
  x.references = [];
  x.claims[0].context = [];
  x.claims[0].subject.organ = null;
  assert.deepEqual(read(x), x);
});
test("authored tolerance has explicit units and does not promote a dimension to measured", () => {
  const x = only("authored");
  x.claims[0].uncertainty = {
    meaning: "half-width",
    magnitude: 0.002,
    unit: "m",
  };
  assert.deepEqual(read(x), x);
});
test("multiple descriptions are useful but one exact E1 reference still has a limited qualitative scope", () => {
  const x = only("arrangement");
  x.references.pop();
  x.claims[0].support.pop();
  assert.deepEqual(read(x), x);
});
for (const key of [
  "views",
  "length",
  "lightness",
  "thickness",
  "interpretation",
  "conflict",
]) {
  test(
    "isolated " + key + " fixture does not inherit another trait's support",
    () => {
      const x = only(key);
      assert.deepEqual(read(x), x);
    },
  );
}
for (const [name, change] of [
  ["unsupported schema", (x) => (x.schema = "lc-taxonomy-trait-evidence/2")],
  ["claiming a genuine capture", (x) => (x.scope = "real")],
  [
    "embedding a renderer in a trait",
    (x) => (claim(x, "authored").renderer = "Three"),
  ],
  ["unlisted inference", (x) => (claim(x, "authored").status = "estimated")],
  ["unstated origin", (x) => (claim(x, "authored").rationale = " ")],
  [
    "unknown with a plausible value",
    (x) => (claim(x, "unknown").value = copy(claim(x, "thickness").value)),
  ],
  [
    "unknown with invented uncertainty",
    (x) =>
      (claim(x, "unknown").uncertainty = copy(
        claim(x, "thickness").uncertainty,
      )),
  ],
  ["unknown with extra unit", (x) => (claim(x, "unknown").unit = "m")],
  [
    "unknown with support",
    (x) => (claim(x, "unknown").support = ["evidence:sketch"]),
  ],
  [
    "inference without a condition",
    (x) => (claim(x, "interpretation").condition = null),
  ],
  [
    "inference without attribution",
    (x) => {
      x.references = x.references.filter(
        (r) => r.id !== "evidence:possible-outline",
      );
      claim(x, "interpretation").context = [];
    },
  ],
  [
    "authored claim with certification",
    (x) => (claim(x, "arrangement").status = "authored"),
  ],
  [
    "inference promoted to evidence",
    (x) => (claim(x, "interpretation").status = "source-backed"),
  ],
  [
    "misplaced conditional qualification",
    (x) => (claim(x, "views").condition = "If true"),
  ],
  [
    "unresolved with competing evidence silently promoted",
    (x) => {
      const c = claim(x, "conflict");
      c.status = "source-backed";
      c.value = copy(ref(x, "candidate-a").value);
      c.support = [c.context.shift()];
      ref(x, "candidate-a").use = "support";
    },
  ],
  [
    "missing claim link",
    (x) => (claim(x, "length").support = ["evidence:missing"]),
  ],
  [
    "dangling context",
    (x) => (claim(x, "unknown").context = ["evidence:missing"]),
  ],
  [
    "unsupported E0 promotion",
    (x) => {
      const c = claim(x, "unknown");
      c.status = "measured";
      c.support = c.context;
      c.context = [];
      ref(x, "sketch").use = "support";
    },
  ],
  [
    "E0 assertion",
    (x) => (ref(x, "sketch").value = copy(claim(x, "thickness").value)),
  ],
  ["empty measurement support", (x) => (claim(x, "length").support = [])],
  ["empty source-backed support", (x) => (claim(x, "views").support = [])],
  [
    "grade inheritance from sibling evidence",
    (x) => (claim(x, "lightness").support = ["evidence:scale"]),
  ],
  [
    "duplicate support",
    (x) => claim(x, "length").support.push("evidence:scale"),
  ],
  [
    "same source restated twice as independent references",
    (x) => {
      const a = ref(x, "organ-a"),
        b = ref(x, "organ-b");
      b.source = a.source;
      b.locator = a.locator;
    },
  ],
  ["unconsumed reference", (x) => claim(x, "arrangement").support.pop()],
  ["duplicate reference ID", (x) => x.references.push(copy(ref(x, "scale")))],
  ["claim ID reused", (x) => x.claims.push(copy(claim(x, "unknown")))],
  [
    "two claims on the same subject and facet",
    (x) => {
      const a = copy(claim(x, "authored"));
      a.id = "claim:new";
      a.value.amount = 0.01;
      x.claims.push(a);
    },
  ],
  [
    "claim collides with old role",
    (x) => (claim(x, "authored").id = x.roles.variants[0].id),
  ],
  [
    "claim collides with treatment",
    (x) => (claim(x, "authored").id = x.roles.envelope.treatments[0].id),
  ],
  [
    "reference collides with history",
    (x) => {
      const id = x.roles.envelope.history.assets[0].id;
      ref(x, "scale").id = id;
      claim(x, "length").support = [id];
    },
  ],
  ["empty subject organ", (x) => (claim(x, "authored").subject.organ = "")],
  [
    "foreign specimen",
    (x) => (claim(x, "authored").subject.specimen = "other"),
  ],
  [
    "future revision",
    (x) => (claim(x, "authored").subject.specimenRevision = 3),
  ],
  [
    "Boolean revision",
    (x) => (claim(x, "authored").subject.specimenRevision = true),
  ],
  ["missing reference provenance", (x) => delete ref(x, "scale").provenance],
  ["empty source version", (x) => (ref(x, "scale").sourceRevision = " ")],
  ["blank source", (x) => (ref(x, "scale").source = " ")],
  [
    "an external URL represented as a checked fixture",
    (x) => (ref(x, "scale").locator = "https://example.com"),
  ],
  ["a permission grant", (x) => (ref(x, "scale").permission = "approved")],
  [
    "other claim on a reference",
    (x) => (ref(x, "scale").claim = "claim:authored"),
  ],
  [
    "different organ on evidence",
    (x) => (ref(x, "scale").subject.organ = "wrong"),
  ],
  [
    "different revision on evidence",
    (x) => (ref(x, "scale").subject.specimenRevision = 1),
  ],
  [
    "different facet on evidence",
    (x) => (ref(x, "scale").facet = "tissue-thickness"),
  ],
  ["support detached as context", (x) => (ref(x, "scale").use = "context")],
  [
    "different reading on evidence",
    (x) => (ref(x, "scale").value.amount = 0.5),
  ],
  [
    "different uncertainty on evidence",
    (x) => (ref(x, "scale").uncertainty.magnitude = 0.5),
  ],
  ["unsupported E5", (x) => (ref(x, "scale").grade = "E5")],
  [
    "renderer inside a protocol",
    (x) => (ref(x, "scale").protocol.target.shader = "app"),
  ],
  [
    "a hidden field in a nested value",
    (x) =>
      Object.defineProperty(claim(x, "authored").value, "state", {
        value: "renderer",
      }),
  ],
  ["a sparse claim list", (x) => delete x.claims[1]],
  ["an exotic list", (x) => Object.setPrototypeOf(x.references, [])],
  ["target-only envelope", (x) => (x.roles.envelope.kind = "taxonomy-target")],
  [
    "fabricated observation",
    (x) => (x.roles.observedIndividuals.at(-1).accession = "invented"),
  ],
])
  negative(name, change);
for (const key of [
  "arrangement",
  "length",
  "thickness",
  "views",
  "lightness",
]) {
  negative(
    key + " with all its support removed",
    (x) => {
      x.claims[0].support = [];
      x.references = [];
    },
    () => only(key),
  );
}
for (const [key, id] of [
  ["length", "scale"],
  ["lightness", "appearance"],
  ["thickness", "instrument"],
]) {
  function both(name, mutate) {
    negative(key + ": " + name, (x) => {
      mutate(claim(x, key));
      mutate(ref(x, id));
    });
  }
  for (const [name, change] of [
    ["missing uncertainty", (v) => (v.uncertainty = null)],
    ["negative uncertainty", (v) => (v.uncertainty.magnitude = -1)],
    ["nonfinite uncertainty", (v) => (v.uncertainty.magnitude = Infinity)],
    ["invalid uncertainty unit", (v) => (v.uncertainty.unit = "kg")],
    [
      "unstated uncertainty interpretation",
      (v) => (v.uncertainty.meaning = " "),
    ],
    ["nonfinite quantity", (v) => (v.value.amount = NaN)],
    ["infinite quantity", (v) => (v.value.amount = Infinity)],
    ["negative physical value", (v) => (v.value.amount = -0.5)],
    ["boolean quantity", (v) => (v.value.amount = true)],
    [
      "invalid unit",
      (v) => {
        v.value.unit = "mm";
        v.uncertainty.unit = "mm";
      },
    ],
    ["individual absent", (v) => (v.subject.individual = null)],
    [
      "runtime instance substituted for an individual",
      (v) => (v.subject.individual = "instance:seed"),
    ],
    [
      "historical individual without a matching observation",
      (v) => (v.subject.individual = "individual:synthetic"),
    ],
    ["organ scope absent", (v) => (v.subject.organ = null)],
    ["observation predates role", (v) => (v.subject.specimenRevision = 1)],
  ])
    both(name, change);
  for (const [name, change] of [
    [
      "observation reference mismatched",
      (s) => (s.protocol.observationRef = "ref:observation"),
    ],
    [
      "conditions differ from documented observation",
      (s) => (s.protocol.conditions = "a different setup"),
    ],
    ["protocol absent", (s) => (s.protocol = null)],
    [
      "method substituted with a description",
      (s) => {
        s.grade = "E1";
        s.protocol = { kind: "description", locus: "Example" };
      },
    ],
    [
      "method substituted with uncalibrated views",
      (s) => {
        s.grade = "E2";
        s.protocol = copy(ref(makeLedger(), "views").protocol);
      },
    ],
    [
      "E0 used to support measured content",
      (s) => {
        s.grade = "E0";
        s.protocol = { kind: "inspiration" };
      },
    ],
  ])
    negative(key + ": " + name, (x) => change(ref(x, id)));
}
for (const [name, change] of [
  ["E1 without locus", (x) => (ref(x, "organ-a").protocol.locus = "")],
  [
    "E1 shape beyond declared scope",
    (x) => {
      const s = ref(x, "views");
      s.grade = "E1";
      s.protocol = copy(ref(x, "organ-a").protocol);
    },
  ],
  [
    "E1 qualitative count promoted to measurement",
    (x) => (claim(x, "arrangement").status = "measured"),
  ],
  [
    "E1 qualitative text disguising a dimension",
    (x) => {
      claim(x, "arrangement").value.term = "12 mm";
      ref(x, "organ-a").value.term = "12 mm";
      ref(x, "organ-b").value.term = "12 mm";
    },
  ],
  ["E2 singular view", (x) => (ref(x, "views").protocol.views = ["one"])],
  [
    "E2 duplicate view",
    (x) => (ref(x, "views").protocol.views = ["one", "one"]),
  ],
  [
    "E2 changes identity",
    (x) => {
      claim(x, "views").facet = "cultivar";
      ref(x, "views").facet = "cultivar";
    },
  ],
  [
    "E3 ruler used for lightness",
    (x) => (ref(x, "appearance").protocol = copy(ref(x, "scale").protocol)),
  ],
  [
    "E3 chart used for length",
    (x) => (ref(x, "scale").protocol = copy(ref(x, "appearance").protocol)),
  ],
  [
    "E3 ruler target relabelled",
    (x) =>
      (ref(x, "scale").protocol.target = copy(
        ref(x, "appearance").protocol.target,
      )),
  ],
  [
    "E3 missing scale reference",
    (x) => delete ref(x, "scale").protocol.target.reference,
  ],
  [
    "E3 missing color space",
    (x) => delete ref(x, "appearance").protocol.colorSpace,
  ],
  ["E3 wrong method", (x) => (ref(x, "scale").protocol.method = "chart-fit")],
  ["E3 wrong calibration unit", (x) => (ref(x, "scale").protocol.unit = "cm")],
  ["E3 missing views", (x) => (ref(x, "scale").protocol.views = [])],
  [
    "E3 out of bounds lightness",
    (x) => {
      claim(x, "lightness").value.amount = 101;
      ref(x, "appearance").value.amount = 101;
    },
  ],
  [
    "E4 promoted from E3 geometry",
    (x) => {
      const s = ref(x, "instrument");
      s.grade = "E3";
      s.protocol = copy(ref(x, "scale").protocol);
    },
  ],
  [
    "E4 tissue used for geometry",
    (x) => {
      const s = ref(x, "scale");
      s.grade = "E4";
      s.protocol = copy(ref(x, "instrument").protocol);
    },
  ],
  [
    "E4 only one reading",
    (x) => (ref(x, "instrument").protocol.repeatability.count = 1),
  ],
  [
    "E4 negative dispersion",
    (x) => (ref(x, "instrument").protocol.repeatability.spread = -1),
  ],
  [
    "E4 mismatched dispersion units",
    (x) => (ref(x, "instrument").protocol.repeatability.unit = "cm"),
  ],
])
  negative(name, change);
for (const k of ["settings", "instrument", "sampling", "unit", "repeatability"])
  negative("E4 without " + k, (x) => delete ref(x, "instrument").protocol[k]);
test("ordinary accessors never execute while the validator checks a protocol", () => {
  const x = makeLedger();
  let calls = 0;
  Object.defineProperty(ref(x, "appearance").protocol, "kind", {
    enumerable: true,
    get() {
      calls++;
      return "appearance";
    },
  });
  assert.throws(() => read(x), TypeError);
  assert.equal(calls, 0);
});
test("role revisions may advance and rows reorder without reassigning any prior judgment", () => {
  const x = makeLedger(),
    y = copy(x);
  y.roles.envelope.history.revision++;
  y.references.reverse();
  y.claims.reverse();
  const a = copy(claim(y, "authored"));
  a.id = "claim:new";
  a.subject.specimenRevision = 3;
  y.claims.push(a);
  assert.deepEqual(advance(x, y), y);
});
for (const [name, mutate] of [
  [
    "removed role evidence",
    (y) => {
      y.references = y.references.filter((r) => r.claim !== "claim:length");
      y.claims = y.claims.filter((c) => c.id !== "claim:length");
    },
  ],
  [
    "silent claim and proof overwrite",
    (y) => {
      claim(y, "length").value.amount = 0.1;
      ref(y, "scale").value.amount = 0.1;
    },
  ],
  [
    "unknown promoted in place",
    (y) => {
      const c = claim(y, "unknown");
      c.status = "authored";
      c.value = copy(claim(y, "authored").value);
    },
  ],
  [
    "changed provenance",
    (y) => (ref(y, "instrument").provenance = "different"),
  ],
  [
    "retroactive addition",
    (y) => {
      const a = copy(claim(y, "authored"));
      a.id = "claim:late";
      a.subject.organ = "different";
      y.claims.push(a);
    },
  ],
])
  test("transition rejects individually valid " + name, () => {
    const x = makeLedger(),
      y = copy(x);
    y.roles.envelope.history.revision++;
    mutate(y);
    assert.deepEqual(read(y), y);
    assert.throws(() => advance(x, y), TypeError);
  });

test("consumer narrows statuses and modalities from the public types without mutable or renderer state", () => {
  const ts = createRequire(import.meta.url)("typescript");
  const file = fileURLToPath(new URL("../trait-consumer.mts", import.meta.url));
  const specifier = emitted ? "./dist/index.js" : "./src/index.ts";
  const code = `import {readTraitEvidenceLedger,type TraitEvidenceLedger,type SpecimenRoleBundle} from '${specifier}';
 declare const raw:unknown; const out:TraitEvidenceLedger=readTraitEvidenceLedger(raw);
 const roles:SpecimenRoleBundle=out.roles;void roles;
 for(const c of out.claims){
  if(c.status==="unknown"){const u:null=c.value;void u;
   // @ts-expect-error explicit unknowns have no measurement.
   c.value.amount;
  }
  if(c.status==="measured"){const u:number=c.uncertainty.magnitude;const a:number=c.value.amount; void u;void a;
   // @ts-expect-error measured amount is immutable.
   c.value.amount=42;
  }
  // @ts-expect-error claim rows are immutable.
  c.subject.specimenRevision=4;
 }
 for(const r of out.references){
  if(r.grade==="E3" && r.protocol.kind==="appearance"){
   const space:'CIELAB-D65-2deg'=r.protocol.colorSpace;void space;
   // @ts-expect-error color chart is not a length standard.
   r.protocol.unit;
  }
  if(r.grade==="E0"){
   const purpose:'context'=r.use;void purpose;
   // @ts-expect-error inspiration cannot become evidence.
   const wrong:'support'=r.use;void wrong;
  }
 }
 `;
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    lib: ["lib.es2022.d.ts"],
    types: [],
    strict: true,
    noUnusedLocals: true,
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
  const path = fileURLToPath(
    new URL(
      emitted ? "../dist/index.d.ts" : "../src/index.ts",
      import.meta.url,
    ),
  );
  assert(program.getSourceFile(path));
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

// A valid modality tag alone must not let one calibration reference do two jobs.
negative(
  "same calibration reference relabelled as both a ruler and a color chart",
  (x) => {
    ref(x, "appearance").protocol.target.reference = ref(
      x,
      "scale",
    ).protocol.target.reference;
  },
);
negative(
  "missing observation conditions on an otherwise well-linked E4 sample",
  (x) => {
    const missing = { status: "unknown", reason: "Not recorded" };
    x.roles.observedIndividuals.at(-1).conditions = missing;
    x.roles.references.at(-1).claim.conditions = copy(missing);
    assert.deepEqual(api.readSpecimenRoleBundle(x.roles), x.roles);
  },
);
negative("E0 as the only attribution for an inference", (x) => {
  const r = ref(x, "possible-outline");
  r.grade = "E0";
  r.protocol = { kind: "inspiration" };
  r.value = null;
});
negative("conflicting identity supplied as a trait", (x) => {
  claim(x, "authored").facet = "taxon";
});
negative("nonfinite repeatability", (x) => {
  ref(x, "instrument").protocol.repeatability.spread = Infinity;
});
negative("quantity uncertainty attached to a qualitative value", (x) => {
  claim(x, "views").uncertainty = copy(claim(x, "length").uncertainty);
});
negative("graphic metadata crossing a measurement boundary", (x) => {
  ref(x, "scale").uncertainty.texture = "unrelated";
});
test("trait validation cannot rewrite the wrapped specimen role history", () => {
  const x = makeLedger(),
    y = copy(x);
  y.roles.envelope.history.revision++;
  y.roles.variants[0].default = 0.01;
  y.roles.references.find(
    (row) => row.id === y.roles.variants[0].specificationRef,
  ).claim.default = 0.01;
  assert.deepEqual(read(y), y);
  assert.throws(() => advance(x, y), TypeError);
});
test("later independent judgment preserves a previous unknown instead of filling it with zero", () => {
  const x = makeLedger(),
    y = copy(x);
  y.roles.envelope.history.revision++;
  const c = copy(claim(y, "authored"));
  c.id = "claim:authored-thickness";
  c.facet = "tissue-thickness";
  c.subject.specimenRevision = 3;
  y.claims.push(c);
  const z = advance(x, y);
  assert.equal(claim(z, "unknown").value, null);
  assert.equal(claim(z, "authored-thickness").status, "authored");
});
