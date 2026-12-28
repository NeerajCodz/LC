import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const usage = `Usage: node private-core-pack.mjs --out <new directory outside checkout>
       [--pnpm <pnpm executable or Node CLI>] [--compiler <TypeScript 7.0.2 executable or Node CLI>]

Requires Node 24, Git, tar, and the existing local toolchain. The parent of --out
must exist. On Windows pass --pnpm with a direct executable or a .cjs/.js Node CLI,
not a .cmd shim. Without --compiler only the package build uses the already
installed package-local compiler; the optional strict JS and TS checks are not run.`;
const { values: options } = parseArgs({
  options: {
    out: { type: "string" },
    pnpm: { type: "string" },
    compiler: { type: "string" },
    help: { type: "boolean" },
  },
});
if (options.help) {
  console.log(usage);
  process.exit(0);
}
assert.ok(options.out, usage);
assert.ok(process.platform !== "win32" || options.pnpm, usage);

const packagePath = "packages/core";
const packageName = "@lc/core";
const packageVersion = "0.0.0-preview.1";
const pnpmVersion = "10.28.2";
const compilerVersion = "7.0.2";
const paths = {
  "./preview": { types: "./dist/index.d.ts", import: "./dist/index.js" },
  "./preview/authored-scene": {
    types: "./dist/authored-scene/index.d.ts",
    import: "./dist/authored-scene/index.js",
  },
};
const fixturePath = "tests/evidence/tickets/CORE-002/fixtures";
const pins = {
  "fan-v1.json":
    "9f023e43d4b878ce5f28c71a150a318167f30dec249b466deda83d02e06d44c3",
  "fan-v1.bin":
    "b678c7b517c485eaa10cc5f298b6319de98acc20188a11df2fdf5dbc7425b8d9",
  "fan-v2.json":
    "6939afb238e0e7fd26626e0bad899b469e2b9ec8b736932b2b51f150890145a1",
  "fan-v2.bin":
    "95bc7291b7e63438ab1f2908603256f75f64346a2854e9a39d2448037e8b3b22",
};
const root = realpathSync(
  fileURLToPath(new URL("../../../../", import.meta.url)),
);
const requested = resolve(options.out);
const out = join(realpathSync(dirname(requested)), basename(requested));
const within = (parent, child) => {
  const part = relative(parent, child);
  return !isAbsolute(part) && part !== ".." && !part.startsWith(`..${sep}`);
};
assert.ok(!within(root, out), "--out must be outside the checkout");

const cliEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) =>
      !/^(?:NODE_(?:OPTIONS|PATH)$|npm_config_|pnpm_|corepack_(?!home$)|TAR_OPTIONS$)/i.test(
        key,
      ),
  ),
);
const nodeEnv = Object.fromEntries(
  Object.entries(cliEnv).filter(([key]) =>
    /^(?:SystemRoot|WINDIR)$/i.test(key),
  ),
);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const writeJson = (file, value) =>
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

function run(command, args, cwd, env = cliEnv, input) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    input,
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    timeout: 120_000,
  });
  if (result.error)
    throw new Error(`Could not run ${command}: ${result.error.message}`);
  assert.equal(
    result.status,
    0,
    `${command} ${args.join(" ")} failed${result.signal ? ` (${result.signal})` : ""}\n${result.stdout}${result.stderr}`,
  );
  return result.stdout;
}

function launcher(file) {
  const path = realpathSync(resolve(file));
  assert.ok(
    !/\.(?:cmd|bat)$/i.test(path),
    "Use a direct executable or Node CLI, not a batch shim",
  );
  const fd = openSync(path, "r");
  const head = Buffer.alloc(128);
  try {
    readSync(fd, head);
  } finally {
    closeSync(fd);
  }
  return /\.(?:c?js|mjs)$/i.test(path) ||
    /^#![^\n]*\bnode(?:\.exe)?(?:\s|$)/i.test(head.toString())
    ? [process.execPath, path]
    : [path];
}
const invoke = ([command, ...prefix], args, cwd, env) =>
  run(command, [...prefix, ...args], cwd, env);
