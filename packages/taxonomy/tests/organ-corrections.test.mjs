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
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fixture = JSON.parse(load("organ-corrections"));
const copy = structuredClone;
function input() {
  const { bundle: roles } = JSON.parse(load("specimen-roles"));
  const {
    observationAddition: { individual, reference },
    ledger,
  } = JSON.parse(load("trait-evidence"));
  roles.envelope.history.revision++;
  roles.references.push(reference);
  roles.observedIndividuals.push(individual);
  return { ...copy(fixture.archive), ledger: { ...ledger, roles } };
}
function read(x) {
  assert.equal(
    typeof api.readOrganCorrectionArchive,
    "function",
    "correction descriptor reader absent",
  );
  return api.readOrganCorrectionArchive(x);
}
function advance(x, y) {
  assert.equal(
    typeof api.validateOrganCorrectionTransition,
    "function",
    "correction transition absent",
  );
  return api.validateOrganCorrectionTransition(x, y);
}
function gains(x) {
  assert.equal(
    typeof api.readHealthyCorrectionGains,
    "function",
    "healthy gain validator absent",
  );
  return api.readHealthyCorrectionGains(x);
}
const zero = { specimen: 0, cluster: 0, organ: 0 },
  full = { specimen: 1, cluster: 1, organ: 1 };
