import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { validateManifests } from "./check.mjs";

function fixture() {
  return [
    "../../package.json",
    "../../packages/core/package.json",
    "../../examples/workspace-consumer/package.json",
  ].map((file) =>
    JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8")),
  );
}

test("the real manifests allow only the consumer-to-core workspace edge", () => {
  assert.deepEqual(validateManifests(...fixture()), {
    edges: [["@lc/workspace-consumer-fixture", "@lc/core"]],
    exports: ["@lc/core/preview", "@lc/core/preview/authored-scene"],
  });
});

for (const [name, mutate, pattern] of [
  [
    "host runtime dependency",
    ([, core]) => {
      core.dependencies = { react: "19.2.8" };
    },
    /core runtime or peer dependency/,
  ],
  [
    "renderer peer dependency",
    ([, core]) => {
      core.peerDependencies = { three: "0.185.0" };
    },
    /core runtime or peer dependency/,
  ],
  [
    "optional host dependency",
    ([, core]) => {
      core.optionalDependencies = { next: "16.3.4" };
    },
    /core runtime or peer dependency/,
  ],
  [
    "package-to-app edge",
    ([, , consumer]) => {
      consumer.dependencies["living-colors"] = "workspace:*";
    },
    /consumer runtime edge/,
  ],
  [
    "registry fallback",
    ([, , consumer]) => {
      consumer.dependencies["@lc/core"] = "0.0.0-preview.1";
    },
    /consumer runtime edge/,
  ],
  [
    "application back-edge",
    ([root]) => {
      root.dependencies["@lc/core"] = "workspace:*";
    },
    /application must not depend/,
  ],
  [
    "escaped preview export",
    ([, core]) => {
      core.exports["./preview"].import = "../../app/page.tsx";
    },
    /exact preview export/,
  ],
  [
    "missing authored-scene export",
    ([, core]) => {
      delete core.exports["./preview/authored-scene"];
    },
    /exact preview export/,
  ],
  [
    "substituted authored-scene export",
    ([, core]) => {
      core.exports["./preview/authored-scene"].import = "./dist/index.js";
    },
    /exact preview export/,
  ],
  [
    "wildcard authored-scene export",
    ([, core]) => {
      core.exports["./preview/*"] = "./dist/*.js";
    },
    /exact preview export/,
  ],
  [
    "unintended root export",
    ([, core]) => {
      core.exports["."] = "./dist/index.js";
    },
    /exact preview export/,
  ],
  [
    "public package",
    ([, core]) => {
      core.private = false;
    },
    /private workspace identity/,
  ],
]) {
  test(`rejects ${name}`, () => {
    const manifests = fixture();
    mutate(manifests);
    assert.throws(() => validateManifests(...manifests), pattern);
  });
}
