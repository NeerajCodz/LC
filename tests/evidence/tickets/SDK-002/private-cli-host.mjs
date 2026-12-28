import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import {
  basename,
  delimiter,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";

const usage =
  "Usage: node private-cli-host.mjs (--package <absolute node_modules/@lc/cli> | --bin <absolute node_modules/.bin/lc[.cmd]>) --output-parent <absolute caller-private directory>";
const [mode, location, outputFlag, parent, ...extra] = process.argv.slice(2);
assert.ok(
  (mode === "--package" || mode === "--bin") &&
    location &&
    isAbsolute(location) &&
    outputFlag === "--output-parent" &&
    parent &&
    isAbsolute(parent) &&
    extra.length === 0,
  usage,
);
assert.equal(
  process.versions.node.split(".")[0],
  "24",
  "Use installed Node 24.",
);

const windows = process.platform === "win32";
const supplied = resolve(location);
const installedName = windows ? "lc.cmd" : "lc";
const modules = dirname(dirname(supplied));
const packagePath = join(modules, "@lc", "cli");
const shim = join(modules, ".bin", installedName);
assert.equal(basename(modules), "node_modules", usage);
assert.equal(supplied, mode === "--package" ? packagePath : shim, usage);

// Reject a workspace link to checkout sources, rather than exercising it as an install.
const physicalPackage = relative(
  realpathSync(modules),
  realpathSync(packagePath),
);
assert.ok(
  physicalPackage !== ".." &&
    !physicalPackage.startsWith(`..${sep}`) &&
    !isAbsolute(physicalPackage),
  "Expected a package installed inside the host's node_modules, not a workspace link.",
);
const manifest = JSON.parse(
  readFileSync(join(packagePath, "package.json"), "utf8"),
);
assert.equal(manifest.name, "@lc/cli");
assert.equal(manifest.version, "0.0.0-preview.1");
assert.equal(manifest.private, true);
assert.deepEqual(manifest.bin, { lc: "./bin/lc.mjs" });
const entrypoint = join(packagePath, manifest.bin.lc);

const output = mkdtempSync(join(realpathSync(parent), "lc-private-cli-"));
const host = dirname(modules);
const flags = ["--no-global-search-paths", "--no-strip-types"];
const nodeDir = dirname(process.execPath);
const env = {
  ...(windows
    ? {
        SystemRoot: process.env.SystemRoot,
        PATHEXT: ".EXE;.CMD",
        USERPROFILE: output,
        APPDATA: output,
        LOCALAPPDATA: output,
      }
    : {}),
  PATH:
    mode === "--bin" && !windows
      ? [nodeDir, "/usr/bin", "/bin"].join(delimiter)
      : nodeDir,
  HOME: output,
  TMP: output,
  TEMP: output,
  TMPDIR: output,
  XDG_CACHE_HOME: output,
  XDG_CONFIG_HOME: output,
  XDG_DATA_HOME: output,
  LC_WITNESS_MARKER: join(output, "doctor-executed"),
};

function run(file, args, cwd, options = {}) {
  const result = spawnSync(file, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout: 5_000,
    maxBuffer: 64 * 1024,
    ...options,
  });
  assert.ifError(result.error);
  return result;
}

function cli(...args) {
  if (mode === "--package") {
    return run(process.execPath, [...flags, entrypoint, ...args], output);
  }
  const shimEnv = { ...env, NODE_OPTIONS: flags.join(" ") };
  if (!windows) return run(shim, args, output, { env: shimEnv });

  // cmd is required to run pnpm's Windows shim. Use quoted environment
  // expansions so the caller's path is not interpolated into shell syntax.
  shimEnv.LC_WITNESS_SHIM = shim;
  const quoted = args.map((arg, index) => {
    const key = `LC_WITNESS_ARG_${index}`;
    shimEnv[key] = arg;
    return `"%${key}%"`;
  });
  const command = `"${['"%LC_WITNESS_SHIM%"', ...quoted].join(" ")}"`;
  return run(
    join(env.SystemRoot, "System32", "cmd.exe"),
    ["/d", "/v:off", "/s", "/c", command],
    output,
    { env: shimEnv, windowsVerbatimArguments: true },
  );
}

