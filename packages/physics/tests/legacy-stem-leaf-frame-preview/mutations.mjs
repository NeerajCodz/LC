import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";

const source = resolve(
  "packages/physics/src/legacy-stem-leaf-frame-preview/index.ts",
);
const tests = resolve(
  "packages/physics/tests/legacy-stem-leaf-frame-preview/frame.test.mts",
);
const original = readFileSync(source, "utf8");
const workspace = mkdtempSync(resolve(".", ".lc-leaf-frame-mutants-"));
const mutations = [
  [
    "wrong Euler order",
    '? "XYZ" : "YXZ"',
    '? "XYZ" : "XYZ"',
    "four authored Canna",
  ],
  [
    "missing per-node phase",
    "phase * 1.3 + ordinal",
    "phase * 1.3",
    "uses actual #613",
  ],
  [
    "missing growth floor",
    'Math.max(0.03, unit(pose.growth, "growth"))',
    'unit(pose.growth, "growth")',
    "preserves growth",
  ],
  [
    "missing scale floor",
    "Math.max(0.03, Math.min(1, (g - 0.15) / 0.85))",
    "Math.min(1, (g - 0.15) / 0.85)",
    "preserves growth",
  ],
  [
    "headY substituted",
    "- drop * w",
    '- (Reflect.get(motion, "headY") ?? drop) * w',
    "only the explicitly supplied",
  ],
  [
    "observed clock substituted",
    "phase * 1.3 + ordinal",
    '(Reflect.get(pose, "observedSeconds") ?? phase) * 1.3 + ordinal',
    "only the explicitly supplied",
  ],
];

function emit(input) {
  return ts.transpileModule(input, {
    fileName: "index.cts",
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.Node16,
    },
  }).outputText;
}

function run(path, pattern) {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "--test", "--test-name-pattern", pattern, tests],
    {
      env: { ...process.env, LC_STEM_LEAF_EMITTED: path },
      encoding: "utf8",
    },
  );
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return { status: result.status, output: result.stdout + result.stderr };
}

try {
  const baseline = resolve(workspace, "baseline.cjs");
  writeFileSync(baseline, emit(original));
  for (const [index, [label, before, after, pattern]] of mutations.entries()) {
    assert.equal(
      original.split(before).length,
      2,
      label + ": expected one insertion point",
    );
    const correct = run(baseline, pattern);
    assert.equal(correct.status, 0, correct.output);
    assert.match(correct.output, /pass 1\b/);
    const wrong = resolve(workspace, "fault-" + index + ".cjs");
    writeFileSync(wrong, emit(original.replace(before, after)));
    const fault = run(wrong, pattern);
    assert.equal(
      fault.status,
      1,
      label + ": targeted test accepted mutant" + fault.output,
    );
    assert.match(fault.output, /fail 1\b/);
    assert.match(fault.output, new RegExp("^✖ [^\n]*" + pattern, "m"));
    console.log("Rejected:", label);
  }
} finally {
  rmSync(workspace, { recursive: true });
}
