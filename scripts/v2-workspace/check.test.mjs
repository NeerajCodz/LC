import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { validateManifests } from "./check.mjs";

const members = {
  "living-colors": ".",
  "@lc/core": "packages/core",
  "@lc/taxonomy": "packages/taxonomy",
  "@lc/workspace-consumer-fixture": "examples/workspace-consumer",
  "@lc/registry": "packages/registry",
  "@lc/species": "packages/species",
  "@lc/three": "packages/three",
  "@lc/react": "packages/react",
  "@lc/cli": "packages/cli",
  "@lc/web": "apps/web",
};
const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));
const checker = fileURLToPath(new URL("./check.mjs", import.meta.url));
const baseResult = {
  edges: [
    ["@lc/workspace-consumer-fixture", "@lc/core"],
    ["@lc/workspace-consumer-fixture", "@lc/taxonomy"],
  ],
  exports: [
    "@lc/core/preview",
    "@lc/core/preview/authored-scene",
    "@lc/taxonomy/preview/catalog",
  ],
};

function fixture() {
  return [
    "../../package.json",
    "../../packages/core/package.json",
    "../../packages/taxonomy/package.json",
    "../../examples/workspace-consumer/package.json",
  ].map((file) =>
    JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8")),
  );
}

test("the original four-argument validator still reports only the fixture edges and Core and Taxonomy exports", () => {
  assert.deepEqual(validateManifests(...fixture()), baseResult);
});

function inventory(root) {
  return Object.entries(members).map(([name, directory]) => ({
    name,
    path: join(root, directory),
    private: true,
  }));
}