const git = (...args) =>
  run(
    "git",
    ["-c", "core.autocrlf=false", "-c", "core.eol=lf", ...args],
    root,
    {
      ...cliEnv,
      GIT_NO_LAZY_FETCH: "1",
      GIT_TERMINAL_PROMPT: "0",
    },
  );
const commit = git("rev-parse", "HEAD").toString().trim();
const tree = git("rev-parse", `${commit}:${packagePath}`).toString().trim();
const compilerPath =
  options.compiler ??
  join(
    root,
    packagePath,
    "node_modules",
    "@typescript",
    "native",
    "bin",
    "tsc",
  );
const compiler = launcher(compilerPath);
const pnpm = options.pnpm ? launcher(options.pnpm) : ["pnpm"];

function verifyManifest(manifest) {
  assert.equal(manifest.name, packageName);
  assert.equal(manifest.version, packageVersion);
  assert.equal(manifest.private, true);
  assert.equal(manifest.type, "module");
  assert.deepEqual(manifest.exports, paths);
  for (const key of [
    "dependencies",
    "optionalDependencies",
    "peerDependencies",
  ])
    assert.deepEqual(
      manifest[key] ?? {},
      {},
      `unexpected ${key} in ${packageName}`,
    );
}

mkdirSync(out); // Fail if the caller did not supply a new directory.
const emptyConfig = join(out, "empty.npmrc");
writeFileSync(emptyConfig, "");
const pnpmEnv = {
  ...cliEnv,
  CI: "1",
  COREPACK_ENABLE_NETWORK: "0",
  COREPACK_ENABLE_AUTO_PIN: "0",
  npm_config_userconfig: emptyConfig,
  npm_config_globalconfig: emptyConfig,
  npm_config_offline: "true",
  npm_config_ignore_scripts: "true",
  npm_config_manage_package_manager_versions: "false",
  npm_config_update_notifier: "false",
};
const pnpmRun = (args, cwd) => invoke(pnpm, args, cwd, pnpmEnv);
assert.equal(
  pnpmRun(["--version"], out).toString().trim(),
  pnpmVersion,
  "wrong pnpm pin",
);
assert.equal(
  invoke(compiler, ["--version"], out, cliEnv).toString().trim(),
  `Version ${compilerVersion}`,
  "wrong compiler pin",
);

const consumer = join(out, "consumer");
mkdirSync(consumer);
mkdirSync(join(consumer, "fixtures"));
const fixtureSha256 = {};
for (const [file, expected] of Object.entries(pins)) {
  // Read exact committed bytes; checkout and archive text conversions are not part of the pin.
  const bytes = git("cat-file", "blob", `${commit}:${fixturePath}/${file}`);
  const actual = sha256(bytes);
  assert.equal(actual, expected, `pinned CORE-002 fixture drift: ${file}`);
  writeFileSync(join(consumer, "fixtures", file), bytes);
  fixtureSha256[file] = actual;
}
const stage = join(out, "source");
mkdirSync(stage);
let sourceManifestSha256;
try {
  // Build only committed inputs in a fresh tree; working-copy dist never enters the pack.
  const archive = git(
    "archive",
    "--format=tar",
    commit,
    "--",
    packagePath,
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    ".gitignore",
    "tsconfig.base.json",
  );
  run("tar", ["-xf", "-"], stage, cliEnv, archive);
  const pkg = join(stage, packagePath);
  const manifestFile = join(pkg, "package.json");
  const sourceManifest = json(manifestFile);
  verifyManifest(sourceManifest);
  assert.equal(
    json(join(stage, "package.json")).packageManager,
    `pnpm@${pnpmVersion}`,
  );
  assert.equal(sourceManifest.scripts.build, "tsc -p tsconfig.json");
  assert.equal(
    sourceManifest.devDependencies["@typescript/native"],
    `npm:typescript@${compilerVersion}`,
  );
  sourceManifestSha256 = sha256(readFileSync(manifestFile));
  assert.equal(
    sourceManifestSha256,
    sha256(git("cat-file", "blob", `${commit}:${packagePath}/package.json`)),
    "staged source manifest differs from the committed blob",
  );
  invoke(compiler, ["-p", "tsconfig.json"], pkg, cliEnv);
  pnpmRun(["pack", "--pack-destination", out], pkg);
} finally {
  rmSync(stage, { recursive: true });
}

