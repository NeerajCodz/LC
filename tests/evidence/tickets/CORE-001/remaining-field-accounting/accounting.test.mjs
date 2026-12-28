import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url)),
  root = resolve(here, "../../../../..");
const mapPath = resolve(here, "field-matrix.ts"),
  read = (p) => readFileSync(p, "utf8");
const parse = (p, body = read(p)) =>
  ts.createSourceFile(p, body, ts.ScriptTarget.Latest, true);
const sourceTypes = "lib/flowers/types.ts",
  sourceModel = "lib/three/specimenModel.ts";
const groups = [
  ["flowerProps", sourceTypes, "FlowerProps", 24],
  ["petalProfile", sourceTypes, "PetalProfile", 19],
  ["petalLayer", sourceTypes, "PetalLayer", 9],
  ["flowerStructure", sourceTypes, "FlowerStructure", 25],
  ["specimenOrgan", sourceModel, "SpecimenOrgan", 14],
  ["specimenCluster", sourceModel, "SpecimenCluster", 4],
  ["specimenModel", sourceModel, "SpecimenModel", 5],
  ["instancePose", sourceModel, "SpecimenInstancePose", 6],
  ["instanceGroup", sourceModel, "SpecimenInstanceGroup", 5],
  ["portraitBounds", sourceTypes, "FlowerStructure", 2, "portraitBounds"],
  ["blossom", sourceTypes, "FlowerStructure", 3, "blossoms"],
  ["petalPalette", "lib/flowers/palettes.ts", "PetalPalette", 7],
];
function fields([, path, name, , nested]) {
  const decl = parse(resolve(root, path)).statements.find(
    (s) => ts.isInterfaceDeclaration(s) && s.name.text === name,
  );
  assert.ok(decl, `${path} actual ${name}`);
  let members = decl.members;
  if (nested) {
    let type = members.find((m) => m.name.getText() === nested).type;
    if (ts.isArrayTypeNode(type)) type = type.elementType;
    members = type.members;
  }
  return members.map((m) => m.name.getText());
}
function compile(body) {
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    strict: true,
    skipLibCheck: true,
    types: [],
    lib: ["lib.es2022.d.ts"],
    esModuleInterop: true,
  };
  const host = ts.createCompilerHost(options),
    originalRead = host.readFile;
  host.readFile = (p) => (resolve(p) === mapPath ? body : originalRead(p));
  const program = ts.createProgram([mapPath], options, host);
  return { program, diagnostics: ts.getPreEmitDiagnostics(program) };
}
let cached;
function matrix() {
  assert.ok(existsSync(mapPath), "missing remaining source-typed field matrix");
  if (cached) return cached;
  // Compile against the current declarations, independently of the historical oracle.
  const { program, diagnostics } = compile(read(mapPath));
  assert.equal(
    diagnostics.length,
    0,
    diagnostics
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
      .join("\n"),
  );
  let emitted;
  program.emit(undefined, (p, body) => {
    if (p.endsWith("/field-matrix.js")) emitted = body;
  });
  assert.ok(emitted, "matrix emitted");
  const context = {
    exports: {},
    require(name) {
      throw Error(`runtime import forbidden: ${name}`);
    },
  };
  new vm.Script(emitted).runInNewContext(context);
  cached = JSON.parse(JSON.stringify(context.exports));
  return cached;
}
const allowedDispositions = [
  "preserve-value",
  "preserve-structured",
  "host-control",
  "adapter-owned",
  "unsupported-executable-binding",
];
const allowedOwners = [
  "catalog",
  "geometry",
  "materials",
  "motion",
  "placement",
  "host",
  "renderer-adapter",
];
const allowedUnits = [
  "not-applicable",
  "unresolved-source-length",
  "authored-coefficient",
  "dimensionless",
  "radians",
  "count",
  "color-input",
  "source-index-not-id",
  "authored-bloom-parameter-not-seconds",
];
function validate(e) {
  for (const g of groups) {
    const [name, , , count] = g,
      keys = fields(g);
    assert.equal(keys.length, count, name);
    assert.deepEqual(
      Object.keys(e[name]).sort(),
      keys.sort(),
      `${name} actual keys`,
    );
    for (const [field, row] of Object.entries(e[name])) {
      assert.ok(
        allowedDispositions.includes(row.disposition),
        `${name}.${field} disposition`,
      );
      assert.ok(allowedOwners.includes(row.owner), `${name}.${field} owner`);
      assert.ok(allowedUnits.includes(row.units), `${name}.${field} units`);
      assert.ok(
        typeof row.preserve === "string" && row.preserve.length > 20,
        `${name}.${field} preservation`,
      );
      assert.ok(
        e.sourceReferences[row.evidence],
        `${name}.${field} source evidence`,
      );
    }
  }
  for (const name of ["onHover", "onClick"])
    assert.equal(
      e.flowerProps[name].disposition,
      "unsupported-executable-binding",
    );
  for (const name of [
    "interactive",
    "hovered",
    "cursorStrength",
    "reducedMotion",
    "paused",
    "pulse",
    "pulseSerial",
  ])
    assert.equal(e.flowerProps[name].owner, "host");
  for (const name of ["quality", "physics"])
    assert.notEqual(e.flowerProps[name].owner, "geometry");
  for (const [group, key] of [
    ["flowerProps", "position"],
    ["petalProfile", "length"],
    ["petalProfile", "width"],
    ["petalProfile", "thickness"],
    ["petalProfile", "twist"],
    ["petalLayer", "height"],
    ["specimenOrgan", "radius"],
    ["specimenOrgan", "points"],
    ["specimenOrgan", "foldedPoints"],
    ["specimenOrgan", "endRadius"],
    ["instancePose", "foldedPosition"],
    ["flowerStructure", "stemLength"],
    ["flowerStructure", "headRadius"],
    ["portraitBounds", "min"],
    ["portraitBounds", "max"],
  ])
    assert.equal(
      e[group][key].units,
      "unresolved-source-length",
      `${group}.${key} cannot infer meters/radians`,
    );
  for (const [group, key] of [
    ["petalLayer", "delay"],
    ["instancePose", "delay"],
    ["instancePose", "phase"],
  ])
    assert.equal(e[group][key].units, "authored-bloom-parameter-not-seconds");
  assert.equal(e.petalProfile.lobes.units, "authored-coefficient");
  assert.equal(e.petalProfile.spots.owner, "materials");
  assert.equal(e.specimenOrgan.sectionRoll.units, "radians");
  assert.equal(e.flowerStructure.previewScale.owner, "host");
  assert.equal(e.flowerStructure.cameraElevation.owner, "host");
  assert.equal(e.flowerStructure.headCenter.owner, "geometry");
  assert.equal(e.flowerStructure.portraitBounds.owner, "geometry");
  const plantingRadius = e.flowerStructure.plantingRadius;
  assert.equal(plantingRadius.disposition, "preserve-value");
  assert.equal(plantingRadius.owner, "placement");
  assert.equal(plantingRadius.units, "unresolved-source-length");
  assert.equal(plantingRadius.evidence, "garden");
  assert.equal(
    e.specimenModel.ambientSurfaceBatching.owner,
    "renderer-adapter",
  );
  assert.equal(e.instanceGroup.surfaces.disposition, "preserve-structured");
  assert.equal(e.compatibility.prototypeSharing, "immutable-definition-only");
  assert.equal(e.compatibility.sharedSimulationNodes, false);
  assert.equal(e.compatibility.unknownSourceLengthToMeters, null);
  assert.equal(e.compatibility.genericPortableSamplerImplemented, false);
  assert.equal(e.compatibility.genericPortableMaterialImplemented, false);
  assert.equal(e.compatibility.fullAC4Acceptance, false);
  const organ = e.compatibility.organ;
  assert.deepEqual(organ.foldedRadiusFallback, ["foldedRadius", "radius"]);
  assert.equal(organ.endRadiusFallbackScale, 0.6);
  assert.equal(
    organ.foldedEndRadiusRule,
    "(endRadius ?? radius * 0.6) * foldedRadiusEffective / radius",
  );
  assert.equal(
    organ.missingFoldedWithinMorphPartition,
    "identity-position-and-normal",
  );
  assert.equal(
    organ.includedBatchWithoutAnyFoldedGeometry,
    "half-scale-position-original-normal",
  );
  assert.equal(organ.staticBatch, "identity-position-and-normal");
  assert.equal(
    organ.fineRetention,
    "high/ultra all; otherwise source index % 3 === 0",
  );
  assert.equal(e.compatibility.instances.missingFoldedPosition, "position");
  assert.equal(
    e.compatibility.instances.surfacePressureAttachmentAndMinimums,
    "not-universally-consumed-by-frozen-instance-path",
  );
  const mesh = e.meshAttributes;
  assert.deepEqual(mesh.shell.base, ["position", "normal", "uv", "color"]);
  assert.deepEqual(mesh.tube.base, ["position", "normal", "color"]);
  assert.equal(mesh.tube.uv, "absent-not-synthesized");
  assert.deepEqual(mesh.surface.base, [
    "position",
    "normal",
    "uv",
    "color",
    "tissueSide",
  ]);
  assert.deepEqual(mesh.surface.morphTargets, [
    "closed-position+normal",
    "optional-pressed-position+normal",
  ]);
  assert.deepEqual(mesh.surfaceBatch.extra, [
    "lcBloomStart",
    "lcClusterIndex",
    "lcClosedPosition",
    "lcClosedNormal",
  ]);
  assert.deepEqual(mesh.surfaceBatch.optional, [
    "lcPressedPosition",
    "lcPressedNormal",
  ]);
  assert.equal(
    mesh.surfaceBatch.morphAttributes,
    "cleared-after-named-attribute-transfer",
  );
  assert.equal(mesh.surfaceBatch.positionSpace, "cluster-local-not-baked");
  assert.equal(
    mesh.surfaceBatch.boundsSpace,
    "cluster-transformed-with-source-0.025-padding",
  );
  assert.equal(mesh.organBatch.uv, "absent-not-synthesized");
  for (const row of Object.values(e.materialBoundary.rendererState))
    assert.equal(row.disposition, "adapter-owned");
  assert.equal(e.materialBoundary.callbacks, "unsupported-executable-binding");
  assert.equal(
    e.materialBoundary.shaderAndTextureParity,
    "not-executed-not-certified",
  );
}

