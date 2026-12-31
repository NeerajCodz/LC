import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { generateTissueMaps } from "../../../../scripts/tissue-maps.mjs";

const playwrightVersion = "1.65.0-alpha-2026-10-08";
const threeVersion = "0.185.0";
const read = (url) => readFileSync(url, "utf8");
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const fromTest = createRequire(import.meta.resolve("@playwright/test"));
const fromPlaywright = createRequire(fromTest.resolve("playwright"));
const threeEntry = new URL(import.meta.resolve("three"));
assert.equal(fromTest("playwright/package.json").version, playwrightVersion);
assert.equal(fromPlaywright("playwright-core/package.json").version, playwrightVersion);
assert.equal(JSON.parse(read(new URL("../package.json", threeEntry))).version, threeVersion);
const { chromium, webkit } = fromTest("playwright");

const recipeText = read(new URL("recipe.json", import.meta.url));
const recipe = JSON.parse(recipeText);
const adapterText = read(new URL(
  "../../../../packages/three/src/materials/tissue-map-resources.mts",
  import.meta.url,
));
const maps = generateTissueMaps(recipe);
const { version, channels, levels } = maps.manifest;
const cpuOnly = channels.filter(({ format }) => format === "float64-le").map(({ name }) => name);
const supported = channels.filter(({ format }) => format !== "float64-le").map(({ name }) => name);
assert.deepEqual([...cpuOnly].sort(), ["displacementMeters", "thicknessMeters"]);
assert.equal(supported.length, 17);

// Only generated plane bytes and the descriptors required by the adapter enter the page.
const payload = {
  manifest: {
    version,
    channels,
    levels: levels.map(({ mip, width, height }) => ({ mip, width, height })),
  },
  supported,
  cpuOnly: cpuOnly.map((name) => [name, recipe.probes[name]]),
  planes: channels.map(({ name }) => [name, levels.map(({ mip }) =>
    Buffer.from(maps.copy(name, mip)).toString("base64"),
  )]),
};

const origin = "https://mat-002.invalid";
const routes = new Map([
  [`${origin}/`, {
    contentType: "text/html",
    body: `<!doctype html><meta charset="utf-8"><title>MAT-002 WebGL replay</title>
<link rel="icon" href="data:,">
<script type="importmap">{"imports":{"three":"/three.module.js"}}</script><body></body>`,
  }],
  [`${origin}/adapter.mjs`, {
    contentType: "text/javascript",
    body: stripTypeScriptTypes(adapterText),
  }],
  [`${origin}/three.module.js`, { contentType: "text/javascript", body: read(threeEntry) }],
  [`${origin}/three.core.js`, {
    contentType: "text/javascript",
    body: read(new URL("three.core.js", threeEntry)),
  }],
]);

