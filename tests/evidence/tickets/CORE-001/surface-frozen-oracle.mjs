/** Test-only frozen CPU oracle; not a neutral-core runtime module. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, resolve, posix } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const ts = require("typescript"),
  THREE = require("three");
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const lock = JSON.parse(
  readFileSync(new URL("./surface-source-lock.json", import.meta.url), "utf8"),
);
export const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
assert.equal(lock.revision, revision);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
export function verifySource(path, bytes) {
  const pin = lock.sources[path];
  assert.ok(pin, `unlocked source ${path}`);
  assert.equal(sha(bytes), pin.sha256, `frozen source drift: ${path}`);
  assert.equal(
    createHash("sha1")
      .update(`blob ${bytes.length}\0`)
      .update(bytes)
      .digest("hex"),
    pin.gitBlob,
    `frozen blob drift: ${path}`,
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
  p.endsWith("/typescript/lib/typescript.js"),
);
assert.ok(implementation, "executed TypeScript implementation required");
for (const [key, file] of Object.entries({
  threeEntry: require.resolve("three"),
  typescriptFacade: require.resolve("typescript"),
  typescriptImplementation: implementation,
}))
  assert.equal(
    sha(readFileSync(file)),
    lock.toolchain.dependencies[key],
    `dependency drift: ${key}`,
  );
export const toolchain = {
  node: process.version,
  typescript: ts.version,
  three: THREE.REVISION,
};
const originals = new Map(),
  compiled = new Map();
for (const [path, pin] of Object.entries(lock.sources)) {
  const bytes = execFileSync(
    "git",
    ["--no-replace-objects", "show", `${revision}:${path}`],
    {
      cwd: repo,
      env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
    },
  );
  verifySource(path, bytes);
  // Actual type imports must resolve to the same frozen definitions, not a stale copy.
  verifySource(path, readFileSync(resolve(repo, path)));
  originals.set(path, bytes.toString());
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
export const frozenText = (path) => {
  assert.ok(originals.has(path));
  return originals.get(path);
};
const loaded = new Map();
function load(path) {
  if (loaded.has(path)) return loaded.get(path);
  assert.ok(compiled.has(path), `unapproved runtime source ${path}`);
  const exports = {};
  loaded.set(path, exports);
  new Function("require", "exports", compiled.get(path))((specifier) => {
    if (specifier === "three") return THREE;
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
const model = load("lib/three/specimenModel.ts"),
  dynamics = load("lib/three/petalDynamics.ts");
assert.deepEqual(
  [...loaded.keys()].sort(),
  [...compiled.keys()].sort(),
  "executed source closure mismatch",
);
export const loadedSourceCount = loaded.size;
export const {
  specimenCages,
  specimenGeometry,
  applySpecimenPins,
  specimenOrganCarrier,
} = model;
export const { PetalDynamics } = dynamics;
