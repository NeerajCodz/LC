import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { evaluateFrozenHead } from "./frozen-oracle.ts";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const tsc = join(
  dirname(require.resolve("@typescript/native/package.json")),
  "bin/tsc",
);
const output = mkdtempSync(join(tmpdir(), "lc-rose-head-emitted-"));
try {
  execFileSync(
    process.execPath,
    [
      tsc,
      "--project",
      join(here, "../tsconfig.runtime.json"),
      "--outDir",
      output,
    ],
    { stdio: "inherit" },
  );
  const shell = {};
  // The geometry kernel runs without even a require function.
  runInNewContext(
    readFileSync(
      join(output, "geometry/src/rose/legacy-shell-preview/index.js"),
      "utf8",
    ),
    { exports: shell },
  );
  const layout = {};
  const imports = [];
  // Only the explicit neutral sibling kernel is available. No Node, Three, React,
  // DOM, renderer, external package or application alias can resolve in this VM.
  runInNewContext(
    readFileSync(
      join(output, "species/rose-head-layout-preview/index.js"),
      "utf8",
    ),
    {
      exports: layout,
      require(name) {
        imports.push(name);
        assert.equal(
          name,
          "../../geometry/src/rose/legacy-shell-preview/index",
        );
        return shell;
      },
    },
  );
  assert.equal(imports.length, 1);
  let comparisons = 0;
  for (const quality of ["overview", "low", "medium", "high", "ultra"]) {
    for (const seed of [undefined, 0, 1607, 0xffffffff]) {
      const actual = layout.createLegacyRoseHeadLayoutPreview(seed, quality);
      for (const bloom of [0, 0.15, 0.5, 1]) {
        const oracle = evaluateFrozenHead(bloom, quality, seed);
        try {
          const poses = actual.sample(bloom);
          let global = 0;
          for (const [layer, whorl] of oracle.whorls.entries()) {
            for (let local = 0; local < whorl.layer.count; local++, global++) {
              assert.deepEqual(
                Float32Array.from(poses[global].matrix),
                whorl.matrices.slice(local * 16, (local + 1) * 16),
              );
              assert.equal(
                Math.fround(poses[global].foldedWeight),
                whorl.weights[local],
              );
              assert.deepEqual(
                Float32Array.from(actual.placements[global].color),
                whorl.colors.slice(local * 3, (local + 1) * 3),
              );
            }
            const buffers = actual.shells[layer].buffers;
            for (const [name, expected] of [
              ["positions", whorl.geometry.getAttribute("position").array],
              ["normals", whorl.geometry.getAttribute("normal").array],
              ["colors", whorl.geometry.getAttribute("color").array],
              ["uvs", whorl.geometry.getAttribute("uv").array],
              ["indices", whorl.geometry.getIndex().array],
              [
                "closedPositions",
                whorl.geometry.morphAttributes.position[0].array,
              ],
              ["closedNormals", whorl.geometry.morphAttributes.normal[0].array],
            ])
              assert.deepEqual(
                Buffer.from(buffers[name].buffer),
                Buffer.from(expected.buffer),
              );
          }
          assert.equal(global, 42);
          comparisons++;
        } finally {
          oracle.dispose();
        }
      }
    }
  }
  writeFileSync(
    join(output, "consumer.ts"),
    `
import { createLegacyRoseHeadLayoutPreview, type LegacyRoseHeadLayoutPreview, type LegacyRoseHeadPose } from "./species/rose-head-layout-preview/index.js";
const layout: LegacyRoseHeadLayoutPreview = createLegacyRoseHeadLayoutPreview(0xffffffff, "ultra");
const pose: LegacyRoseHeadPose = layout.sample(1)[0];
const matrix: Float64Array = pose.matrix;
const buffers: Float32Array = layout.shells[layout.placements[0].shellIndex].buffers.positions;
const units: "legacy-unmeasured" = layout.units;
const space: "head-local" = layout.coordinateSpace;
// @ts-expect-error seed is numeric
createLegacyRoseHeadLayoutPreview("rose");
// @ts-expect-error bounded quality names only
createLegacyRoseHeadLayoutPreview(0, "maximum");
// @ts-expect-error bloom is numeric
layout.sample("half");
// @ts-expect-error no approved organ ID exists in this preview
const organId = layout.placements[0].organId;
void [matrix, buffers, units, space, organId];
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
    [tsc, "--project", join(output, "consumer.tsconfig.json")],
    { stdio: "inherit" },
  );
  console.log(
    `Standalone runtime: ${comparisons} cases x 42 instances and 6 shells agree with frozen callbacks; declarations pass.`,
  );
} finally {
  rmSync(output, { recursive: true, force: true });
}
