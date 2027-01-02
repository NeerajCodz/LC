import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import type { evaluateRosePlantOrigins, RoseBloom, RoseMesh, RoseSample } from "@lc/species/rose";
import type { OrganGraph, parseOrganGraph } from "../../packages/core/src/index.js";

type XYZ = [number, number, number];
type Bounds = { min: XYZ; max: XYZ };
type PlantOrigins = ReturnType<typeof evaluateRosePlantOrigins>;
type OriginView = PlantOrigins["rooted"];

const coreEntry = "@lc/core/preview";
const roseEntry = "@lc/species/rose";
const staged = [
  ["packages/core/package.json", "node_modules/@lc/core/package.json"],
  ["packages/core/dist/index.js", "node_modules/@lc/core/dist/index.js"],
  ["packages/species/package.json", "node_modules/@lc/species/package.json"],
  ...["sdk-entry", "index", "graph", "head", "vegetation"].map((name) => [
    `packages/species/dist/rose/${name}.mjs`,
    `node_modules/@lc/species/dist/rose/${name}.mjs`,
  ]),
];
const childFlag = "--detached-rose-origins";

const stem = "vcavqwu";
const collar = "hwlptqr";
const shoots = [
  ["wyxlsqc", "qrfamdn ebtndoq gckplws nxqrwha ytshqar"],
  ["jvfkscr", "ypkhdbr rzgucqh fajyomw optudie zcmyqvd"],
  ["bdvlksa", "gvyftzu lxnotvi wurodix mfyckew izctnqo"],
];
const whorls = [
  "hmgrasv lclqwze ooycvut pnltnwj strykfj wrgptou ytbaagc",
  "viiwvsm knxqsva prdyjka awtyljp zjlrflf fcxhqtv kqolfsf zhrlwkw",
  "fbpqjze vjmggob ruqqydu rjtsckt scvllob allqlpp yunwdji",
  "wgisjjn wowbsxf qtxciug yyipxis zygygdb vccnlrn jctptzf ykhhtrt",
  "oujbkxl bgagstb eflpyqy qjpxvgn eusqoin kmigbup ewdkrbs",
  "dduvltr pxmbzik odwmvxh sqgkgtk ynaipit",
];
const organOrder = [
  { id: stem, parent: null, role: "stem" },
  ...shoots.flatMap(([id, blades]) => [
    { id, parent: stem, role: "rachis" },
    ...blades.split(" ").map((blade) => ({ id: blade, parent: id, role: "leaflet" })),
  ]),
  { id: collar, parent: stem, role: "collar" },
  ..."whnpxwx udjjjqy qwnubrf jawelwp rpfhogx".split(" ").map((id) => ({ id, parent: collar, role: "sepal" })),
  ...whorls.flatMap((whorl) => whorl.split(" ").map((id) => ({ id, parent: collar, role: "petal" }))),
];
const organIdentity = ({ id, parent, role }: (typeof organOrder)[number]) => ({ id, parent, role });
const bufferKeys = ["positions", "normals", "uv", "indices", "colors"] as const;
const zero: XYZ = [0, 0, 0];
const headAnchor: XYZ = [0, 0.238, 0];
const headShift: XYZ = [0, -0.238, 0];

function add(a: readonly number[], b: readonly number[]): XYZ {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function subtract(a: readonly number[], b: readonly number[]): XYZ {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function checkXYZ(actual: readonly number[], expected: XYZ, label: string, tolerance = 1e-12) {
  assert.equal(actual.length, 3, label);
  for (let i = 0; i < 3; ++i) {
    assert.ok(Math.abs(actual[i] - expected[i]) <= tolerance, `${label}[${i}]: ${actual[i]} vs ${expected[i]}`);
  }
}

function composeAnchors(graph: OrganGraph) {
  const anchors = new Map<string, XYZ>();
  const nodes = new Map<string, OrganGraph["nodes"][number]>(graph.nodes.map((node) => [node.id, node]));
  function anchor(id: string): XYZ {
    const resolved = anchors.get(id);
    if (resolved) return resolved;
    const node = nodes.get(id)!;
    assert.deepEqual(node.frame.rotationXYZW, [0, 0, 0, 1], `${id} must retain the baked axes`);
    assert.equal(node.attachment?.carrier ?? null, node.parent, `${id} carrier`);
    const point = add(node.parent === null ? zero : anchor(node.parent), node.frame.translation);
    anchors.set(id, point);
    return point;
  }
  return anchor;
}

function emptyBounds(): Bounds {
  return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
}

function scanBounds(positions: Float32Array): Bounds {
  const { min, max } = emptyBounds();
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; ++k) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
  }
  return { min, max };
}

