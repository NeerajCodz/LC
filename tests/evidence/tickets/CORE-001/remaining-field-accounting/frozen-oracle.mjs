/** Test-only source loader for finite CPU metadata. Not neutral-core code. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, resolve, posix } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url),
  ts = require("typescript"),
  THREE = require("three");
const utility = require("three/addons/utils/BufferGeometryUtils.js");
const here = dirname(fileURLToPath(import.meta.url)),
  repo = resolve(here, "../../../../..");
export const lock = JSON.parse(
  readFileSync(new URL("./source-lock.json", import.meta.url), "utf8"),
);
export const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const reviewedSurfaceRevision = "24ab9e7c7e51833804fc39600c72a9d3ca54a4a0";
assert.equal(lock.revision, revision);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const gitBytes = (commit, path) =>
  execFileSync("git", ["--no-replace-objects", "show", `${commit}:${path}`], {
    cwd: repo,
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
  });
export function verifySource(path, bytes) {
  const pin = lock.sources[path];
  assert.ok(pin, `unlocked source ${path}`);
  assert.equal(sha(bytes), pin.sha256, `source drift: ${path}`);
  assert.equal(
    createHash("sha1")
      .update(`blob ${bytes.length}\0`)
      .update(bytes)
      .digest("hex"),
    pin.gitBlob,
    `Git blob drift: ${path}`,
  );
}
assert.equal(process.version, lock.toolchain.node, "Node version drift");
assert.equal(
  ts.version,
  lock.toolchain.typescript,
  "actual compiler version drift",
);
assert.equal(THREE.REVISION, lock.toolchain.three, "Three revision drift");
const implementation = Object.keys(require.cache).find((p) =>
  /[\\/]typescript[\\/]lib[\\/]typescript\.js$/.test(p),
);
assert.ok(implementation, "executed TypeScript implementation required");
const dependencyPaths = {
  threeCjs: require.resolve("three"),
  threeModule: resolve(dirname(require.resolve("three")), "three.module.js"),
  threeCore: resolve(dirname(require.resolve("three")), "three.core.js"),
  mergeUtility: require.resolve("three/addons/utils/BufferGeometryUtils.js"),
  typescriptFacade: require.resolve("typescript"),
  typescriptImplementation: implementation,
};
for (const [name, path] of Object.entries(dependencyPaths))
  assert.equal(
    sha(readFileSync(path)),
    lock.toolchain.dependencies[name],
    `dependency drift: ${name}`,
  );
// These pins describe the reviewed snapshot, not the live surface field tests.
for (const [path, expected] of Object.entries(lock.unchangedSurfaceEvidence))
  assert.equal(
    sha(
      gitBytes(
        reviewedSurfaceRevision,
        `tests/evidence/tickets/CORE-001/${path}`,
      ),
    ),
    expected,
    `reviewed surface evidence drift: ${path}`,
  );
const text = new Map(),
  compiled = new Map(),
  loaded = new Map();
for (const [path, pin] of Object.entries(lock.sources)) {
  const bytes = gitBytes(revision, path);
  verifySource(path, bytes);
  text.set(path, bytes.toString());
  if (pin.execute)
    compiled.set(
      path,
      ts.transpileModule(bytes.toString(), {
        fileName: path,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
        },
      }).outputText,
    );
}
export function frozenText(path) {
  assert.ok(text.has(path), `unlocked source ${path}`);
  return text.get(path);
}
export function load(path) {
  if (loaded.has(path)) return loaded.get(path);
  assert.ok(compiled.has(path), `unapproved executable source ${path}`);
  const exports = {};
  loaded.set(path, exports);
  new Function("require", "exports", compiled.get(path))((specifier) => {
    if (specifier === "three") return THREE;
    if (specifier === "three/addons/utils/BufferGeometryUtils.js")
      return utility;
    assert.ok(
      specifier.startsWith("."),
      `unapproved runtime dependency ${specifier}`,
    );
    return load(
      posix.normalize(posix.join(posix.dirname(path), specifier)) + ".ts",
    );
  }, exports);
  return exports;
}
// Load the entire approved CPU closure once; unlisted renderer/material paths cannot execute.
for (const path of compiled.keys()) load(path);
assert.deepEqual([...loaded.keys()].sort(), [...compiled.keys()].sort());
export const executedSourceCount = loaded.size;
export const model = load("lib/three/specimenModel.ts");
