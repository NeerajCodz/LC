import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve, posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import * as THREE from "three";

export const REPO = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);
export const V1 = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const hashes = {
  "lib/three/plantAttachments.ts":
    "840b5bed19a5104c582d40fe8e67949a762935a1c76c4c774de5f971ecaa74f5",
  "lib/flowers/wind.ts":
    "9bdb7211c382ca629a1c035777ee4058c1b4f68403b5b182254c93e7a285fcb1",
  "lib/three/organicTube.ts":
    "cf79787a538a3fa220316417dc60c7ee6cb8afa1ad6ea0b4bcf0d535a080ffa8",
  "components/flowers/lantana/lantanaGeometry.ts":
    "801030da504471e20c7d37cf351b0dd757aeec1f6ff7406aa7db799595cdc1f6",
  "components/flowers/lantana/lantanaLeaf.ts":
    "48aff5ecc71afc3dee2598c836b1be276d5819593da6929af55b42a01dc16fad",
  "components/flowers/lantana/LantanaStem.tsx":
    "b0a3d6e447c7f0b921a809ef7fac2bcaa28434115c024bd988c853e529b8c88a",
  "components/flowers/canna/cannaGeometry.ts":
    "b2e08fa68f4db2db73b8573329d68af4479b876bf3cb6b10e4a7f3f553f53cc1",
  "components/flowers/canna/Canna.tsx":
    "ff2ecea865a59921ed61c6824405dce2ef165fac995904da3552a27fd0b6132d",
  "components/flowers/FlowerPlant.tsx":
    "4ad32b088aaf18b7302281d7bf41bfd6e545b3527e8822e42ab74b168459b83f",
  "components/flowers/BotanicalStem.tsx":
    "8a22b65c843ebb0a157e00eb8fd88a649a5e6d17fa4c7bf56fca88ce9d4bc32a",
  "package.json":
    "c0fef69393db63a9e8beb0ceb306ea91ad7d010e666f455c5fb67a6406ca0be0",
};

export function frozenSource(path) {
  assert.ok(Object.hasOwn(hashes, path), `Unpinned V1 source: ${path}`);
  const source = execFileSync("git", ["show", `${V1}:${path}`], {
    cwd: REPO,
    encoding: "utf8",
  });
  assert.equal(
    createHash("sha256").update(source).digest("hex"),
    hashes[path],
    path,
  );
  return source;
}

// Execute whole unmodified frozen modules, not a restatement of their formulas.
// No source rewriting, geometry mocks, browser, animation or contact processing.
const cache = new Map();
export function frozenModule(path) {
  if (cache.has(path)) return cache.get(path);
  const code = ts.transpileModule(frozenSource(path), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
    fileName: path,
  }).outputText;
  const exports = {};
  cache.set(path, exports);
  const require = (specifier) => {
    if (specifier === "three") return THREE;
    const resolved = specifier.startsWith("@/")
      ? specifier.slice(2)
      : specifier.startsWith(".")
        ? posix.normalize(posix.join(posix.dirname(path), specifier))
        : "";
    assert.ok(resolved, `Unexpected V1 dependency ${specifier}`);
    return frozenModule(`${resolved}.ts`);
  };
  new Function("exports", "require", code)(exports, require);
  return exports;
}

const require = createRequire(import.meta.url);
const threePackage = JSON.parse(
  readFileSync(
    resolve(dirname(require.resolve("three")), "../package.json"),
    "utf8",
  ),
);
assert.equal(threePackage.version, "0.185.0");
assert.equal(THREE.REVISION, "185");
assert.equal(
  JSON.parse(frozenSource("package.json")).dependencies.three,
  "0.185.0",
);

export { THREE };
export const attachments = frozenModule("lib/three/plantAttachments.ts");
export const lantana = frozenModule(
  "components/flowers/lantana/lantanaGeometry.ts",
);
export const lantanaLeaf = frozenModule(
  "components/flowers/lantana/lantanaLeaf.ts",
);
export const canna = frozenModule("components/flowers/canna/cannaGeometry.ts");

// Provenance only: these callers are read/hash-checked, not React-mounted.
for (const path of [
  "components/flowers/lantana/LantanaStem.tsx",
  "components/flowers/canna/Canna.tsx",
  "components/flowers/FlowerPlant.tsx",
  "components/flowers/BotanicalStem.tsx",
])
  frozenSource(path);