function vertex(mesh: RoseMesh, vertexIndex: number): XYZ {
  const i = 3 * vertexIndex;
  return [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]];
}

function place(mesh: RoseMesh, vertexIndex: number, anchor: XYZ, view: OriginView): XYZ {
  return add(add(subtract(vertex(mesh, vertexIndex), mesh.anchor), anchor), view.worldTranslation);
}

function checkPose(result: PlantOrigins, source: RoseSample, parse: typeof parseOrganGraph) {
  const { sample, rooted, headOrigin } = result;
  assert.equal(sample.seed, 1234);
  assert.equal(sample.bloom, source.bloom);
  assert.deepEqual(sample.materials, source.materials);
  assert.deepEqual(sample.meshes.map(organIdentity), organOrder);
  assert.deepEqual(sample.graph.nodes.map(organIdentity), organOrder);
  assert.deepEqual(sample.graph, source.graph); // Retains attachment parameters, lineage and symmetry.

  const graph = parse(sample.graph);
  assert.equal(graph.origin, "rooted");
  assert.equal(graph.coordinateFrame, "RH_Y_UP_Z_FRONT");
  assert.deepEqual(graph.units, { length: "m", angle: "rad", time: "s" });
  assert.equal(graph.calibration.status, "synthetic");
  const anchor = composeAnchors(graph);
  assert.equal(rooted.anchorId, stem);
  assert.equal(headOrigin.anchorId, collar);
  checkXYZ(anchor(stem), zero, "root anchor");
  checkXYZ(anchor(collar), headAnchor, "head anchor");
  checkXYZ(add(anchor(stem), rooted.worldTranslation), zero, "rooted stem anchor");
  checkXYZ(add(anchor(collar), headOrigin.worldTranslation), zero, "head-origin collar anchor");
  checkXYZ(add(anchor(stem), headOrigin.worldTranslation), headShift, "head-origin stem anchor");

  const whole = emptyBounds();
  for (const [i, mesh] of sample.meshes.entries()) {
    const original = source.meshes[i];
    const label = `bloom ${sample.bloom}, ${mesh.id}`;
    assert.equal(mesh.material, original.material, label);
    assert.equal(mesh.whorl, original.whorl, label);
    assert.equal(mesh.slot, original.slot, label);
    for (const key of bufferKeys) assert.deepEqual(mesh[key], original[key], `${label} ${key}`);
    const worldAnchor = anchor(mesh.id);
    checkXYZ(mesh.anchor, original.anchor, `${label} source anchor`);
    checkXYZ(worldAnchor, original.anchor, `${label} composed anchor`);
    const bounds = scanBounds(original.positions);
    checkXYZ(mesh.bounds.min, bounds.min, `${label} min`);
    checkXYZ(mesh.bounds.max, bounds.max, `${label} max`);
    for (let k = 0; k < 3; ++k) {
      whole.min[k] = Math.min(whole.min[k], bounds.min[k]);
      whole.max[k] = Math.max(whole.max[k], bounds.max[k]);
    }
    const count = original.positions.length / 3;
    for (const index of [0, Math.floor(count / 2), count - 1]) {
      const point = vertex(original, index);
      checkXYZ(place(mesh, index, worldAnchor, rooted), point, `${label} rooted vertex ${index}`);
      checkXYZ(place(mesh, index, worldAnchor, headOrigin), add(point, headShift), `${label} shifted vertex ${index}`);
    }
  }
  checkXYZ(rooted.bounds.min, whole.min, "rooted min");
  checkXYZ(rooted.bounds.max, whole.max, "rooted max");
  checkXYZ(headOrigin.bounds.min, add(whole.min, headShift), "head-origin min");
  checkXYZ(headOrigin.bounds.max, add(whole.max, headShift), "head-origin max");

  // The final collar vertex is its upper cap center, 1.9 mm along the tilted
  // axis. Both lateral components are nonzero; rotating this again would move it.
  const cap = sample.meshes.find((mesh) => mesh.id === collar)!;
  const capCenter = place(cap, cap.positions.length / 3 - 1, anchor(collar), headOrigin);
  checkXYZ(capCenter, [
    0.0019 * Math.cos(0.44) * Math.sin(0.083),
    0.0019 * Math.cos(0.44) * Math.cos(0.083),
    0.0019 * Math.sin(0.44),
  ], "baked collar tilt", 2e-8); // Authored positions were rounded to Float32 before shifting.

  const guard = sample.meshes.find((mesh) => mesh.id === "hmgrasv")!;
  return place(guard, 38 * 49 + 24, anchor(guard.id), headOrigin); // First skin, center of its free rim.
}