const tarballs = readdirSync(out).filter((file) => file.endsWith(".tgz"));
assert.equal(tarballs.length, 1, "expected one real pnpm tarball");
const [tarball] = tarballs;
const packedBytes = readFileSync(join(out, tarball));
const members = run("tar", ["-tzf", tarball], out)
  .toString()
  .trimEnd()
  .split(/\r?\n/)
  .sort();
const unique = new Set(members);
assert.equal(unique.size, members.length, "duplicate package archive member");
const packedManifest = run(
  "tar",
  ["-xOzf", tarball, "package/package.json"],
  out,
);
const manifest = JSON.parse(packedManifest);
verifyManifest(manifest);
for (const conditions of Object.values(paths)) {
  for (const target of Object.values(conditions))
    assert.ok(
      unique.has(`package/${target.slice(2)}`),
      `archive omits ${target}`,
    );
}
const licenseFiles = members.filter((member) =>
  /^package\/(?:licen[cs]e|copying)(?:[._-][^/]*)?$/i.test(member),
);

writeJson(join(consumer, "package.json"), {
  name: "private-core-pack-witness",
  private: true,
  type: "module",
  dependencies: { [packageName]: `file:../${tarball}` },
});
pnpmRun(
  [
    "install",
    "--offline",
    "--ignore-scripts",
    "--ignore-workspace",
    "--no-frozen-lockfile",
    "--store-dir",
    ".store",
    "--package-import-method",
    "copy",
  ],
  consumer,
);
const integrity = `sha512-${createHash("sha512").update(packedBytes).digest("base64")}`;
assert.ok(
  readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8").includes(integrity),
  "consumer lock is not bound to the packed bytes",
);
const installed = realpathSync(join(consumer, "node_modules", "@lc", "core"));
assert.ok(
  within(join(consumer, "node_modules"), installed),
  "resolved package escaped the clean consumer install",
);
assert.deepEqual(json(join(installed, "package.json")), manifest);

// The exercised host is also the JS source checked against the installed d.ts files.
const host = readFileSync(new URL("./private-core-host.mjs", import.meta.url));
writeFileSync(join(consumer, "host.mjs"), host);
writeFileSync(
  join(consumer, "runtime.mjs"),
  `
import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { probe } from "./host.mjs";

const read = (name) => readFileSync(new URL("./fixtures/" + name, import.meta.url));
const target = (name) => realpathSync(fileURLToPath(new URL("./node_modules/@lc/core/" + name, import.meta.url)));
const resolutions = {
  "@lc/core/preview": "dist/index.js",
  "@lc/core/preview/authored-scene": "dist/authored-scene/index.js",
};
for (const [specifier, file] of Object.entries(resolutions)) {
  assert.equal(realpathSync(fileURLToPath(import.meta.resolve(specifier))), target(file));
}
const unexported = ["@lc/core", "@lc/core/dist/authored-scene/index.js"];
for (const specifier of unexported)
  await assert.rejects(import(specifier), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
const { descriptor, bytes, ...result } = await probe(read("fan-v1.json").toString("utf8"), read("fan-v1.bin"));
assert.deepEqual(descriptor, JSON.parse(read("fan-v2.json").toString("utf8")));
assert.deepEqual(Buffer.from(bytes), read("fan-v2.bin"));
assert.deepEqual(result.graphOrder, ["fan", "stem"]);
assert.equal(result.placement, '["left","fan"]');
const unsignedZeros = (values) => values.map((value) => value === 0 ? 0 : value);
assert.deepEqual(unsignedZeros(result.position), [-0.0625, 0.0625, 0]);
assert.deepEqual(unsignedZeros(result.normal), [0, 0, 1]);
assert.deepEqual(result.triangle, [0, 2, 1]);
assert.equal(result.vertexCount, 9);
assert.equal(result.indexCount, 15);
console.log(JSON.stringify({ ...result, resolutions, denied: { specifiers: unexported,
  code: "ERR_PACKAGE_PATH_NOT_EXPORTED" }, migratedBytesMatchPin: true }));
`,
);
const runtime = JSON.parse(
  run(
    process.execPath,
    ["--no-global-search-paths", "--no-strip-types", "runtime.mjs"],
    consumer,
    nodeEnv,
  ),
);

