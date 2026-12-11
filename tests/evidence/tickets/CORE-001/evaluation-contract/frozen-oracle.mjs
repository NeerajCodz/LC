/** Test-only source loader. Executes pinned originals; never a neutral runtime export. */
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
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
export const lock = JSON.parse(
  readFileSync(new URL("./source-lock.json", import.meta.url), "utf8"),
);
export const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const blob = (b) =>
  createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
const git = (...args) =>
  execFileSync("git", ["--no-replace-objects", ...args], {
    cwd: root,
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
  });
export function verifySource(path, b) {
  const pin = lock.sources[path];
  assert.ok(pin, `unlocked source ${path}`);
  assert.equal(sha(b), pin.sha256, `source digest drift: ${path}`);
  assert.equal(blob(b), pin.gitBlob, `source blob drift: ${path}`);
}
assert.equal(lock.revision, revision);
assert.equal(process.version, lock.toolchain.node, "Node drift");
assert.equal(ts.version, lock.toolchain.typescript, "actual compiler drift");
assert.equal(THREE.REVISION, lock.toolchain.three, "Three drift");
const impl = Object.keys(require.cache).find((p) =>
  p.endsWith("/typescript/lib/typescript.js"),
);
assert.ok(impl);
for (const [key, file] of Object.entries({
  threeEntry: require.resolve("three"),
  typescriptFacade: require.resolve("typescript"),
  typescriptImplementation: impl,
}))
  assert.equal(
    sha(readFileSync(file)),
    lock.toolchain.dependencies[key],
    `dependency drift: ${key}`,
  );
const originals = new Map(),
  compiled = new Map(),
  loaded = new Map();
for (const [path, pin] of Object.entries(lock.sources)) {
  const b = git("show", `${revision}:${path}`);
  verifySource(path, b);
  originals.set(path, b);
  if (pin.execute)
    compiled.set(
      path,
      ts.transpileModule(b.toString(), {
        fileName: path,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
        },
      }).outputText,
    );
}
export function frozenBytes(path) {
  assert.ok(originals.has(path));
  return Buffer.from(originals.get(path));
}
function load(path) {
  if (loaded.has(path)) return loaded.get(path);
  assert.ok(compiled.has(path), `unapproved runtime source ${path}`);
  const exports = {};
  loaded.set(path, exports);
  new Function("require", "exports", compiled.get(path))((s) => {
    if (s === "three") return THREE;
    assert.ok(s.startsWith("."), `unapproved dependency ${s}`);
    return load(posix.normalize(posix.join(posix.dirname(path), s)) + ".ts");
  }, exports);
  return exports;
}
const model = load("lib/three/specimenModel.ts"),
  noise = load("lib/three/noise.ts");
assert.deepEqual(
  [...loaded.keys()].sort(),
  [...compiled.keys()].sort(),
  "executed source closure mismatch",
);
export const { anchoredHeadCluster, specimenClusterPoint } = model;
export const { hashString, seededRandom } = noise;
export const toolchain = Object.freeze({
  node: process.version,
  typescript: ts.version,
  three: THREE.REVISION,
  executedFrozenModules: loaded.size,
});
// Verify the actual post-#53 package import, not a path alias to copied source.
const coreEntry = fileURLToPath(import.meta.resolve("@lc/core/preview"));
const core = resolve(dirname(coreEntry), "..");
for (const [path, digest] of Object.entries(lock.coreConsumer.emitted))
  assert.equal(
    sha(readFileSync(resolve(core, path))),
    digest,
    `core emitted drift: ${path}`,
  );
for (const [path, pin] of Object.entries(lock.coreConsumer.source)) {
  const b = git("show", `${lock.coreConsumer.revision}:${path}`);
  assert.equal(sha(b), pin.sha256);
  assert.equal(blob(b), pin.gitBlob);
  if (path.startsWith("packages/core/"))
    assert.equal(
      sha(readFileSync(resolve(core, path.slice("packages/core/".length)))),
      pin.sha256,
      `actual core source drift: ${path}`,
    );
}
const pkg = JSON.parse(readFileSync(resolve(core, "package.json")));
assert.equal(pkg.private, true);
assert.equal(pkg.name, "@lc/core");
assert.deepEqual(Object.keys(pkg.exports), ["./preview"]);
