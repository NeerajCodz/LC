import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as kernel from "../../../geometry/src/rose/legacy-shell-preview/index";
import type { LegacyRoseHeadLayoutPreview } from "../index";
import { evaluateFrozenHead } from "./frozen-oracle";

const source = readFileSync(new URL("../index.ts", import.meta.url), "utf8");
const mutants = [
  [
    "clamped signed folded weight",
    (s: string) =>
      s.replace(
        /foldedWeight: 1 - open \+ open \* p\.tilt \* 0\.12/,
        "foldedWeight: Math.max(0, 1 - open + open * p.tilt * 0.12)",
      ),
  ],
  [
    "shared geometry/placement PRNG",
    (s: string) =>
      s.replace(
        "const random = seededRandom(seed);",
        "const random = seededRandom(seed); random(); random();",
      ),
  ],
  [
    "reversed quaternion composition",
    (s: string) =>
      s
        .replace("[ax, ay, az, aw] = a", "[ax, ay, az, aw] = b")
        .replace("[bx, by, bz, bw] = b", "[bx, by, bz, bw] = a"),
  ],
  [
    "lost inter-whorl seed stride",
    (s: string) =>
      s.replace(
        "baseSeed + sourceLayerIndex * 127",
        "baseSeed + sourceLayerIndex * 126",
      ),
  ],
] as const;
for (const [name, mutate] of mutants) {
  test(`actual-source comparator rejects ${name}`, () => {
    const changed = mutate(source);
    assert.notEqual(changed, source, "mutation must actually apply");
    const compiled = ts.transpileModule(changed, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    });
    const exports: {
      createLegacyRoseHeadLayoutPreview?: (
        seed: number,
        quality: string,
      ) => LegacyRoseHeadLayoutPreview;
    } = {};
    runInNewContext(compiled.outputText, {
      exports,
      require(name: string) {
        assert.equal(
          name,
          "../../geometry/src/rose/legacy-shell-preview/index",
        );
        return kernel;
      },
    });
    const layout = exports.createLegacyRoseHeadLayoutPreview!(
      272766982,
      "overview",
    );
    const oracle = evaluateFrozenHead(1);
    try {
      assert.throws(() => {
        const poses = layout.sample(1);
        let global = 0;
        for (const whorl of oracle.whorls)
          for (let local = 0; local < whorl.layer.count; local++, global++) {
            assert.deepEqual(
              Float32Array.from(poses[global].matrix),
              whorl.matrices.slice(local * 16, (local + 1) * 16),
            );
            assert.equal(
              Math.fround(poses[global].foldedWeight),
              whorl.weights[local],
            );
          }
      }, assert.AssertionError);
    } finally {
      oracle.dispose();
    }
  });
}