test("immutable correction metadata preserves the exact prior trait and role declarations", () => {
  const x = input(),
    before = copy(x),
    r = read(x);
  assert.equal(digest(load("specimen-roles")), fixture.predecessorSha256.roles);
  assert.equal(
    digest(load("trait-evidence")),
    fixture.predecessorSha256.traits,
  );
  assert.equal(r.schema, api.CORRECTION_EVIDENCE_SCHEMA);
  assert.deepEqual(r.ledger, api.readTraitEvidenceLedger(x.ledger));
  assert.deepEqual(r, x);
  function frozen(v) {
    if (v && typeof v === "object") {
      assert(Object.isFrozen(v));
      Object.values(v).forEach(frozen);
    }
  }
  frozen(r);
  x.sources[1].provenance = "changed";
  x.corrections[0].healthy.defaults.specimen = 1;
  assert.deepEqual(r, before);
  assert.throws(() => {
    r.corrections[0].subject.organId = "o-21";
  }, TypeError);
});
test("source order is not a layer binding or an identity", () => {
  const x = input();
  x.sources.reverse();
  assert.deepEqual(read(x), x);
});
test("zero is the neutral default, full and mixed three-level coherent gains are permitted", () => {
  const x = read(input());
  assert.deepEqual(x.corrections[0].healthy.defaults, zero);
  for (const raw of [zero, full, { specimen: 0.1, cluster: 0.5, organ: 0.9 }]) {
    const v = gains(raw);
    assert(Object.isFrozen(v));
    assert.deepEqual(v, raw);
    assert.notEqual(v, raw);
  }
});
for (const scope of ["specimen", "cluster", "organ"]) {
  for (const [name, n] of [
    ["negative", -0.1],
    ["above bound", 1 + Number.EPSILON],
    ["boolean", true],
    ["NaN", NaN],
    ["infinite", Infinity],
    ["not numeric", "1"],
    ["null", null],
  ]) {
    test(scope + " rejects " + name + " gain", () =>
      assert.throws(() => gains({ ...full, [scope]: n }), TypeError),
    );
  }
  test(scope + " gain cannot be omitted", () => {
    const x = copy(full);
    delete x[scope];
    assert.throws(() => gains(x), TypeError);
  });
}
test("no per-vertex gain keys or accessor invocation", () => {
  assert.throws(() => gains({ ...full, vertex: 0.5 }), TypeError);
  let calls = 0;
  const x = copy(full);
  Object.defineProperty(x, "organ", {
    get() {
      calls++;
      return 1;
    },
  });
  assert.throws(() => gains(x), TypeError);
  assert.equal(calls, 0);
});
function rejects(name, mutate) {
  test("rejects " + name, () => {
    const x = input(),
      c = x.corrections[0];
    mutate(x, c, c.healthy);
    assert.throws(() => read(x), TypeError);
  });
}
for (const [name, mutate] of [
  ["versionless correction archive", (x) => delete x.schema],
  ["production-capture scope", (x) => (x.scope = "production")],
  ["a coordinate transform in taxonomy", (x) => (x.worldMatrix = [])],
  ["raw geometry in taxonomy", (_x, c) => (c.vertices = [[0, 0, 0]])],
  ["nested renderer state", (_x, c) => (c.subject.mesh = { uuid: "x" })],
  ["a sampled callback", (_x, c) => (c.sample = () => undefined)],
  ["a measured sculpt assertion", (_x, c) => (c.basis = "measured")],
  ["a world-space layer", (_x, c) => (c.frame = "world")],
  ["an unknown-scale layer in metres", (_x, c) => (c.unit = "source-unit")],
  ["an unsupported topology", (_x, c) => (c.correspondence = "periodic-seam")],
  ["per-vertex attachment", (_x, c) => (c.correspondence = "vertex-index")],
  ["wrong specimen", (_x, c) => (c.subject.specimen = "foreign")],
  ["future study revision", (_x, c) => (c.subject.specimenRevision = 3)],
  ["missing lineage", (_x, c) => delete c.subject.lineage],
  [
    "a human label instead of the stable organ ID",
    (_x, c) => (c.subject.organId = "petal"),
  ],
  [
    "a cluster from a different source",
    (_x, c) => (c.subject.clusterId = "wrong"),
  ],
  ["wrong correction ID", (_x, c) => (c.id = "")],
  ["wrong correction revision", (_x, c) => (c.revision = " ")],
  [
    "role ID reused for a correction",
    (x, c) => (c.id = x.ledger.roles.variants[0].id),
  ],
  [
    "trait ID reused for a correction",
    (x, c) => (c.id = x.ledger.claims[0].id),
  ],
  [
    "evidence ID reused for a source",
    (x, c) => (x.sources[1].id = c.base.id = x.ledger.references[0].id),
  ],
  ["graph used as substrate", (_x, c) => (c.base = copy(c.definition))],
  ["layer used as substrate", (_x, c) => (c.base = copy(c.instruction))],
  ["duplicate correction", (x, c) => x.corrections.push(copy(c))],
  [
    "multiple layers on one organ at a single revision",
    (x, c) => x.corrections.push({ ...copy(c), id: "other" }),
  ],
  ["duplicate source", (x) => x.sources.push(copy(x.sources[1]))],
  [
    "unlinked source",
    (x) => x.sources.push({ ...copy(x.sources[1]), id: "extra" }),
  ],
  [
    "mislabeled role identity",
    (x) => (x.ledger.roles.envelope.kind = "taxonomy-target"),
  ],
  [
    "changed prior trait without matching evidence",
    (x) =>
      (x.ledger.claims.find((c) => c.status === "measured").value.amount =
        0.001),
  ],
  ["unknown healthy profile", (_x, _c, h) => (h.profile = "noise")],
  ["negative amplitude", (_x, _c, h) => (h.amplitudeM = -0.001)],
  ["unbounded amplitude", (_x, _c, h) => (h.amplitudeM = Infinity)],
  ["oversized effective bound", (_x, _c, h) => (h.amplitudeM = 0.002001)],
  ["Boolean amplitude", (_x, _c, h) => (h.amplitudeM = true)],
  ["bounds permitting amplification", (_x, _c, h) => (h.gainBounds = [0, 2])],
  [
    "bounds permitting negative displacement",
    (_x, _c, h) => (h.gainBounds = [-1, 1]),
  ],
  ["NaN endpoint", (_x, _c, h) => (h.gainBounds = [0, NaN])],
  ["non-neutral default", (_x, _c, h) => (h.defaults.organ = 0.5)],
  ["damage in healthy default", (_x, _c, h) => (h.damageDefault = true)],
  ["independent vertex jitter", (_x, _c, h) => (h.perVertexJitter = true)],
  ["a second displacement mechanism", (_x, _c, h) => (h.extraNoise = 0.01)],
  [
    "sending a layer to a different registry",
    (x, c) => {
      const id = x.ledger.roles.envelope.history.specimen.id;
      c.id = id;
    },
  ],
])
  rejects(name, mutate);