function success(result) {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.ok(result.stdout.endsWith("\n"));
  return result.stdout;
}

const help = {
  root: success(cli("--help")),
  doctor: success(cli("doctor", "--help")),
  catalog: success(cli("catalog", "--help")),
};
assert.match(help.root, /^Usage: lc <command> \[options\]\n/u);
assert.match(help.root, /^Commands:$/mu);
assert.match(help.root, /^\s+doctor\b/mu);
assert.match(help.root, /^\s+catalog\b/mu);
assert.match(
  help.doctor,
  /^Usage: lc doctor \[--json\] \[--blender <path>\] \[--gltfpack <path>\] \[--toktx <path>\]\n/u,
);
assert.match(help.doctor, /read-only host observations/u);
assert.match(help.doctor, /No tools are executed\./u);
assert.match(
  help.catalog,
  /^Usage: lc catalog search <query> \| list --catalog \[--family <label>\] \| info <selector>\n/u,
);
assert.match(
  help.catalog,
  /--metadata <local-file> --sha256 <expected-raw-sha256>/u,
);
assert.match(
  help.catalog,
  /Always offline JSON over only the selected authored metadata\./u,
);
assert.match(
  help.catalog,
  /Does not load installed\/cached artifacts or perform registry lookups\./u,
);

const metadata = "authored fixture.json";
const input = join(output, metadata);
const fixture = Buffer.from(
  JSON.stringify(
    [
      {
        slug: "rose",
        name: "Rose",
        scientificName: "Rosa × hybrida",
        family: "Rosaceae",
      },
      {
        slug: "primrose",
        name: "Primrose",
        scientificName: "Primula vulgaris",
        family: "Primulaceae",
      },
    ],
    null,
    2,
  ) + "\n",
);
const sha256 = createHash("sha256").update(fixture).digest("hex");
writeFileSync(input, fixture, { flag: "wx" });
const source = { kind: "caller-pinned-local-authored-metadata", sha256 };

const candidate = windows ? "blender.exe" : "blender";
const candidatePath = join(output, candidate);
// POSIX canary leaves a marker if run. On Windows the .exe-named text file
// witnesses metadata-only detection, not successful execution of a PE file.
const candidateBytes =
  '#!/bin/sh\nprintf "executed\\n" > "$LC_WITNESS_MARKER"\n';
writeFileSync(candidatePath, candidateBytes, { flag: "wx", mode: 0o700 });
const before = statSync(candidatePath);
const inputBefore = statSync(input);
const doctor = JSON.parse(
  success(cli("doctor", "--json", "--blender", candidatePath)),
);
assert.deepEqual(doctor.node, {
  state: "observed",
  version: process.versions.node,
});
assert.deepEqual(
  doctor.tools.map(({ id }) => id),
  ["blender", "gltfpack", "toktx"],
);
assert.deepEqual(doctor.tools[0], {
  id: "blender",
  role: "authoring-candidate",
  command: candidate,
  state: "detected-unverified",
  version: null,
  source: "explicit",
  reason: "candidate-not-run",
  detail: "File candidate found; identity and version were not checked.",
});
for (const tool of doctor.tools.slice(1)) {
  assert.equal(tool.version, null);
  assert.ok(
    ["missing", "detected-unverified", "inconclusive"].includes(tool.state),
  );
}
assert.equal(doctor.backend.state, "not-probed");
assert.equal(doctor.gpu.state, "not-probed");
assert.ok(
  !JSON.stringify(doctor).includes(JSON.stringify(candidatePath).slice(1, -1)),
);
assert.deepEqual(readdirSync(output).sort(), [metadata, candidate].sort());
assert.equal(readFileSync(candidatePath, "utf8"), candidateBytes);
assert.equal(statSync(candidatePath).mode, before.mode);
assert.equal(statSync(candidatePath).mtimeMs, before.mtimeMs);
assert.deepEqual(readFileSync(input), fixture);
assert.equal(statSync(input).mtimeMs, inputBefore.mtimeMs);

const pinned = (args, pin = sha256) =>
  cli(
    "catalog",
    ...args,
    "--metadata",
    metadata,
    "--sha256",
    pin,
    "--offline",
    "--json",
  );
