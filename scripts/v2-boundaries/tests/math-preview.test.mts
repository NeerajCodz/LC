import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { audit } from "../check.mts";
import { fixture } from "./fixtures.mts";

const workspace = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, workspace), "utf8");
const manifest = JSON.parse(
  read("scripts/v2-workspace/boundary-manifest.json"),
) as { units: { root: string }[] };
const math = "packages/math";
const entries = ["src/index.mts", "src/legacy-seed.mts"];
const files = entries.map((entry) => `${math}/${entry}`);

function mathManifest() {
  const unit = manifest.units.find(({ root }) => root === math);
  assert.deepEqual(unit, { id: "math", role: "math", root: math, entries });
  return { ...manifest, units: [unit] };
}

test("both actual private Math sources resolve without dependency edges", () => {
  for (const [mode, status] of [
    ["resolve", "resolved"],
    ["policy", "allow"],
  ] as const) {
    const result = audit(fileURLToPath(workspace), mathManifest(), mode);
    assert.equal(result.status, status, JSON.stringify(result.problems));
    assert.equal(result.resolution, "complete");
    assert.deepEqual(result.edges, []);
    assert.deepEqual(
      [...new Set(result.declarations.map(({ from }) => from))].sort(),
      files,
    );
    assert.ok(
      result.declarations.every(
        ({ classification }) => classification === "standard-library",
      ),
    );
  }
});

for (const target of files) {
  test(`${target} resolves an injected renderer edge then denies it as Math`, () => {
    const config = mathManifest();
    const f = fixture();
    try {
      f.put(`${math}/package.json`, read(`${math}/package.json`));
      for (const file of files) {
        f.put(file, (file === target ? 'import "three";\n' : "") + read(file));
      }
      f.external("three");

      const resolved = audit(f.root, config, "resolve");
      assert.equal(
        resolved.status,
        "resolved",
        JSON.stringify(resolved.problems),
      );
      assert.equal(resolved.resolution, "complete");
      assert.deepEqual(resolved.edges, [
        {
          from: target,
          to: "node_modules/three/index.d.mts",
          specifier: "three",
          typeOnly: false,
        },
      ]);

      const policy = audit(f.root, config, "policy");
      assert.equal(policy.status, "deny", JSON.stringify(policy.problems));
      assert.equal(policy.resolution, "complete");
      assert.deepEqual(policy.edges, resolved.edges);
      assert.ok(
        policy.violations.some(
          ({ code, file, detail }) =>
            code === "nonportable-core" &&
            file === target &&
            detail === 'Host dependency "three" reached from math.',
        ),
        JSON.stringify(policy.violations),
      );
    } finally {
      f.cleanup();
    }
  });
}