test("accounts for 111 current top-level fields plus 5 nested bounds/blossom and 7 palette fields", () => {
  assert.equal(
    groups.slice(0, 9).reduce((n, g) => n + g[3], 0),
    111,
  );
  const e = matrix();
  validate(e);
  const { path, symbols } = e.sourceReferences.garden;
  assert.equal(path, "lib/flowers/garden.ts");
  assert.deepEqual(symbols, ["plantingEnvelope", "arrangePlantings"]);
  const garden = parse(resolve(root, path));
  function usesPlantingRadius(node) {
    return (
      (ts.isPropertyAccessExpression(node) &&
        node.name.text === "plantingRadius") ||
      ts.forEachChild(node, usesPlantingRadius)
    );
  }
  for (const symbol of symbols) {
    const fn = garden.statements.find(
      (s) => ts.isFunctionDeclaration(s) && s.name?.text === symbol,
    );
    assert.ok(fn && usesPlantingRadius(fn), `${symbol} uses plantingRadius`);
  }
});
test("rejects every missing field, extra field and unspecified disposition on the positive source inventory", () => {
  const e = matrix();
  validate(e);
  for (const [group] of groups) {
    for (const field of Object.keys(e[group])) {
      const x = structuredClone(e);
      delete x[group][field];
      assert.throws(() => validate(x), undefined, `${group}.${field}`);
    }
    const x = structuredClone(e);
    x[group].inventedField = x[group][Object.keys(x[group])[0]];
    assert.throws(() => validate(x));
  }
  for (const value of ["unknown", "omitted", "portable-callback"]) {
    const x = structuredClone(e);
    x.flowerProps.onClick.disposition = value;
    assert.throws(() => validate(x));
  }
});
test("rejects false unit, callback, mutable-sharing, LOD, bounds and material claims", () => {
  const e = matrix();
  validate(e);
  const mutations = [
    (x) => (x.flowerProps.onClick.disposition = "preserve-value"),
    (x) => (x.flowerProps.onHover.disposition = "host-control"),
    (x) => (x.petalProfile.twist.units = "radians"),
    (x) => (x.specimenOrgan.radius.units = "meters"),
    (x) => (x.instancePose.phase.units = "seconds"),
    (x) => (x.petalLayer.delay.units = "dimensionless"),
    (x) => (x.petalProfile.lobes.units = "count"),
    (x) => (x.petalProfile.spots.owner = "geometry"),
    (x) => (x.flowerStructure.portraitBounds.owner = "host"),
    (x) => (x.flowerStructure.previewScale.owner = "geometry"),
    (x) => (x.flowerStructure.plantingRadius.owner = "geometry"),
    (x) => (x.compatibility.prototypeSharing = "mutable-simulation"),
    (x) => (x.compatibility.sharedSimulationNodes = true),
    (x) => (x.compatibility.unknownSourceLengthToMeters = 1),
    (x) => (x.compatibility.genericPortableSamplerImplemented = true),
    (x) => (x.compatibility.genericPortableMaterialImplemented = true),
    (x) => (x.compatibility.fullAC4Acceptance = true),
    (x) => (x.compatibility.organ.fineRetention = "always all"),
    (x) => (x.compatibility.organ.staticBatch = "half-scale"),
    (x) => (x.compatibility.organ.foldedEndRadiusRule = "endRadius unchanged"),
    (x) => (x.meshAttributes.tube.uv = "generated"),
    (x) => x.meshAttributes.surface.morphTargets.reverse(),
    (x) => (x.meshAttributes.surfaceBatch.optional = []),
    (x) => (x.meshAttributes.surfaceBatch.positionSpace = "world"),
    (x) => (x.materialBoundary.callbacks = "serialized"),
    (x) =>
      (x.materialBoundary.rendererState.shaderPrograms.disposition =
        "preserve-value"),
  ];
  for (const mutate of mutations) {
    const x = structuredClone(e);
    mutate(x);
    assert.throws(() => validate(x));
  }
});
for (const [name] of groups)
  test(`actual type compiler rejects omitted and extra ${name} key`, () => {
    matrix();
    const body = read(mapPath),
      file = parse(mapPath, body);
    const decl = file.statements
      .flatMap((s) =>
        ts.isVariableStatement(s) ? [...s.declarationList.declarations] : [],
      )
      .find((d) => d.name.getText() === name);
    assert.ok(decl && ts.isSatisfiesExpression(decl.initializer));
    const object = decl.initializer.expression;
    assert.ok(ts.isObjectLiteralExpression(object));
    const property = object.properties[0],
      key = property.name.getText();
    const missing =
      body.slice(0, property.getFullStart()) + body.slice(property.end + 1);
    assert.ok(
      compile(missing).diagnostics.some((d) =>
        ts.flattenDiagnosticMessageText(d.messageText, " ").includes(key),
      ),
    );
    const extra =
      body.slice(0, property.name.pos) +
      " inventedField" +
      body.slice(property.name.end);
    assert.ok(
      compile(extra).diagnostics.some((d) =>
        ts
          .flattenDiagnosticMessageText(d.messageText, " ")
          .includes("inventedField"),
      ),
    );
  });
test("material inputs and historical source references remain tied to frozen declarations", async () => {
  const oracle = await import("./frozen-oracle.mjs");
  const e = matrix();
  for (const [name, reference] of Object.entries(e.sourceReferences)) {
    // The current-only plantingRadius consumer is checked against live source.
    if (name !== "garden") assert.ok(oracle.lock.sources[reference.path], name);
  }
  for (const [name, entry] of Object.entries(e.materialBoundary.inputs)) {
    const text = oracle.frozenText(entry.source),
      file = parse(entry.source, text);
    const fn = file.statements.find(
      (s) => ts.isFunctionDeclaration(s) && s.name?.text === name,
    );
    assert.ok(fn);
    assert.deepEqual(
      Object.keys(entry.fields),
      fn.parameters.map((p) => p.name.getText(file)),
    );
    for (const row of Object.values(entry.fields)) {
      assert.ok(row.owner === "materials");
      assert.ok(row.preserve.length > 20);
    }
  }
  assert.throws(
    () =>
      oracle.verifySource(
        sourceTypes,
        Buffer.from(oracle.frozenText(sourceTypes) + "\n// changed signature"),
      ),
    /drift/,
  );
});