const rose = {
  kind: "authored",
  slug: "rose",
  name: "Rose",
  authoredScientificLabel: "Rosa × hybrida",
  authoredFamilyLabel: "Rosaceae",
};
const primrose = {
  kind: "authored",
  slug: "primrose",
  name: "Primrose",
  authoredScientificLabel: "Primula vulgaris",
  authoredFamilyLabel: "Primulaceae",
};
const common = { schemaVersion: 1, mode: "catalog", source };
const list = JSON.parse(success(pinned(["list", "--catalog"])));
assert.deepEqual(list, {
  ...common,
  command: "list",
  total: 2,
  offset: 0,
  limit: 25,
  entries: [rose, primrose],
});
const search = JSON.parse(success(pinned(["search", "  ROSACEAE  "])));
assert.deepEqual(search, {
  ...common,
  command: "search",
  total: 1,
  offset: 0,
  limit: 25,
  entries: [rose],
});
const info = JSON.parse(success(pinned(["info", "--slug", "rose"])));
const absent = "not-present-in-authored-metadata";
assert.deepEqual(info, {
  ...common,
  command: "info",
  entry: rose,
  unresolved: {
    acceptedTaxon: absent,
    identityCertainty: absent,
    references: absent,
    license: absent,
    formats: absent,
    profiles: absent,
    qualityCapabilities: absent,
    artifactVersion: absent,
    artifactHashes: absent,
  },
});
assert.deepEqual(readFileSync(input), fixture);

function refusal(result, status, code) {
  assert.equal(result.status, status, result.stderr);
  assert.equal(result.stdout, "");
  assert.ok(result.stderr.endsWith("\n"));
  assert.ok(!result.stderr.includes(metadata));
  const diagnostic = JSON.parse(result.stderr);
  assert.equal(diagnostic.schemaVersion, 1);
  assert.equal(diagnostic.error.code, code);
  assert.ok(diagnostic.error.message);
  return diagnostic.error.code;
}

const unsupported = {};
for (const args of [
  ["list", "--installed"],
  ["list", "--cached"],
  ["info", "--package", "@lc/cli"],
  ["info", "--registry", "example.invalid"],
]) {
  unsupported[args[1]] = refusal(pinned(args), 2, "USAGE");
}
const mismatch = "METADATA_INTEGRITY_MISMATCH";
const wrongDigest = refusal(
  pinned(["list", "--catalog"], "0".repeat(64)),
  1,
  mismatch,
);
let rawTamper;
writeFileSync(input, Buffer.concat([fixture, Buffer.from("\n")]));
try {
  rawTamper = refusal(pinned(["info", "--slug", "rose"]), 1, mismatch);
} finally {
  writeFileSync(input, fixture);
}

// Resolve bare specifiers from the installed host without evaluating any module.
const probe = `
  import assert from "node:assert/strict";
  const results = {};
  for (const [specifier, code] of [
    ["@lc/cli", "ERR_PACKAGE_PATH_NOT_EXPORTED"],
    ["@lc/cli/bin/lc.mjs", "ERR_PACKAGE_PATH_NOT_EXPORTED"],
    ["@lc/cli/src/commands/catalog.mjs", "ERR_PACKAGE_PATH_NOT_EXPORTED"],
    ["next", "ERR_MODULE_NOT_FOUND"],
    ["react", "ERR_MODULE_NOT_FOUND"],
    ["react-dom", "ERR_MODULE_NOT_FOUND"],
  ]) {
    assert.throws(() => import.meta.resolve(specifier), { code });
    results[specifier] = code;
  }
  console.log(JSON.stringify(results));
`;
const esm = JSON.parse(
  success(
    run(
      process.execPath,
      [...flags, "--input-type=module", "--eval", probe],
      host,
    ),
  ),
);
assert.deepEqual(readdirSync(output).sort(), [metadata, candidate].sort());
console.log(
  JSON.stringify(
    {
      mode: mode.slice(2),
      node: process.versions.node,
      output,
      fixture: { filename: metadata, ...source },
      help,
      doctor,
      doctorEvidence: windows
        ? "metadata-only candidate and unchanged witness files"
        : "unrun canary and unchanged witness files",
      catalog: { list, search, info, unsupported, wrongDigest, rawTamper },
      esm,
    },
    null,
    2,
  ),
);
