/** Ticket-local evidence tests. No library entrypoint, workspace export or production validator. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { audit } from "../../../../scripts/v2-boundaries/check.mts";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const ticket = "tests/evidence/tickets/TAX-001/";
const pkg = "packages/taxonomy/";
const read = (name) => readFileSync(join(root, name));
const report = (name) => JSON.parse(read(ticket + name));
const digest = (b) => createHash("sha256").update(b).digest("hex");
const fixture = JSON.parse(
  read(pkg + "tests/fixtures/source-qualified-records.json"),
);
const records = fixture.examples.map((e) => e.envelope);
const historical = "8e143fbc5531ed5df3953d2fdfc14bc9f54ef710";
const archived = {
  "identity-schema-check.json": "prior-proof/586/schema.json",
  "contract-test-results.json": "prior-proof/586/checks.json",
  "provenance-review.json": "prior-proof/586/origins.json",
};
const reports = Object.keys(archived);
const originals = [
  "README.md",
  ...reports,
  "identity.py",
  "test_identity.py",
  "fixtures.py",
  ...[
    "README.md",
    "results.json",
    "history.py",
    "test_history.py",
    "synthetic-history.json",
  ].map((n) => "conflict-history/" + n),
];
test("all twelve #586 inputs retain exact Git bytes; earlier reports have distinct archival names", () => {
  const prior = report("provenance-review.json").priorProof;
  assert.equal(prior.commit, historical);
  for (const file of reports) {
    const current = report(file);
    assert.equal(current.inputs.priorEvidence586, historical);
    assert.deepEqual(current.priorReport, {
      retainedAs: archived[file],
      ...prior.files[file],
    });
  }
  assert.deepEqual(Object.keys(prior.files).sort(), [...originals].sort());
  for (const key of originals) {
    const bytes = execFileSync(
      "git",
      ["--no-replace-objects", "show", historical + ":" + ticket + key],
      { cwd: root },
    );
    assert.equal(digest(bytes), prior.files[key].sha256, key);
    const oid = createHash("sha1")
      .update("blob " + bytes.length + "\0")
      .update(bytes)
      .digest("hex");
    assert.equal(oid, prior.files[key].gitBlob, key);
    const actual = read(ticket + (archived[key] ?? key));
    assert.deepEqual(
      key === "README.md" ? actual.subarray(-bytes.length) : actual,
      bytes,
      key,
    );
  }
});
test("scoped historical source pins still identify exact byte prefixes; current source has a separate pin", () => {
  const provenance = report("provenance-review.json");
  const source = read(pkg + "src/index.ts");
  assert.equal(digest(source), provenance.currentSourceSha256);
  const names = ["specimen-roles", "trait-evidence", "organ-corrections"];
  assert.deepEqual(
    Object.keys(provenance.earlierSourcePrefixes).sort(),
    [...names].sort(),
  );
  for (const name of names) {
    const size = provenance.earlierSourcePrefixes[name];
    assert(Number.isSafeInteger(size) && size > 0 && size < source.length);
    assert.equal(
      digest(source.subarray(0, size)),
      report(name + "/provenance.json").sha256[pkg + "src/index.ts"],
    );
  }
  for (const name of [
    "source-qualified-records",
    "specimen-roles",
    "trait-evidence",
    "organ-corrections",
    "identity-register",
  ])
    assert.equal(
      digest(read(pkg + "tests/fixtures/" + name + ".json")),
      provenance.fixtures[name],
    );
});
test("the three canonical reports reference all twelve scoped records and no substitute paths", () => {
  const phases = [
    "identity-envelope",
    "identity-register",
    "specimen-roles",
    "trait-evidence",
    "organ-corrections",
  ];
  for (const file of reports) {
    const expected = phases.flatMap((p) => {
      if (p.startsWith("identity-")) return [p + "/" + file];
      if (file === "identity-schema-check.json") return [];
      return [
        p +
          "/" +
          (file === "provenance-review.json" ? "provenance.json" : file),
      ];
    });
    const rows = report(file).components;
    assert.deepEqual(Object.keys(rows).sort(), expected.sort());
    for (const key of expected)
      assert.equal(rows[key], digest(read(ticket + key)), key);
  }
});
test("the existing boundary checker resolves the sole TS entry and built declarations without external edges", () => {
  const config = report("private-boundary.json");
  assert.deepEqual(config.compilerOptions, {
    module: "NodeNext",
    moduleResolution: "NodeNext",
    target: "ES2022",
    lib: ["es2022"],
    types: [],
  });
  assert.deepEqual(config.units, [
    {
      id: "taxonomy",
      role: "taxonomy",
      root: "packages/taxonomy",
      entries: ["src/index.ts", "dist/index.d.ts"],
    },
  ]);
  for (const mode of ["resolve", "policy"]) {
    const result = audit(root, config, mode);
    assert.deepEqual(result.problems, []);
    assert.deepEqual(result.violations, []);
    assert.equal(result.status, mode === "resolve" ? "resolved" : "allow");
    assert.equal(result.resolution, "complete");
    assert.deepEqual(result.edges, []);
  }
});
test("a detached NodeNext consumer uses only the emitted private files, with no V1 or source dependency", () => {
  const temp = mkdtempDisposableSync(join(tmpdir(), "lc-taxonomy-consumer-"));
  try {
    const dir = temp.path;
    const manifest = JSON.parse(read(pkg + "package.json"));
    assert.equal(manifest.private, true);
    assert.equal(manifest.type, "module");
    for (const key of [
      "exports",
      "main",
      "dependencies",
      "peerDependencies",
      "optionalDependencies",
    ])
      assert(!Object.hasOwn(manifest, key));
    mkdirSync(join(dir, "taxonomy/dist"), { recursive: true });
    for (const path of ["package.json", "dist/index.js", "dist/index.d.ts"])
      copyFileSync(join(root, pkg + path), join(dir, "taxonomy", path));
    const js = readFileSync(join(dir, "taxonomy/dist/index.js"), "utf8");
    assert.deepEqual(ts.preProcessFile(js, true, true).importedFiles, []);
    const file = join(dir, "consumer.mts");
    writeFileSync(
      file,
      `import {migrateIdentityEnvelopeV1,readIdentityRegister,lookupIdentityRoute,serializeIdentityRegister,type IdentityRegister} from "./taxonomy/dist/index.js";
 export function probe(legacy:unknown){
  const snapshot:IdentityRegister=migrateIdentityEnvelopeV1(legacy);
  const text=serializeIdentityRegister(snapshot);
  const current=readIdentityRegister(JSON.parse(text));
  return {records:current.records,rose:lookupIdentityRoute(current,"rose"),lily:lookupIdentityRoute(current,"lily"),miss:lookupIdentityRoute(current,"Synthetic test alias")};
 }`,
    );
    const program = ts.createProgram([file], {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      target: ts.ScriptTarget.ES2022,
      lib: ["lib.es2022.d.ts"],
      types: [],
      strict: true,
      exactOptionalPropertyTypes: true,
      noUncheckedIndexedAccess: true,
      noEmitOnError: true,
    });
    assert(program.getSourceFile(join(dir, "taxonomy/dist/index.d.ts")));
    assert.deepEqual(
      program
        .getSourceFiles()
        .filter((f) => !program.isSourceFileDefaultLibrary(f))
        .map((f) => f.fileName)
        .sort(),
      [file, join(dir, "taxonomy/dist/index.d.ts")].sort(),
    );
    assert.deepEqual(
      ts
        .getPreEmitDiagnostics(program)
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
      [],
    );
    assert.equal(program.emit().emitSkipped, false);
    const out = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        'import {probe} from "./consumer.mjs";import {readFileSync} from "node:fs";console.log(JSON.stringify(probe(JSON.parse(readFileSync(0,"utf8")))))',
      ],
      { cwd: dir, env: {}, input: JSON.stringify(records), encoding: "utf8" },
    );
    const result = JSON.parse(out);
    assert.deepEqual(result.records, records);
    for (const [i, slug] of ["rose", "lily"].entries())
      assert.deepEqual(result[slug], {
        status: "canonical",
        specimenId: records[i].history.specimen.id,
      });
    assert.deepEqual(result.miss, { status: "not-found" });
  } finally {
    temp.remove();
  }
});
