import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  readlink,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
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
import { fileURLToPath } from "node:url";

const windows = process.platform === "win32";
const flags = [
  "--no-global-search-paths",
  process.allowedNodeEnvironmentFlags.has("--no-strip-types")
    ? "--no-strip-types"
    : "--no-experimental-strip-types",
  "--disable-warning=ExperimentalWarning",
];
const leaves = [
  "@lc/registry/preview/local-objects",
  "@lc/registry/preview/local-releases",
];
const wanted = {
  specimenId: "fixture-download-specimen",
  version: "0.0.0-fixture.1",
  profile: "fixture-exact",
  profileRevision: "7",
  format: "glb",
  variant: "closed",
};
const alternate = { ...wanted, profile: "fixture-other" };
const capabilities = {
  master: false,
  glb: true,
  usd: false,
  react: false,
  bloom: false,
  wind: false,
  contact: false,
  wilting: false,
};
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

function publication(key, label) {
  const bytes = Buffer.concat([
    Buffer.from([0, 0xff, 0x80]),
    Buffer.from(`Inert synthetic ${label} download payload.\n`),
  ]);
  const address = { sha256: digest(bytes), byteLength: bytes.byteLength };
  const binding = {
    ...key,
    masterRevision: digest(`Synthetic ${label} master revision`),
    sourceCommit: digest("Synthetic publication source").slice(0, 40),
  };
  const inert = {
    status: "not-applicable",
    reason: "Inert synthetic fixture.",
  };
  return {
    bytes,
    address,
    record: {
      ...binding,
      artifact: { path: `fixtures/${label}.glb`, ...address },
      rights: {
        license: "LicenseRef-LC-Registry-Fixture",
        attribution: "Synthetic fixture; not LC material.",
      },
      receipt: {
        ...binding,
        ...address,
        checks: {
          anatomy: inert,
          geometry: inert,
          optics: inert,
          animation: inert,
          importer: inert,
          performance: inert,
          license: inert,
        },
      },
      capabilities,
    },
  };
}

function releaseInput(...fixtures) {
  return [
    {
      schema: "lc.registry-records/1",
      targets: [],
      authored: [
        {
          specimenId: wanted.specimenId,
          slug: "fixture-download",
          sourceCommit: digest("Synthetic authored source").slice(0, 40),
          status: "authored",
          variants: ["open", "closed"],
          capabilities,
        },
      ],
      published: fixtures.map(({ record }) => record),
    },
    new Map(fixtures.map(({ address, bytes }) => [address.sha256, bytes])),
  ];
}

function run(file, args, cwd, env, options) {
  return new Promise((finish, reject) => {
    execFile(
      file,
      args,
      {
        cwd,
        env,
        timeout: 10_000,
        maxBuffer: 64 * 1024,
        windowsHide: true,
        ...options,
      },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== "number") return reject(error);
        finish({ exit: error?.code ?? 0, stdout, stderr });
      },
    );
  });
}

function runNode(args, cwd, env) {
  return run(process.execPath, [...flags, ...args], cwd, env);
}

function runShim(shim, args, cwd, env) {
  const shimEnv = { ...env, NODE_OPTIONS: flags.join(" ") };
  if (!windows) return run(shim, args, cwd, shimEnv);

  // cmd is needed for the Windows shim. Keep caller paths out of the shell command.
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
    cwd,
    shimEnv,
    { windowsVerbatimArguments: true },
  );
}

function success(result) {
  assert.equal(result.exit, 0, result.stderr);
  assert.equal(result.stderr, "");
  return result.stdout;
}

function refusal(result, exit, code) {
  assert.equal(result.exit, exit, `${result.stdout}\n${result.stderr}`);
  assert.equal(result.stdout, "");
  const { schemaVersion, error } = JSON.parse(result.stderr);
  assert.equal(schemaVersion, 1);
  assert.equal(error.code, code);
  assert.equal(typeof error.message, "string");
  assert.ok(error.message.length > 0);
  return error;
}

