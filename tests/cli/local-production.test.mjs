import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import {
  basename,
  delimiter,
  dirname,
  isAbsolute,
  join,
  relative,
  sep,
} from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const cliEntry = fileURLToPath(
  new URL("../../packages/cli/bin/lc.mjs", import.meta.url),
);
const workspaceSpecies = fileURLToPath(
  new URL("../../packages/species/", import.meta.url),
);
const seed = 1234;
const quality = "authored-static";
const schema = "lc-rose-evaluated-candidate/1";
const poses = [["bud", 0], ["opening", 0.5], ["open", 1]];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const run = promisify(execFile);
const flags = ["--no-global-search-paths", "--no-strip-types"];
const windows = process.platform === "win32";

function inside(root, child) {
  const fromRoot = relative(root, child);
  return (
    fromRoot !== "" &&
    fromRoot !== ".." &&
    !fromRoot.startsWith(`..${sep}`) &&
    !isAbsolute(fromRoot)
  );
}

async function fixture(t, { gitRoot = false } = {}) {
  // Supply both variables to exercise the platform shim from the actual local
  // archive install, using that consumer's installed evaluator as the oracle.
  const shim = process.env.LC_ROSE_TEST_SHIM;
  const detachedParent = process.env.LC_ROSE_TEST_OUTPUT_PARENT;
  assert.equal(
    Boolean(shim),
    Boolean(detachedParent),
    "Set both detached fixture paths or neither",
  );
  const parent = await realpath(detachedParent ?? tmpdir());
  let species = workspaceSpecies;
  if (shim) {
    assert.ok(isAbsolute(shim) && isAbsolute(detachedParent));
    const modules = dirname(dirname(shim));
    assert.equal(basename(modules), "node_modules");
    assert.equal(shim, join(modules, ".bin", windows ? "lc.cmd" : "lc"));
    const physicalModules = await realpath(modules);
    const entry = await realpath(join(modules, "@lc", "cli", "bin", "lc.mjs"));
    species = await realpath(join(modules, "@lc", "species"));
    for (const installed of [entry, species, await realpath(shim)]) {
      assert.ok(
        inside(physicalModules, installed),
        "Expected a detached install, not a workspace link",
      );
    }
    const host = dirname(physicalModules);
    assert.ok(
      parent !== host && !inside(host, parent),
      "Output parent must be outside the installed host",
    );
  }

  const root = await mkdtemp(join(parent, "lc rose production "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, "project");
  const cwd = join(project, "src", "nested");
  const outputs = join(root, "outputs");
  const home = join(root, "home");
  await mkdir(cwd, { recursive: true });
  await mkdir(outputs);
  await mkdir(home);
  const marker = '{"name":"rose-command-caller","private":true}\n';
  const manifest = join(gitRoot ? dirname(cwd) : project, "package.json");
  const git = join(project, ".git");
  const head = "ref: refs/heads/main\n";
  if (gitRoot) {
    await mkdir(git);
    await writeFile(join(git, "HEAD"), head, { flag: "wx" });
  }
  await writeFile(manifest, marker, { flag: "wx" });
  const nodeDir = dirname(process.execPath);
  const env = {
    ...(windows
      ? {
          SystemRoot: process.env.SystemRoot,
          PATHEXT: ".EXE;.CMD",
          USERPROFILE: home,
          APPDATA: home,
          LOCALAPPDATA: home,
        }
      : {}),
    PATH: shim && !windows ? [nodeDir, "/usr/bin", "/bin"].join(delimiter) : nodeDir,
    HOME: home,
    TMP: home,
    TEMP: home,
    TMPDIR: home,
    XDG_CACHE_HOME: home,
    XDG_CONFIG_HOME: home,
    XDG_DATA_HOME: home,
  };

  async function cli(args) {
    let file = process.execPath;
    let argv = [...flags, cliEntry, ...args];
    const options = {
      cwd,
      env,
      timeout: 10_000,
      maxBuffer: 64 * 1024,
      windowsHide: true,
    };
    if (shim) {
      file = shim;
      argv = args;
      options.env = { ...env, NODE_OPTIONS: flags.join(" ") };
      if (windows) {
        // Windows needs cmd to run pnpm's shim. Keep paths out of shell source.
        file = join(env.SystemRoot, "System32", "cmd.exe");
        options.windowsVerbatimArguments = true;
        options.env.LC_ROSE_SHIM = shim;
        const quoted = args.map((arg, i) => {
          const key = `LC_ROSE_ARG_${i}`;
          options.env[key] = arg;
          return `"%${key}%"`;
        });
        const invocation = ['"%LC_ROSE_SHIM%"', ...quoted].join(" ");
        argv = ["/d", "/v:off", "/s", "/c", `"${invocation}"`];
      }
    }
    try {
      return { status: 0, ...await run(file, argv, options) };
    } catch (error) {
      if (typeof error.code !== "number") throw error;
      return { status: error.code, stdout: error.stdout, stderr: error.stderr };
    }
  }

  async function unchanged() {
    assert.deepEqual((await readdir(root)).sort(), ["home", "outputs", "project"]);
    assert.deepEqual(await readdir(home), []);
    assert.deepEqual(
      (await readdir(project)).sort(),
      [gitRoot ? ".git" : "package.json", "src"],
    );
    assert.deepEqual(
      (await readdir(dirname(cwd))).sort(),
      gitRoot ? ["nested", "package.json"] : ["nested"],
    );
    assert.deepEqual(await readdir(cwd), []);
    assert.equal(await readFile(manifest, "utf8"), marker);
    if (gitRoot) {
      assert.deepEqual(await readdir(git), ["HEAD"]);
      assert.equal(await readFile(join(git, "HEAD"), "utf8"), head);
    }
  }

  return { cli, project, outputs, species, detached: Boolean(shim), unchanged };
}

const command = (out, stage = "open") => [
  "generate", "rose", "--seed", String(seed), "--stage", stage,
  "--quality", quality, "--out", out, "--json",
];

function oneLine(text) {
  assert.match(text, /^[^\r\n]+\n$/u);
  return JSON.parse(text);
}

function generated(result) {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  return oneLine(result.stdout);
}

function refused(result, status, code, label) {
  assert.equal(result.status, status, `${label}: ${result.stdout}${result.stderr}`);
  assert.equal(result.stdout, "", label);
  const { schemaVersion, error } = oneLine(result.stderr);
  assert.equal(schemaVersion, 1, label);
  assert.equal(error.code, code, label);
  assert.equal(typeof error.message, "string", label);
  assert.ok(error.message.trim(), label);
}

async function provenanceFiles(species) {
  const files = {};
  for (const name of [
    "package.json",
    "dist/rose/sdk-entry.mjs",
    "dist/rose/index.mjs",
    "dist/rose/head.mjs",
    "dist/rose/vegetation.mjs",
    "dist/rose/graph.mjs",
  ]) {
    files[name] = digest(await readFile(join(species, name)));
  }
  return files;
}

function assertArtifact(bytes, receipt, out, stage, bloom, source, evaluate) {
  assert.ok(bytes.length >= 12 && bytes.length <= 11_998_092);
  assert.equal(bytes.toString("latin1", 0, 8), "LCROSE01");
  const size = bytes.readUInt32LE(8);
  assert.ok(size > 0 && size <= 64 * 1024);
  const end = 12 + size;
  const payloadStart = Math.ceil(end / 4) * 4;
  assert.ok(payloadStart < bytes.length);
  for (let i = end; i < payloadStart; i++) assert.equal(bytes[i], 0);
  const json = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const metadata = JSON.parse(json.decode(bytes.subarray(12, end)));
  const payloadSha256 = digest(bytes.subarray(payloadStart));
  const runtime = { platform: process.platform, arch: process.arch, device: "cpu" };
  assert.deepEqual(receipt, {
    schemaVersion: 1,
    status: "generated",
    mode: "offline",
    artifact: { schema, species: "rose", seed, stage, quality, sha256: digest(bytes), payloadSha256, byteLength: bytes.length },
    runtime: { node: process.versions.node, ...runtime },
    output: out,
  });

  const sample = evaluate({ seed, bloom });
  const { coordinateFrame, origin, units, calibration, nodes } = sample.graph;
  const { meshes } = sample;
  const bounds = {
    min: [0, 1, 2].map((axis) => Math.min(...meshes.map((mesh) => mesh.bounds.min[axis]))),
    max: [0, 1, 2].map((axis) => Math.max(...meshes.map((mesh) => mesh.bounds.max[axis]))),
  };
  assert.deepEqual(metadata, JSON.parse(JSON.stringify({
    schema, species: "rose", seed, stage, bloom, quality, source,
    provenance: {
      kind: "local-authored",
      sourceFormat: sample.format,
      subject: sample.subject,
      generatorRevision: 1,
      profileRevision: 1,
      runtime: { name: "node", version: process.versions.node, v8: process.versions.v8, ...runtime },
    },
    crownBase: sample.crownBase,
    axis: sample.axis,
    bounds,
    materials: sample.materials,
    graph: { coordinateFrame, origin, units, calibration, nodes },
    meshes: meshes.map((mesh) => ({
      id: mesh.id,
      parent: mesh.parent,
      role: mesh.role,
      material: mesh.material,
      vertexCount: mesh.positions.length / 3,
      indexCount: mesh.indices.length,
      hasColors: mesh.colors !== undefined,
      anchor: mesh.anchor,
      parentTranslation: mesh.parentTranslation,
      bounds: mesh.bounds,
      whorl: mesh.whorl,
      slot: mesh.slot,
    })),
    payloadSha256,
  })));

  // The metadata has counts, not byte offsets: consume the exact LE planes in
  // order. Object.is includes the sign of zero, which JSON cannot preserve.
  let cursor = payloadStart;
  let coloredMeshes = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  for (const mesh of meshes) {
    const vertices = mesh.positions.length / 3;
    assert.ok(Number.isInteger(vertices) && vertices > 0, mesh.id);
    assert.equal(mesh.indices.length % 3, 0, mesh.id);
    const floatPlane = (name, length) => {
      const expected = mesh[name];
      assert.ok(expected instanceof Float32Array, `${mesh.id} ${name}`);
      assert.equal(expected.length, length, `${mesh.id} ${name}`);
      for (let i = 0; i < length; i++, cursor += 4) {
        const value = view.getFloat32(cursor, true);
        if (!Number.isFinite(value) || !Object.is(value, expected[i])) {
          assert.fail(`${mesh.id} ${name}[${i}]: expected ${expected[i]}, got ${value}`);
        }
      }
    };
    floatPlane("positions", vertices * 3);
    floatPlane("normals", vertices * 3);
    floatPlane("uv", vertices * 2);
    assert.ok(mesh.indices instanceof Uint32Array, mesh.id);
    for (let i = 0; i < mesh.indices.length; i++, cursor += 4) {
      const index = view.getUint32(cursor, true);
      if (index >= vertices || index !== mesh.indices[i]) {
        assert.fail(`${mesh.id} indices[${i}]: expected ${mesh.indices[i]}, got ${index}`);
      }
    }
    if (mesh.colors !== undefined) {
      coloredMeshes++;
      floatPlane("colors", vertices * 3);
    }
  }
  assert.ok(coloredMeshes > 0 && coloredMeshes < meshes.length);
  assert.equal(cursor, bytes.length, "no missing, extra, or interleaved planes");
}

test("generate rose emits each exact authored static pose, repeatably from fresh processes", async (t) => {
  const f = await fixture(t);
  const entry = f.detached ? "dist/rose/sdk-entry.mjs" : "src/rose/index.mjs";
  const { evaluateRose } = await import(pathToFileURL(join(f.species, entry)).href);
  const source = {
    package: "@lc/species", version: "0.0.0-preview.1", entry: "@lc/species/rose",
    files: await provenanceFiles(f.species),
  };
  const payloads = new Set();
  for (const [stage, bloom] of poses) {
    const out = join(f.outputs, `${stage}.lcrose`);
    const repeat = join(f.outputs, `${stage} repeat.lcrose`);
    const receipt = generated(await f.cli(command(out, stage)));
    const bytes = await readFile(out);
    assertArtifact(bytes, receipt, out, stage, bloom, source, evaluateRose);
    payloads.add(receipt.artifact.payloadSha256);

    const repeated = generated(await f.cli([...command(repeat, stage), "--offline"]));
    assert.deepEqual(repeated, { ...receipt, output: repeat });
    assert.ok(bytes.equals(await readFile(repeat)), `${stage} was not byte-identical`);
    assert.deepEqual((await readdir(f.outputs)).sort(), [`${stage} repeat.lcrose`, `${stage}.lcrose`]);
    await unlink(out);
    await unlink(repeat);
  }
  assert.equal(payloads.size, poses.length, "all three payloads must differ");
  await f.unchanged();
});

test("generate rose refuses unsupported requests and unsafe paths without writing", async (t) => {
  const f = await fixture(t);
  const existing = join(f.outputs, "existing.lcrose");
  const other = join(f.outputs, "extra.lcrose");
  const sentinel = "do not replace this caller file\n";
  await writeFile(existing, sentinel, { flag: "wx" });
  const before = await lstat(existing, { bigint: true });
  const baseline = command(existing);
  for (const [label, args] of [
    ["other species", baseline.with(1, "primrose")],
    ["unsupported stage", baseline.with(5, "closed")],
    ["interpolated stage", baseline.with(5, "0.5")],
    ["unsupported quality", baseline.with(7, "production")],
    ["profile flag", [...baseline, "--profile", quality]],
    ["unsupported seed", baseline.with(3, "1235")],
    ["fractional seed", baseline.with(3, "1234.5")],
    ["unexpected option", [...baseline, "--online"]],
    ["duplicate seed", [...baseline, "--seed", String(seed)]],
    ["duplicate stage", [...baseline, "--stage", "open"]],
    ["duplicate quality", [...baseline, "--quality", quality]],
    ["duplicate output", [...baseline, "--out", other]],
    ["duplicate JSON", [...baseline, "--json"]],
    ["duplicate offline", [...baseline, "--offline", "--offline"]],
  ]) {
    refused(await f.cli(args), 2, "USAGE", label);
  }
  for (const flag of ["--seed", "--stage", "--quality", "--out", "--json"]) {
    const args = [...baseline];
    args.splice(args.indexOf(flag), flag === "--json" ? 1 : 2);
    refused(await f.cli(args), 2, "USAGE", `missing ${flag}`);
  }
  for (const out of ["relative.lcrose", join(f.outputs, "wrong.glb")]) {
    refused(await f.cli(command(out)), 2, "USAGE", out);
  }
  for (const out of [
    `${f.outputs}${sep}..${sep}traversal.lcrose`,
    join(f.outputs, "absent-parent", "missing.lcrose"),
    join(f.project, "protected.lcrose"),
  ]) {
    refused(await f.cli(command(out)), 1, "UNSAFE_OUTPUT", out);
  }
  refused(await f.cli(baseline), 1, "OUTPUT_EXISTS", "existing output");
  const after = await lstat(existing, { bigint: true });
  assert.equal(after.ino, before.ino);
  assert.equal(after.mtimeNs, before.mtimeNs);
  assert.equal(await readFile(existing, "utf8"), sentinel);
  assert.deepEqual(await readdir(f.outputs), ["existing.lcrose"]);
  await f.unchanged();
});

test("generate rose protects the outer Git root when cwd is in a nested package", async (t) => {
  const f = await fixture(t, { gitRoot: true });
  const out = join(f.project, "outer.lcrose");
  refused(await f.cli(command(out)), 1, "UNSAFE_OUTPUT", out);
  assert.deepEqual(await readdir(f.outputs), []);
  await f.unchanged();
});

test("concurrent generate rose invocations can publish only one new file", async (t) => {
  const f = await fixture(t);
  const out = join(f.outputs, "race.lcrose");
  const stages = ["bud", "open"];
  const results = await Promise.all(stages.map((stage) => f.cli(command(out, stage))));
  assert.deepEqual(results.map(({ status }) => status).sort(), [0, 1]);
  const winner = results.findIndex(({ status }) => status === 0);
  const receipt = generated(results[winner]);
  refused(results[1 - winner], 1, "OUTPUT_EXISTS", "competing generation");
  const bytes = await readFile(out);
  assert.equal(receipt.artifact.stage, stages[winner]);
  assert.equal(receipt.artifact.byteLength, bytes.length);
  assert.equal(receipt.artifact.sha256, digest(bytes));
  assert.deepEqual(await readdir(f.outputs), ["race.lcrose"]);
  await f.unchanged();
});
