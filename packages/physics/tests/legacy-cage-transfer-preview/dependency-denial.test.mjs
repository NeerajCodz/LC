/**
 * Standalone, test-only loader boundary for the emitted production runtime.
 * After the README's emission command, run:
 * LC_CAGE_RUNTIME="file://$OUT/index.js" node --test packages/physics/tests/legacy-cage-transfer-preview/dependency-denial.test.mjs
 * No tsx, renderer, app module or package resolver is loaded in the child process.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const emittedPath = process.env.LC_CAGE_RUNTIME;
assert.ok(
  emittedPath,
  "LC_CAGE_RUNTIME must identify the emitted production JavaScript; this test never silently skips",
);
const emitted = readFileSync(
  emittedPath.startsWith("file:") ? new URL(emittedPath) : emittedPath,
  "utf8",
);
const appPath = fileURLToPath(
  new URL("../../../../lib/three/petalDeformation.ts", import.meta.url),
);
assert.ok(
  existsSync(appPath),
  "negative control must target a real app source, not a nonexistent file",
);

function execute(source) {
  const directory = mkdtempSync(join(tmpdir(), "lc-cage-standalone-"));
  try {
    const artifact = join(directory, "runtime.cjs");
    writeFileSync(artifact, source);
    const runner = join(directory, "runner.mjs");
    writeFileSync(
      runner,
      `
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const entry = ${JSON.stringify(pathToFileURL(artifact).href)};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier !== entry && specifier !== ${JSON.stringify(artifact)})
      throw new Error('LC_CAGE_DEPENDENCY_DENIED:' + specifier);
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url !== entry) throw new Error('LC_CAGE_DEPENDENCY_DENIED:' + url);
    return nextLoad(url, context);
  },
});
const runtime = await import(entry);
const binding = runtime.bindLegacyCage(new Float32Array([0,0,1,1]), {
  columns: 1, rows: 1, periodic: false, thickness: .2,
});
assert.deepEqual(binding.indices, new Float32Array([0,1,2,3,0,1,2,3]));
assert.deepEqual(binding.weights, new Float32Array([1,0,0,0,0,0,0,1]));
assert.deepEqual(binding.sides, new Float32Array([.1,-.08]));
const state = {
  positions: new Float64Array([1,2,3,1,2,3,1,2,3,1,2,3]),
  rest: new Float64Array(12),
  normals: new Float64Array([0,1,0,0,1,0,0,1,0,0,1,0]),
  restNormals: new Float64Array([0,0,1,0,0,1,0,0,1,0,0,1]),
  surface: new Uint16Array(4),
};
const inverse = new Float64Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const packed = new Float32Array(32);
assert.equal(runtime.packLegacyCageState(state,[inverse],packed),packed);
assert.deepEqual(packed, new Float32Array([
  1,2,3,0,1,2,3,0,1,2,3,0,1,2,3,0,
  0,1,-1,0,0,1,-1,0,0,1,-1,0,0,1,-1,0,
]));
const base = new Float64Array(6), output = new Float64Array(6);
assert.equal(runtime.deformLegacyCagePositions(base,binding,packed,4,true,output),output);
assert.deepEqual(output,new Float64Array([
  1,2+Math.fround(.1),3-Math.fround(.1),
  1,2+Math.fround(-.08),3-Math.fround(-.08),
]));
runtime.deformLegacyCagePositions(base,binding,packed,4,false,output);
assert.deepEqual(output,base);
if (runtime.dependencyControl) await runtime.dependencyControl();
process.stdout.write('standalone transfer evaluated');
`,
    );
    return spawnSync(process.execPath, [runner], {
      cwd: directory,
      encoding: "utf8",
      env: { ...process.env, NODE_OPTIONS: "", NODE_PATH: "" },
      timeout: 15000,
      maxBuffer: 64 * 1024,
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("emitted production imports and evaluates all three APIs while every dependency is denied", () => {
  const result = execute(emitted);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "standalone transfer evaluated");
});

for (const [name, source, requested] of [
  ["CommonJS Three import", `require('three');\n${emitted}`, "three"],
  [
    "absolute application import",
    `require(${JSON.stringify(appPath)});\n${emitted}`,
    appPath,
  ],
  [
    "dynamic Three import during evaluation",
    `${emitted}\nexports.dependencyControl = () => import('three');`,
    "three",
  ],
])
  test(`negative loader control rejects ${name}`, () => {
    const result = execute(source);
    assert.ifError(result.error);
    assert.notEqual(
      result.status,
      0,
      "injected dependency unexpectedly loaded",
    );
    assert.ok(
      result.stderr.includes(`LC_CAGE_DEPENDENCY_DENIED:${requested}`),
      result.stderr,
    );
    assert.doesNotMatch(
      result.stderr,
      /MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND/,
      "missing packages do not prove the denial hook ran",
    );
  });