let typecheck = {
  status: "not-run",
  reason: "No explicit --compiler supplied",
};
if (options.compiler) {
  writeFileSync(
    join(consumer, "contract.mts"),
    `
import { parseInstanceId, parseOrganId, placementKey, type Vector3 } from "@lc/core/preview";
import { type AuthoredSceneV2 } from "@lc/core/preview/authored-scene";
import { probe } from "./host.mjs";
export async function consume(descriptor: string, input: Uint8Array) {
  const graphId = parseOrganId("fan");
  const instanceId = parseInstanceId("left");
  // @ts-expect-error IDs from the two namespaces are not interchangeable.
  placementKey(graphId, instanceId);
  const result = await probe(descriptor, input);
  const migrated: AuthoredSceneV2 = result.descriptor;
  const position: Vector3 = result.position;
  return { key: placementKey(instanceId, graphId), migrated, position };
}
// @ts-expect-error NodeNext must not resolve a blocked on-disk deep import.
export type PrivateReader = typeof import("@lc/core/dist/authored-scene/index.js");
`,
  );
  writeJson(join(consumer, "tsconfig.json"), {
    compilerOptions: {
      target: "ES2022",
      lib: ["ES2022"],
      types: [],
      module: "NodeNext",
      moduleResolution: "NodeNext",
      allowJs: true,
      checkJs: true,
      noEmit: true,
      strict: true,
      exactOptionalPropertyTypes: true,
      noUncheckedIndexedAccess: true,
    },
    files: ["host.mjs", "contract.mts"],
  });
  invoke(compiler, ["-p", "tsconfig.json"], consumer, cliEnv);
  typecheck = {
    status: "passed",
    compiler: compilerVersion,
    files: ["host.mjs", "contract.mts"],
  };
}

const receipt = {
  scope:
    "Local, private preview only. No auth, browser, Blender, registry publication, distribution rights, or SDK stability claim.",
  tools: {
    node: process.version,
    pnpm: pnpmVersion,
    buildTypeScript: compilerVersion,
  },
  source: {
    commit,
    packageTree: tree,
    path: packagePath,
    manifestSha256: sourceManifestSha256,
  },
  artifact: {
    file: tarball,
    bytes: packedBytes.length,
    sha256: sha256(packedBytes),
    manifestSha256: sha256(packedManifest),
    name: manifest.name,
    version: manifest.version,
    private: manifest.private,
    exports: manifest.exports,
    members,
    license: {
      status: manifest.license || licenseFiles.length ? "present" : "missing",
      manifest: manifest.license ?? null,
      files: licenseFiles,
    },
  },
  install: {
    source: `file:../${tarball}`,
    offline: true,
    scripts: false,
    integrity,
  },
  fixture: {
    kind: "synthetic CORE-002 fan study",
    source: "raw committed Git blobs",
    path: fixturePath,
    sha256: fixtureSha256,
  },
  runtime,
  typecheck,
};
writeJson(join(out, "receipt.json"), receipt);
console.log(JSON.stringify(receipt, null, 2));