async function checkDetachedPoses() {
  for (const name of ["window", "document", "HTMLElement", "HTMLCanvasElement", "OffscreenCanvas", "GPU"]) {
    assert.equal(name in globalThis, false, name);
  }
  assert.equal(typeof globalThis.navigator?.gpu, "undefined");
  for (const subpath of [
    `${roseEntry}/plant-origins`,
    `${roseEntry}/origins`,
    "@lc/species/dist/rose/plant-origins.mjs",
    "@lc/species/dist/rose/sdk-entry.mjs",
  ]) {
    assert.throws(() => import.meta.resolve(subpath), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
  }

  const allowed = new Set(staged.map(([, path]) => path).filter((path) => /\.m?js$/.test(path)).map((path) => new URL(path, import.meta.url).href));
  const loaded = new Set<string>();
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      assert.ok(context.parentURL === import.meta.url || allowed.has(context.parentURL ?? ""), `Unexpected importer: ${context.parentURL}`);
      assert.ok(specifier === coreEntry || specifier === roseEntry || /^\.\.?\//.test(specifier), `Unexpected detached import: ${specifier}`);
      const result = nextResolve(specifier, context);
      assert.ok(allowed.has(result.url), `Import escaped the staged fixture: ${result.url}`);
      return result;
    },
    load(url, context, nextLoad) {
      assert.ok(allowed.has(url), `Unexpected loaded module: ${url}`);
      const result = nextLoad(url, context);
      assert.equal(result.format, "module", url);
      loaded.add(url);
      return result;
    },
  });
  try {
    for (const entry of ["three", "@lc/three/rose"]) {
      await assert.rejects(import(entry), { message: `Unexpected detached import: ${entry}` });
    }
    const core: { parseOrganGraph: typeof parseOrganGraph } = await import(coreEntry);
    const species: typeof import("@lc/species/rose") = await import(roseEntry);
    let previousTip: XYZ | undefined;
    let halfOpen: RoseSample | undefined;
    for (const bloom of [0, 0.5, 1] satisfies RoseBloom[]) {
      const options = { seed: 1234 as const, bloom };
      const result = species.evaluateRosePlantOrigins(options);
      const tip = checkPose(result, species.evaluateRose(options), core.parseOrganGraph);
      if (previousTip) assert.ok(Math.hypot(...subtract(tip, previousTip)) > 0.001, `Guard rim must open at bloom ${bloom}`);
      previousTip = tip;
      if (bloom === 0.5) halfOpen = result.sample;
    }

    assert.ok(halfOpen);
    const repeat = species.evaluateRosePlantOrigins({ seed: 1234, bloom: 0.5 }).sample;
    assert.notStrictEqual(repeat.graph, halfOpen.graph);
    for (const [i, mesh] of halfOpen.meshes.entries()) {
      for (const key of bufferKeys) {
        const expected = mesh[key];
        if (expected) {
          const actual = repeat.meshes[i][key];
          assert.ok(actual, `${mesh.id} missing ${key}`);
          assert.notStrictEqual(actual.buffer, expected.buffer, `${mesh.id} ${key} must be owned by this evaluation`);
        }
      }
    }
    assert.deepEqual(loaded, allowed);
  } finally {
    hooks.deregister();
  }
}

test("the private species leaf preserves original Rose poses in both origins in detached Node", (t) => {
  if (process.argv[2] === childFlag) return checkDetachedPoses();

  const checkout = realpathSync(fileURLToPath(new URL("../../", import.meta.url)));
  const fixture = realpathSync(mkdtempSync(join(tmpdir(), "lc-rose-origins-")));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const fromCheckout = relative(checkout, fixture);
  assert.ok(isAbsolute(fromCheckout) || fromCheckout.startsWith(`..${sep}`), "fixture must be outside the workspace");
  for (const [source, destination] of staged) {
    const path = join(fixture, destination);
    mkdirSync(dirname(path), { recursive: true });
    copyFileSync(join(checkout, source), path);
  }
  const driver = join(fixture, "driver.mts");
  copyFileSync(fileURLToPath(import.meta.url), driver);
  const env: NodeJS.ProcessEnv = { NODE_ENV: "test" };
  if (process.platform === "win32" && process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  const result = spawnSync(process.execPath, ["--no-global-search-paths", driver, childFlag], {
    cwd: fixture,
    env,
    encoding: "utf8",
    timeout: 20_000,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
