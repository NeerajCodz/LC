// Executed only from the isolated emitted package copy built by verify.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { relative } from "node:path";

const root = fileURLToPath(new URL("./", import.meta.url));
const at = (path) => new URL(path, import.meta.url).href;
const filename = (url) =>
  relative(root, fileURLToPath(url)).replaceAll("\\", "/");
const globals = [
  "window",
  "document",
  "HTMLElement",
  "HTMLCanvasElement",
  "OffscreenCanvas",
  "GPU",
  "GPUBuffer",
  "bpy",
];
for (const name of globals) assert.equal(name in globalThis, false, name);
assert.equal(typeof globalThis.navigator?.gpu, "undefined");
assert.equal(typeof globalThis.crypto?.subtle?.digest, "function");
assert.deepEqual(process.execArgv, [
  "--no-global-search-paths",
  "--no-strip-types",
]);
for (const preload of ["NODE_OPTIONS", "NODE_PATH"])
  assert.equal(Object.hasOwn(process.env, preload), false, preload);

const unavailable = [
  "next",
  "react",
  "react-dom",
  "three",
  "canvas",
  "webgpu",
  "@webgpu/types",
  "vgpu",
  "bpy",
];
for (const specifier of unavailable)
  assert.throws(() => import.meta.resolve(specifier), {
    code: "ERR_MODULE_NOT_FOUND",
  });
const unexported = [
  "@lc/core",
  "@lc/core/dist/authored-scene/index.js",
  "@lc/core/preview/authored-scene/index.js",
];
for (const specifier of unexported)
  assert.throws(() => import.meta.resolve(specifier), {
    code: "ERR_PACKAGE_PATH_NOT_EXPORTED",
  });

const entry = "./consumer/dist/authored-proof.js";
const graph = "./node_modules/@lc/core/dist/index.js";
const scene = "./node_modules/@lc/core/dist/authored-scene/index.js";
const planted = "./planted-renderer.mjs";
const edges = new Map([
  [JSON.stringify([import.meta.url, entry]), at(entry)],
  [JSON.stringify([at(entry), "@lc/core/preview"]), at(graph)],
  [JSON.stringify([at(entry), "@lc/core/preview/authored-scene"]), at(scene)],
  [JSON.stringify([at(scene), "../index.js"]), at(graph)],
  [JSON.stringify([import.meta.url, planted]), at(planted)],
]);
const allowsLoad = new Set([entry, graph, scene, planted].map(at));
const resolved = [];
const loaded = [];
const blocked = [];
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const target = edges.get(JSON.stringify([context.parentURL, specifier]));
    if (!target) {
      blocked.push({ from: filename(context.parentURL), specifier });
      throw Object.assign(
        new Error("Unexpected dependency in detached consumer"),
        {
          code: "LC_UNEXPECTED_IMPORT",
        },
      );
    }
    const result = nextResolve(specifier, context);
    assert.equal(result.url, target);
    resolved.push({
      from: filename(context.parentURL),
      specifier,
      to: filename(result.url),
    });
    return result;
  },
  load(url, context, nextLoad) {
    assert.ok(allowsLoad.has(url), "only staged emitted code is loadable");
    const result = nextLoad(url, context);
    assert.equal(result.format, "module", "staged code must load as ESM");
    loaded.push(filename(url));
    return result;
  },
});

let report;
try {
  const { probeAuthored, probeMalformed } = await import(entry);
  const { original, expected, seeds, legacy, cases } = JSON.parse(
    readFileSync(new URL("./input.json", import.meta.url), "utf8"),
  );
  const bytes = ({ text, base64 }) => ({
    text,
    bytes: Buffer.from(base64, "base64"),
  });
  const result = await probeAuthored(
    bytes(original),
    bytes(expected),
    seeds,
    legacy,
  );
  assert.deepEqual(result.migratedDescriptor, JSON.parse(expected.text));
  const malformed = [];
  for (const row of cases) {
    const expected = { code: row.code, path: row.path, usableResult: false };
    const read = await probeMalformed(bytes(row), false);
    assert.deepEqual(read, expected, row.name);
    // Each supplied descriptor is v1 except the intentional version control.
    const migrated = await probeMalformed(bytes(row), true);
    assert.deepEqual(migrated, expected, row.name);
    malformed.push({
      name: row.name,
      inputHashes: row.inputHashes,
      read,
      migrated,
    });
  }
  assert.equal(resolved.length, 4);
  assert.equal(loaded.length, 3);
  assert.deepEqual(blocked, []);
  const good = { resolved: resolved.slice(), loaded: loaded.slice() };
  if (process.argv[2] === "plant") {
    await assert.rejects(import(planted), { code: "LC_UNEXPECTED_IMPORT" });
    assert.deepEqual(blocked, [
      { from: "planted-renderer.mjs", specifier: "three" },
    ]);
  }
  report = {
    ...result,
    malformed,
    trace: {
      node: process.version,
      flags: process.execArgv,
      globalsAbsent: [...globals, "navigator.gpu"],
      hostCrypto: "Web Crypto (Node built-in)",
      unavailable,
      unexported,
      ...good,
      plantedBlocked: blocked,
    },
  };
} finally {
  hooks.deregister();
}
process.stdout.write(JSON.stringify(report) + "\n");
