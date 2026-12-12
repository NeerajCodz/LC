import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const path = fileURLToPath(
  new URL(
    "../../src/legacy-plant-spring-replay-preview/index.ts",
    import.meta.url,
  ),
);
const cases = fileURLToPath(new URL("replay.test.mts", import.meta.url));
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const source = readFileSync(path, "utf8");
const mutants = [
  {
    name: "no-damping",
    from: " - damping * axis.velocity",
    to: "",
    test: "actual frozen Torenia",
  },
  {
    name: "coupled-axis",
    from: "stepAxis(z, reducedMotion ? 0 : targetZ, stiffness, damping)",
    to: "stepAxis(z, reducedMotion ? 0 : targetX, stiffness, damping)",
    test: "actual frozen Torenia",
  },
  {
    name: "ambiguous-hidden-gap",
    from: "stepCount = MAX_TICKS;",
    to: "stepCount = MAX_TICKS * 2;",
    test: "long unobserved gaps",
  },
  {
    name: "resume-catch-up",
    from: "if (state.paused) {",
    to: "if (false) {",
    test: "pause freezes stage",
  },
  {
    name: "stale-seek-remainder",
    from: "return publish(initialState(readPoint(point)));",
    to: "return publish({ ...initialState(readPoint(point)), carryTicks: state.carryTicks });",
    test: "absolute seek and reset",
  },
  {
    name: "stale-reset-remainder",
    from: "return publish(initialState(baseline));",
    to: "return publish({ ...initialState(baseline), carryTicks: state.carryTicks });",
    test: "absolute seek and reset",
  },
  {
    name: "unchecked-derived-output",
    from: 'finite(-(1 - candidate.growth) * stemLength - drop, "headY")',
    to: "-(1 - candidate.growth) * stemLength - drop",
    test: "finite targets cannot overflow exported headY",
  },
];

const temp = mkdtempSync(join(tmpdir(), "lc-spring-preview-mutants-"));
try {
  for (const { name, from, to, test } of mutants) {
    assert.equal(
      source.split(from).length,
      2,
      `mutation site changed: ${name}`,
    );
    const output = ts.transpileModule(source.replace(from, to), {
      fileName: path,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    }).outputText;
    const file = join(temp, `${name}.cjs`);
    writeFileSync(file, output);
    const run = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--test",
        "--test-reporter=tap",
        "--test-name-pattern",
        test,
        cases,
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, LC_PLANT_SPRING_EMITTED: file },
      },
    );
    if (run.error) throw run.error;
    assert.equal(
      run.status,
      1,
      `${name} unexpectedly survived:\n${run.stdout}\n${run.stderr}`,
    );
    assert.ok(
      run.stdout.includes(`not ok 1 - ${test}`),
      `${name} failed outside its intended test:\n${run.stdout}\n${run.stderr}`,
    );
    console.log(`Rejected ${name}: ${test}`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
