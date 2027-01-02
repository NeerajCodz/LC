import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, relative, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { inflateSync } from "node:zlib";

const run = promisify(execFile);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const cliEntry = fileURLToPath(new URL("../../packages/cli/bin/lc.mjs", import.meta.url));
const nodeFlags = ["--no-global-search-paths", "--no-strip-types"];
const windows = process.platform === "win32";
const nativeBlender = process.env.LC_ROSE_TEST_BLENDER;
const incompatibleBlender = process.env.LC_ROSE_TEST_INCOMPATIBLE_BLENDER;
const profile = "authored-static";
const requested = { camera: "front", light: "neutral", resolution: "256x256", device: "cpu" };

// Deny access to the render leaf without mutating either the checkout or an
// installed consumer. The other commands must remain usable without that leaf.
const withoutRender = `data:text/javascript,${encodeURIComponent(`
  import { registerHooks } from "node:module";
  registerHooks({ load(url, context, next) {
    if (url.endsWith("/render.mjs") || url.endsWith("/rose-render.mjs")) {
      throw Object.assign(new Error("Render support is not installed"), { code: "ERR_MODULE_NOT_FOUND" });
    }
    return next(url, context);
  } });
`)}`;

function inside(root, child) {
  const path = relative(root, child);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

async function fixture(t, { isolateRender = false } = {}) {
  // Use the same detached archive/shim fixture as the generation and GLB suites.
  const shim = process.env.LC_ROSE_TEST_SHIM;
  const detachedParent = process.env.LC_ROSE_TEST_OUTPUT_PARENT;
  assert.equal(Boolean(shim), Boolean(detachedParent), "Set both detached fixture paths or neither");
  const parent = await realpath(detachedParent ?? tmpdir());
  if (shim) {
    assert.ok(isAbsolute(shim) && isAbsolute(detachedParent));
    const modules = dirname(dirname(shim));
    assert.equal(basename(modules), "node_modules");
    assert.equal(shim, join(modules, ".bin", windows ? "lc.cmd" : "lc"));
    const physicalModules = await realpath(modules);
    const installedEntry = await realpath(join(modules, "@lc", "cli", "bin", "lc.mjs"));
    const species = await realpath(join(modules, "@lc", "species"));
    for (const path of [installedEntry, species, await realpath(shim)]) {
      assert.ok(inside(physicalModules, path), "Expected an archive install, not a workspace link");
    }
    const host = dirname(physicalModules);
    assert.ok(parent !== host && !inside(host, parent), "Keep outputs outside the installed host");
  }

  const root = await mkdtemp(join(parent, "lc rose render "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, "project");
  const cwd = join(project, "nested");
  const outputs = join(root, "outputs");
  const home = join(root, "home");
  await mkdir(cwd, { recursive: true });
  await mkdir(outputs);
  await mkdir(home);
  const manifest = join(project, "package.json");
  const marker = '{"name":"rose-render-caller","private":true}\n';
  await writeFile(manifest, marker, { flag: "wx" });
  const nodeDir = dirname(process.execPath);
  const env = {
    ...(windows ? {
      SystemRoot: process.env.SystemRoot,
      PATHEXT: ".EXE;.CMD",
      USERPROFILE: home,
      APPDATA: home,
      LOCALAPPDATA: home,
    } : {}),
    PATH: shim && !windows ? [nodeDir, "/usr/bin", "/bin"].join(delimiter) : nodeDir,
    HOME: home,
    TMP: home,
    TEMP: home,
    TMPDIR: home,
    XDG_CACHE_HOME: home,
    XDG_CONFIG_HOME: home,
    XDG_DATA_HOME: home,
  };

  async function cli(args, { timeout = 10_000 } = {}) {
    const flags = isolateRender ? [...nodeFlags, `--import=${withoutRender}`] : nodeFlags;
    let file = process.execPath;
    let argv = [...flags, cliEntry, ...args];
    const options = { cwd, env, timeout, maxBuffer: 64 * 1024, windowsHide: true };
    if (shim) {
      file = shim;
      argv = args;
      options.env = { ...env, NODE_OPTIONS: flags.join(" ") };
      if (windows) {
        // Run the real .cmd shim without interpolating caller paths into shell source.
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

  async function unchanged(files = []) {
    assert.deepEqual((await readdir(root)).sort(), ["home", "outputs", "project"]);
    assert.deepEqual((await readdir(project)).sort(), ["nested", "package.json"]);
    assert.deepEqual(await readdir(cwd), []);
    assert.deepEqual(await readdir(home), []);
    assert.equal(await readFile(manifest, "utf8"), marker);
    assert.deepEqual((await readdir(outputs)).sort(), files);
  }

  return { cli, outputs, project, unchanged };
}

const render = (out, blender) => [
  "render", "rose", "--seed", "1234", "--stage", "open", "--quality", profile,
  "--camera", requested.camera, "--light", requested.light, "--resolution", requested.resolution,
  "--device", requested.device, ...(blender === undefined ? [] : ["--blender", blender]),
  "--out", out, "--json",
];
const exportGlb = (out) => [
  "export", "rose", "--format", "glb", "--seed", "1234", "--stage", "open",
  "--quality", profile, "--out", out, "--json",
];

function oneLine(text) {
  assert.match(text, /^[^\r\n]+\n$/u);
  return JSON.parse(text);
}

function succeeded(result) {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  return result.stdout;
}

function refused(result, status, code, label) {
  assert.equal(result.status, status, `${label}: ${result.stdout}${result.stderr}`);
  assert.equal(result.stdout, "", label);
  const { schemaVersion, error } = oneLine(result.stderr);
  assert.equal(schemaVersion, 1, label);
  assert.equal(error.code, code, label);
  assert.equal(typeof error.message, "string", label);
  assert.ok(error.message.trim(), label);
  return error.message;
}

test("render help describes the one private local Rose recipe", async (t) => {
  const f = await fixture(t);
  assert.match(succeeded(await f.cli(["--help"])), /\brender\b/u);
  const help = succeeded(await f.cli(["render", "--help"]));
  assert.match(help, /lc render rose --seed 1234 --stage open/u);
  for (const option of ["--quality authored-static", "--camera front", "--light neutral", "--resolution 256x256", "--device cpu", "--blender"]) {
    assert.ok(help.includes(option), `Missing ${option} from render help`);
  }
  assert.match(help, /\b4\.5\.18\b/u);
  assert.match(help, /\b4b433dc91dcc\b/u);
  await f.unchanged();
});

test("render rose reports a missing or unusable explicitly selected Blender without producing an artifact", async (t) => {
  const f = await fixture(t);
  const out = join(f.outputs, "not rendered.png");
  const filename = windows ? "blender.exe" : "blender";
  for (const [label, blender] of [
    ["omitted Blender", undefined],
    ["missing absolute Blender", join(f.outputs, filename)],
    ["relative Blender", filename],
    ["directory instead of executable", f.outputs],
  ]) {
    const message = refused(await f.cli(render(out, blender)), 1, "DCC_REQUIRED", label);
    assert.match(message, /\bBlender 4\.5\.18\b/u);
    assert.match(message, /\b4b433dc91dcc\b/u);
  }
  await f.unchanged();
});

test("render rose reports DCC_REQUIRED when the selected native executable cannot start", async (t) => {
  const f = await fixture(t);
  const filename = windows ? "truncated.exe" : "truncated";
  const blender = join(f.outputs, filename);
  // Only the native signature: this file reaches the OS loader but has no executable image.
  const header = Buffer.from(windows ? "4d5a0000" : process.platform === "darwin" ? "feedfacf" : "7f454c46", "hex");
  await writeFile(blender, header, { flag: "wx", mode: 0o700 });
  const out = join(f.outputs, "not rendered.png");
  const message = refused(await f.cli(render(out, blender)), 1, "DCC_REQUIRED", "invalid native image");
  assert.match(message, /\bBlender 4\.5\.18\b/u);
  assert.match(message, /\b4b433dc91dcc\b/u);
  assert.deepEqual(await readFile(blender), header);
  await f.unchanged([filename]);
});

test("render rose rejects unsupported parameters and never substitutes CPU for a named GPU device", async (t) => {
  const f = await fixture(t);
  const out = join(f.outputs, "not rendered.png");
  const baseline = render(out);
  const withValue = (flag, value) => baseline.with(baseline.indexOf(flag) + 1, value);
  for (const flag of ["--seed", "--stage", "--quality", "--camera", "--light", "--resolution", "--device", "--out", "--json"]) {
    const args = baseline.toSpliced(baseline.indexOf(flag), flag === "--json" ? 1 : 2);
    refused(await f.cli(args), 2, "USAGE", `missing ${flag}`);
  }
  for (const [label, args] of [
    ["wrong species", baseline.with(1, "primrose")],
    ["wrong seed", withValue("--seed", "1235")],
    ["bud stage", withValue("--stage", "bud")],
    ["opening stage", withValue("--stage", "opening")],
    ["cinematic quality", withValue("--quality", "cinematic")],
    ["side camera", withValue("--camera", "side")],
    ["non-neutral light", withValue("--light", "studio")],
    ["different dimensions", withValue("--resolution", "512x256")],
    ["invalid resolution syntax", withValue("--resolution", "256.0x256")],
    ["unspecified actual device", withValue("--device", "auto")],
    ["unrecognized device", withValue("--device", "tpu")],
    ["profile flag", [...baseline, "--profile", profile]],
    ["format flag", [...baseline, "--format", "png"]],
    ["sample override", [...baseline, "--samples", "16"]],
    ["online request", [...baseline, "--online"]],
    ["overwrite flag", [...baseline, "--force"]],
    ["duplicate device", [...baseline, "--device", "cpu"]],
    ["duplicate Blender", [...render(out, f.outputs), "--blender", f.outputs]],
    ["duplicate JSON", [...baseline, "--json"]],
    ["duplicate offline", [...baseline, "--offline", "--offline"]],
    ["relative output", render("relative.png")],
    ["wrong extension", render(join(f.outputs, "wrong.glb"))],
  ]) {
    refused(await f.cli(args), 2, "USAGE", label);
  }
  for (const device of ["gpu", "cuda", "optix"]) {
    refused(await f.cli(withValue("--device", device)), 1, "DEVICE_UNAVAILABLE", device);
  }
  await f.unchanged();
});

test("render rose refuses unsafe or existing output before requiring Blender", async (t) => {
  const f = await fixture(t);
  for (const out of [
    join(f.project, "protected.png"),
    join(f.outputs, "absent-parent", "missing.png"),
    `${f.outputs}${sep}..${sep}traversal.png`,
  ]) {
    refused(await f.cli(render(out)), 1, "UNSAFE_OUTPUT", out);
  }
  const existing = join(f.outputs, "occupied.png");
  const sentinel = Buffer.from([0x00, 0xff, 0x80, 0x0a]);
  await writeFile(existing, sentinel, { flag: "wx" });
  const before = await lstat(existing, { bigint: true });
  refused(await f.cli(render(existing)), 1, "OUTPUT_EXISTS", "occupied output");
  const after = await lstat(existing, { bigint: true });
  assert.equal(after.ino, before.ino);
  assert.equal(after.mtimeNs, before.mtimeNs);
  assert.deepEqual(await readFile(existing), sentinel);
  await f.unchanged(["occupied.png"]);
});

test("discovery, generation and GLB export work without render support or Blender", async (t) => {
  const f = await fixture(t, { isolateRender: true });
  const metadata = join(f.outputs, "catalog.json");
  const rows = [{ slug: "rose", name: "Rose", scientificName: "Rosa × hybrida", family: "Rosaceae" }];
  const snapshot = Buffer.from(JSON.stringify(rows, null, 2) + "\n");
  await writeFile(metadata, snapshot, { flag: "wx" });
  const info = JSON.parse(succeeded(await f.cli([
    "catalog", "info", "rose", "--metadata", metadata, "--sha256", digest(snapshot), "--json",
  ])));
  assert.equal(info.entry.slug, "rose");
  assert.equal(info.source.sha256, digest(snapshot));
  const doctor = JSON.parse(succeeded(await f.cli(["doctor", "--json"])));
  assert.equal(doctor.tools.find(({ id }) => id === "blender").version, null);
  assert.equal(doctor.backend.state, "not-probed");

  const candidate = join(f.outputs, "rose.lcrose");
  const generated = oneLine(succeeded(await f.cli([
    "generate", "rose", "--seed", "1234", "--stage", "bud", "--quality", profile,
    "--out", candidate, "--json",
  ])));
  assert.equal(generated.status, "generated");
  assert.equal(generated.artifact.stage, "bud");
  assert.equal(generated.artifact.sha256, digest(await readFile(candidate)));

  const glb = join(f.outputs, "rose.glb");
  const exported = oneLine(succeeded(await f.cli(exportGlb(glb))));
  const glbBytes = await readFile(glb);
  assert.equal(exported.status, "exported");
  assert.equal(exported.artifact.sha256, digest(glbBytes));
  assert.equal(glbBytes.toString("ascii", 0, 4), "glTF");
  assert.deepEqual(await readFile(metadata), snapshot);
  await f.unchanged(["catalog.json", "rose.glb", "rose.lcrose"]);
});

test("render rose rejects a genuine incompatible local executable", {
  skip: incompatibleBlender === undefined && "Set LC_ROSE_TEST_INCOMPATIBLE_BLENDER to an absolute incompatible executable",
}, async (t) => {
  assert.ok(isAbsolute(incompatibleBlender), "LC_ROSE_TEST_INCOMPATIBLE_BLENDER must be absolute");
  const f = await fixture(t);
  const out = join(f.outputs, "not rendered.png");
  const message = refused(await f.cli(render(out, incompatibleBlender)), 1, "DCC_INCOMPATIBLE", "incompatible probe");
  assert.match(message, /\bBlender 4\.5\.18\b/u);
  assert.match(message, /\b4b433dc91dcc\b/u);
  await f.unchanged();
});

function paeth(left, up, corner) {
  const p = left + up - corner;
  const dl = Math.abs(p - left);
  const du = Math.abs(p - up);
  const dc = Math.abs(p - corner);
  return dl <= du && dl <= dc ? left : du <= dc ? up : corner;
}

function decodeAlphaWitness(bytes) {
  assert.deepEqual(bytes.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  assert.equal(bytes.readUInt32BE(8), 13);
  assert.equal(bytes.toString("ascii", 12, 16), "IHDR");
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  assert.equal(width, 256);
  assert.equal(height, 256);
  assert.deepEqual([...bytes.subarray(24, 29)], [8, 6, 0, 0, 0], "8-bit non-interlaced RGBA PNG");

  const idat = [];
  let end = false;
  for (let offset = 33; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    const data = offset + 8;
    offset = data + length + 4;
    assert.ok(offset <= bytes.length, `${type} fits in PNG`);
    if (type === "IDAT") idat.push(bytes.subarray(data, data + length));
    if (type === "IEND") {
      assert.equal(length, 0);
      assert.equal(offset, bytes.length);
      end = true;
      break;
    }
  }
  assert.ok(end && idat.length > 0, "PNG includes image data and its end marker");
  const stride = width * 4 + 1;
  const scanlines = inflateSync(Buffer.concat(idat), { maxOutputLength: stride * height });
  assert.equal(scanlines.length, stride * height);

  // PNG filters are per-channel: reconstruct just alpha to compare the on-disk
  // image with Blender's independently decoded witness from the worker receipt.
  let foreground = 0;
  let opaque = 0;
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const filter = scanlines[row];
    assert.ok(filter <= 4, "known PNG row filter");
    for (let x = 0, i = row + 4; x < width; x++, i += 4) {
      const left = x ? scanlines[i - 4] : 0;
      const up = y ? scanlines[i - stride] : 0;
      const corner = x && y ? scanlines[i - stride - 4] : 0;
      const predictor = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up
        : filter === 3 ? Math.floor((left + up) / 2) : paeth(left, up, corner);
      const alpha = (scanlines[i] + predictor) & 255;
      scanlines[i] = alpha;
      if (alpha > 0) foreground++;
      if (alpha === 255) opaque++;
    }
  }
  assert.ok(opaque > 0 && foreground < width * height, "PNG has opaque foreground and transparent background");
  return foreground;
}

test("render rose uses the supplied pinned Blender and reports the actual CPU image", {
  skip: nativeBlender === undefined && "Set LC_ROSE_TEST_BLENDER to the absolute pinned Blender executable",
}, async (t) => {
  assert.ok(isAbsolute(nativeBlender), "LC_ROSE_TEST_BLENDER must be absolute");
  const f = await fixture(t);
  const out = join(f.outputs, "open rose.png");
  const glb = join(f.outputs, "open input.glb");
  const receipt = oneLine(succeeded(await f.cli([...render(out, nativeBlender), "--offline"], { timeout: 120_000 })));
  const bytes = await readFile(out);
  const foregroundPixels = decodeAlphaWitness(bytes);
  const exported = oneLine(succeeded(await f.cli(exportGlb(glb))));
  const glbBytes = await readFile(glb);
  assert.deepEqual(receipt, {
    schemaVersion: 1,
    status: "rendered",
    mode: "offline",
    artifact: {
      format: "png", profile, seed: 1234, stage: "open", species: "rose",
      sha256: digest(bytes), byteLength: bytes.length,
    },
    source: exported.source,
    input: { format: "glb", sha256: digest(glbBytes) },
    requested,
    actual: {
      version: "4.5.18", buildHash: "4b433dc91dcc", engine: "CYCLES", device: "cpu",
      camera: "front", light: "neutral", width: 256, height: 256, samples: 16, foregroundPixels,
    },
    runtime: { node: process.versions.node, platform: process.platform, arch: process.arch, device: "cpu" },
    output: out,
  });
  await f.unchanged(["open input.glb", "open rose.png"]);
});
