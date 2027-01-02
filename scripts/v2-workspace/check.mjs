import { existsSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const paths = new Map([
  ["living-colors", "."],
  ["@lc/core", "packages/core"],
  ["@lc/taxonomy", "packages/taxonomy"],
  ["@lc/workspace-consumer-fixture", "examples/workspace-consumer"],
  ["@lc/registry", "packages/registry"],
  ["@lc/species", "packages/species"],
  ["@lc/three", "packages/three"],
  ["@lc/react", "packages/react"],
  ["@lc/cli", "packages/cli"],
  ["@lc/web", "apps/web"],
]);
const compiler = "npm:typescript@7.0.2";
const previewVersion = "0.0.0-preview.1";
const roseWorkspace = `workspace:${previewVersion}`;
const threeVersion = "0.185.0";
const threeTypes = "0.185.4";
const runtimeScopes = [
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
];
const dependencyScopes = [...runtimeScopes, "devDependencies"];
const implicitEntrypoints = ["main", "module", "types", "imports"];
const taxonomyClosedFields = [...implicitEntrypoints, "publishConfig"];
const closedPreviewFields = [
  ...implicitEntrypoints,
  "typings",
  "browser",
  "bin",
  "publishConfig",
];
const bundledDependencies = ["bundleDependencies", "bundledDependencies"];
const rosePeerMetadataFields = ["peerDependenciesMeta", ...bundledDependencies];
const webClosedFields = [
  ...closedPreviewFields,
  ...rosePeerMetadataFields,
  "exports",
  "files",
  "directories",
  "typesVersions",
];

const coreExports = [
  ["./preview", "./dist/index.d.ts", "./dist/index.js"],
  [
    "./preview/authored-scene",
    "./dist/authored-scene/index.d.ts",
    "./dist/authored-scene/index.js",
  ],
];
const coreFiles = [
  "dist/index.js",
  "dist/index.d.ts",
  "dist/authored-scene/index.js",
  "dist/authored-scene/index.d.ts",
  "dist/bundled-synthetic.js",
  "dist/bundled-synthetic.d.ts",
  "dist/evaluated-migration.js",
  "dist/evaluated-migration.d.ts",
];
const taxonomyExports = [
  ["./preview/catalog", "./dist/catalog.d.ts", "./dist/catalog.js"],
];
const registryExports = [
  ["./preview", "./dist/preview.d.ts", "./dist/preview.js"],
  [
    "./preview/local-objects",
    "./dist/local-objects.d.ts",
    "./dist/local-objects.js",
  ],
  [
    "./preview/local-releases",
    "./dist/local-releases.d.ts",
    "./dist/local-releases.js",
  ],
];
const registryFiles = [
  "dist/cache-reachability-plan.d.ts",
  "dist/cache-reachability-plan.js",
  "dist/local-object-store.d.ts",
  "dist/local-object-store.js",
  "dist/local-objects.d.ts",
  "dist/local-objects.js",
  "dist/local-release-pointer.d.ts",
  "dist/local-release-pointer.js",
  "dist/local-release-reader.d.ts",
  "dist/local-release-reader.js",
  "dist/local-release-transaction.d.ts",
  "dist/local-release-transaction.js",
  "dist/local-releases.d.ts",
  "dist/local-releases.js",
  "dist/manifest-schema.d.ts",
  "dist/manifest-schema.js",
  "dist/preview.d.ts",
  "dist/preview.js",
  "dist/read-selected-local-artifact.d.ts",
  "dist/read-selected-local-artifact.js",
  "dist/resolve-compatible.d.ts",
  "dist/resolve-compatible.js",
  "dist/resolve-published.d.ts",
  "dist/resolve-published.js",
];
const rosePackages = {
  "@lc/species": {
    exports: [
      ["./rose", "./dist/rose/sdk-entry.d.mts", "./dist/rose/sdk-entry.mjs"],
      [
        "./rose/metadata",
        "./dist/rose/metadata.d.mts",
        "./dist/rose/metadata.mjs",
      ],
    ],
    files: [
      "dist/rose/sdk-entry.d.mts",
      "dist/rose/sdk-entry.mjs",
      "dist/rose/metadata.d.mts",
      "dist/rose/metadata.mjs",
      "dist/rose/index.mjs",
      "dist/rose/head.mjs",
      "dist/rose/vegetation.mjs",
      "dist/rose/graph.mjs",
    ],
  },
  "@lc/three": {
    exports: [
      [
        "./rose",
        "./dist/rose/package-entry.d.mts",
        "./dist/rose/package-entry.mjs",
      ],
    ],
    files: [
      "dist/rose/package-entry.mjs",
      "dist/rose/package-entry.d.mts",
      "dist/rose/study-host.mjs",
      "dist/rose/study-host.d.mts",
    ],
    dependencies: { "@lc/species": roseWorkspace, "@types/three": threeTypes },
    peerDependencies: { three: threeVersion },
    devDependencies: { "@typescript/native": compiler },
  },
  "@lc/react": {
    exports: [["./rose", "./dist/rose/index.d.ts", "./dist/rose/index.js"]],
    files: ["dist/rose/index.js", "dist/rose/index.d.ts"],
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
};
const webPins = {
  dependencies: {
    "@lc/react": roseWorkspace,
    "@lc/species": roseWorkspace,
    "@lc/taxonomy": `workspace:${previewVersion}`,
    "@react-three/fiber": "9.7.0",
    "lucide-react": "1.43.0",
    next: "16.3.4",
    react: "19.2.8",
    "react-dom": "19.2.8",
    three: threeVersion,
  },
  devDependencies: {
    "@playwright/test": "1.65.0-alpha-2026-10-08",
    "@types/node": "26.5.0",
    "@types/react": "19.2.18",
    "@types/react-dom": "19.2.7",
    "@types/three": threeTypes,
    "@typescript/native": compiler,
    typescript: "npm:@typescript/typescript6@^6.0.2",
  },
};
const cliFields = [
  "name",
  "version",
  "private",
  "type",
  "engines",
  "bin",
  "exports",
  "files",
  "dependencies",
];
const cliFiles = [
  "bin/lc.mjs",
  "src/catalog/local-metadata.mjs",
  "src/commands/catalog.mjs",
  "src/commands/doctor.mjs",
  "src/commands/download.mjs",
  "src/commands/download-output.mjs",
  "src/commands/export.mjs",
  "src/commands/generate.mjs",
  "src/commands/render.mjs",
  "src/commands/rose-candidate.mjs",
  "src/commands/rose-glb.mjs",
  "src/commands/rose-offline.mjs",
  "src/commands/rose-render-worker.py",
  "src/commands/rose-render.mjs",
  "src/commands/run.mjs",
];

function required(ok, message) {
  if (!ok) throw new Error(message);
}

function one(record, name, value) {
  return record && Object.keys(record).length === 1 && record[name] === value;
}

function validateIdentity(manifest, name) {
  required(
    manifest?.name === name && manifest.private === true,
    `invalid private workspace identity: ${name}`,
  );
}

function rejectRuntimeDependencies(manifest, name) {
  for (const scope of runtimeScopes) {
    required(
      Object.keys(manifest[scope] ?? {}).length === 0,
      `unexpected ${name} runtime or peer dependency (${scope})`,
    );
  }
}

function validateDependencyPins(manifest, name, spec) {
  for (const scope of dependencyScopes) {
    const actual = Object.entries(manifest[scope] ?? {});
    const expected = spec[scope];
    required(
      actual.length === (expected ? Object.keys(expected).length : 0) &&
        actual.every(
          ([dependency, version]) =>
            expected &&
            Object.hasOwn(expected, dependency) &&
            expected[dependency] === version,
        ),
      `unexpected ${name} ${scope}`,
    );
  }
}

function missingFields(manifest, fields) {
  return fields.every((key) => !Object.hasOwn(manifest, key));
}

function matchesExports(manifest, leaves) {
  return (
    manifest.type === "module" &&
    Object.keys(manifest.exports ?? {}).length === leaves.length &&
    leaves.every(([subpath, types, runtime]) => {
      const entry = manifest.exports?.[subpath];
      // Type resolution must precede the runtime import condition.
      return (
        Object.keys(entry ?? {}).join(",") === "types,import" &&
        entry.types === types &&
        entry.import === runtime
      );
    })
  );
}

function matchesFiles(manifest, files) {
  return (
    Array.isArray(manifest.files) &&
    manifest.files.length === files.length &&
    files.every((file) => manifest.files.includes(file))
  );
}

function exportNames(name, leaves) {
  return leaves.map(([subpath]) => name + subpath.slice(1));
}

export function validateManifests(root, core, taxonomy, consumer) {
  validateIdentity(root, "living-colors");
  validateIdentity(core, "@lc/core");
  validateIdentity(taxonomy, "@lc/taxonomy");
  validateIdentity(consumer, "@lc/workspace-consumer-fixture");

  rejectRuntimeDependencies(core, "core");
  rejectRuntimeDependencies(taxonomy, "taxonomy");
  for (const scope of dependencyScopes) {
    required(
      Object.entries(root[scope] ?? {}).every(
        ([name, version]) =>
          // Only the root test harness may link these two private packages.
          (scope === "devDependencies" &&
            version === roseWorkspace &&
            (name === "@lc/species" || name === "@lc/three")) ||
          (!name.startsWith("@lc/") &&
            !/^(?:workspace:|file:|link:|npm:@lc\/)/.test(version)),
      ),
      "V1 application must not depend on the workspace preview",
    );
  }
  const consumerEdges = ["@lc/core", "@lc/taxonomy"];
  required(
    Object.keys(consumer.dependencies ?? {}).length === consumerEdges.length &&
      consumerEdges.every(
        (name) => consumer.dependencies[name] === "workspace:*",
      ) &&
      !Object.keys(consumer.optionalDependencies ?? {}).length &&
      !Object.keys(consumer.peerDependencies ?? {}).length,
    "unexpected consumer runtime edge or non-workspace resolution",
  );
  for (const manifest of [core, taxonomy, consumer]) {
    required(
      one(manifest.devDependencies, "@typescript/native", compiler),
      "preview must use only its pinned local compiler",
    );
  }
  required(
    matchesExports(core, coreExports) &&
      missingFields(core, implicitEntrypoints),
    "core must retain the exact preview exports and no implicit entrypoint",
  );
  required(
    matchesExports(taxonomy, taxonomyExports) &&
      missingFields(taxonomy, taxonomyClosedFields),
    "taxonomy must retain its exact metadata preview export and no implicit entrypoint or publish configuration",
  );
  return {
    edges: consumerEdges.map((name) => [
      "@lc/workspace-consumer-fixture",
      name,
    ]),
    exports: [
      ...exportNames("@lc/core", coreExports),
      ...exportNames("@lc/taxonomy", taxonomyExports),
    ],
  };
}

function validateRegistryManifest(registry) {
  validateIdentity(registry, "@lc/registry");
  required(
    registry.version === previewVersion,
    "unexpected registry preview version",
  );
  rejectRuntimeDependencies(registry, "registry");
  required(
    missingFields(registry, bundledDependencies),
    "registry must not declare bundled dependencies",
  );
  required(
    !Object.hasOwn(registry, "peerDependenciesMeta"),
    "registry must not declare peer metadata",
  );
  required(
    Object.keys(registry.devDependencies ?? {}).length === 2 &&
      registry.devDependencies["@typescript/native"] === compiler &&
      registry.devDependencies["@types/node"] === "26.5.0",
    "registry must use only its pinned local compiler and Node types",
  );
  required(
    matchesExports(registry, registryExports) &&
      missingFields(registry, closedPreviewFields),
    "registry must retain its exact preview exports and no implicit entrypoint or publish configuration",
  );
  required(
    matchesFiles(registry, registryFiles),
    "registry must retain its exact packed dist allowlist",
  );
}

function validateRoseManifest(manifest, name, spec) {
  validateIdentity(manifest, name);
  required(manifest.version === previewVersion, `unexpected version: ${name}`);
  required(
    matchesExports(manifest, spec.exports) &&
      missingFields(manifest, closedPreviewFields),
    `${name} must retain the exact Rose export and no implicit entrypoint`,
  );
  validateDependencyPins(manifest, name, spec);
  required(
    missingFields(manifest, rosePeerMetadataFields),
    `unexpected ${name} peer metadata or bundled dependencies`,
  );
  required(
    matchesFiles(manifest, spec.files),
    `${name} must retain its exact packed dist allowlist`,
  );
}

function validateCliManifest(cli) {
  validateIdentity(cli, "@lc/cli");
  required(
    cli.version === previewVersion &&
      cli.type === "module" &&
      one(cli.engines, "node", ">=24 <25"),
    "CLI must retain its exact ESM preview version and Node 24 engine range",
  );
  required(
    one(cli.bin, "lc", "./bin/lc.mjs"),
    "CLI must expose only the lc executable",
  );
  required(
    cli.exports &&
      typeof cli.exports === "object" &&
      !Array.isArray(cli.exports) &&
      Object.keys(cli.exports).length === 0,
    "CLI must have explicitly closed JavaScript exports",
  );
  required(
    matchesFiles(cli, cliFiles),
    "CLI must retain its exact packed source allowlist",
  );
  required(
    cli.dependencies &&
      Object.keys(cli.dependencies).length === 2 &&
      cli.dependencies["@lc/registry"] === roseWorkspace &&
      cli.dependencies["@lc/species"] === roseWorkspace,
    "CLI must declare only the exact workspace Registry and Species dependencies",
  );
  required(
    Object.keys(cli).every((key) => cliFields.includes(key)),
    "CLI must not declare other dependencies, scripts, or package metadata",
  );
}

function validateWebManifest(web) {
  validateIdentity(web, "@lc/web");
  required(web.version === "0.0.0", "unexpected @lc/web app version");
  validateDependencyPins(web, "@lc/web", webPins);
  required(
    missingFields(web, webClosedFields),
    "@lc/web must not declare package entrypoints, pack or publish configuration, or peer metadata",
  );
}

function validateCohortManifests(manifests) {
  const core = manifests.get("@lc/core");
  const result = validateManifests(
    manifests.get("living-colors"),
    core,
    manifests.get("@lc/taxonomy"),
    manifests.get("@lc/workspace-consumer-fixture"),
  );
  required(
    matchesFiles(core, coreFiles),
    "core must retain its exact packed dist allowlist",
  );
  validateRegistryManifest(manifests.get("@lc/registry"));
  result.exports.push(...exportNames("@lc/registry", registryExports));
  for (const [name, spec] of Object.entries(rosePackages)) {
    validateRoseManifest(manifests.get(name), name, spec);
    result.exports.push(...exportNames(name, spec.exports));
    // Report runtime workspace links, not the root's test-harness dev links.
    if (spec.dependencies) {
      for (const [dependency, version] of Object.entries(spec.dependencies)) {
        if (version === roseWorkspace) result.edges.push([name, dependency]);
      }
    }
  }
  validateCliManifest(manifests.get("@lc/cli"));
  result.edges.push(
    ["@lc/cli", "@lc/registry"],
    ["@lc/cli", "@lc/species"],
  );
  validateWebManifest(manifests.get("@lc/web"));
  result.edges.push(
    ["@lc/web", "@lc/react"],
    ["@lc/web", "@lc/species"],
    ["@lc/web", "@lc/taxonomy"],
  );
  return result;
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const inventory = JSON.parse(readFileSync(0, "utf8"));
  required(
    Array.isArray(inventory) && inventory.length === paths.size,
    "unexpected pnpm workspace membership",
  );
  for (const [name, directory] of paths) {
    const matches = inventory.filter((entry) => entry.name === name);
    required(
      matches.length === 1 &&
        matches[0].private === true &&
        realpathSync(matches[0].path) ===
          realpathSync(resolve(root, directory)),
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
  const manifests = new Map();
  for (const [name, directory] of paths) {
    manifests.set(
      name,
      JSON.parse(
        readFileSync(resolve(root, directory, "package.json"), "utf8"),
      ),
    );
  }
  console.log(JSON.stringify(validateCohortManifests(manifests)));
}
