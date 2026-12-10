import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const output = mkdtempSync(join(tmpdir(), "lc-rose-emitted-"));
try {
  execFileSync(
    process.execPath,
    [
      join(
        dirname(require.resolve("@typescript/native/package.json")),
        "bin/tsc",
      ),
      "--project",
      join(here, "tsconfig.runtime.json"),
      "--outDir",
      output,
    ],
    { stdio: "inherit" },
  );
  // No require, DOM, Node, Three or package import available to the emitted kernel.
  const exports = {};
  runInNewContext(readFileSync(join(output, "index.js"), "utf8"), { exports });
  const { legacyShell, roseLayers } = await import("./oracle.ts");
  let comparisons = 0;
  for (let layer = 0; layer < 6; layer++) {
    for (const quality of ["overview", "low", "medium", "high", "ultra"]) {
      for (const seed of [0, 1607, 0xffffffff]) {
        const actual = exports.createLegacyRoseShellPreview(
          layer,
          seed,
          quality,
        );
        const expected = legacyShell(roseLayers[layer].profile, seed, quality);
        try {
          for (const [name, reference] of [
            ["positions", expected.getAttribute("position").array],
            ["normals", expected.getAttribute("normal").array],
            ["uvs", expected.getAttribute("uv").array],
            ["colors", expected.getAttribute("color").array],
            ["indices", expected.getIndex().array],
            ["closedPositions", expected.morphAttributes.position[0].array],
            ["closedNormals", expected.morphAttributes.normal[0].array],
          ]) {
            assert.deepEqual(
              Buffer.from(actual[name].buffer),
              Buffer.from(reference.buffer),
              `${layer}/${quality}/${seed}/${name}`,
            );
          }
          comparisons++;
        } finally {
          expected.dispose();
        }
      }
    }
  }
  const { legacySupportShell } = await import("./support-oracle.ts");
  let supportComparisons = 0;
  assert.equal(typeof exports.createLegacyRoseSupportShellPreview, "function");
  for (const kind of ["sepal", "leaf-blade"]) {
    for (const quality of ["overview", "low", "medium", "high", "ultra"]) {
      const actual = exports.createLegacyRoseSupportShellPreview(kind, quality);
      const expected = legacySupportShell[kind](quality);
      try {
        for (const [name, reference] of [
          ["positions", expected.getAttribute("position").array],
          ["normals", expected.getAttribute("normal").array],
          ["uvs", expected.getAttribute("uv").array],
          ["colors", expected.getAttribute("color").array],
          ["indices", expected.getIndex().array],
          ["closedPositions", expected.morphAttributes.position[0].array],
          ["closedNormals", expected.morphAttributes.normal[0].array],
        ]) {
          assert.deepEqual(
            Buffer.from(actual[name].buffer), Buffer.from(reference.buffer),
            `${kind}/${quality}/${name}`,
          );
        }
        supportComparisons++;
      } finally {
        expected.dispose();
      }
    }
  }
  writeFileSync(
    join(output, "consumer.ts"),
    `
import { createLegacyRoseShellPreview, type LegacyRoseShellBuffers,
  createLegacyRoseSupportShellPreview, type LegacyRoseSupportShellBuffers,
  type LegacyRoseSupportShellKind } from "./index.js";
// @ts-expect-error numerical kernel stays private, not an arbitrary-profile API
import { generateShell } from "./index.js";
const shell: LegacyRoseShellBuffers = createLegacyRoseShellPreview(0, 1607, "ultra");
const position: number = shell.positions[0];
const normal: Float32Array = shell.closedNormals;
const indices: Uint16Array = shell.indices;
const units: "legacy-unmeasured" = shell.coordinateSpace;
// @ts-expect-error only legacy quality values are accepted
createLegacyRoseShellPreview(0, 1607, "maximum");
// @ts-expect-error seeds must be numeric
createLegacyRoseShellPreview(0, "1607");
// @ts-expect-error source layer selectors must be numeric
createLegacyRoseShellPreview("rose", 1607);
const kind: LegacyRoseSupportShellKind = "leaf-blade";
const support: LegacyRoseSupportShellBuffers = createLegacyRoseSupportShellPreview(kind, "ultra");
const supportSeed: 32 | 73 = support.sourceSeed;
const supportKind: LegacyRoseSupportShellKind = support.supportKind;
const supportPositions: Float32Array = support.positions;
const supportIndices: Uint16Array = support.indices;
// @ts-expect-error no arbitrary source profile or unsupported kind
createLegacyRoseSupportShellPreview({ length: 1 });
// @ts-expect-error seeds are fixed, not a numeric second argument
createLegacyRoseSupportShellPreview("sepal", 32);
// @ts-expect-error no override seed argument
createLegacyRoseSupportShellPreview("sepal", "high", 32);
// @ts-expect-error only legacy quality values are accepted
createLegacyRoseSupportShellPreview("leaf-blade", "maximum");
// @ts-expect-error support shells are not additional source layers
support.sourceLayerIndex;
void [position, normal, indices, units, supportSeed, supportKind, supportPositions, supportIndices];
`,
  );
  writeFileSync(
    join(output, "consumer.tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022"],
        types: [],
        module: "NodeNext",
        moduleResolution: "NodeNext",
        strict: true,
        noEmit: true,
      },
      files: ["consumer.ts"],
    }),
  );
  execFileSync(
    process.execPath,
    [
      join(
        dirname(require.resolve("@typescript/native/package.json")),
        "bin/tsc",
      ),
      "--project",
      join(output, "consumer.tsconfig.json"),
    ],
    { stdio: "inherit" },
  );
  console.log(
    `Emitted ES2022-only runtime: ${comparisons} petal + ${supportComparisons} support frozen-oracle comparisons; 7 buffers each, byte-exact; zero runtime imports.`,
  );
} finally {
  rmSync(output, { recursive: true, force: true });
}