for (const [index, key] of ["definition", "base", "instruction"].entries()) {
  for (const [what, change] of [
    ["missing source", (x) => x.sources.splice(index, 1)],
    ["wrong linked revision", (_x, c) => (c[key].revision = "other")],
    ["wrong linked hash", (_x, c) => (c[key].sha256 = "0".repeat(64))],
    [
      "malformed hash with matching link",
      (x, c) => (x.sources[index].sha256 = c[key].sha256 = "not-a-digest"),
    ],
    ["invalid byte count", (x) => (x.sources[index].bytes = 0)],
    ["changed ancestry", (x) => (x.sources[index].subject.lineage = "foreign")],
    ["absent source conditions", (x) => (x.sources[index].conditions = " ")],
    ["missing provenance", (x) => delete x.sources[index].provenance],
    ["missing permission record", (x) => delete x.sources[index].permission],
    [
      "unsupported permission upgrade",
      (x) => (x.sources[index].permission = "public-grant"),
    ],
    ["unsupported consent", (x) => (x.sources[index].consent = "cleared")],
    [
      "an external source",
      (x) => (x.sources[index].locator = "https://example.com/capture"),
    ],
    [
      "hidden claim",
      (x) =>
        Object.defineProperty(x.sources[index], "license", { value: "MIT" }),
    ],
  ])
    rejects(key + ": " + what, change);
}
function next(x) {
  const y = copy(x);
  y.ledger.roles.envelope.history.revision++;
  return y;
}
test("a later revision may reorder rows and add a separately versioned correction", () => {
  const x = input(),
    y = next(x);
  const c = copy(x.corrections[0]);
  c.subject.specimenRevision = 3;
  c.id += ":v2";
  c.revision = "correction-2";
  for (const [i, key] of ["definition", "base", "instruction"].entries()) {
    const s = copy(x.sources[i]);
    s.id += ":v2";
    s.subject.specimenRevision = 3;
    s.locator += "-v2";
    c[key].id = s.id;
    y.sources.push(s);
  }
  y.corrections.push(c);
  y.sources.reverse();
  y.corrections.reverse();
  assert.deepEqual(advance(x, y), y);
});
for (const [name, mutate] of [
  [
    "drop correction and source bundle",
    (y) => {
      y.corrections = [];
      y.sources = [];
    },
  ],
  ["rewrite provenance", (y) => (y.sources[1].provenance = "other")],
  [
    "alter overlay revision",
    (y) => (y.corrections[0].revision = "correction-2"),
  ],
  [
    "rebind base and hash together",
    (y) =>
      (y.sources[1].sha256 = y.corrections[0].base.sha256 = "0".repeat(64)),
  ],
  [
    "replace overlay",
    (y) =>
      (y.sources[2].revision = y.corrections[0].instruction.revision =
        "edit-2"),
  ],
  [
    "rewrite authored amplitude",
    (y) => (y.corrections[0].healthy.amplitudeM = 0.001),
  ],
  [
    "alter underlying judgment",
    (y) => (y.ledger.claims[0].rationale = "rewritten"),
  ],
]) {
  test("transition rejects valid standalone edit: " + name, () => {
    const x = input(),
      y = next(x);
    mutate(y);
    assert.deepEqual(read(y), y);
    assert.throws(() => advance(x, y), TypeError);
  });
}
test("typed consumer keeps local frame, provenance, readonly gains and no publication claims", () => {
  const ts = createRequire(import.meta.url)("typescript");
  const file = fileURLToPath(
    new URL("../correction-consumer.mts", import.meta.url),
  );
  const specifier = emitted ? "./dist/index.js" : "./src/index.ts";
  const code = `import {readOrganCorrectionArchive,readHealthyCorrectionGains,type OrganCorrectionArchive,type TraitEvidenceLedger} from '${specifier}';
 declare const raw:unknown;const result:OrganCorrectionArchive=readOrganCorrectionArchive(raw);
 const ledger:TraitEvidenceLedger=result.ledger;void ledger;
 const gains=readHealthyCorrectionGains(raw);
 // @ts-expect-error no individual vertex adjustments
 gains.vertex;
 for(const c of result.corrections){
  const f:"organ-local"=c.frame;void f;
  // @ts-expect-error cannot rewrite base provenance
  c.base.revision="else";
  // @ts-expect-error no renderer payload
  c.mesh;
  // @ts-expect-error neutral defaults are immutable
  c.healthy.defaults.cluster=1;
 }
 for(const s of result.sources){
  const grant:"not-asserted"=s.permission;void grant;
  // @ts-expect-error no grant inferred from synthetic status
  const licensed:"public-grant"=s.permission;void licensed;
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

// JSON.parse preserves -0. Never normalize a declaration before comparing history.
for (const [field, mutate] of [
  [
    "gain bound",
    (h) => {
      h.gainBounds = JSON.parse("[-0,1]");
    },
  ],
  [
    "amplitude",
    (h) => {
      h.amplitudeM = JSON.parse("-0");
    },
  ],
  ...["specimen", "cluster", "organ"].map((k) => [
    k + " default",
    (h) => {
      h.defaults[k] = JSON.parse("-0");
    },
  ]),
]) {
  test("signed zero is rejected on read and transition: " + field, () => {
    const x = input(),
      y = next(x);
    if (field === "amplitude") {
      x.corrections[0].healthy.amplitudeM = 0;
      y.corrections[0].healthy.amplitudeM = 0;
    }
    assert.deepEqual(advance(x, y), y);
    mutate(y.corrections[0].healthy);
    assert.throws(() => read(y), TypeError);
    assert.throws(() => advance(x, y), TypeError);
  });
}
