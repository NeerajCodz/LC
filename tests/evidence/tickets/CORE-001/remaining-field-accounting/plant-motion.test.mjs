import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";
const here = dirname(fileURLToPath(import.meta.url)),
  mapPath = resolve(here, "plant-motion-matrix.ts");
const parse = (path, body) =>
  ts.createSourceFile(path, body, ts.ScriptTarget.Latest, true);
const normalized = (n) => n.getText().replace(/\s/g, "");
function descendants(root, predicate) {
  const found = [];
  function visit(n) {
    if (predicate(n)) found.push(n);
    ts.forEachChild(n, visit);
  }
  visit(root);
  return found;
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
    read = host.readFile;
  host.readFile = (p) => (resolve(p) === mapPath ? body : read(p));
  const program = ts.createProgram([mapPath], options, host);
  return { program, diagnostics: ts.getPreEmitDiagnostics(program) };
}
let cache;
async function fixture() {
  assert.ok(
    existsSync(mapPath),
    "missing actual-source-typed PlantMotion matrix",
  );
  if (cache) return cache;
  const oracle = await import("./frozen-oracle.mjs");
  const wind = parse(
    "lib/flowers/wind.ts",
    oracle.frozenText("lib/flowers/wind.ts"),
  );
  const declaration = wind.statements.find(
    (n) => ts.isInterfaceDeclaration(n) && n.name.text === "PlantMotion",
  );
  assert.ok(declaration);
  const keys = declaration.members.map((n) => n.name.getText());
  const body = readFileSync(mapPath, "utf8"),
    { program, diagnostics } = compile(body);
  assert.equal(
    diagnostics.length,
    0,
    diagnostics
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
      .join("\n"),
  );
  let emitted;
  program.emit(undefined, (path, code) => {
    if (path.endsWith("/plant-motion-matrix.js")) emitted = code;
  });
  assert.ok(emitted);
  const context = {
    exports: {},
    require(name) {
      throw Error("runtime import forbidden: " + name);
    },
  };
  new vm.Script(emitted).runInNewContext(context);
  const data = JSON.parse(JSON.stringify(context.exports));
  const plant = parse(
    "components/flowers/FlowerPlant.tsx",
    oracle.frozenText("components/flowers/FlowerPlant.tsx"),
  );
  const component = plant.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.name?.text === "FlowerPlant",
  );
  assert.ok(component);
  cache = { oracle, keys, body, data, plant, component };
  return cache;
}
function validate(data, keys) {
  assert.deepEqual(Object.keys(data.plantMotion).sort(), [...keys].sort());
  for (const [key, row] of Object.entries(data.plantMotion)) {
    assert.equal(row.disposition, "preserve-value");
    assert.equal(row.owner, "motion");
    assert.equal(row.evidence, "plant");
    assert.equal(
      row.units,
      {
        x: "unresolved-source-length",
        z: "unresolved-source-length",
        drop: "unresolved-source-length",
        contact: "authored-coefficient",
        contactAngle: "radians",
        air: "authored-coefficient",
      }[key],
    );
    assert.ok(typeof row.preserve === "string" && row.preserve.length > 30);
  }
  const p = data.motionStatePolicy;
  assert.equal(p.storage, "mutable-per-instance");
  assert.equal(p.sharedBetweenInstances, false);
  assert.equal(p.partOfImmutableDefinition, false);
  assert.equal(p.hostOwnsScheduling, true);
  assert.equal(p.authoredFrameMayBePaused, true);
  assert.equal(p.sourceLengthToMeters, null);
  assert.equal(p.contactIsSIPressure, false);
  assert.equal(p.airIsPhysicalVelocity, false);
  assert.equal(p.airIsSIPressure, false);
  assert.equal(p.airComputedForUnpausedReducedMotion, true);
  assert.equal(p.airCanRemainNonzeroUnderReducedMotion, true);
  assert.equal(p.assessment, "source-accounting-only-not-runtime-replay");
}
test("accounts for all six actual PlantMotion keys as mutable per-instance motion state", async () => {
  const { keys, data } = await fixture();
  assert.deepEqual(keys, ["x", "z", "drop", "contact", "contactAngle", "air"]);
  validate(data, keys);
});
test("rejects omitted/extra fields, wrong SI/time units and shared/immutable/host-state claims", async () => {
  const { keys, data } = await fixture();
  validate(data, keys);
  for (const key of keys) {
    const x = structuredClone(data);
    delete x.plantMotion[key];
    assert.throws(() => validate(x, keys));
  }
  const extra = structuredClone(data);
  extra.plantMotion.extra = extra.plantMotion.air;
  assert.throws(() => validate(extra, keys));
  const mutants = [
    (x) => (x.plantMotion.x.units = "meters"),
    (x) => (x.plantMotion.z.units = "radians"),
    (x) => (x.plantMotion.drop.units = "dimensionless"),
    (x) => (x.plantMotion.contact.units = "Pa"),
    (x) => (x.plantMotion.contactAngle.units = "seconds"),
    (x) => (x.plantMotion.air.units = "m/s"),
    (x) => (x.plantMotion.air.disposition = "unknown"),
    (x) => (x.plantMotion.contact.owner = "host"),
    (x) => (x.motionStatePolicy.storage = "shared-definition"),
    (x) => (x.motionStatePolicy.sharedBetweenInstances = true),
    (x) => (x.motionStatePolicy.partOfImmutableDefinition = true),
    (x) => (x.motionStatePolicy.hostOwnsScheduling = false),
    (x) => (x.motionStatePolicy.sourceLengthToMeters = 1),
    (x) => (x.motionStatePolicy.contactIsSIPressure = true),
    (x) => (x.motionStatePolicy.airIsPhysicalVelocity = true),
    (x) => (x.motionStatePolicy.airIsSIPressure = true),
    (x) => (x.motionStatePolicy.airComputedForUnpausedReducedMotion = false),
    (x) => (x.motionStatePolicy.airCanRemainNonzeroUnderReducedMotion = false),
  ];
  for (const mutate of mutants) {
    const x = structuredClone(data);
    mutate(x);
    assert.throws(() => validate(x, keys));
  }
});
test("actual PlantMotion Record type rejects missing and extra keys at compile time", async () => {
  const { body } = await fixture(),
    file = parse(mapPath, body);
  const decl = file.statements
    .flatMap((s) =>
      ts.isVariableStatement(s) ? [...s.declarationList.declarations] : [],
    )
    .find((d) => d.name.getText() === "plantMotion");
  assert.ok(ts.isSatisfiesExpression(decl.initializer));
  const object = decl.initializer.expression;
  assert.ok(ts.isObjectLiteralExpression(object));
  for (const field of object.properties) {
    const missing =
      body.slice(0, field.getFullStart()) + body.slice(field.end + 1);
    assert.ok(
      compile(missing).diagnostics.some((d) =>
        ts
          .flattenDiagnosticMessageText(d.messageText, " ")
          .includes(field.name.getText()),
      ),
    );
  }
  const field = object.properties[0],
    extra =
      body.slice(0, field.name.pos) +
      " inventedField" +
      body.slice(field.name.end);
  assert.ok(
    compile(extra).diagnostics.some((d) =>
      ts
        .flattenDiagnosticMessageText(d.messageText, " ")
        .includes("inventedField"),
    ),
  );
});
test("frozen source proves instance-local initialization, spring/contact corrections and authored drop/contact-angle expressions", async () => {
  const { component, keys } = await fixture();
  const motion = descendants(
    component,
    (n) => ts.isVariableDeclaration(n) && n.name.getText() === "motion",
  );
  assert.equal(motion.length, 1);
  assert.equal(motion[0].parent.parent.parent, component.body);
  const init = motion[0].initializer;
  assert.ok(ts.isCallExpression(init));
  assert.equal(init.expression.getText(), "useRef");
  assert.equal(init.typeArguments[0].getText(), "PlantMotion");
  assert.deepEqual(
    init.arguments[0].properties.map((p) => p.name.getText()),
    keys,
  );
  for (const p of init.arguments[0].properties)
    assert.equal(p.initializer.getText(), "0");
  const assignments = descendants(
    component,
    (n) =>
      ts.isBinaryExpression(n) &&
      n.left.getText().startsWith("motion.current."),
  );
  const has = (left, op, right) =>
    assert.ok(
      assignments.some(
        (n) =>
          n.left.getText() === left &&
          n.operatorToken.kind === op &&
          normalized(n.right) === right,
      ),
      `${left} expected source assignment`,
    );
  has("motion.current.x", ts.SyntaxKind.EqualsToken, "springs.current.x.value");
  has("motion.current.z", ts.SyntaxKind.EqualsToken, "springs.current.z.value");
  has("motion.current.x", ts.SyntaxKind.PlusEqualsToken, "dx");
  has("motion.current.z", ts.SyntaxKind.PlusEqualsToken, "dz");
  has(
    "motion.current.drop",
    ts.SyntaxKind.EqualsToken,
    "(0.6*(motion.current.x**2+motion.current.z**2))/bendingLength",
  );
  has("motion.current.contact", ts.SyntaxKind.EqualsToken, "entry.pressure");
  has(
    "motion.current.contact",
    ts.SyntaxKind.EqualsToken,
    "damp(motion.current.contact,0,5,delta)",
  );
  has(
    "motion.current.contactAngle",
    ts.SyntaxKind.EqualsToken,
    "Math.atan2(-dx,-dz)",
  );
});
test("air remains a computed authored load under unpaused reduced motion while coupling is suppressed", async () => {
  const { component } = await fixture();
  const frame = descendants(
    component,
    (n) => ts.isCallExpression(n) && n.expression.getText() === "useFrame",
  );
  assert.equal(frame.length, 1);
  const callback = frame[0].arguments[0];
  assert.ok(ts.isArrowFunction(callback));
  const block = callback.body;
  assert.ok(ts.isBlock(block));
  const air = descendants(
    block,
    (n) => ts.isVariableDeclaration(n) && n.name.getText() === "air",
  );
  assert.equal(air.length, 1);
  assert.equal(air[0].parent.parent.parent, block);
  assert.equal(
    normalized(air[0].initializer),
    "windLoad(airTime,position[0],position[2],gust)",
  );
  const amplitude = descendants(
    block,
    (n) => ts.isVariableDeclaration(n) && n.name.getText() === "amplitude",
  )[0];
  assert.ok(ts.isConditionalExpression(amplitude.initializer));
  assert.equal(amplitude.initializer.condition.getText(), "reducedMotion");
  assert.equal(amplitude.initializer.whenTrue.getText(), "0");
  assert.ok(air[0].pos < amplitude.pos);
  const assignment = descendants(
    block,
    (n) =>
      ts.isBinaryExpression(n) && n.left.getText() === "motion.current.air",
  );
  assert.equal(assignment.length, 1);
  assert.equal(assignment[0].parent.parent, block);
  assert.equal(normalized(assignment[0].right), "Math.abs(air)");
  assert.ok(assignment[0].pos > amplitude.pos);
  const earlyPause = block.statements.find(
    (n) => ts.isIfStatement(n) && n.expression.getText() === "paused",
  );
  assert.ok(earlyPause && ts.isReturnStatement(earlyPause.thenStatement));
  const wind = descendants(
    component,
    (n) => ts.isVariableDeclaration(n) && n.name.getText() === "wind",
  )[0];
  assert.ok(ts.isConditionalExpression(wind.initializer));
  assert.equal(wind.initializer.condition.getText(), "reducedMotion");
  assert.equal(wind.initializer.whenTrue.getText(), "0");
});
test("pinned consumers read authored contact/angle/air without introducing a portable physical-unit claim", async () => {
  const { oracle } = await fixture();
  const whorl = parse(
    "components/flowers/PetalWhorl.tsx",
    oracle.frozenText("components/flowers/PetalWhorl.tsx"),
  );
  const readNames = descendants(whorl, (n) =>
    ts.isPropertyAccessExpression(n),
  ).map((n) => n.getText());
  for (const key of ["air", "contact", "contactAngle"])
    assert.ok(readNames.includes("motion.current." + key));
  const assembly = oracle
    .frozenText("components/flowers/SpecimenAssembly.tsx")
    .replace(/\s/g, "");
  assert.ok(assembly.includes("(motion?.current.contact??0)*c.nod"));
  for (const path of [
    "lib/flowers/wind.ts",
    "components/flowers/FlowerPlant.tsx",
    "components/flowers/PetalWhorl.tsx",
    "components/flowers/SpecimenAssembly.tsx",
  ])
    assert.ok(oracle.lock.sources[path]);
});
