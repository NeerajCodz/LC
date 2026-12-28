// Checks the live type inventory; surface-cpu.test.mjs verifies the frozen runtime.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import vm from "node:vm";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");
const mapPath = resolve(here, "surface-field-map.ts");
const read = (path) => readFileSync(path, "utf8");
const parse = (path, body = read(path)) =>
  ts.createSourceFile(path, body, ts.ScriptTarget.Latest, true);
function declaredInterface(path, name) {
  const declaration = parse(resolve(root, path)).statements.find(
    (s) => ts.isInterfaceDeclaration(s) && s.name.text === name,
  );
  assert.ok(declaration, `actual ${name} declaration required`);
  return declaration;
}
const surfaceDeclaration = declaredInterface(
  "lib/three/specimenModel.ts",
  "SpecimenSurface",
);
const surfaceKeys = surfaceDeclaration.members.map((m) => m.name.getText());
const cohesionKeys = declaredInterface(
  "lib/three/petalDynamics.ts",
  "ClosedCohesion",
).members.map((m) => m.name.getText());
const attachmentKeys = surfaceDeclaration.members
  .find((m) => m.name.getText() === "cageAttachment")
  .type.members.map((m) => m.name.getText());
function compile(body = read(mapPath)) {
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    strict: true,
    skipLibCheck: true,
    types: [],
    lib: ["lib.es2022.d.ts"],
    esModuleInterop: true,
  };
  const host = ts.createCompilerHost(options);
  const originalRead = host.readFile;
  host.readFile = (path) =>
    resolve(path) === mapPath ? body : originalRead(path);
  const program = ts.createProgram([mapPath], options, host);
  return { program, diagnostics: ts.getPreEmitDiagnostics(program) };
}
let evidence;
function loadMap() {
  assert.ok(
    existsSync(mapPath),
    "missing source-typed surface field evidence map",
  );
  if (evidence) return evidence;
  const { program, diagnostics } = compile();
  assert.equal(
    diagnostics.length,
    0,
    diagnostics
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
      .join("\n"),
  );
  let emitted;
  program.emit(undefined, (file, code) => {
    if (file.endsWith("surface-field-map.js")) emitted = code;
  });
  assert.ok(emitted);
  const context = {
    exports: {},
    require(name) {
      throw Error(`evidence runtime import forbidden: ${name}`);
    },
  };
  new vm.Script(emitted).runInNewContext(context);
  evidence = JSON.parse(JSON.stringify(context.exports));
  return evidence;
}
function validate(e) {
  for (const [name, keys] of [
    ["surfaceFields", surfaceKeys],
    ["cohesionFields", cohesionKeys],
    ["attachmentFields", attachmentKeys],
  ]) {
    assert.deepEqual(
      Object.keys(e[name]).sort(),
      [...keys].sort(),
      `${name}: exhaustive source keys`,
    );
    for (const [field, row] of Object.entries(e[name])) {
      assert.ok(
        [
          "preserve-value",
          "preserve-structured",
          "unsupported-executable-binding",
          "unsupported-reference-binding",
        ].includes(row.disposition),
        `${name}.${field}: explicit disposition required`,
      );
      assert.equal(typeof row.owner, "string");
      assert.ok(row.owner.length);
      assert.equal(typeof row.preserve, "string");
      assert.ok(row.preserve.length);
    }
  }
  assert.equal(
    e.surfaceFields.sample.disposition,
    "unsupported-executable-binding",
  );
  assert.equal(
    e.surfaceFields.pressureSample.disposition,
    "unsupported-executable-binding",
  );
  assert.equal(
    e.attachmentFields.uv.disposition,
    "unsupported-executable-binding",
  );
  assert.equal(
    e.attachmentFields.surface.disposition,
    "unsupported-reference-binding",
  );
  for (const [field, expected] of Object.entries({
    outerSide: 1,
    periodic: false,
    flexible: false,
    contactObstacle: false,
    delay: 0,
    compliance: 0.00008,
    shapeCompliance: "effective compliance * 125",
    pinMidrib: false,
    pinnedBase: 0,
    overviewColumns: "periodic ? 24 : 6",
    overviewRows: 6,
    minimumColumns: 0,
    minimumRows: 0,
  }))
    assert.equal(
      e.surfaceFields[field].effectiveDefault,
      expected,
      `${field}: faithful default`,
    );
  assert.equal(e.surfaceFields.pinnedBase.disposition, "preserve-value");
  assert.equal(e.cohesionFields.persistent.effectiveDefault, false);
  assert.equal(e.surfaceFields.thickness.units, "unresolved-source-length");
  assert.equal(
    e.surfaceFields.delay.units,
    "authored-bloom-parameter-not-seconds",
  );
  assert.deepEqual(e.cageSelection.default, [3, 5]);
  assert.equal(e.cageSelection.missingMobileUsesDesktop, false);
  assert.equal(e.samplingPolicy.domain, "nominal-normalized-UV");
  assert.equal(e.samplingPolicy.periodicDerivativeProbe, 0.0001);
  assert.equal(e.samplingPolicy.clampPeriodicU, false);
}
test("accounts for all 24 current surface fields, plus 3 cohesion and 2 attachment fields", () => {
  assert.equal(surfaceKeys.length, 24);
  assert.equal(cohesionKeys.length, 3);
  assert.equal(attachmentKeys.length, 2);
  validate(loadMap());
});
test("rejects omitted, extra, uncertain and falsely portable field classifications", () => {
  const positive = loadMap();
  validate(positive);
  for (const mutate of [
    (e) => delete e.surfaceFields.thickness,
    (e) => delete e.surfaceFields.pinnedBase,
    (e) => (e.surfaceFields.extra = e.surfaceFields.thickness),
    (e) => delete e.cohesionFields.persistent,
    (e) => delete e.attachmentFields.uv,
    (e) => (e.surfaceFields.sample.disposition = "preserve-value"),
    (e) => (e.surfaceFields.pressureSample.disposition = "preserve-value"),
    (e) => (e.attachmentFields.surface.disposition = "preserve-value"),
    (e) => (e.attachmentFields.uv.disposition = "preserve-value"),
    (e) => (e.surfaceFields.thickness.disposition = "uncertain"),
    (e) => (e.surfaceFields.periodic.disposition = "omitted"),
    (e) => (e.surfaceFields.compliance.effectiveDefault = 1),
    (e) => (e.surfaceFields.shapeCompliance.effectiveDefault = "compliance"),
    (e) => (e.surfaceFields.outerSide.effectiveDefault = -1),
    (e) => (e.cageSelection.missingMobileUsesDesktop = true),
    (e) => (e.samplingPolicy.clampPeriodicU = true),
  ]) {
    const changed = structuredClone(positive);
    mutate(changed);
    assert.throws(() => validate(changed));
  }
});
test("actual source-typed Record rejects a missing field and an extra field at compile time", () => {
  loadMap();
  const body = read(mapPath);
  const file = parse(mapPath, body);
  const declaration = file.statements
    .flatMap((s) =>
      ts.isVariableStatement(s) ? [...s.declarationList.declarations] : [],
    )
    .find((d) => d.name.getText() === "surfaceFields");
  const object = declaration.initializer.expression;
  assert.ok(ts.isObjectLiteralExpression(object));
  const field = object.properties.find((p) => p.name.getText() === "thickness");
  const omitted =
    body.slice(0, field.getFullStart()) + body.slice(field.end + 1);
  assert.ok(
    compile(omitted).diagnostics.some((d) =>
      ts.flattenDiagnosticMessageText(d.messageText, " ").includes("thickness"),
    ),
  );
  const renamed =
    body.slice(0, field.name.pos) +
    " unexpectedField" +
    body.slice(field.name.end);
  assert.ok(
    compile(renamed).diagnostics.some((d) =>
      ts
        .flattenDiagnosticMessageText(d.messageText, " ")
        .includes("unexpectedField"),
    ),
  );
});
