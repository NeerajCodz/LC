import { existsSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const paths = new Map([
  ["living-colors", "."],
  ["@lc/core", "packages/core"],
  ["@lc/taxonomy", "packages/taxonomy"],
  ["@lc/workspace-consumer-fixture", "examples/workspace-consumer"],
]);
const compiler = "npm:typescript@7.0.2";

function required(ok, message) {
  if (!ok) throw new Error(message);
}

function one(record, name, value) {
  return record && Object.keys(record).length === 1 && record[name] === value;
}

export function validateManifests(root, core, taxonomy, consumer) {
  for (const [manifest, [name]] of [root, core, taxonomy, consumer].map(
    (x, i) => [x, [...paths][i]],
  )) {
    required(
      manifest.name === name && manifest.private === true,
      `invalid private workspace identity: ${name}`,
    );
  }
  const scopes = ["dependencies", "optionalDependencies", "peerDependencies"];
  for (const scope of scopes) {
    required(
      Object.keys(core[scope] ?? {}).length === 0,
      `unexpected core runtime or peer dependency (${scope})`,
    );
    required(
      Object.keys(taxonomy[scope] ?? {}).length === 0,
      `unexpected taxonomy runtime or peer dependency (${scope})`,
    );
  }
  for (const scope of [...scopes, "devDependencies"]) {
    required(
      !Object.keys(root[scope] ?? {}).some((name) => name.startsWith("@lc/")),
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
  const allowedExports = new Map([
    ["./preview", "./dist/index"],
    ["./preview/authored-scene", "./dist/authored-scene/index"],
  ]);
  required(
    core.type === "module" &&
      Object.keys(core.exports ?? {}).length === allowedExports.size &&
      [...allowedExports].every(([subpath, target]) => {
        const entry = core.exports?.[subpath];
        // Type resolution must precede the runtime import condition.
        return (
          Object.keys(entry ?? {}).join(",") === "types,import" &&
          entry.types === target + ".d.ts" &&
          entry.import === target + ".js"
        );
      }) &&
      !["main", "module", "types", "imports"].some((key) =>
        Object.hasOwn(core, key),
      ),
    "core must retain the exact preview exports and no implicit entrypoint",
  );
  const taxonomyEntry = taxonomy.exports?.["./preview/catalog"];
  required(
    taxonomy.type === "module" &&
      Object.keys(taxonomy.exports ?? {}).length === 1 &&
      Object.keys(taxonomyEntry ?? {}).join(",") === "types,import" &&
      taxonomyEntry.types === "./dist/catalog.d.ts" &&
      taxonomyEntry.import === "./dist/catalog.js" &&
      !["main", "module", "types", "imports", "publishConfig"].some((key) =>
        Object.hasOwn(taxonomy, key),
      ),
    "taxonomy must retain its exact metadata preview export and no implicit entrypoint or publish configuration",
  );
  return {
    edges: consumerEdges.map((name) => [
      "@lc/workspace-consumer-fixture",
      name,
    ]),
    exports: [
      ...[...allowedExports.keys()].map(
        (subpath) => "@lc/core" + subpath.slice(1),
      ),
      "@lc/taxonomy/preview/catalog",
    ],
  };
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
  const manifests = [...paths.values()].map((directory) =>
    JSON.parse(readFileSync(resolve(root, directory, "package.json"), "utf8")),
  );
  console.log(JSON.stringify(validateManifests(...manifests)));
}
