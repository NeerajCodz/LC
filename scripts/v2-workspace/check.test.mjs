import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { validateManifests } from "./check.mjs";

function fixture() {
  return [
    "../../package.json",
    "../../packages/core/package.json",
    "../../packages/taxonomy/package.json",
    "../../examples/workspace-consumer/package.json",
    "../../packages/registry/package.json",
  ].map((file) =>
    JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8")),
  );
}

test("the real manifests allow only the two private consumer edges and exact preview exports", () => {
  assert.deepEqual(validateManifests(...fixture()), {
    edges: [
      ["@lc/workspace-consumer-fixture", "@lc/core"],
      ["@lc/workspace-consumer-fixture", "@lc/taxonomy"],
    ],
    exports: [
      "@lc/core/preview",
      "@lc/core/preview/authored-scene",
      "@lc/taxonomy/preview/catalog",
      "@lc/registry/preview",
      "@lc/registry/preview/local-objects",
    ],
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
    ([, , , consumer]) => {
      consumer.dependencies["living-colors"] = "workspace:*";
    },
    /consumer runtime edge/,
  ],
  [
    "registry fallback",
    ([, , , consumer]) => {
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
  [
    "taxonomy renderer runtime dependency",
    ([, , taxonomy]) => {
      taxonomy.dependencies = { three: "0.185.0" };
    },
    /taxonomy runtime or peer dependency/,
  ],
  [
    "taxonomy renderer peer dependency",
    ([, , taxonomy]) => {
      taxonomy.peerDependencies = { react: "19.2.8" };
    },
    /taxonomy runtime or peer dependency/,
  ],
  [
    "taxonomy registry fallback",
    ([, , , consumer]) => {
      consumer.dependencies["@lc/taxonomy"] = "0.0.0-preview.1";
    },
    /consumer runtime edge/,
  ],
  [
    "V1 taxonomy back-edge",
    ([root]) => {
      root.devDependencies["@lc/taxonomy"] = "workspace:*";
    },
    /application must not depend/,
  ],
  [
    "escaped taxonomy export",
    ([, , taxonomy]) => {
      taxonomy.exports["./preview/catalog"].import = "../../app/page.tsx";
    },
    /exact metadata preview export/,
  ],
  [
    "wildcard taxonomy export",
    ([, , taxonomy]) => {
      taxonomy.exports["./preview/*"] = "./dist/*.js";
    },
    /exact metadata preview export/,
  ],
  [
    "missing taxonomy types",
    ([, , taxonomy]) => {
      delete taxonomy.exports["./preview/catalog"].types;
    },
    /exact metadata preview export/,
  ],
  [
    "taxonomy publication configuration",
    ([, , taxonomy]) => {
      taxonomy.publishConfig = { access: "public" };
    },
    /no implicit entrypoint or publish configuration/,
  ],
  [
    "public registry package",
    ([, , , , registry]) => {
      registry.private = false;
    },
    /invalid private workspace identity: @lc\/registry/,
  ],
  [
    "registry version drift",
    ([, , , , registry]) => {
      registry.version = "0.0.0-preview.2";
    },
    /unexpected registry preview version/,
  ],
  [
    "registry runtime edge to taxonomy",
    ([, , , , registry]) => {
      registry.dependencies = { "@lc/taxonomy": "workspace:*" };
    },
    /registry runtime or peer dependency \(dependencies\)/,
  ],
  [
    "registry optional renderer edge",
    ([, , , , registry]) => {
      registry.optionalDependencies = { three: "0.185.0" };
    },
    /registry runtime or peer dependency \(optionalDependencies\)/,
  ],
  [
    "registry peer host edge",
    ([, , , , registry]) => {
      registry.peerDependencies = { react: "19.2.8" };
    },
    /registry runtime or peer dependency \(peerDependencies\)/,
  ],
  [
    "registry bundled dependencies",
    ([, , , , registry]) => {
      registry.bundleDependencies = true;
    },
    /registry must not declare bundled dependencies/,
  ],
  [
    "registry unpinned compiler",
    ([, , , , registry]) => {
      registry.devDependencies["@typescript/native"] = "npm:typescript@^7.0.2";
    },
    /pinned local compiler and Node types/,
  ],
  [
    "registry Node type pin drift",
    ([, , , , registry]) => {
      registry.devDependencies["@types/node"] = "^26.5.0";
    },
    /pinned local compiler and Node types/,
  ],
  [
    "registry undeclared tooling edge",
    ([, , , , registry]) => {
      registry.devDependencies["@lc/core"] = "workspace:*";
    },
    /pinned local compiler and Node types/,
  ],
  [
    "V1 registry back-edge",
    ([root]) => {
      root.dependencies["@lc/registry"] = "workspace:*";
    },
    /application must not depend/,
  ],
  [
    "rooted fixture edge to registry",
    ([, , , consumer]) => {
      consumer.dependencies["@lc/registry"] = "workspace:*";
    },
    /consumer runtime edge/,
  ],
  [
    "missing registry object leaf",
    ([, , , , registry]) => {
      delete registry.exports["./preview/local-objects"];
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "registry object store as the pure preview",
    ([, , , , registry]) => {
      registry.exports["./preview"] =
        registry.exports["./preview/local-objects"];
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "registry runtime condition before types",
    ([, , , , registry]) => {
      const { types, import: runtime } = registry.exports["./preview"];
      registry.exports["./preview"] = { import: runtime, types };
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "registry wildcard export",
    ([, , , , registry]) => {
      registry.exports["./preview/*"] = "./dist/*.js";
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "registry root export",
    ([, , , , registry]) => {
      registry.exports["."] = "./dist/preview.js";
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "registry implicit entrypoint",
    ([, , , , registry]) => {
      registry.main = "./dist/preview.js";
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "registry publication configuration",
    ([, , , , registry]) => {
      registry.publishConfig = { access: "public" };
    },
    /registry must retain its exact preview exports/,
  ],
]) {
  test(`rejects ${name}`, () => {
    const manifests = fixture();
    mutate(manifests);
    assert.throws(() => validateManifests(...manifests), pattern);
  });
}