async function verifyInPage({ manifest, supported, cpuOnly, planes }) {
  const { WebGLRenderer, DataTexture } = await import(new URL("/three.module.js", location.href).href);
  const { acquireTissueMapTexture } = await import(new URL("/adapter.mjs", location.href).href);
  const require = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const expectRejection = (action, Type, message) => {
    try {
      action();
    } catch (error) {
      require(error instanceof Type && error.message === message,
        `Expected ${message}; received ${error}`);
      return;
    }
    throw new Error(`Expected rejection: ${message}`);
  };
  const bytes = new Map(planes.map(([name, mips]) => [name, mips.map((base64) =>
    Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)),
  )]));
  const maps = { manifest, copy: (name, mip = 0) => bytes.get(name)[mip].slice() };
  const owners = ["A", "B"].map((label) => {
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    const renderer = new WebGLRenderer({ canvas });
    const gl = renderer.getContext();
    require(gl instanceof WebGL2RenderingContext, `${label}: no WebGL2 context`);
    return { label, canvas, renderer, gl, baseline: renderer.info.memory.textures, entries: [] };
  });
  const [a, b] = owners;
  require(a.gl !== b.gl, "Renderers share a WebGL context");
  const acquire = ({ renderer }, name) => acquireTissueMapTexture(renderer, maps, name);
  const observe = ({ label, renderer, gl, baseline, entries }, count, stage) => {
    require(!gl.isContextLost(), `${label}: context lost at ${stage}`);
    const three = renderer.info.memory.textures - baseline;
    const native = entries.filter(({ handle }) => gl.isTexture(handle)).length;
    require(three === count && native === count,
      `${label}: ${stage}: expected ${count} tissue textures; Three=${three}, WebGL=${native}`);
    const error = gl.getError();
    require(error === gl.NO_ERROR, `${label}: ${stage}: WebGL error ${error}`);
    return { three, native };
  };

  const cpuBefore = cpuOnly.map(([name, value]) => manifest.levels.map(({ mip }) => {
    const data = maps.copy(name, mip);
    require(new DataView(data.buffer).getFloat64(0, true) === value,
      `${name} mip ${mip}: missing authored Float64 value`);
    return data;
  }));
  for (const owner of owners) {
    for (const [name] of cpuOnly) {
      expectRejection(() => acquire(owner, name), RangeError,
        `MAT-002: no exact WebGL texture encoding for ${name}`);
    }
    observe(owner, 0, "CPU-only rejections");
    for (const name of supported) {
      const first = acquire(owner, name);
      const second = acquire(owner, name);
      const { texture } = first;
      require(texture instanceof DataTexture && texture === second.texture,
        `${owner.label}: ${name} leases do not share a real DataTexture`);
      require(texture.mipmaps.length === manifest.levels.length,
        `${owner.label}: ${name} lacks the authored mip chain`);
      // This native handle lookup is specific to the pinned Three revision.
      const handle = owner.renderer.properties.get(texture).__webglTexture;
      require(handle instanceof WebGLTexture && owner.gl.isTexture(handle),
        `${owner.label}: ${name} was not allocated by WebGL`);
      owner.entries.push({ first, second, handle });
    }
  }
  const entries = [...a.entries, ...b.entries];
  require(new Set(entries.map(({ first }) => first.texture)).size === entries.length,
    "A DataTexture is shared across planes or contexts");
  require(new Set(entries.map(({ handle }) => handle)).size === entries.length,
    "A native handle is shared across planes or contexts");

  const count = supported.length;
  const allocated = owners.map((owner) => observe(owner, count, "after acquire"));
  for (const { first } of a.entries) {
    first.release();
    first.release();
  }
  const aWithSecondLeases = observe(a, count, "after releasing first leases twice");
  for (const { second } of a.entries) second.release();
  const aReleased = observe(a, 0, "after last release");
  const bAfterARelease = observe(b, count, "after A released its textures");

  // Verify loss only after A's release is proven on a still-live context.
  const loss = a.gl.getExtension("WEBGL_lose_context");
  require(loss, "A: WEBGL_lose_context unavailable");
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("A: no webglcontextlost event")), 5000);
    a.canvas.addEventListener("webglcontextlost", () => {
      clearTimeout(timeout);
      resolve();
    }, { once: true });
    loss.loseContext();
  });
  require(a.gl.isContextLost(), "A: context loss was not observable");
  for (const name of [supported[0], ...cpuOnly.map(([name]) => name)]) {
    expectRejection(() => acquire(a, name), Error, "MAT-002: WebGL context is lost");
  }
  cpuOnly.forEach(([name], index) => {
    for (const { mip } of manifest.levels) {
      const before = cpuBefore[index][mip];
      const after = maps.copy(name, mip);
      require(after.length === before.length && after.every((byte, i) => byte === before[i]),
        `${name} mip ${mip}: CPU bytes changed after context loss`);
    }
  });
  const bAfterALoss = observe(b, count, "after A lost its context");
  for (const { first, second } of b.entries) {
    first.release();
    second.release();
  }
  const bReleased = observe(b, 0, "after last release");
  for (const { renderer } of owners) renderer.dispose();

  return { allocated, aWithSecondLeases, aReleased, bAfterARelease, bAfterALoss, bReleased };
}

const browsers = [];
for (const [engine, browserType, args] of [
  ["chromium", chromium, ["--enable-unsafe-swiftshader"]],
  ["webkit", webkit, []],
]) {
  try {
    const browser = await browserType.launch({ headless: true, args });
    try {
      const context = await browser.newContext({ serviceWorkers: "block" });
      const unexpected = [];
      await context.route("**/*", (route) => {
        const url = route.request().url();
        const response = routes.get(url);
        if (response) return route.fulfill(response);
        unexpected.push(url);
        return route.abort();
      });
      const page = await context.newPage();
      await page.goto(`${origin}/`);
      const lifecycle = await page.evaluate(verifyInPage, payload);
      assert.deepEqual(unexpected, [], "Unexpected request in isolated replay");
      browsers.push({ engine, version: browser.version(), lifecycle });
    } finally {
      await browser.close();
    }
  } catch (error) {
    throw new Error(`MAT-002 WebGL replay failed in ${engine}`, { cause: error });
  }
}

console.log(JSON.stringify({
  scope: "isolated WebGL2 tissue texture lifetime; no sampling or GPU parity",
  node: process.version,
  three: threeVersion,
  playwright: playwrightVersion,
  recipeSha256: sha256(recipeText),
  adapterSha256: sha256(adapterText),
  supportedPlanes: supported,
  cpuOnlyPlanes: cpuOnly,
  authoredMipLevels: levels.length,
  browsers,
}, null, 2));
