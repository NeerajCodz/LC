import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { audit } from "../check.mts";
import { fixture } from "./fixtures.mts";
import {
  checkMetadataBoundary,
  metadataManifest,
} from "../taxonomy-metadata.mts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const pkg = "packages/taxonomy";
test("authored and status metadata have a closed resolved ES2022 graph", () => {
  const result = checkMetadataBoundary(root);
  assert.equal(result.resolution, "complete", JSON.stringify(result));
  assert.equal(result.status, "allow", JSON.stringify(result));
  assert.deepEqual(
    result.edges.map(({ from, to, typeOnly }) => [from, to, typeOnly]),
    [
      [
        `${pkg}/src/catalog.ts`,
        `${pkg}/src/generated/authored-catalog.ts`,
        false,
      ],
      [
        `${pkg}/src/catalog.ts`,
        `${pkg}/src/generated/authored-catalog.ts`,
        true,
      ],
      [`${pkg}/src/catalog-views.ts`, `${pkg}/src/catalog.ts`, false],
      [`${pkg}/src/catalog-views.ts`, `${pkg}/src/index.ts`, false],
    ],
  );
});

function boundaryFixture() {
  const f = fixture();
  f.put(`${pkg}/package.json`, '{"private":true,"type":"module"}');
  f.put(`${pkg}/src/index.ts`, "export const identity = 1;");
  f.put(`${pkg}/src/catalog.ts`, "export const catalog = 2;");
  f.put(`${pkg}/src/catalog-views.ts`, "export const views = 3;");
  f.put(
    `${pkg}/src/generated/authored-catalog.ts`,
    "export const sourceRows = [];",
  );
  return f;
}

for (const dependency of [
  "react",
  "next",
  "three",
  "vue",
  "@webgpu/types",
  "bpy",
  "synthetic-dom-host",
]) {
  test(`resolved transitive ${dependency} edge is denied, not an unresolved import`, () => {
    const f = boundaryFixture();
    try {
      f.external(dependency);
      f.put(
        `${pkg}/src/catalog-views.ts`,
        'export { catalog } from "./catalog.js";',
      );
      f.put(
        `${pkg}/src/catalog.ts`,
        `export { value as catalog } from "${dependency}";`,
      );
      assert.equal(
        audit(f.root, metadataManifest, "resolve").status,
        "resolved",
      );
      const result = checkMetadataBoundary(f.root);
      assert.equal(result.status, "deny", JSON.stringify(result));
      assert(
        result.violations.some(
          (item) => item.code === "outside-metadata-closure",
        ),
      );
    } finally {
      f.cleanup();
    }
  });
}

test("resolved local geometry and literal dynamic known-module imports are denied", () => {
  const f = boundaryFixture();
  try {
    f.put(`${pkg}/src/generated/geometry.ts`, "export const mesh = 1;");
    f.put(
      `${pkg}/src/catalog.ts`,
      'export { mesh as catalog } from "./generated/geometry.js";',
    );
    f.put(
      `${pkg}/src/catalog-views.ts`,
      'export const views = () => import("./index.js");',
    );
    assert.equal(audit(f.root, metadataManifest, "resolve").status, "resolved");
    const result = checkMetadataBoundary(f.root);
    assert.equal(result.status, "deny", JSON.stringify(result));
    assert(
      result.violations.some(
        (item) => item.code === "outside-metadata-closure",
      ),
    );
    assert(
      result.violations.some(
        (item) => item.code === "dynamic-metadata-dependency",
      ),
    );
  } finally {
    f.cleanup();
  }
});

test("missing dependency is not counted as a resolved policy rejection", () => {
  const f = boundaryFixture();
  try {
    f.put(
      `${pkg}/src/catalog.ts`,
      'export { nonexistent } from "no-such-dependency";',
    );
    assert.equal(checkMetadataBoundary(f.root).status, "incomplete");
  } finally {
    f.cleanup();
  }
});
