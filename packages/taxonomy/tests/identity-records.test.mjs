import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

// The same behavioral suite exercises source and emitted JavaScript. No mocks.
const api = await import(
  process.env.LC_TAXONOMY_EMITTED === "1"
    ? "../dist/index.js"
    : "../src/index.ts"
);
const fixture = JSON.parse(
  readFileSync(
    new URL("./fixtures/source-qualified-records.json", import.meta.url),
    "utf8",
  ),
);
const [rose, lily, tuberose, target] = fixture.examples.map((x) => x.envelope);
const copy = (value) => structuredClone(value);
const cwd = fileURLToPath(new URL("../../../", import.meta.url));
const ts = createRequire(import.meta.url)("typescript");
function read(value) {
  assert.equal(
    typeof api.readIdentityEnvelope,
    "function",
    "versioned identity envelope reader is not implemented",
  );
  return api.readIdentityEnvelope(value);
}
function transition(before, after) {
  assert.equal(
    typeof api.validateIdentityEnvelopeTransition,
    "function",
    "envelope transition validation is not implemented",
  );
  return api.validateIdentityEnvelopeTransition(before, after);
}
function find(value, source) {
  assert.equal(
    typeof api.findSourceTreatments,
    "function",
    "source-qualified treatment lookup is not implemented",
  );
  return api.findSourceTreatments(value, source);
}
function gitFile(commit, path, expectedBlob) {
  const value = execFileSync(
    "git",
    ["--no-replace-objects", "show", `${commit}:${path}`],
    { cwd },
  );
  const blob = createHash("sha1")
    .update(`blob ${value.length}\0`)
    .update(value)
    .digest("hex");
  assert.equal(blob, expectedBlob, `${path}: source pin changed`);
  return value.toString("utf8");
}
function catalogNames(source) {
  const sf = ts.createSourceFile(
    "catalog.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
  );
  const names = new Map();
  function visit(node) {
    if (ts.isObjectLiteralExpression(node)) {
      const fields = Object.fromEntries(
        node.properties
          .filter(ts.isPropertyAssignment)
          .map((p) => [p.name.getText(sf).replaceAll('"', ""), p.initializer]),
      );
      if (
        fields.type &&
        ts.isStringLiteral(fields.type) &&
        fields.latin &&
        ts.isStringLiteral(fields.latin)
      )
        names.set(fields.type.text, fields.latin.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return names;
}

// Break caught: treating a catalog label as a taxon or deriving a stable ID.
test("Rose and Lily remain authored records with unknown identity and explicit synthetic IDs", () => {
  for (const input of [rose, lily]) {
    const result = read(input);
    assert.deepEqual(result, input);
    assert.equal(result.identity.status, "unresolved");
    assert.deepEqual(result.treatments, []);
    assert.deepEqual(result.history.assertions, []);
  }
  assert.equal(read(rose).history.specimen.id, "specimen:fixture-rose");
  assert.equal(read(lily).history.specimen.id, "specimen:example-002");
});

test("Tuberose preserves both source treatments without selecting an accepted specimen taxon", () => {
  const result = read(tuberose);
  assert.deepEqual(result, tuberose);
  assert.equal(result.identity.status, "conflicted");
  assert.equal(result.treatments[0].acceptedName, "Agave amica");
  assert.equal(result.treatments[0].versionMeaning, "dataset-release");
  assert.equal(result.treatments[0].synonyms.status, "unknown");
  assert.equal(result.treatments[1].acceptedName, "Polianthes tuberosa");
  assert.equal(
    result.treatments[1].versionMeaning,
    "repository-documented-review-date",
  );
  assert.deepEqual(result.treatments[1].synonyms, {
    status: "known",
    names: ["Agave amica"],
  });
});

test("source lookup matches the exact authority, version and identifier without normalization", () => {
  for (const treatment of tuberose.treatments) {
    assert.deepEqual(find(tuberose, treatment.source), [treatment]);
    for (const field of ["authority", "version", "identifier"]) {
      assert.deepEqual(
        find(tuberose, {
          ...treatment.source,
          [field]: ` ${treatment.source[field]} `,
        }),
        [],
      );
    }
  }
  assert.deepEqual(find(rose, tuberose.treatments[0].source), []);
});

test("known-empty synonym data stays distinct from unknown rather than being filled from another source", () => {
  const empty = copy(target);
  empty.treatment.synonyms = { status: "known", names: [] };
  assert.deepEqual(read(empty).treatment.synonyms, {
    status: "known",
    names: [],
  });
  assert.equal(read(tuberose).treatments[0].synonyms.status, "unknown");
});

test("opposing synthetic synonym directions remain local to their sources and unresolved", () => {
  const input = copy(tuberose);
  const names = ["Synthetic alpha", "Synthetic beta"];
  input.treatments.forEach((treatment, index) => {
    const source = {
      authority: `synthetic-${index}`,
      version: "example-1",
      identifier: `fixture:${index}`,
    };
    const provenance = `fixture://synthetic-${index}`;
    Object.assign(treatment, {
      source,
      provenance,
      versionMeaning: "synthetic-release",
      acceptedName: names[index],
      synonyms: { status: "known", names: [names[1 - index]] },
    });
    Object.assign(input.history.assertions[index], {
      source,
      provenance,
      statement: "Explicitly invented opposing treatment.",
    });
  });
  assert.deepEqual(
    read(input).treatments.map((t) => [t.acceptedName, t.synonyms.names]),
    [
      ["Synthetic alpha", ["Synthetic beta"]],
      ["Synthetic beta", ["Synthetic alpha"]],
    ],
  );
  assert.equal(read(input).identity.status, "conflicted");
});

test("source-qualified means an explicit declaration, not globally accepted identification", () => {
  const input = copy(tuberose);
  input.history.assertions.pop();
  input.history.conflicts = [];
  input.treatments.pop();
  input.identity = {
    status: "source-qualified",
    treatments: ["treatment:fixture-wfo"],
  };
  assert.equal(read(input).identity.status, "source-qualified");
  assert.equal(read(input).treatments[0].synonyms.status, "unknown");
});

test("target-only row cannot imply an authored specimen, validated asset or download", () => {
  assert.deepEqual(read(target), target);
  assert.equal(read(target).kind, "taxonomy-target");
  assert.equal(read(target).implemented, false);
  assert.equal(read(target).downloadable, false);
  assert.equal("history" in read(target), false);
  assert.throws(() => find(target, target.treatment.source), TypeError);
});

test("all emitted envelope data is detached and deeply frozen", () => {
  const input = copy(tuberose);
  const result = read(input);
  input.treatments[1].synonyms.names.push("changed");
  input.identity.conflicts.reverse();
  assert.deepEqual(result, tuberose);
  function frozen(value) {
    if (value && typeof value === "object") {
      assert.equal(Object.isFrozen(value), true);
      Object.values(value).forEach(frozen);
    }
  }
  frozen(result);
  frozen(read(target));
  assert.throws(() => {
    result.treatments[1].synonyms.names.push("mutate");
  }, TypeError);
});

const malformed = [
  [
    "unknown schema",
    (x) => {
      x.schema = "lc-taxonomy-identity-envelope/99";
    },
  ],
  [
    "unknown kind",
    (x) => {
      x.kind = "accepted-taxon";
    },
  ],
  [
    "renderer state",
    (x) => {
      x.renderer = {};
    },
  ],
  [
    "core InstanceId cast field",
    (x) => {
      x.history.specimen.instanceId = x.history.specimen.id;
    },
  ],
  [
    "catalog-derived taxon",
    (x) => {
      x.history.specimen.taxonId = "Rosa gallica";
    },
  ],
  [
    "inferred cultivar",
    (x) => {
      x.history.specimen.cultivar = "rose";
    },
  ],
  [
    "missing version",
    (x) => {
      delete x.treatments[0].source.version;
    },
  ],
  [
    "empty provenance",
    (x) => {
      x.treatments[0].provenance = " ";
    },
  ],
  [
    "wrong assertion provenance",
    (x) => {
      x.treatments[0].provenance = "fixture://other";
    },
  ],
  [
    "missing version meaning",
    (x) => {
      delete x.treatments[1].versionMeaning;
    },
  ],
  [
    "unsupported version meaning",
    (x) => {
      x.treatments[1].versionMeaning = "current-truth";
    },
  ],
  [
    "invalid review date",
    (x) => {
      x.treatments[1].source.version = "2026-02-30";
      x.history.assertions[1].source.version = "2026-02-30";
    },
  ],
  [
    "dangling assertion link",
    (x) => {
      x.treatments[0].assertion = "missing";
    },
  ],
  [
    "source mismatch",
    (x) => {
      x.treatments[0].source.identifier = "automatic:rose";
    },
  ],
  [
    "duplicate treatment ID",
    (x) => {
      x.treatments.push(copy(x.treatments[0]));
    },
  ],
  [
    "duplicate assertion treatment",
    (x) => {
      x.treatments.push({ ...copy(x.treatments[0]), id: "treatment:extra" });
    },
  ],
  [
    "specimen ID collision",
    (x) => {
      x.treatments[0].id = x.history.specimen.id;
    },
  ],
  [
    "assertion ID collision",
    (x) => {
      x.treatments[0].id = x.history.assertions[0].id;
    },
  ],
  [
    "conflict ID collision",
    (x) => {
      x.treatments[0].id = x.history.conflicts[0].id;
    },
  ],
  [
    "missing accepted name",
    (x) => {
      delete x.treatments[0].acceptedName;
    },
  ],
  [
    "unknown synonyms with assumed names",
    (x) => {
      x.treatments[0].synonyms.names = [];
    },
  ],
  [
    "unknown synonyms without reason",
    (x) => {
      x.treatments[0].synonyms.reason = "";
    },
  ],
  [
    "known synonyms without list",
    (x) => {
      delete x.treatments[1].synonyms.names;
    },
  ],
  [
    "duplicate exact synonyms",
    (x) => {
      x.treatments[1].synonyms.names.push("Agave amica");
    },
  ],
  [
    "self synonym",
    (x) => {
      x.treatments[1].synonyms.names.push("Polianthes tuberosa");
    },
  ],
  [
    "nested global state",
    (x) => {
      x.treatments[1].synonyms.names[0] = { camera: {} };
    },
  ],
  [
    "silent conflict winner",
    (x) => {
      x.identity = {
        status: "source-qualified",
        treatments: [x.treatments[0].id],
      };
    },
  ],
  [
    "silent unresolved conflict omission",
    (x) => {
      x.identity = { status: "unresolved", reason: "hidden conflict" };
    },
  ],
  [
    "dangling conflict link",
    (x) => {
      x.identity.conflicts = ["missing"];
    },
  ],
  [
    "duplicate conflict link",
    (x) => {
      x.identity.conflicts.push(x.identity.conflicts[0]);
    },
  ],
  [
    "global accepted status",
    (x) => {
      x.identity = { status: "accepted", treatment: x.treatments[0].id };
    },
  ],
];
for (const [name, mutate] of malformed)
  test(`rejects ${name}`, () => {
    const value = copy(tuberose);
    mutate(value);
    assert.throws(() => read(value), TypeError);
  });
for (const field of [
  "specimen",
  "history",
  "assets",
  "download",
  "validation",
  "cultivar",
])
  test(`rejects target-only ${field} promotion`, () => {
    assert.throws(() => read({ ...target, [field]: {} }), TypeError);
  });
for (const field of ["implemented", "downloadable"])
  test(`rejects target ${field}=true`, () => {
    assert.throws(() => read({ ...target, [field]: true }), TypeError);
  });

test("rejects source qualification without any real treatment or a dangling treatment", () => {
  for (const treatments of [[], ["guessed-from-rose"]]) {
    assert.throws(
      () =>
        read({ ...rose, identity: { status: "source-qualified", treatments } }),
      TypeError,
    );
  }
});

test("rejects accessors without executing caller code", () => {
  let calls = 0;
  const value = copy(tuberose);
  Object.defineProperty(value.treatments[0], "acceptedName", {
    enumerable: true,
    get() {
      calls++;
      return "wrong";
    },
  });
  assert.throws(() => read(value), TypeError);
  assert.equal(calls, 0);
});

test("adding a later treatment preserves every prior history record, conflict and artifact origin", () => {
  const before = copy(tuberose);
  before.history.assets = [
    {
      id: "artifact:fixture-prior",
      specimen: "specimen:example-003",
      specimenRevision: 1,
      revision: "synthetic-build-one",
    },
  ];
  const after = copy(before);
  after.history = api.appendIdentityRevision(before.history, {
    assertions: [
      {
        id: "assertion:later",
        source: {
          authority: "synthetic-source",
          version: "example-2",
          identifier: "synthetic:later",
        },
        statement: "Explicit synthetic later treatment.",
        provenance: "fixture://later",
      },
    ],
    conflicts: [],
    assets: [],
  });
  after.treatments.push({
    id: "treatment:later",
    assertion: "assertion:later",
    source: after.history.assertions[2].source,
    versionMeaning: "synthetic-release",
    acceptedName: "Synthetic later name",
    synonyms: { status: "known", names: [] },
    provenance: "fixture://later",
  });
  assert.deepEqual(transition(before, after), after);
  assert.equal(after.history.specimen.id, "specimen:example-003");
  assert.equal(after.history.specimen.slug, "tuberose");
  assert.deepEqual(after.history.assets, before.history.assets);
  assert.deepEqual(find(after, before.treatments[0].source), [
    before.treatments[0],
  ]);
});

const rewrites = [
  [
    "accepted name",
    (x) => {
      x.treatments[0].acceptedName = "Changed name";
    },
  ],
  [
    "synonym meaning",
    (x) => {
      x.treatments[0].synonyms = { status: "known", names: [] };
    },
  ],
  [
    "synonym values",
    (x) => {
      x.treatments[1].synonyms.names = [];
    },
  ],
  [
    "source version meaning",
    (x) => {
      x.treatments[0].versionMeaning = "synthetic-release";
    },
  ],
  [
    "structured treatment removal",
    (x) => {
      x.treatments.pop();
    },
  ],
  [
    "conflict history removal",
    (x) => {
      x.history.conflicts = [];
      x.identity = { status: "unresolved", reason: "hidden" };
    },
  ],
  [
    "stable specimen ID",
    (x) => {
      x.history.specimen.id = "new-id";
    },
  ],
  [
    "stable specimen slug",
    (x) => {
      x.history.specimen.slug = "new-slug";
    },
  ],
];
for (const [name, mutate] of rewrites)
  test(`rejects historical ${name} rewrite`, () => {
    const after = copy(tuberose);
    after.history.revision++;
    mutate(after);
    assert.throws(() => transition(tuberose, after), TypeError);
    assert.deepEqual(tuberose, fixture.examples[2].envelope);
  });

test("no-op revision may reorder structured records but never rewrite values", () => {
  const after = copy(tuberose);
  after.history.revision++;
  after.treatments.reverse();
  assert.deepEqual(transition(tuberose, after), after);
});

test("target cannot be converted into a specimen or acquire history through a transition", () => {
  assert.throws(() => transition(target, rose), TypeError);
  assert.throws(() => transition(rose, target), TypeError);
  assert.throws(() => transition(target, target), TypeError);
});

test("pinned public dossier fixtures do not invent source IDs, accepted specimen identity or release dates", () => {
  const sources = Object.fromEntries(
    Object.entries(fixture.sourceBlobs).map(([path, blob]) => [
      path,
      gitFile(fixture.sourceCommit, path, blob),
    ]),
  );
  const names = catalogNames(sources["lib/flowers/catalog.ts"]);
  for (const entry of fixture.examples.slice(0, 3))
    assert.equal(
      entry.catalogDisplay,
      names.get(entry.envelope.history.specimen.slug),
    );
  const notes = sources["docs/botanical-references.md"];
  assert.match(
    notes,
    /ornamental Rose and Lily concepts currently require taxonomic clarification/,
  );
  for (const entry of [rose, lily]) {
    assert.equal(read(entry).identity.status, "unresolved");
    assert.equal(read(entry).treatments.length, 0);
  }
  const wfoMetadata = JSON.parse(sources["data/taxonomy/source.json"]);
  const inventory = JSON.parse(sources["data/taxonomy/inventory.json"]);
  assert.equal(tuberose.treatments[0].source.version, wfoMetadata.version);
  assert.deepEqual(inventory.source, wfoMetadata);
  const dossier = sources["docs/research/tuberose.md"];
  assert.match(dossier, /Sources reviewed October 13, 2026/);
  assert.match(dossier, /pinned WFO inventory candidate\s+`wfo-0001425429`/);
  assert.match(
    dossier,
    /urn:lsid:ipni.org:names:318009-2\/general-information/,
  );
  assert.match(
    dossier,
    /instead accepts _Polianthes tuberosa_ and includes _Agave amica_ among synonyms/,
  );
  assert.equal(
    tuberose.treatments[0].acceptedName,
    dossier.match(/catalog concept is _([^_]+)_/)[1],
  );
  const reported = dossier.match(
    /instead accepts _([^_]+)_ and includes _([^_]+)_ among synonyms/,
  );
  assert.equal(tuberose.treatments[1].acceptedName, reported[1]);
  assert.deepEqual(tuberose.treatments[1].synonyms.names, [reported[2]]);
  assert.equal(tuberose.treatments[0].source.identifier, "wfo-0001425429");
  assert.equal(
    tuberose.treatments[1].source.identifier,
    "urn:lsid:ipni.org:names:318009-2",
  );
  assert.equal(tuberose.treatments[1].source.version, "2026-10-13");
  assert.equal(
    read(tuberose).treatments[1].versionMeaning,
    "repository-documented-review-date",
  );
  assert.deepEqual(read(tuberose).treatments[1].synonyms.names, [
    "Agave amica",
  ]);
});

test("synthetic target reuses the pinned plan expectations without asserting a real missing specimen", () => {
  const plan = fixture.targetPlan;
  const source = gitFile(plan.commit, plan.path, plan.blob);
  const parsed = JSON.parse(
    execFileSync(
      "python",
      [
        "-c",
        'import ast,json,sys; tree=ast.parse(sys.stdin.read()); fn=next(x for x in tree.body if isinstance(x,ast.FunctionDef) and x.name=="fixture"); ret=next(x for x in fn.body if isinstance(x,ast.Return)); fields={k.value:v for k,v in zip(ret.value.keys,ret.value.values)}; print(json.dumps({k:ast.literal_eval(fields[k]) for k in ["concepts","specimen","target"]}))',
      ],
      { input: source, encoding: "utf8" },
    ),
  );
  const concept = parsed.concepts.find((x) => x.id === parsed.target.concept);
  assert.equal(read(target).id, parsed.target.id);
  assert.equal(read(target).implemented, parsed.target.implemented);
  assert.equal(read(target).downloadable, parsed.target.downloadable);
  assert.deepEqual(target.treatment.source, {
    authority: concept.source.backbone,
    version: concept.source.version,
    identifier: concept.source.identifier,
  });
  assert.equal(target.treatment.acceptedName, concept.acceptedName);
  assert.deepEqual(target.treatment.synonyms.names, concept.synonyms);
  assert.equal(rose.history.specimen.id, parsed.specimen.id);
});

test("a prior source-qualified declaration cannot silently discard its selected treatment", () => {
  const before = copy(tuberose);
  before.history.assertions.pop();
  before.history.conflicts = [];
  before.treatments.pop();
  before.identity = {
    status: "source-qualified",
    treatments: [before.treatments[0].id],
  };
  const after = copy(before);
  after.history.revision++;
  after.identity = { status: "unresolved", reason: "silent removal" };
  assert.throws(() => transition(before, after), TypeError);
});

test("source and emitted declarations discriminate target-only records and retain readonly data", () => {
  const emitted = process.env.LC_TAXONOMY_EMITTED === "1";
  const file = fileURLToPath(
    new URL("../identity-envelope-consumer.mts", import.meta.url),
  );
  const specifier = emitted ? "./dist/index.js" : "./src/index.ts";
  const code = `import { readIdentityEnvelope, type IdentityEnvelope, type TaxonomyTargetEnvelope } from '${specifier}';
    declare const raw: unknown;
    const result: IdentityEnvelope = readIdentityEnvelope(raw);
    if (result.kind === 'taxonomy-target') {
      const implemented: false = result.implemented;
      // @ts-expect-error A target is not an authored specimen.
      result.history;
      // @ts-expect-error A target cannot advertise implementation.
      const invalid: TaxonomyTargetEnvelope = { ...result, implemented: true };
      void implemented; void invalid;
    } else {
      const id: string = result.history.specimen.id;
      // @ts-expect-error Stable specimen records are readonly.
      result.history.specimen.id = 'replace';
      // @ts-expect-error Specimen IDs are not branded runtime instance IDs.
      result.history.specimen.instanceId;
      // @ts-expect-error Treatments are readonly.
      result.treatments.push({});
      void id;
    }`;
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
  const program = ts.createProgram([file], options, host);
  const errors = ts.getPreEmitDiagnostics(program);
  assert.deepEqual(
    errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, "\n")),
    [],
  );
});

test("documented review dates validate actual calendar days without inventing a release", () => {
  for (const version of ["2000-02-29", "2028-02-29", "2026-12-31"]) {
    const input = copy(tuberose);
    input.treatments[1].source.version = version;
    input.history.assertions[1].source.version = version;
    assert.equal(read(input).treatments[1].source.version, version);
    assert.equal(
      read(input).treatments[1].versionMeaning,
      "repository-documented-review-date",
    );
  }
  for (const version of [
    "1900-02-29",
    "2026-02-29",
    "2026-04-31",
    "0000-01-01",
    "2026-00-01",
    "2026-13-01",
    "2026-01-00",
    "2026-1-1",
  ]) {
    const input = copy(tuberose);
    input.treatments[1].source.version = version;
    input.history.assertions[1].source.version = version;
    assert.throws(() => read(input), TypeError);
  }
});
