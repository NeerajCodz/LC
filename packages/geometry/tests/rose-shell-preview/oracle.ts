import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import type { BufferGeometry } from "three";

const require = createRequire(import.meta.url);
const three = require("three");
const threePackage = JSON.parse(
  readFileSync(
    join(dirname(require.resolve("three")), "../package.json"),
    "utf8",
  ),
);
assert.equal(
  threePackage.version,
  "0.185.0",
  "frozen oracle requires Three 0.185.0",
);
const fixtures = dirname(fileURLToPath(import.meta.url));
const hashes = {
  "geometry.ts.txt":
    "7a2f746e46b76fc9e53fcb8d8d89b965255452370018cfa611dd48b0ecb191e6",
  "noise.ts.txt":
    "d5ace314791867e7f82b1cf489d1fad7708a0f7cf8bae09594cdc7d831e92b14",
  "roseStructure.ts.txt":
    "b0bebc188406f563933379420922d70a239135805c186786751221a273164e02",
} as const;

// Execute exact, hash-pinned repository sources, with only their original imports resolved.
// No preview-runtime code participates in this independent oracle.
function load(
  name: keyof typeof hashes,
  imports: Record<string, unknown>,
): Record<string, unknown> {
  const source = readFileSync(join(fixtures, "oracle", name), "utf8");
  assert.equal(createHash("sha256").update(source).digest("hex"), hashes[name]);
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports: Record<string, unknown> = {};
  new Function("require", "exports", compiled.outputText)((key: string) => {
    assert.ok(Object.hasOwn(imports, key), `unexpected frozen import: ${key}`);
    return imports[key];
  }, exports);
  return exports;
}
const noise = load("noise.ts.txt", {});
const geometry = load("geometry.ts.txt", { three, "./noise": noise });
const rose = load("roseStructure.ts.txt", { "@/lib/three/geometry": geometry });
export const roseLayers = (
  rose.roseStructure as { layers: { count: number; profile: object }[] }
).layers;
export const legacyShell = geometry.createPetalGeometry as (
  profile: object,
  seed: number,
  quality: string,
) => BufferGeometry;

// Original frozen defaults for the separately evaluated support call expressions.
export const legacyPetalDefaults = geometry.PETAL as object;
