import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, relative, sep } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const cliEntry = fileURLToPath(new URL("../../packages/cli/bin/lc.mjs", import.meta.url));
const workspaceSpecies = fileURLToPath(new URL("../../packages/species/", import.meta.url));
const nodeFlags = ["--no-global-search-paths", "--no-strip-types"];
const windows = process.platform === "win32";
const seed = 1234;
const profile = "authored-static";
const roles = ["stem", "rachis", "leaflet", "collar", "sepal", "petal"];
const axes = [0, 1, 2];
const worldTolerance = 3e-8; // metres; allows the single Float32 local-position rounding

function inside(root, child) {
  const path = relative(root, child);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

async function fixture(t) {
  // Same detached archive fixture as local production: run the installed .bin
  // shim and point the source oracle at the physical, non-workspace installation.
  const shim = process.env.LC_ROSE_TEST_SHIM;
  const detachedParent = process.env.LC_ROSE_TEST_OUTPUT_PARENT;
  assert.equal(Boolean(shim), Boolean(detachedParent), "Set both detached fixture paths or neither");
  const parent = await realpath(detachedParent ?? tmpdir());
  let species = workspaceSpecies;
  if (shim) {
    assert.ok(isAbsolute(shim) && isAbsolute(detachedParent));
    const modules = dirname(dirname(shim));
    assert.equal(basename(modules), "node_modules");
    assert.equal(shim, join(modules, ".bin", windows ? "lc.cmd" : "lc"));
    const physicalModules = await realpath(modules);
    const installedEntry = await realpath(join(modules, "@lc", "cli", "bin", "lc.mjs"));
    species = await realpath(join(modules, "@lc", "species"));
    for (const path of [installedEntry, species, await realpath(shim)]) {
      assert.ok(inside(physicalModules, path), "Expected an archive install, not a workspace link");
    }
    const host = dirname(physicalModules);
    assert.ok(parent !== host && !inside(host, parent), "Keep outputs outside the installed host");
  }

  const root = await mkdtemp(join(parent, "lc rose glb "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, "project");
  const cwd = join(project, "nested");
  const outputs = join(root, "outputs");
  const home = join(root, "home");
  await mkdir(cwd, { recursive: true });
  await mkdir(outputs);
  await mkdir(home);
  const manifest = join(project, "package.json");
  const marker = '{"name":"rose-export-caller","private":true}\n';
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

  async function cli(args) {
    let file = process.execPath;
    let argv = [...nodeFlags, cliEntry, ...args];
    const options = { cwd, env, timeout: 10_000, maxBuffer: 64 * 1024, windowsHide: true };
    if (shim) {
      file = shim;
      argv = args;
      options.env = { ...env, NODE_OPTIONS: nodeFlags.join(" ") };
      if (windows) {
        // Run the real .cmd shim without interpolating caller paths into shell source.
        file = join(env.SystemRoot, "System32", "cmd.exe");
        options.windowsVerbatimArguments = true;
        options.env.LC_ROSE_SHIM = shim;
        const argsFromEnv = args.map((arg, i) => {
          const key = `LC_ROSE_ARG_${i}`;
          options.env[key] = arg;
          return `"%${key}%"`;
        });
        argv = ["/d", "/v:off", "/s", "/c", `"${['"%LC_ROSE_SHIM%"', ...argsFromEnv].join(" ")}"`];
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
    assert.deepEqual((await readdir(project)).sort(), ["nested", "package.json"]);
    assert.deepEqual(await readdir(cwd), []);
    assert.deepEqual(await readdir(home), []);
    assert.equal(await readFile(manifest, "utf8"), marker);
  }

  return { cli, outputs, project, species, detached: Boolean(shim), unchanged };
}

const command = (out) => [
  "export", "rose", "--format", "glb", "--seed", String(seed), "--stage", "open",
  "--quality", profile, "--out", out, "--json",
];

function oneLine(text) {
  assert.match(text, /^[^\r\n]+\n$/u);
  return JSON.parse(text);
}

function exported(result) {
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

async function sourceOracle({ species, detached }) {
  const manifest = await readFile(join(species, "package.json"));
  const { name, version, exports } = JSON.parse(manifest);
  const entry = exports["./rose"].import;
  assert.equal(name, "@lc/species");
  assert.equal(entry, "./dist/rose/sdk-entry.mjs");
  const files = { "package.json": digest(manifest) };
  for (const file of ["sdk-entry.mjs", "index.mjs", "head.mjs", "vegetation.mjs", "graph.mjs"]) {
    const path = `dist/rose/${file}`;
    files[path] = digest(await readFile(join(species, path)));
  }
  const { evaluateRose } = await import(pathToFileURL(join(species, detached ? entry : "src/rose/index.mjs")).href);
  return {
    sample: evaluateRose({ seed, bloom: 1 }),
    source: { package: name, version, entry: "@lc/species/rose", files },
  };
}

function decodeGlb(bytes) {
  assert.ok(bytes.length >= 28, "GLB header and two chunk headers");
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, "glTF magic");
  assert.equal(bytes.readUInt32LE(4), 2, "GLB version");
  assert.equal(bytes.readUInt32LE(8), bytes.length, "GLB total length");
  const jsonLength = bytes.readUInt32LE(12);
  const binHeader = 20 + jsonLength;
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a, "JSON first chunk");
  assert.ok(jsonLength > 0 && jsonLength % 4 === 0 && binHeader + 8 <= bytes.length);
  const document = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
    .decode(bytes.subarray(20, binHeader)));
  const binLength = bytes.readUInt32LE(binHeader);
  const binStart = binHeader + 8;
  assert.equal(bytes.readUInt32LE(binHeader + 4), 0x004e4942, "BIN second chunk");
  assert.equal(binLength % 4, 0);
  assert.equal(binStart + binLength, bytes.length, "BIN reaches the end of GLB");
  assert.equal(document.asset.version, "2.0");
  assert.equal(document.buffers.length, 1);
  const { byteLength, uri } = document.buffers[0];
  assert.equal(uri, undefined, "No external or data URI resources");
  assert.ok(Number.isInteger(byteLength) && byteLength > 0 && binLength - byteLength >= 0 && binLength - byteLength < 4);
  for (let i = binStart + byteLength; i < bytes.length; i++) assert.equal(bytes[i], 0, "BIN padding");
  return { document, bin: new DataView(bytes.buffer, bytes.byteOffset + binStart, byteLength) };
}

function readHierarchy({ scenes, scene = 0, nodes }) {
  assert.equal(scenes.length, 1);
  assert.equal(scenes[scene].nodes.length, 1);
  const byName = new Map();
  const visited = new Set();
  let links = 0;
  function visit(index, parent, parentWorld) {
    assert.ok(Number.isInteger(index) && index >= 0 && index < nodes.length, "valid node reference");
    assert.ok(!visited.has(index), "the scene is a tree (no cycles or shared children)");
    visited.add(index);
    const node = nodes[index];
    assert.ok(typeof node.name === "string" && !byName.has(node.name), "unique organ name");
    assert.equal(node.matrix, undefined, node.name);
    assert.deepEqual(node.rotation ?? [0, 0, 0, 1], [0, 0, 0, 1], node.name);
    assert.deepEqual(node.scale ?? [1, 1, 1], [1, 1, 1], node.name);
    const local = node.translation ?? [0, 0, 0];
    assert.ok(local.length === 3 && local.every(Number.isFinite), node.name);
    const world = local.map((x, axis) => x + parentWorld[axis]);
    byName.set(node.name, { index, node, parent, local, world });
    for (const child of node.children ?? []) {
      links++;
      visit(child, node.name, world);
    }
  }
  visit(scenes[scene].nodes[0], null, [0, 0, 0]);
  assert.equal(visited.size, nodes.length, "every organ is reachable from the scene root");
  assert.equal(links, 66);
  return byName;
}

function assertParentage(hierarchy, { graph }) {
  assert.equal(hierarchy.size, graph.nodes.length);
  for (const { id, parent } of graph.nodes) {
    const organ = hierarchy.get(id);
    assert.ok(organ, `missing organ ${id}`);
    assert.equal(organ.parent, parent, `${id}: immediate parent`);
  }
}

function accessorReader(document, bin) {
  const used = new Set();
  const views = new Set();
  function read(index, count, type, componentType, label) {
    const accessor = document.accessors[index];
    assert.ok(accessor, `${label}: missing accessor`);
    used.add(index);
    assert.equal(accessor.count, count, label);
    assert.equal(accessor.type, type, label);
    assert.equal(accessor.componentType, componentType, label);
    assert.equal(accessor.normalized ?? false, false, label);
    assert.equal(accessor.sparse, undefined, label);
    const bufferView = document.bufferViews[accessor.bufferView];
    assert.ok(bufferView, `${label}: missing buffer view`);
    views.add(accessor.bufferView);
    assert.equal(bufferView.buffer, 0, label);
    const viewStart = bufferView.byteOffset ?? 0;
    const within = accessor.byteOffset ?? 0;
    const bytesPerComponent = componentType === 5126 ? 4 : 2;
    const components = type === "VEC3" ? 3 : 1;
    const elementSize = bytesPerComponent * components;
    const stride = bufferView.byteStride ?? elementSize;
    const start = viewStart + within;
    assert.ok(Number.isInteger(viewStart) && viewStart >= 0 && viewStart % 4 === 0, label);
    assert.ok(Number.isInteger(within) && within >= 0 && within % bytesPerComponent === 0, label);
    assert.ok(Number.isInteger(stride) && stride >= elementSize && stride % bytesPerComponent === 0, label);
    assert.ok(Number.isInteger(bufferView.byteLength) && viewStart + bufferView.byteLength <= bin.byteLength, label);
    assert.ok(within + (count - 1) * stride + elementSize <= bufferView.byteLength, label);
    const get = componentType === 5126
      ? (i, axis) => bin.getFloat32(start + i * stride + axis * 4, true)
      : (i) => bin.getUint16(start + i * stride, true);
    return { get, min: accessor.min, max: accessor.max };
  }
  function allReferenced() {
    assert.equal(used.size, document.accessors.length, "no undisclosed accessors");
    assert.equal(views.size, document.bufferViews.length, "no undisclosed buffer views");
  }
  return { read, allReferenced };
}

function assertOpaqueMaterials(document, sample) {
  assert.deepEqual(document.materials.map(({ name }) => name), roles);
  for (const material of document.materials) {
    const { name, pbrMetallicRoughness: pbr } = material;
    assert.equal(material.alphaMode ?? "OPAQUE", "OPAQUE", name);
    assert.equal(material.doubleSided ?? false, false, name);
    assert.deepEqual(material.emissiveFactor ?? [0, 0, 0], [0, 0, 0], name);
    for (const key of ["normalTexture", "occlusionTexture", "emissiveTexture", "extensions"]) {
      assert.equal(material[key], undefined, `${name}: no ${key}`);
    }
    assert.deepEqual(pbr.baseColorFactor ?? [1, 1, 1, 1], [1, 1, 1, 1], name);
    assert.equal(pbr.metallicFactor, 0, name);
    assert.equal(pbr.roughnessFactor, sample.materials[name].roughness, name);
    for (const key of ["baseColorTexture", "metallicRoughnessTexture", "extensions"]) {
      assert.equal(pbr[key], undefined, `${name}: no ${key}`);
    }
  }
}

function assertGeometry(positions, normals, colors, indices, source, world, palette) {
  const localMin = [Infinity, Infinity, Infinity];
  const localMax = [-Infinity, -Infinity, -Infinity];
  const worldMin = [...localMin];
  const worldMax = [...localMax];
  const { positions: authored, anchor, uv, id } = source;
  const { base, tip } = palette;
  for (let i = 0; i < authored.length / 3; i++) {
    const v = uv[2 * i + 1];
    for (const axis of axes) {
      const k = 3 * i + axis;
      const local = positions.get(i, axis);
      if (!Object.is(local, Math.fround(authored[k] - anchor[axis]))) {
        assert.fail(`${id}: local POSITION[${k}] is not the authored position rebased to its organ`);
      }
      const rooted = local + world[axis];
      if (!(Math.abs(rooted - authored[k]) <= worldTolerance)) {
        assert.fail(`${id}: world POSITION[${k}] differs from the rooted source`);
      }
      localMin[axis] = Math.min(localMin[axis], local);
      localMax[axis] = Math.max(localMax[axis], local);
      worldMin[axis] = Math.min(worldMin[axis], rooted);
      worldMax[axis] = Math.max(worldMax[axis], rooted);
      if (!Object.is(normals.get(i, axis), source.normals[k])) {
        assert.fail(`${id}: NORMAL[${k}] differs from the authored normal`);
      }
      const rgb = source.colors ? source.colors[k] : Math.fround(base[axis] + (tip[axis] - base[axis]) * v);
      if (!Object.is(colors.get(i, axis), rgb)) {
        assert.fail(`${id}: COLOR_0[${k}] differs from ${source.colors ? "the authored RGB" : "the source V pigment gradient"}`);
      }
    }
  }
  // JSON has no negative zero, whereas a packed Float32 position can have one.
  assert.deepEqual(positions.min, localMin.map((x) => x + 0), `${id}: accessor minimum`);
  assert.deepEqual(positions.max, localMax.map((x) => x + 0), `${id}: accessor maximum`);
  for (const axis of axes) {
    assert.ok(Math.abs(worldMin[axis] - source.bounds.min[axis]) <= worldTolerance, `${id}: world minimum`);
    assert.ok(Math.abs(worldMax[axis] - source.bounds.max[axis]) <= worldTolerance, `${id}: world maximum`);
  }
  for (let i = 0; i < source.indices.length; i++) {
    if (indices.get(i) !== source.indices[i]) assert.fail(`${id}: changed triangle corner ${i}`);
  }
}

function assertRoseGlb({ document, bin }, sample, hierarchy) {
  for (const key of ["animations", "skins", "textures", "images", "samplers", "extensions", "extensionsUsed", "extensionsRequired"]) {
    assert.equal(document[key], undefined, `no ${key} in the static profile`);
  }
  assertOpaqueMaterials(document, sample);
  assertParentage(hierarchy, sample);
  assert.equal(hierarchy.size, 67);
  assert.equal(document.meshes.length, 67, "the collar and every other organ have geometry");
  const { read, allReferenced } = accessorReader(document, bin);
  const meshIndices = new Set();
  const graph = new Map(sample.graph.nodes.map((node) => [node.id, node]));
  let vertices = 0;
  let triangles = 0;
  for (const source of sample.meshes) {
    const { id, role, parentTranslation, whorl, slot } = source;
    const { node, local, world } = hierarchy.get(id);
    assert.deepEqual(local, parentTranslation.map((x) => x + 0), `${id}: parent-relative translation`);
    const { attachment, lineage, symmetry } = graph.get(id);
    assert.deepEqual(node.extras, JSON.parse(JSON.stringify({
      lc_role: role, lc_lineage: lineage, lc_attachment: attachment,
      lc_symmetry: symmetry, lc_whorl: whorl, lc_slot: slot,
    })), id);
    for (const key of ["skin", "weights", "extensions"]) assert.equal(node[key], undefined, id);
    assert.ok(!meshIndices.has(node.mesh), `${id}: mesh belongs only to this organ`);
    meshIndices.add(node.mesh);
    const mesh = document.meshes[node.mesh];
    assert.ok(mesh, `${id}: mesh exists`);
    for (const key of ["weights", "extensions"]) assert.equal(mesh[key], undefined, id);
    assert.equal(mesh.primitives.length, 1, id);
    const primitive = mesh.primitives[0];
    assert.equal(primitive.mode ?? 4, 4, `${id}: primitive uses triangles`);
    assert.equal(primitive.targets, undefined, id);
    assert.equal(primitive.extensions, undefined, id);
    assert.equal(document.materials[primitive.material]?.name, role, `${id}: material role slot`);
    const { attributes } = primitive;
    assert.deepEqual(Object.keys(attributes).sort(), ["COLOR_0", "NORMAL", "POSITION"], id);
    const count = source.positions.length / 3;
    const position = read(attributes.POSITION, count, "VEC3", 5126, `${id} POSITION`);
    const normal = read(attributes.NORMAL, count, "VEC3", 5126, `${id} NORMAL`);
    const color = read(attributes.COLOR_0, count, "VEC3", 5126, `${id} COLOR_0`);
    const indices = read(primitive.indices, source.indices.length, "SCALAR", 5123, `${id} indices`);
    assertGeometry(position, normal, color, indices, source, world, sample.materials[role]);
    vertices += count;
    triangles += source.indices.length / 3;
  }
  allReferenced();
  assert.equal(vertices, 205_096);
  assert.equal(triangles, 409_840);
}

function assertWrongParentRejected(document, sample, hierarchy) {
  // Reparent one nested leaflet to the stem and compensate its local offset.
  // The leaf's mesh and world geometry are unchanged, so world/bounds alone
  // cannot distinguish this invalid botanical hierarchy.
  const leafId = sample.meshes.find(({ role }) => role === "leaflet").id;
  const leaf = hierarchy.get(leafId);
  const carrier = hierarchy.get(leaf.parent);
  const stem = hierarchy.get(sample.meshes.find(({ role }) => role === "stem").id);
  const altered = structuredClone(document);
  altered.nodes[carrier.index].children = carrier.node.children.filter((i) => i !== leaf.index);
  altered.nodes[stem.index].children.push(leaf.index);
  altered.nodes[leaf.index].translation = leaf.world.map((x, axis) => x - stem.world[axis]);
  const misplaced = readHierarchy(altered);
  assert.deepEqual(misplaced.get(leafId).world, leaf.world);
  assert.throws(() => assertParentage(misplaced, sample), new RegExp(`${leafId}: immediate parent`));
}

test("export rose reproduces the exact rooted, opaque authored GLB in fresh CLI processes", async (t) => {
  const f = await fixture(t);
  const out = join(f.outputs, "open rose.glb");
  const repeat = join(f.outputs, "open rose repeat.glb");
  const receipt = exported(await f.cli(command(out)));
  const bytes = await readFile(out);
  const { sample, source } = await sourceOracle(f);
  assert.deepEqual(receipt, {
    schemaVersion: 1,
    status: "exported",
    mode: "offline",
    artifact: { format: "glb", profile, seed, stage: "open", species: "rose", sha256: digest(bytes), byteLength: bytes.length },
    source,
    runtime: { node: process.versions.node, platform: process.platform, arch: process.arch, device: "cpu" },
    capabilities: { opaqueVertexColors: true, texture: false, tangents: false, translucency: false, animation: false },
    output: out,
  });
  assert.deepEqual(exported(await f.cli([...command(repeat), "--offline"])), { ...receipt, output: repeat });
  assert.ok(bytes.equals(await readFile(repeat)), "the exact GLB bytes must not depend on output path or --offline spelling");
  assert.deepEqual((await readdir(f.outputs)).sort(), ["open rose repeat.glb", "open rose.glb"]);
  await f.unchanged();

  const decoded = decodeGlb(bytes);
  const hierarchy = readHierarchy(decoded.document);
  assertRoseGlb(decoded, sample, hierarchy);
  assertWrongParentRejected(decoded.document, sample, hierarchy);
});

test("export rose rejects unadmitted requests and preserves an occupied destination", async (t) => {
  const f = await fixture(t);
  const fresh = join(f.outputs, "not written.glb");
  const baseline = command(fresh);
  for (const [label, args] of [
    ["missing format", baseline.toSpliced(2, 2)],
    ["wrong format", baseline.with(3, "gltf")],
    ["wrong seed", baseline.with(5, "1235")],
    ["fractional seed", baseline.with(5, "1234.5")],
    ["bud is generation only", baseline.with(7, "bud")],
    ["opening is generation only", baseline.with(7, "opening")],
    ["wrong quality", baseline.with(9, "production")],
    ["wrong species", baseline.with(1, "primrose")],
    ["duplicate format", [...baseline, "--format", "glb"]],
    ["profile spoof", [...baseline, "--profile", profile]],
    ["texture request", [...baseline, "--texture"]],
    ["tangent request", [...baseline, "--tangents"]],
    ["animation request", [...baseline, "--animation"]],
    ["replace request", [...baseline, "--force"]],
    ["relative output", command("relative.glb")],
    ["wrong output extension", command(join(f.outputs, "wrong.lcrose"))],
  ]) {
    refused(await f.cli(args), 2, "USAGE", label);
  }
  refused(await f.cli(command(join(f.project, "protected.glb"))), 1, "UNSAFE_OUTPUT", "project output");
  assert.deepEqual(await readdir(f.outputs), [], "refused requests never publish an output");

  const existing = join(f.outputs, "occupied.glb");
  const sentinel = Buffer.from([0x00, 0xff, 0x80, 0x0a]);
  await writeFile(existing, sentinel, { flag: "wx" });
  const before = await lstat(existing, { bigint: true });
  refused(await f.cli(command(existing)), 1, "OUTPUT_EXISTS", "occupied output");
  const after = await lstat(existing, { bigint: true });
  assert.equal(after.ino, before.ino);
  assert.equal(after.mtimeNs, before.mtimeNs);
  assert.deepEqual(await readFile(existing), sentinel);
  assert.deepEqual(await readdir(f.outputs), ["occupied.glb"]);
  await f.unchanged();
});
