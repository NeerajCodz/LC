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
    "../../packages/cli/package.json",
  ].map((file) =>
    JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8")),
  );
}

test("the real manifests allow only the two private consumer workspace edges", () => {
  assert.deepEqual(validateManifests(...fixture()), {
    edges: [
      ["@lc/workspace-consumer-fixture", "@lc/core"],
      ["@lc/workspace-consumer-fixture", "@lc/taxonomy"],
    ],
    exports: [
      "@lc/core/preview",
      "@lc/core/preview/authored-scene",
      "@lc/taxonomy/preview/catalog",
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
  ...[
    "dependencies",
    "optionalDependencies",
    "peerDependencies",
    "devDependencies",
  ].map((scope) => [
    `CLI ${scope}`,
    ([, , , , cli]) => {
      cli[scope] = { react: "19.2.8" };
    },
    /CLI must not declare dependencies/,
  ]),
  [
    "substituted CLI executable",
    ([, , , , cli]) => {
      cli.bin.lc = "./bin/catalog.mjs";
    },
    /only the lc executable/,
  ],
  [
    "extra CLI executable",
    ([, , , , cli]) => {
      cli.bin["lc-catalog"] = cli.bin.lc;
    },
    /only the lc executable/,
  ],
  [
    "implicit CLI exports",
    ([, , , , cli]) => {
      delete cli.exports;
    },
    /explicitly closed JavaScript exports/,
  ],
  [
    "open CLI exports",
    ([, , , , cli]) => {
      cli.exports["."] = "./src/commands/run.mjs";
    },
    /explicitly closed JavaScript exports/,
  ],
  [
    "broadened CLI pack allowlist",
    ([, , , , cli]) => {
      cli.files[1] = "src/catalog";
    },
    /exact packed source allowlist/,
  ],
  [
    "public CLI package",
    ([, , , , cli]) => {
      cli.private = false;
    },
    /invalid private workspace identity: @lc\/cli/,
  ],
]) {
  test(`rejects ${name}`, () => {
    const manifests = fixture();
    mutate(manifests);
    assert.throws(() => validateManifests(...manifests), pattern);
  });
}
