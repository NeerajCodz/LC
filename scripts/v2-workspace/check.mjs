import { existsSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const corePackages = [
  ["living-colors", "."],
  ["@lc/core", "packages/core"],
  ["@lc/workspace-consumer-fixture", "examples/workspace-consumer"],
];
const compiler = "npm:typescript@7.0.2";
const roseVersion = "0.0.0-preview.1";
const roseWorkspace = `workspace:${roseVersion}`;
const threeVersion = "0.185.0";
const threeTypes = "0.185.4";
const rosePackages = [
  {
    name: "@lc/species",
    directory: "packages/species",
    types: "./dist/rose/sdk-entry.d.mts",
    entry: "./dist/rose/sdk-entry.mjs",
  },
  {
    name: "@lc/three",
    directory: "packages/three",
    types: "./dist/rose/package-entry.d.mts",
    entry: "./dist/rose/package-entry.mjs",
    dependencies: { "@lc/species": roseWorkspace, "@types/three": threeTypes },
    peerDependencies: { three: threeVersion },
    devDependencies: { "@typescript/native": compiler },
  },
  {
    name: "@lc/react",
    directory: "packages/react",
    types: "./dist/rose/index.d.ts",
    entry: "./dist/rose/index.js",
    dependencies: { "@lc/three": roseWorkspace },
    peerDependencies: {
      "@react-three/fiber": "9.7.0",
      react: "19.2.8",
      three: threeVersion,
    },
    devDependencies: {
      "@types/react": "19.2.18",
      "@types/three": threeTypes,
      "@typescript/native": compiler,
    },
  },
];
const workspacePackages = [
  ...corePackages,
  ...rosePackages.map(({ name, directory }) => [name, directory]),
];
const runtimeScopes = [
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
];
const dependencyScopes = [...runtimeScopes, "devDependencies"];

function required(ok, message) {
  if (!ok) throw new Error(message);
}

function one(record, name, value) {
  return record && Object.keys(record).length === 1 && record[name] === value;
}

function validateIdentity(manifest, name) {
  required(
    manifest.name === name && manifest.private === true,
    `invalid private workspace identity: ${name}`,
  );
}

export function validateManifests(root, core, consumer) {
  for (const [i, manifest] of [root, core, consumer].entries()) {
    validateIdentity(manifest, corePackages[i][0]);
  }
  for (const scope of runtimeScopes) {
    required(
      Object.keys(core[scope] ?? {}).length === 0,
      `unexpected core runtime or peer dependency (${scope})`,
    );
  }
  for (const scope of dependencyScopes) {
    required(
      Object.entries(root[scope] ?? {}).every(
        ([name, version]) =>
          // Only the root test harness may link these two private packages.
          (scope === "devDependencies" &&
            version === roseWorkspace &&
            (name === "@lc/species" || name === "@lc/three")) ||
          !(
            name.startsWith("@lc/") ||
            version.startsWith("workspace:") ||
            version.startsWith("npm:@lc/")
          ),
      ),
      "V1 application must not depend on the workspace preview",
    );
  }
  required(
    one(consumer.dependencies, "@lc/core", "workspace:*") &&
      !Object.keys(consumer.optionalDependencies ?? {}).length &&
      !Object.keys(consumer.peerDependencies ?? {}).length,
    "unexpected consumer runtime edge or non-workspace resolution",
  );
  for (const manifest of [core, consumer]) {
    required(
      one(manifest.devDependencies, "@typescript/native", compiler),
      "preview must use only its pinned local compiler",
    );
  }
  const preview = core.exports?.["./preview"];
  required(
    core.type === "module" &&
      Object.keys(core.exports ?? {}).length === 1 &&
      Object.keys(preview ?? {}).join(",") === "types,import" &&
      preview.types === "./dist/index.d.ts" &&
      preview.import === "./dist/index.js" &&
      !["main", "module", "types", "imports"].some((key) =>
        Object.hasOwn(core, key),
      ),
    "core must retain the exact preview export and no implicit entrypoint",
  );
  return {
    edges: [["@lc/workspace-consumer-fixture", "@lc/core"]],
    export: "@lc/core/preview",
  };
}

export function validateRoseManifests(species, three, react) {
  const manifests = [species, three, react];
  for (const [i, spec] of rosePackages.entries()) {
    const manifest = manifests[i];
    validateIdentity(manifest, spec.name);
    required(
      manifest.version === roseVersion,
      `unexpected version: ${spec.name}`,
    );

    const rose = manifest.exports?.["./rose"];
    required(
      manifest.type === "module" &&
        Object.keys(manifest.exports ?? {}).length === 1 &&
        Object.keys(rose ?? {}).join(",") === "types,import" &&
        rose.types === spec.types &&
        rose.import === spec.entry &&
        !["main", "module", "types", "typings", "browser", "imports"].some(
          (key) => Object.hasOwn(manifest, key),
        ),
      `${spec.name} must retain the exact Rose export and no implicit entrypoint`,
    );

    for (const scope of dependencyScopes) {
      const actual = Object.entries(manifest[scope] ?? {});
      const expected = spec[scope];
      required(
        actual.length === (expected ? Object.keys(expected).length : 0) &&
          actual.every(
            ([name, version]) =>
              expected &&
              Object.hasOwn(expected, name) &&
              expected[name] === version,
          ),
        `unexpected ${spec.name} ${scope}`,
      );
    }
    required(
      ![
        "peerDependenciesMeta",
        "bundledDependencies",
        "bundleDependencies",
      ].some((key) => Object.hasOwn(manifest, key)),
      `unexpected ${spec.name} peer metadata or bundled dependencies`,
    );
  }
}

function readManifest(root, directory) {
  return JSON.parse(
    readFileSync(resolve(root, directory, "package.json"), "utf8"),
  );
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const inventory = JSON.parse(readFileSync(0, "utf8"));
  required(
    Array.isArray(inventory) && inventory.length === workspacePackages.length,
    "unexpected pnpm workspace membership",
  );
  for (const [name, directory] of workspacePackages) {
    const entry = inventory.find((candidate) => candidate.name === name);
    required(
      entry?.private === true &&
        realpathSync(entry.path) === realpathSync(resolve(root, directory)),
      `invalid pnpm workspace member: ${name}`,
    );
    if (directory !== ".")
      required(
        !existsSync(resolve(root, directory, "pnpm-lock.yaml")),
        "package-local lockfile is not allowed",
      );
  }
  required(
    existsSync(resolve(root, "pnpm-lock.yaml")),
    "missing shared root lockfile",
  );
  const coreResult = validateManifests(
    ...corePackages.map(([, directory]) => readManifest(root, directory)),
  );
  validateRoseManifests(
    ...rosePackages.map(({ directory }) => readManifest(root, directory)),
  );
  console.log(JSON.stringify(coreResult));
}
