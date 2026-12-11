import test from "node:test";
import assert from "node:assert/strict";
import { defineEvaluation, parseEvaluationInput } from "./contract.mts";
import {
  definition,
  legacyDefinition,
  input,
  frame,
  clone,
} from "./fixtures.mjs";
const invalid = (fn, code) => assert.throws(fn, (e) => e.code === code);
test("immutable definitions detach all graph values and retain distinct stable IDs", () => {
  const raw = definition();
  const d = defineEvaluation(raw);
  raw.graph.nodes[1].frame.translation[1] = 9;
  assert.equal(d.graph.nodes[1].frame.translation[1], 0.1);
  assert.deepEqual(
    d.graph.nodes.map((n) => n.id),
    ["o-10", "o-21", "o-22"],
  );
  assert.ok(
    Object.isFrozen(d) && Object.isFrozen(d.graph.nodes[1].frame.translation),
  );
});
test("unknown scale is source-bound with all four conversion fields null", () => {
  const d = defineEvaluation(legacyDefinition());
  assert.equal(d.graph.units.length, "source-unit");
  for (const k of [
    "metersPerSourceUnit",
    "dimensionalReference",
    "uncertaintyMeters",
    "legacyToSI",
  ])
    assert.equal(d.graph.calibration[k], null);
  assert.ok(Object.isFrozen(d.source));
});
for (const k of [
  "metersPerSourceUnit",
  "dimensionalReference",
  "uncertaintyMeters",
  "legacyToSI",
])
  test(`reject invented unknown calibration ${k}`, () => {
    const x = legacyDefinition();
    x.graph.calibration[k] = 1;
    invalid(() => defineEvaluation(x), "literal");
  });
test("unknown legacy coordinates never acquire meters", () => {
  const x = legacyDefinition();
  x.graph.units.length = "m";
  invalid(() => defineEvaluation(x), "units");
});
test("unknown scale cannot omit or mismatch exact source locator", () => {
  for (const mutate of [
    (d) => (d.source = null),
    (d) => (d.graph.calibration.sourceReference = "ambiguous"),
    (d) => (d.source.path = "../escape"),
    (d) => (d.source.sha256 = "none"),
  ]) {
    const x = legacyDefinition();
    mutate(x);
    invalid(() => defineEvaluation(x), "provenance");
  }
});
test("synthetic SI is not misrepresented as source calibration", () => {
  const x = definition();
  x.source = legacyDefinition().source;
  invalid(() => defineEvaluation(x), "provenance");
});
test("definition version/identity are mandatory, exact schema required", () => {
  for (const mutate of [
    (d) => (d.definitionId = ""),
    (d) => (d.definitionVersion = ""),
    (d) => (d.contractVersion = "other"),
    (d) => (d.extra = true),
  ]) {
    const x = definition();
    mutate(x);
    invalid(() => defineEvaluation(x), "definition");
  }
});
test("source graph topology and duplicate identities are validated by real private core", () => {
  const x = definition();
  x.graph.nodes[2].id = x.graph.nodes[1].id;
  invalid(() => defineEvaluation(x), "duplicate-id");
});
test("host clocks, authored stage and poses/locks remain detached immutable explicit inputs", () => {
  const d = defineEvaluation(definition());
  const raw = input({
    elapsedSeconds: 0.25,
    deltaSeconds: 0.125,
    stage: "opening",
    bloom: 0.3,
    growth: 0.7,
    poses: [{ organId: "o-21", frame: frame() }],
    constraints: [{ kind: "lock-local-pose", organId: "o-21", frame: frame() }],
  });
  const v = parseEvaluationInput(d, "plant/A", raw);
  raw.poses[0].frame.translation[1] = 100;
  assert.equal(v.poses[0].frame.translation[1], 0.1);
  assert.equal(v.elapsedSeconds, 0.25);
  assert.equal(v.deltaSeconds, 0.125);
  assert.equal(v.stage, "opening");
  assert.ok(Object.isFrozen(v) && Object.isFrozen(v.constraints[0].frame));
});
for (const [name, value] of [
  ["elapsedSeconds", -1],
  ["elapsedSeconds", Infinity],
  ["deltaSeconds", NaN],
  ["deltaSeconds", -1],
  ["bloom", 1.1],
  ["growth", -0.01],
  ["stage", "biological"],
])
  test(`reject invalid host target ${name}:${value}`, () => {
    const d = defineEvaluation(definition());
    invalid(
      () => parseEvaluationInput(d, "plant/A", input({ [name]: value })),
      "input",
    );
  });
test("definition/version/instance mismatches do not target another placement", () => {
  const d = defineEvaluation(definition());
  for (const k of [
    "definitionId",
    "definitionVersion",
    "instanceId",
    "contractVersion",
  ])
    invalid(
      () => parseEvaluationInput(d, "plant/A", input({ [k]: "other" })),
      "input",
    );
});
test("poses reject duplicates, missing IDs and invalid quaternion without normalization", () => {
  const d = defineEvaluation(definition());
  for (const poses of [
    [{ organId: "missing", frame: frame() }],
    [
      { organId: "o-21", frame: frame() },
      { organId: "o-21", frame: frame() },
    ],
    [
      {
        organId: "o-21",
        frame: { translation: [0, 0, 0], rotationXYZW: [0, 0, 0, 2] },
      },
    ],
  ])
    invalid(() => parseEvaluationInput(d, "plant/A", input({ poses })), "pose");
});
test("only explicit pose locks are supported, conflicts never silently solve", () => {
  const d = defineEvaluation(definition());
  for (const constraints of [
    [{ kind: "pressure", organId: "o-21", frame: frame() }],
    [{ kind: "lock-local-pose", organId: "missing", frame: frame() }],
    [
      { kind: "lock-local-pose", organId: "o-21", frame: frame() },
      { kind: "lock-local-pose", organId: "o-21", frame: frame() },
    ],
  ])
    invalid(
      () => parseEvaluationInput(d, "plant/A", input({ constraints })),
      "constraint",
    );
  const f = frame();
  f.translation = [0, 0.2, 0];
  invalid(
    () =>
      parseEvaluationInput(
        d,
        "plant/A",
        input({
          poses: [{ organId: "o-21", frame: f }],
          constraints: [
            { kind: "lock-local-pose", organId: "o-21", frame: frame() },
          ],
        }),
      ),
    "constraint",
  );
});
test("rooted pose locks cannot shift the planting origin", () => {
  const d = defineEvaluation(definition());
  invalid(
    () =>
      parseEvaluationInput(
        d,
        "plant/A",
        input({ poses: [{ organId: "o-10", frame: frame() }] }),
      ),
    "pose",
  );
});
test("input accessors and array subclasses do not execute reentrant user code", () => {
  const d = defineEvaluation(definition());
  let touched = false;
  const x = input();
  Object.defineProperty(x, "bloom", {
    enumerable: true,
    get() {
      touched = true;
      return 0;
    },
  });
  invalid(() => parseEvaluationInput(d, "plant/A", x), "input");
  assert.equal(touched, false);
  class Evil extends Array {}
  invalid(
    () => parseEvaluationInput(d, "plant/A", input({ poses: new Evil() })),
    "pose",
  );
});