async function snapshot(path) {
  const stats = await lstat(path, { bigint: true });
  const metadata = { mode: stats.mode, mtime: stats.mtimeNs, inode: stats.ino };
  if (stats.isDirectory()) {
    const names = (await readdir(path)).sort();
    const entries = await Promise.all(
      names.map(async (name) => [name, await snapshot(join(path, name))]),
    );
    return { ...metadata, entries };
  }
  if (stats.isSymbolicLink())
    return { ...metadata, link: await readlink(path) };
  assert.ok(stats.isFile(), `Unexpected fixture entry: ${path}`);
  return { ...metadata, hash: digest(await readFile(path)) };
}

function inside(parent, path) {
  const child = relative(parent, path);
  return (
    child !== "" &&
    child !== ".." &&
    !child.startsWith(`..${sep}`) &&
    !isAbsolute(child)
  );
}

export async function runDownloadWitness({
  entry,
  shim,
  outputParent,
  installedModules,
}) {
  assert.equal(
    process.versions.node.split(".")[0],
    "24",
    "Use installed Node 24.",
  );
  const cliPackage = await realpath(dirname(dirname(entry)));
  entry = await realpath(entry);
  const parent = await realpath(outputParent);
  assert.ok(
    (await lstat(parent)).isDirectory(),
    "The output parent must already be a directory.",
  );
  if (installedModules) {
    assert.ok(
      inside(installedModules, cliPackage) &&
        entry === join(cliPackage, "bin", "lc.mjs"),
      "CLI must be installed, not linked to checkout sources.",
    );
    if (shim) {
      assert.ok(
        inside(installedModules, await realpath(shim)),
        "Expected a detached installed CLI shim.",
      );
    }
    assert.ok(
      parent !== installedModules && !inside(installedModules, parent),
      "The output parent must be outside node_modules.",
    );
  }

  const scratch = await mkdtemp(join(parent, "lc download witness "));
  try {
    const cwd = join(scratch, "project");
    const home = join(scratch, "home");
    const outputs = join(scratch, "outputs");
    const nodeDir = dirname(process.execPath);
    const env = {
      PATH:
        shim && !windows
          ? [nodeDir, "/usr/bin", "/bin"].join(delimiter)
          : nodeDir,
      HOME: home,
      USERPROFILE: home,
      APPDATA: home,
      LOCALAPPDATA: home,
      TMP: home,
      TEMP: home,
      TMPDIR: home,
      XDG_CACHE_HOME: home,
      XDG_CONFIG_HOME: home,
      XDG_DATA_HOME: home,
      XDG_STATE_HOME: home,
      ...(windows
        ? { SystemRoot: process.env.SystemRoot, PATHEXT: ".EXE;.CMD" }
        : {}),
    };
    // Resolve import-only package leaves from the CLI's scope, not the witness's.
    const files = JSON.parse(
      success(
        await runNode(
          [
            "--input-type=module",
            "--eval",
            `console.log(JSON.stringify(${JSON.stringify(leaves)}.map(s => import.meta.resolve(s))))`,
          ],
          cliPackage,
          env,
        ),
      ),
    );
    const physicalLeaves = await Promise.all(
      files.map((url) => realpath(fileURLToPath(url))),
    );
    const registryPackage = dirname(dirname(physicalLeaves[0]));
    assert.equal(dirname(dirname(physicalLeaves[1])), registryPackage);
    if (installedModules) {
      assert.ok(
        physicalLeaves.every((path) => inside(installedModules, path)),
        "Registry must be installed, not linked to checkout sources.",
      );
      const manifests = await Promise.all(
        [cliPackage, registryPackage].map(async (path) =>
          JSON.parse(await readFile(join(path, "package.json"), "utf8")),
        ),
      );
      assert.equal(manifests[0].name, "@lc/cli");
      assert.deepEqual(manifests[0].bin, { lc: "./bin/lc.mjs" });
      assert.equal(manifests[1].name, "@lc/registry");
      assert.ok(manifests.every((manifest) => manifest.private === true));
    }

    const [
      { createLocalObjectStore },
      {
        createLocalReleaseTransaction,
        openLocalReleasePointer,
        readSelectedLocalArtifact,
      },
    ] = await Promise.all(files.map((url) => import(url)));

    const pointerRoot = join(scratch, "pointer");
    const objectsRoot = join(scratch, "object cache");
    const stagingObjectsRoot = join(scratch, "staging objects");
    const manifestsRoot = join(scratch, "manifest cache");
    const absentRoot = join(scratch, "missing object root");
    await Promise.all([
      mkdir(join(cwd, "src"), { recursive: true }),
      mkdir(join(home, "lc"), { recursive: true }),
      mkdir(pointerRoot, { mode: 0o700 }),
      mkdir(outputs, { mode: 0o700 }),
    ]);
    await Promise.all([
      writeFile(join(cwd, "package.json"), '{"name":"fixture-project"}\n'),
      writeFile(
        join(cwd, "project.sentinel"),
        "Project must stay unchanged.\n",
      ),
      writeFile(join(cwd, "src", "fixture.txt"), "Inert project source.\n"),
      writeFile(
        join(home, "lc", "cache.sentinel"),
        "Default cache is not an input.\n",
      ),
    ]);
    const maxObjectBytes = 64 * 1024;
    const [objects, stagingObjects, manifests] = await Promise.all(
      [objectsRoot, stagingObjectsRoot, manifestsRoot].map((root) =>
        createLocalObjectStore({ root, maxObjectBytes }),
      ),
    );
    const exact = publication(wanted, "exact");
    const other = publication(alternate, "other");
    const { address } = exact;
    const output = join(outputs, "exact.glb");
    const args = ({
      key = wanted,
      out = output,
      objects = objectsRoot,
    } = {}) => [
      key.specimenId,
      "--offline",
      "--format",
      key.format,
      "--quality",
      key.profile,
      "--profile-revision",
      key.profileRevision,
      "--version",
      key.version,
      "--variant",
      key.variant,
      "--pointer-root",
      pointerRoot,
      "--objects-root",
      objects,
      "--manifests-root",
      manifestsRoot,
      "--out",
      out,
    ];
    const cli = (options) =>
      shim
        ? runShim(shim, ["download", ...options], cwd, env)
        : runNode([entry, "download", ...options], cwd, env);
    const successBody = (out) => ({
      schemaVersion: 1,
      status: "resolved",
      mode: "offline",
      artifact: { ...wanted, ...address },
      output: out,
    });
    const releaseRoots = [pointerRoot, objectsRoot, manifestsRoot];
    const protectedPaths = [
      cwd,
      home,
      ...releaseRoots,
      stagingObjectsRoot,
      cliPackage,
      registryPackage,
      ...(shim ? [shim] : []),
    ];
    const observe = () => Promise.all(protectedPaths.map(snapshot));
    const assertPayload = async (path) => {
      const bytes = await readFile(path);
      assert.equal(bytes.byteLength, address.byteLength);
      assert.equal(digest(bytes), address.sha256);
    };
    const outputNames = async (...expected) => {
      assert.deepEqual((await readdir(outputs)).sort(), expected.sort());
    };

    const pointer = openLocalReleasePointer({ root: pointerRoot });
    try {
      const beforeSelection = await observe();
      refusal(await cli(args()), 1, "OFFLINE_MISS");
      await outputNames();
      assert.deepEqual(await observe(), beforeSelection);

      const release = createLocalReleaseTransaction({
        objects: stagingObjects,
        manifests,
        pointer,
      });
      const first = await release.stage(...releaseInput(other), null);
      // Real compatibility consent can resolve the alternate, but the CLI cannot infer it.
      const consented = await readSelectedLocalArtifact({
        release,
        objects: stagingObjects,
        request: wanted,
        compatibility: {
          fallback: {
            request: alternate,
            requestedCapabilities: { ...capabilities, wind: true },
            allowCapabilityChanges: ["wind"],
          },
        },
      });
      assert.equal(consented.status, "resolved");
      assert.equal(consented.mode, "fallback");
      assert.deepEqual(consented.selected, alternate);
      assert.deepEqual(consented.capabilityChanges, [
        { capability: "wind", from: true, to: false },
      ]);
      assert.deepEqual(Buffer.from(consented.bytes), other.bytes);

      const beforeRefusingFallback = await observe();
      assert.deepEqual(
        refusal(
          await cli(args({ objects: stagingObjectsRoot })),
          1,
          "UNAVAILABLE",
        ).details,
        { alternatives: [alternate] },
      );
      await outputNames();
      assert.deepEqual(await observe(), beforeRefusingFallback);

      await release.stage(...releaseInput(exact, other), first);
    } finally {
      pointer.close();
    }

    // Populate only the exact digest in a separate reader cache using the store API.
    // The selected manifest still references both digests, and the alternate is absent.
    await objects.put(address, exact.bytes);
    assert.equal(await objects.read(other.address), null);
    const before = await observe();

    for (const option of ["--help", "-h"]) {
      assert.match(success(await cli([option])), /Usage: lc download\b/u);
    }
    const exactArgs = args();
    for (const invalid of [
      exactArgs.filter((arg) => arg !== "--offline"),
      [...exactArgs, "--online"],
      [...exactArgs, "--fallback"],
      [...exactArgs, "--quality", wanted.profile],
      [...exactArgs, "--help"],
      exactArgs.filter((arg) => arg !== "--version" && arg !== wanted.version),
      args({ key: { ...wanted, format: "obj" } }),
      args({ out: "relative.glb" }),
    ]) {
      refusal(await cli(invalid), 2, "USAGE");
    }
    for (const [mismatch, alternatives] of [
      [{ specimenId: "fixture-other-specimen" }, []],
      [{ version: "0.0.0-fixture.2" }, []],
      [{ profile: "fixture-absent" }, [wanted, alternate]],
      [{ profileRevision: "8" }, [wanted, alternate]],
      [{ format: "usd" }, [wanted, alternate]],
      [{ variant: "open" }, [wanted, alternate]],
    ]) {
      const unavailable = await cli(args({ key: { ...wanted, ...mismatch } }));
      assert.deepEqual(refusal(unavailable, 1, "UNAVAILABLE").details, {
        alternatives,
      });
    }
    refusal(await cli(args({ key: alternate })), 1, "OFFLINE_READ");
    refusal(await cli(args({ objects: absentRoot })), 1, "OFFLINE_READ");
    await assert.rejects(lstat(absentRoot), { code: "ENOENT" });
    for (const out of [
      join(outputs, "absent", "fixture.glb"),
      `${outputs}${sep}.${sep}dot.glb`,
      `${outputs}${sep}..${sep}traversal.glb`,
      `${outputs}${sep}${sep}empty-component.glb`,
      `${outputs}/`,
      ...releaseRoots.map((root) => join(root, "protected.glb")),
      ...(windows
        ? [join(outputs, "NUL.glb"), join(outputs, "file.glb:stream")]
        : []),
    ]) {
      refusal(await cli(args({ out })), 1, "UNSAFE_OUTPUT");
    }
    await outputNames();

    assert.deepEqual(
      JSON.parse(success(await cli(exactArgs))),
      successBody(output),
    );
    await assertPayload(output);
    await outputNames("exact.glb");
    const sentinel = join(outputs, "existing.glb");
    const directory = join(outputs, "existing-dir.glb");
    await Promise.all([
      writeFile(sentinel, "Do not replace this file.\n"),
      mkdir(directory),
    ]);
    for (const out of [sentinel, directory]) {
      const existing = await snapshot(out);
      refusal(await cli(args({ out })), 1, "OUTPUT_EXISTS");
      assert.deepEqual(await snapshot(out), existing);
    }

    const raced = join(outputs, "race.glb");
    const race = await Promise.all([
      cli(args({ out: raced })),
      cli(args({ out: raced })),
    ]);
    race.sort((a, b) => a.exit - b.exit);
    assert.deepEqual(JSON.parse(success(race[0])), successBody(raced));
    refusal(race[1], 1, "OUTPUT_EXISTS");
    await assertPayload(raced);
    const publishedNames = [
      "exact.glb",
      "existing.glb",
      "existing-dir.glb",
      "race.glb",
    ];
    await outputNames(...publishedNames);

    const alias = join(outputs, "linked.glb");
    // A junction exercises Windows reparse-point refusal without requiring Windows Developer Mode.
    let symlinkParent = "refused";
    try {
      await symlink(cwd, alias, windows ? "junction" : "dir");
    } catch (error) {
      if (!["EPERM", "EACCES", "ENOSYS", "ENOTSUP"].includes(error.code))
        throw error;
      symlinkParent = `unsupported:${error.code}`;
    }
    if (symlinkParent === "refused") {
      const existing = await snapshot(alias);
      refusal(await cli(args({ out: alias })), 1, "OUTPUT_EXISTS");
      refusal(
        await cli(args({ out: join(alias, "through-link.glb") })),
        1,
        "UNSAFE_OUTPUT",
      );
      assert.deepEqual(await snapshot(alias), existing);
      publishedNames.push("linked.glb");
    }
    assert.deepEqual(await observe(), before);

    // Deliberately corrupt just the selected fixture object, preserving the length.
    const object = join(objectsRoot, "objects-v1", address.sha256);
    await assertPayload(object);
    await writeFile(object, Buffer.alloc(address.byteLength));
    const corrupted = await observe();
    refusal(
      await cli(args({ out: join(outputs, "corrupt.glb") })),
      1,
      "OFFLINE_READ",
    );
    assert.deepEqual(await observe(), corrupted);
    await outputNames(...publishedNames);
    return {
      schemaVersion: 1,
      artifact: { ...wanted, ...address },
      noClobber: {
        concurrentWrites: 1,
        existingOutput: "unchanged",
        existingLink: symlinkParent === "refused" ? "unchanged" : symlinkParent,
      },
      symlinkParent,
      selectedOnly: "verified with unrelated payload absent",
      refusals: {
        unselected: "OFFLINE_MISS",
        unavailable: "UNAVAILABLE",
        absentRoot: "OFFLINE_READ",
        selectedMissing: "OFFLINE_READ",
        corrupt: "OFFLINE_READ",
        unsafe: "UNSAFE_OUTPUT",
        invalidOptions: "USAGE",
      },
      cacheAndProject: "unchanged",
      packages: "unchanged",
    };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (
  import.meta.main ??
  (process.argv[1] && import.meta.filename === resolve(process.argv[1]))
) {
  const [mode, location, outputFlag, outputParent, ...extra] =
    process.argv.slice(2);
  const usage =
    "Usage: node private-cli-download-host.mjs (--entry <absolute node_modules/@lc/cli/bin/lc.mjs> | --bin <absolute node_modules/.bin/lc[.cmd]>) --output-parent <absolute caller-private directory>";
  assert.ok(
    (mode === "--entry" || mode === "--bin") &&
      location &&
      isAbsolute(location) &&
      outputFlag === "--output-parent" &&
      outputParent &&
      isAbsolute(outputParent) &&
      extra.length === 0,
    usage,
  );
  const supplied = resolve(location);
  const modules =
    mode === "--entry"
      ? dirname(dirname(dirname(dirname(supplied))))
      : dirname(dirname(supplied));
  const entry = join(modules, "@lc", "cli", "bin", "lc.mjs");
  const shim =
    mode === "--bin"
      ? join(modules, ".bin", windows ? "lc.cmd" : "lc")
      : undefined;
  assert.equal(basename(modules), "node_modules", usage);
  assert.equal(supplied, shim ?? entry, usage);
  const evidence = await runDownloadWitness({
    entry,
    shim,
    outputParent,
    installedModules: await realpath(modules),
  });
  console.log(
    JSON.stringify(
      { mode: mode.slice(2), node: process.versions.node, ...evidence },
      null,
      2,
    ),
  );
}
