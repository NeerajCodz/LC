import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import {
  Mesh,
  MeshBasicMaterial,
  Vector3,
  REVISION,
  type BufferGeometry,
} from "three";
import type { ShellOptions } from "../../../packages/geometry/src/parametric-shell/index.mts";
import { cuff, strip } from "./controls.mjs";

// Pin the unchanged V1 Git source before loading it. Normalize only checkout
// line endings so the same pin applies to LF and CRLF worktrees.
const referencePath = resolve("lib/three/parametricShell.ts");
const oracleHash =
  "199c805e5e09747715791598ae3a49e223eee118549112101d063f4f2e0f7b2b";
assert.equal(
  createHash("sha256")
    .update(readFileSync(referencePath, "utf8").replaceAll("\r\n", "\n"))
    .digest("hex"),
  oracleHash,
);
const threeEntry = createRequire(import.meta.url).resolve("three");
const threeInfo = readFileSync(
  resolve(dirname(threeEntry), "../package.json"),
  "utf8",
);
assert.equal(JSON.parse(threeInfo).version, "0.185.0");
assert.equal(REVISION, "185");
const {
  createParametricShell,
}: { createParametricShell: (o: ShellOptions) => BufferGeometry } =
  await import(pathToFileURL(referencePath).href);

const samples = { "petal-strip": strip, "lobed-closed-cuff": cuff };
test("pinned V1 source supplies one absolute folded target and no tangents", () => {
  for (const options of Object.values(samples)) {
    const g = createParametricShell(options);
    try {
      assert.deepEqual(Object.keys(g.attributes).sort(), [
        "color",
        "normal",
        "position",
        "uv",
      ]);
      assert.equal(g.morphTargetsRelative, false);
      assert.deepEqual(Object.keys(g.morphAttributes).sort(), [
        "normal",
        "position",
      ]);
      assert.equal(g.morphAttributes.position?.length, 1);
      assert.equal(g.morphAttributes.normal?.length, 1);
    } finally {
      g.dispose();
    }
  }
});

const limits = {
  rawBytesChanged: 0,
  maxPosition: 1e-12,
  maxNormal: 1e-12,
  maxUnitError: 1e-6,
};
for (const [id, options] of Object.entries(samples)) {
  test(id + ": raw endpoint parity and absolute morph samples", async (t) => {
    const { sampleParametricShell } =
      await import("../../../packages/geometry/src/parametric-shell/index.mjs");
    const model = sampleParametricShell(id, options);
    const g = createParametricShell(options);
    const mesh = new Mesh(g, new MeshBasicMaterial());
    try {
      const expected = {
        index: g.index!.array,
        position: g.attributes.position.array,
        normal: g.attributes.normal.array,
        uv: g.attributes.uv.array,
        color: g.attributes.color.array,
        closedPosition: g.morphAttributes.position![0].array,
        closedNormal: g.morphAttributes.normal![0].array,
      };
      const deltas = {
        rawBytesChanged: 0,
        maxPosition: 0,
        maxNormal: 0,
        maxUnitError: 0,
      };
      for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
        const a = model[key],
          b = expected[key];
        assert.equal(a.constructor, b.constructor, id + "/" + key);
        assert.equal(a.length, b.length, id + "/" + key);
        const actual = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
        const oracle = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
        for (let j = 0; j < actual.length; j++) {
          if (actual[j] !== oracle[j]) {
            deltas.rawBytesChanged++;
            assert.fail(id + "/" + key + ": first byte mismatch at " + j);
          }
        }
      }
      // Intermediate position is the actual CPU Mesh evaluation. For normals
      // compare the normalized absolute-target basis, not a GPU/shader claim.
      const p = new Vector3(),
        n = new Vector3(),
        folded = new Vector3();
      for (const w of [0, 0.25, 0.5, 0.75, 1]) {
        mesh.morphTargetInfluences![0] = w;
        for (let i = 0; i < model.position.length; i += 3) {
          mesh.getVertexPosition(i / 3, p);
          n.fromArray(expected.normal, i);
          folded.fromArray(expected.closedNormal, i);
          n.lerp(folded, w).normalize();
          const xyz = [0, 1, 2].map(
            (k) =>
              (1 - w) * model.normal[i + k] + w * model.closedNormal[i + k],
          );
          const magnitude = Math.hypot(...xyz);
          if (w === 0 || w === 1)
            deltas.maxUnitError = Math.max(
              deltas.maxUnitError,
              Math.abs(magnitude - 1),
            );
          for (let k = 0; k < 3; k++) {
            const x =
              (1 - w) * model.position[i + k] + w * model.closedPosition[i + k];
            deltas.maxPosition = Math.max(
              deltas.maxPosition,
              Math.abs(x - p.getComponent(k)),
            );
            deltas.maxNormal = Math.max(
              deltas.maxNormal,
              Math.abs(xyz[k] / magnitude - n.getComponent(k)),
            );
          }
        }
      }
      for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
        assert.ok(
          deltas[key] <= limits[key],
          id + "/" + key + ": " + deltas[key],
        );
      }
      t.diagnostic(JSON.stringify({ id, limits, deltas }));
    } finally {
      g.dispose();
      mesh.material.dispose();
    }
  });
}