function runCheck(input, script = checker) {
  const result = spawnSync(process.execPath, [script], {
    input: JSON.stringify(input),
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result;
}

function assertRejected(result, pattern) {
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, pattern);
}

function tempWorkspace(t) {
  const root = mkdtempSync(join(tmpdir(), "lc-workspace-check-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = join(root, "scripts", "v2-workspace", "check.mjs");
  mkdirSync(join(root, "scripts", "v2-workspace"), { recursive: true });
  copyFileSync(checker, script);
  writeFileSync(join(root, "pnpm-lock.yaml"), "");
  for (const directory of Object.values(members)) {
    mkdirSync(join(root, directory), { recursive: true });
    copyFileSync(
      join(workspaceRoot, directory, "package.json"),
      join(root, directory, "package.json"),
    );
  }
  return { root, script };
}

test("the checker admits all ten exact members by identity and reports only runtime workspace edges and ESM leaves", () => {
  const accepted = runCheck(inventory(workspaceRoot).reverse());
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.deepEqual(JSON.parse(accepted.stdout), {
    edges: [
      ...baseResult.edges,
      ["@lc/three", "@lc/species"],
      ["@lc/react", "@lc/three"],
      ["@lc/cli", "@lc/registry"],
      ["@lc/cli", "@lc/species"],
      ["@lc/web", "@lc/react"],
      ["@lc/web", "@lc/species"],
      ["@lc/web", "@lc/taxonomy"],
    ],
    exports: [
      ...baseResult.exports,
      "@lc/registry/preview",
      "@lc/registry/preview/local-objects",
      "@lc/registry/preview/local-releases",
      "@lc/species/rose",
      "@lc/species/rose/metadata",
      "@lc/three/rose",
      "@lc/react/rose",
    ],
  });
});

test("the checker rejects additions, omissions, duplicate identities and substituted paths", () => {
  const exact = inventory(workspaceRoot);
  const cli = exact.find((entry) => entry.name === "@lc/cli");
  const registry = exact.find((entry) => entry.name === "@lc/registry");
  const withoutCli = exact.filter((entry) => entry !== cli);
  assertRejected(
    runCheck([...exact, { ...cli, name: "@lc/other" }]),
    /unexpected pnpm workspace membership/,
  );
  assertRejected(runCheck(withoutCli), /unexpected pnpm workspace membership/);
  assertRejected(
    runCheck([...withoutCli, { ...cli, name: "@lc/other" }]),
    /invalid pnpm workspace member: @lc\/cli/,
  );
  assertRejected(
    runCheck([...withoutCli, registry]),
    /invalid pnpm workspace member: @lc\/registry/,
  );
  assertRejected(
    runCheck([...withoutCli, { ...cli, path: registry.path }]),
    /invalid pnpm workspace member: @lc\/cli/,
  );
  assertRejected(
    runCheck([...withoutCli, { ...cli, private: false }]),
    /invalid pnpm workspace member: @lc\/cli/,
  );
});

test("the candidate app is required at apps/web, not another path", () => {
  const exact = inventory(workspaceRoot);
  const web = exact.find((entry) => entry.name === "@lc/web");
  const withoutWeb = exact.filter((entry) => entry !== web);
  assertRejected(runCheck(withoutWeb), /unexpected pnpm workspace membership/);
  assertRejected(
    runCheck([...withoutWeb, { ...web, path: workspaceRoot }]),
    /invalid pnpm workspace member: @lc\/web/,
  );
});

test("the checker requires the shared lockfile and rejects a package-local lockfile", (t) => {
  const { root, script } = tempWorkspace(t);
  const localLock = join(root, members["@lc/registry"], "pnpm-lock.yaml");
  writeFileSync(localLock, "");
  assertRejected(runCheck(inventory(root), script), /package-local lockfile/);
  rmSync(localLock);
  rmSync(join(root, "pnpm-lock.yaml"));
  assertRejected(
    runCheck(inventory(root), script),
    /missing shared root lockfile/,
  );
});

test("the root may use the two exact Rose dev links", () => {
  const manifests = fixture();
  Object.assign(manifests[0].devDependencies, {
    "@lc/species": "workspace:0.0.0-preview.1",
    "@lc/three": "workspace:0.0.0-preview.1",
  });
  assert.deepEqual(validateManifests(...manifests), baseResult);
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
    "application workspace alias",
    ([root]) => {
      root.devDependencies.rose = "workspace:@lc/species@*";
    },
    /application must not depend/,
  ],
  [
    "application registry alias",
    ([root]) => {
      root.dependencies.rose = "npm:@lc/species@0.0.0-preview.1";
    },
    /application must not depend/,
  ],
  [
    "a V1 runtime edge to the candidate app",
    ([root]) => {
      root.dependencies["@lc/web"] = "workspace:*";
    },
    /application must not depend/,
  ],
  ...["file", "link"].map((protocol) => [
    `a V1 ${protocol} alias to the candidate app`,
    ([root]) => {
      root.devDependencies.candidate = `${protocol}:apps/web`;
    },
    /application must not depend/,
  ]),
  [
    "an application dev link to the React package",
    ([root]) => {
      root.devDependencies["@lc/react"] = "workspace:0.0.0-preview.1";
    },
    /application must not depend/,
  ],
  [
    "a consumer fixture edge to another SDK member",
    ([, , , consumer]) => {
      consumer.dependencies["@lc/registry"] = "workspace:*";
    },
    /consumer runtime edge/,
  ],
  ...["./preview", "./preview/authored-scene"].map((subpath) => [
    `runtime-first conditions for Core ${subpath}`,
    ([, core]) => putRuntimeFirst(core, subpath),
    /exact preview exports/,
  ]),
  [
    "runtime-first conditions for Taxonomy",
    ([, , taxonomy]) => putRuntimeFirst(taxonomy, "./preview/catalog"),
    /exact metadata preview export/,
  ],
  ...["@lc/species", "@lc/three"].flatMap((name) => [
    [
      `an application dev version range for ${name}`,
      ([root]) => {
        root.devDependencies[name] = "workspace:^0.0.0-preview.1";
      },
      /application must not depend/,
    ],
    ...["dependencies", "optionalDependencies", "peerDependencies"].map(
      (scope) => [
        `the exact ${name} dev link in the application's ${scope}`,
        ([root]) => {
          root[scope] = { ...root[scope], [name]: "workspace:0.0.0-preview.1" };
        },
        /application must not depend/,
      ],
    ),
  ]),
]) {
  test(`rejects ${name}`, () => {
    const manifests = fixture();
    mutate(manifests);
    assert.throws(() => validateManifests(...manifests), pattern);
  });
}

function putRuntimeFirst(manifest, subpath) {
  const { types, import: runtime } = manifest.exports[subpath];
  manifest.exports[subpath] = { import: runtime, types };
}

for (const [name, member, mutate, pattern] of [
  [
    "a broad Core archive allowlist",
    "@lc/core",
    (manifest) => {
      manifest.files = ["dist"];
    },
    /core must retain its exact packed dist allowlist/,
  ],
  [
    "a public Species manifest",
    "@lc/species",
    (manifest) => {
      manifest.private = false;
    },
    /invalid private workspace identity: @lc\/species/,
  ],
  [
    "a registry manifest masquerading as React",
    "@lc/registry",
    (manifest) => {
      manifest.name = "@lc/react";
    },
    /invalid private workspace identity: @lc\/registry/,
  ],
  [
    "registry version drift",
    "@lc/registry",
    (manifest) => {
      manifest.version = "0.0.0-preview.2";
    },
    /unexpected registry preview version/,
  ],
  ...[
    ["dependencies", "@lc/taxonomy", "workspace:*"],
    ["optionalDependencies", "three", "0.185.0"],
    ["peerDependencies", "react", "19.2.8"],
  ].map(([scope, name, version]) => [
    `a registry ${scope} edge`,
    "@lc/registry",
    (manifest) => {
      manifest[scope] = { [name]: version };
    },
    /registry runtime or peer dependency/,
  ]),
  [
    "registry bundled dependencies",
    "@lc/registry",
    (manifest) => {
      manifest.bundleDependencies = true;
    },
    /registry must not declare bundled dependencies/,
  ],
  [
    "a registry Node type range",
    "@lc/registry",
    (manifest) => {
      manifest.devDependencies["@types/node"] = "^26.5.0";
    },
    /pinned local compiler and Node types/,
  ],
  [
    "an extra registry tooling edge",
    "@lc/registry",
    (manifest) => {
      manifest.devDependencies["@lc/core"] = "workspace:*";
    },
    /pinned local compiler and Node types/,
  ],
  [
    "a missing registry local-object leaf",
    "@lc/registry",
    (manifest) => {
      delete manifest.exports["./preview/local-objects"];
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "a missing registry local-release leaf",
    "@lc/registry",
    (manifest) => {
      delete manifest.exports["./preview/local-releases"];
    },
    /registry must retain its exact preview exports/,
  ],
  ...["./preview", "./preview/local-objects"].flatMap((subpath) =>
    ["types", "import"].map((condition) => [
      `the registry local-release ${condition} target aliased to ${subpath}`,
      "@lc/registry",
      (manifest) => {
        manifest.exports["./preview/local-releases"][condition] =
          manifest.exports[subpath][condition];
      },
      /registry must retain its exact preview exports/,
    ]),
  ),
  ...["resolve-compatible", "local-release-reader"].map((module) => [
    `an exported registry release implementation module: ${module}`,
    "@lc/registry",
    (manifest) => {
      manifest.exports[`./preview/${module}`] = {
        types: `./dist/${module}.d.ts`,
        import: `./dist/${module}.js`,
      };
    },
    /registry must retain its exact preview exports/,
  ]),
  [
    "an unexpected registry release archive file",
    "@lc/registry",
    (manifest) => {
      manifest.files.push("dist/local-release-internals.js");
    },
    /registry must retain its exact packed dist allowlist/,
  ],
  ...[
    "dist/resolve-compatible.js",
    "dist/local-release-reader.d.ts",
    "dist/local-release-reader.js",
  ].map((missing) => [
    `a missing registry release implementation file: ${missing}`,
    "@lc/registry",
    (manifest) => {
      manifest.files = manifest.files.filter((file) => file !== missing);
    },
    /registry must retain its exact packed dist allowlist/,
  ]),
  [
    "the registry local-object store substituted for the pure leaf",
    "@lc/registry",
    (manifest) => {
      manifest.exports["./preview"] =
        manifest.exports["./preview/local-objects"];
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "a misextended registry leaf",
    "@lc/registry",
    (manifest) => {
      manifest.exports["./preview/local-objects"].import =
        "./dist/local-objects.mjs";
    },
    /registry must retain its exact preview exports/,
  ],
  ...["./preview", "./preview/local-objects", "./preview/local-releases"].map(
    (subpath) => [
      `runtime-first conditions for registry ${subpath}`,
      "@lc/registry",
      (manifest) => putRuntimeFirst(manifest, subpath),
      /registry must retain its exact preview exports/,
    ],
  ),
  [
    "an implicit registry entrypoint",
    "@lc/registry",
    (manifest) => {
      manifest.main = "./dist/preview.js";
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "a registry wildcard export",
    "@lc/registry",
    (manifest) => {
      manifest.exports["./preview/*"] = "./dist/*.js";
    },
    /registry must retain its exact preview exports/,
  ],
  [
    "a missing Species Rose metadata leaf",
    "@lc/species",
    (manifest) => {
      delete manifest.exports["./rose/metadata"];
    },
    /exact Rose export/,
  ],
  ...["types", "import"].flatMap((condition) => [
    [
      `a Species Rose metadata ${condition} target aliased to the evaluator`,
      "@lc/species",
      (manifest) => {
        manifest.exports["./rose/metadata"][condition] =
          manifest.exports["./rose"][condition];
      },
      /exact Rose export/,
    ],
    [
      `a missing Species Rose metadata ${condition} file`,
      "@lc/species",
      (manifest) => {
        const file = manifest.exports["./rose/metadata"][condition].slice(2);
        manifest.files = manifest.files.filter((entry) => entry !== file);
      },
      /exact packed dist allowlist/,
    ],
  ]),
  ...["node", "default", "require"].map((condition) => [
    `a Species Rose metadata ${condition} condition routing to the evaluator`,
    "@lc/species",
    (manifest) => {
      const { types, import: runtime } = manifest.exports["./rose/metadata"];
      manifest.exports["./rose/metadata"] = {
        types,
        [condition]: manifest.exports["./rose"].import,
        import: runtime,
      };
    },
    /exact Rose export/,
  ]),
  [
    "a Species runtime external",
    "@lc/species",
    (manifest) => {
      manifest.dependencies = { three: "0.185.0" };
    },
    /unexpected @lc\/species dependencies/,
  ],
  [
    "a wildcard Three-to-Species workspace link",
    "@lc/three",
    (manifest) => {
      manifest.dependencies["@lc/species"] = "workspace:*";
    },
    /unexpected @lc\/three dependencies/,
  ],
  [
    "a Three peer range",
    "@lc/three",
    (manifest) => {
      manifest.peerDependencies.three = "^0.185.0";
    },
    /unexpected @lc\/three peerDependencies/,
  ],
  [
    "an optional Three peer",
    "@lc/three",
    (manifest) => {
      manifest.peerDependenciesMeta = { three: { optional: true } };
    },
    /unexpected @lc\/three peer metadata/,
  ],
  [
    "a React registry fallback",
    "@lc/react",
    (manifest) => {
      manifest.dependencies["@lc/three"] = "0.0.0-preview.1";
    },
    /unexpected @lc\/react dependencies/,
  ],
  [
    "a React edge to the app",
    "@lc/react",
    (manifest) => {
      manifest.optionalDependencies = { "living-colors": "workspace:*" };
    },
    /unexpected @lc\/react optionalDependencies/,
  ],
  ...[
    ["@react-three/fiber", "^9.7.0"],
    ["react", ">=19.2.8"],
    ["three", "^0.185.0"],
  ].map(([name, version]) => [
    `a React range for the ${name} peer`,
    "@lc/react",
    (manifest) => {
      manifest.peerDependencies[name] = version;
    },
    /unexpected @lc\/react peerDependencies/,
  ]),
  [
    "an implicit Three entrypoint",
    "@lc/three",
    (manifest) => {
      manifest.main = "./dist/rose/package-entry.mjs";
    },
    /exact Rose export/,
  ],
  [
    "an additional Rose root export",
    "@lc/react",
    (manifest) => {
      manifest.exports["."] = manifest.exports["./rose"];
    },
    /exact Rose export/,
  ],
  ...["@lc/species", "@lc/three", "@lc/react"].flatMap((member) => [
    [
      `runtime-first conditions for ${member}`,
      member,
      (manifest) => putRuntimeFirst(manifest, "./rose"),
      /exact Rose export/,
    ],
    ...[
      ["types", /\.d\.(m?)ts$/, ".d.ts", ".d.mts"],
      ["import", /\.(m?)js$/, ".js", ".mjs"],
    ].map(([condition, extension, js, mjs]) => [
      `a swapped ${condition} extension for ${member}`,
      member,
      (manifest) => {
        const rose = manifest.exports["./rose"];
        rose[condition] = rose[condition].replace(extension, (_, esm) =>
          esm ? js : mjs,
        );
      },
      /exact Rose export/,
    ]),
  ]),
  [
    "a public CLI manifest",
    "@lc/cli",
    (manifest) => {
      manifest.private = false;
    },
    /invalid private workspace identity: @lc\/cli/,
  ],
  [
    "a substituted CLI executable",
    "@lc/cli",
    (manifest) => {
      manifest.bin.lc = "./bin/catalog.mjs";
    },
    /only the lc executable/,
  ],
  [
    "an extra CLI executable",
    "@lc/cli",
    (manifest) => {
      manifest.bin["lc-catalog"] = "./bin/lc.mjs";
    },
    /only the lc executable/,
  ],
  [
    "an implicit CLI export",
    "@lc/cli",
    (manifest) => {
      delete manifest.exports;
    },
    /explicitly closed JavaScript exports/,
  ],
  [
    "an open CLI export",
    "@lc/cli",
    (manifest) => {
      manifest.exports["."] = "./src/commands/run.mjs";
    },
    /explicitly closed JavaScript exports/,
  ],
  [
    "an exported private CLI download leaf",
    "@lc/cli",
    (manifest) => {
      manifest.exports["./download"] = "./src/commands/download.mjs";
    },
    /explicitly closed JavaScript exports/,
  ],
  [
    "a widened CLI engine range",
    "@lc/cli",
    (manifest) => {
      manifest.engines.node = ">=24";
    },
    /Node 24 engine range/,
  ],
  [
    "a widened CLI packed-source allowlist",
    "@lc/cli",
    (manifest) => {
      manifest.files[1] = "src/catalog";
    },
    /exact packed source allowlist/,
  ],
  ...[
    "download.mjs",
    "download-output.mjs",
    "export.mjs",
    "generate.mjs",
    "render.mjs",
    "rose-candidate.mjs",
    "rose-glb.mjs",
    "rose-offline.mjs",
    "rose-render-worker.py",
    "rose-render.mjs",
  ].map((file) => [
    `a CLI archive that replaces ${file} with other private source`,
    "@lc/cli",
    (manifest) => {
      manifest.files[manifest.files.indexOf(`src/commands/${file}`)] =
        "src/commands/private.mjs";
    },
    /exact packed source allowlist/,
  ]),
  ...["@lc/registry", "@lc/species"].flatMap((dependency) => [
    [
      `a CLI without its ${dependency} workspace edge`,
      "@lc/cli",
      (manifest) => {
        delete manifest.dependencies[dependency];
      },
      /only the exact workspace Registry and Species dependencies/,
    ],
    ...["0.0.0-preview.1", "workspace:*", "workspace:^0.0.0-preview.1"].map(
      (version) => [
        `a CLI ${dependency} dependency of ${version}`,
        "@lc/cli",
        (manifest) => {
          manifest.dependencies[dependency] = version;
        },
        /only the exact workspace Registry and Species dependencies/,
      ],
    ),
  ]),
  ...[
    ["react", "19.2.8"],
    ["@lc/core", "workspace:0.0.0-preview.1"],
    ["registry-alias", "link:../registry"],
  ].map(([dependency, version]) => [
    `an additional CLI runtime dependency on ${dependency}`,
    "@lc/cli",
    (manifest) => {
      manifest.dependencies[dependency] = version;
    },
    /only the exact workspace Registry and Species dependencies/,
  ]),
  ...["optionalDependencies", "peerDependencies", "devDependencies"].map(
    (scope) => [
      `a duplicate CLI Registry pin in ${scope}`,
      "@lc/cli",
      (manifest) => {
        manifest[scope] = { "@lc/registry": "workspace:0.0.0-preview.1" };
      },
      /CLI must not declare other dependencies/,
    ],
  ),
  ...[
    ["scripts", { prepare: "node ./bin/lc.mjs" }],
    ["main", "./src/commands/download.mjs"],
  ].map(([field, value]) => [
    `CLI package metadata ${field}`,
    "@lc/cli",
    (manifest) => {
      manifest[field] = value;
    },
    /CLI must not declare other dependencies, scripts, or package metadata/,
  ]),
  [
    "a public web app manifest",
    "@lc/web",
    (manifest) => {
      manifest.private = false;
    },
    /invalid private workspace identity: @lc\/web/,
  ],
  ...["@lc/react", "@lc/species", "@lc/taxonomy"].flatMap((dep) => [
    ...["0.0.0-preview.1", "workspace:*"].map((version) => [
      `a candidate app ${dep} dependency of ${version}`,
      "@lc/web",
      (manifest) => {
        manifest.dependencies[dep] = version;
      },
      /unexpected @lc\/web dependencies/,
    ]),
    [
      `a web app without its ${dep} workspace edge`,
      "@lc/web",
      (manifest) => {
        delete manifest.dependencies[dep];
      },
      /unexpected @lc\/web dependencies/,
    ],
  ]),
  [
    "a web app edge bypassing the React SDK",
    "@lc/web",
    (manifest) => {
      manifest.dependencies["@lc/three"] = "workspace:0.0.0-preview.1";
    },
    /unexpected @lc\/web dependencies/,
  ],
  [
    "a React SDK runtime edge back to the web app",
    "@lc/react",
    (manifest) => {
      manifest.dependencies["@lc/web"] = "workspace:*";
    },
    /unexpected @lc\/react dependencies/,
  ],
  ...["next", "react", "react-dom", "three", "@react-three/fiber"].map(
    (dep) => [
      `an unpinned ${dep} dependency in the web app`,
      "@lc/web",
      (manifest) => {
        manifest.dependencies[dep] = `^${manifest.dependencies[dep]}`;
      },
      /unexpected @lc\/web dependencies/,
    ],
  ),
  [
    "a different lucide-react pin in the web app",
    "@lc/web",
    (manifest) => {
      manifest.dependencies["lucide-react"] = "1.42.0";
    },
    /unexpected @lc\/web dependencies/,
  ],
  [
    "a web app without its lucide-react dependency",
    "@lc/web",
    (manifest) => {
      delete manifest.dependencies["lucide-react"];
    },
    /unexpected @lc\/web dependencies/,
  ],
  ...["optionalDependencies", "peerDependencies"].map((scope) => [
    `${scope} in the web app`,
    "@lc/web",
    (manifest) => {
      manifest[scope] = { next: "16.3.4" };
    },
    /unexpected @lc\/web (optional|peer)Dependencies/,
  ]),
  [
    "a local alias replacing a pinned web app tool",
    "@lc/web",
    (manifest) => {
      manifest.devDependencies["@typescript/native"] =
        "link:../../packages/core";
    },
    /unexpected @lc\/web devDependencies/,
  ],
  ...[
    ["exports", { ".": "./index.js" }],
    ["main", "./index.js"],
    ["files", ["dist"]],
    ["publishConfig", { access: "public" }],
  ].map(([field, value]) => [
    `web app package metadata ${field}`,
    "@lc/web",
    (manifest) => {
      manifest[field] = value;
    },
    /@lc\/web must not declare package entrypoints, pack or publish configuration/,
  ]),
]) {
  test(`rejects ${name}`, (t) => {
    const { root, script } = tempWorkspace(t);
    const file = join(root, members[member], "package.json");
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    mutate(manifest);
    writeFileSync(file, JSON.stringify(manifest));
    assertRejected(runCheck(inventory(root), script), pattern);
  });
}
