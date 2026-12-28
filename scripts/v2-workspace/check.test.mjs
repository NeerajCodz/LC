import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { validateManifests, validateRoseManifests } from "./check.mjs";

const members = [
  ["living-colors", "."],
  ["@lc/core", "packages/core"],
  ["@lc/workspace-consumer-fixture", "examples/workspace-consumer"],
  ["@lc/species", "packages/species"],
  ["@lc/three", "packages/three"],
  ["@lc/react", "packages/react"],
];
const coreResult = {
  edges: [["@lc/workspace-consumer-fixture", "@lc/core"]],
  export: "@lc/core/preview",
};

function loadManifests(packages) {
  return packages.map(([, directory]) =>
    JSON.parse(
      readFileSync(
        new URL(`../../${directory}/package.json`, import.meta.url),
        "utf8",
      ),
    ),
  );
}

function fixture() {
  return loadManifests(members.slice(0, 3));
}

function inventory() {
  return members.map(([name, directory]) => ({
    name,
    path: fileURLToPath(new URL(`../../${directory}`, import.meta.url)),
    private: true,
  }));
}

function runCheck(input) {
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./check.mjs", import.meta.url))],
    { input: JSON.stringify(input), encoding: "utf8" },
  );
  if (result.error) throw result.error;
  return result;
}

test("the Core validator retains the consumer-to-core workspace edge", () => {
  assert.deepEqual(validateManifests(...fixture()), coreResult);
});

test("the workspace checker accepts exactly the Core and Rose members", () => {
  const exact = inventory();
  const accepted = runCheck(exact);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.deepEqual(JSON.parse(accepted.stdout), coreResult);

  const extra = {
    name: "@lc/taxonomy",
    path: fileURLToPath(new URL("../../packages/taxonomy", import.meta.url)),
    private: true,
  };
  const added = runCheck([...exact, extra]);
  assert.equal(added.status, 1);
  assert.match(added.stderr, /unexpected pnpm workspace membership/);

  const replaced = runCheck([...exact.slice(0, -1), extra]);
  assert.equal(replaced.status, 1);
  assert.match(replaced.stderr, /invalid pnpm workspace member: @lc\/react/);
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
    "application workspace alias token",
    ([root]) => {
      root.devDependencies.rose = "workspace:@lc/species@*";
    },
    /application must not depend/,
  ],
  [
    "application test link to React",
    ([root]) => {
      root.devDependencies["@lc/react"] = "workspace:0.0.0-preview.1";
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

for (const name of ["@lc/species", "@lc/three"]) {
  test(`rejects an application dev workspace range for ${name}`, () => {
    const manifests = fixture();
    manifests[0].devDependencies[name] = "workspace:^0.0.0-preview.1";
    assert.throws(
      () => validateManifests(...manifests),
      /application must not depend/,
    );
  });

  for (const scope of [
    "dependencies",
    "optionalDependencies",
    "peerDependencies",
  ]) {
    test(`rejects ${name} in application ${scope}`, () => {
      const manifests = fixture();
      const [root] = manifests;
      root[scope] = { ...root[scope], [name]: "workspace:0.0.0-preview.1" };
      assert.throws(
        () => validateManifests(...manifests),
        /application must not depend/,
      );
    });
  }
}

for (const [name, index, mutate, pattern] of [
  [
    "a public Species package",
    0,
    (manifest) => {
      manifest.private = false;
    },
    /invalid private workspace identity: @lc\/species/,
  ],
  [
    "a Species runtime external",
    0,
    (manifest) => {
      manifest.dependencies = { three: "0.185.0" };
    },
    /unexpected @lc\/species dependencies/,
  ],
  [
    "a Three wildcard workspace token",
    1,
    (manifest) => {
      manifest.dependencies["@lc/species"] = "workspace:*";
    },
    /unexpected @lc\/three dependencies/,
  ],
  [
    "a Three renderer peer range",
    1,
    (manifest) => {
      manifest.peerDependencies.three = "^0.185.0";
    },
    /unexpected @lc\/three peerDependencies/,
  ],
  [
    "a React registry fallback",
    2,
    (manifest) => {
      manifest.dependencies["@lc/three"] = "0.0.0-preview.1";
    },
    /unexpected @lc\/react dependencies/,
  ],
  [
    "a React wildcard workspace token",
    2,
    (manifest) => {
      manifest.dependencies["@lc/three"] = "workspace:*";
    },
    /unexpected @lc\/react dependencies/,
  ],
  [
    "an extra React application edge",
    2,
    (manifest) => {
      manifest.optionalDependencies = { "living-colors": "workspace:*" };
    },
    /unexpected @lc\/react optionalDependencies/,
  ],
  [
    "a React Fiber peer range",
    2,
    (manifest) => {
      manifest.peerDependencies["@react-three/fiber"] = "^9.7.0";
    },
    /unexpected @lc\/react peerDependencies/,
  ],
  [
    "a React Rose export outside the package",
    2,
    (manifest) => {
      manifest.exports["./rose"].import = "../../app/page.tsx";
    },
    /must retain the exact Rose export/,
  ],
  [
    "a Three implicit package entrypoint",
    1,
    (manifest) => {
      manifest.main = "./dist/rose/package-entry.mjs";
    },
    /must retain the exact Rose export/,
  ],
]) {
  test(`rejects ${name}`, () => {
    const manifests = loadManifests(members.slice(3));
    mutate(manifests[index]);
    assert.throws(() => validateRoseManifests(...manifests), pattern);
  });
}
