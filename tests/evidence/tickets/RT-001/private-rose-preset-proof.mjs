// Copy to a detached consumer with the two private Rose packs and Three 0.185.0.
// Run from that consumer: node --test private-rose-preset-proof.mjs
// Set LC_ROSE_PRESET_RECEIPT=1 to emit a private JSON receipt to stdout.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { registerHooks } from "node:module";
import { relative, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const seed = 1234;
const request = { species: "rose", seed, capability: "three-scene-presets" };

class RosePresetUnsupportedError extends RangeError {
  name = "RosePresetUnsupportedError";
}

// Admission only: the caller owns the attached study after attach succeeds.
async function loadRosePreset({ species, seed, capability, signal }) {
  signal?.throwIfAborted();
  if (species !== "rose") throw new RosePresetUnsupportedError("Use species rose");
  if (seed !== 1234) throw new RosePresetUnsupportedError("Use Rose seed 1234");
  if (capability !== "three-scene-presets") {
    throw new RosePresetUnsupportedError("Use three-scene-presets; this host provides no renderer or motion");
  }
  const { createRoseStudyHost } = await import("@lc/three/rose");
  signal?.throwIfAborted();
  return {
    attach(scene) {
      signal?.throwIfAborted();
      const study = createRoseStudyHost({ seed, bloom: 0 });
      try {
        study.attach(scene);
      } catch (error) {
        study.dispose();
        throw error;
      }
      return {
        root: study.root,
        step(elapsedSeconds) {
          if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0) {
            throw new RangeError("Pass nonnegative finite elapsed seconds");
          }
          // This consumer's clock selects authored keys, not simulated states.
          study.setBloom(elapsedSeconds < 1 ? 0 : elapsedSeconds < 2 ? 0.5 : 1);
        },
        dispose: study.dispose,
      };
    },
  };
}

const nearby = (entry, filename) => new URL(filename, entry).href;

function observeModules(onLoad) {
  const consumer = realpathSync(process.cwd());
  const adapter = import.meta.resolve("@lc/three/rose");
  const species = import.meta.resolve("@lc/species/rose");
  const three = import.meta.resolve("three");
  const host = nearby(adapter, "study-host.mjs");
  const model = nearby(species, "index.mjs");
  const head = nearby(species, "head.mjs");
  const vegetation = nearby(species, "vegetation.mjs");
  const graph = nearby(species, "graph.mjs");
  const core = nearby(three, "three.core.js");
  const edges = new Map([
    [import.meta.url, new Map([["@lc/three/rose", adapter], ["@lc/species/rose", species], ["three", three]])],
    [adapter, new Map([["./study-host.mjs", host]])],
    [host, new Map([["@lc/species/rose", species], ["three", three]])],
    [species, new Map([["./index.mjs", model], ["./vegetation.mjs", vegetation]])],
    [model, new Map([["./head.mjs", head], ["./vegetation.mjs", vegetation], ["./graph.mjs", graph]])],
    [three, new Map([["./three.core.js", core]])],
    ...[head, vegetation, graph, core].map((url) => [url, new Map()]),
  ]);
  const files = new Map([...edges.keys()].filter((url) => url !== import.meta.url).map((url) => {
    const path = relative(consumer, fileURLToPath(url));
    assert.ok(path.startsWith(`node_modules${sep}`), `Not inside the detached install: ${path}`);
    return [url, path.replaceAll(sep, "/")];
  }));
  const describe = (from, specifier, to) => JSON.stringify([files.get(from) ?? "consumer", specifier, files.get(to)]);
  const expected = new Set([...edges].flatMap(([from, targets]) =>
    [...targets].map(([specifier, to]) => describe(from, specifier, to))));
  const resolved = new Set();
  const loaded = new Map();
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const targets = edges.get(context.parentURL);
      if (!targets) return nextResolve(specifier, context);
      const target = targets.get(specifier);
      assert.ok(target, `Unexpected dependency ${specifier} from ${context.parentURL}`);
      const result = nextResolve(specifier, context);
      assert.equal(result.url, target);
      resolved.add(describe(context.parentURL, specifier, result.url));
      return result;
    },
    load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      const path = files.get(url);
      if (!path) return result;
      assert.equal(result.format, "module", path);
      const payload = result.source instanceof ArrayBuffer ? Buffer.from(result.source) : result.source;
      const sha256 = createHash("sha256").update(payload).digest("hex");
      loaded.set(path, sha256);
      if (url === adapter) onLoad(); // The native loader already read the real entry bytes.
      return result;
    },
  });
  return { expected, files, resolved, loaded, hooks };
}

// Three r185 assigns sequential IDs. Sentinels detect even transient native allocations.
function allocationMarker({ Object3D, BufferGeometry, MeshStandardMaterial }) {
  const geometry = new BufferGeometry();
  const material = new MeshStandardMaterial();
  const marker = [new Object3D().id, geometry.id, material.id];
  geometry.dispose();
  material.dispose();
  return marker;
}

function observeDisposal(resources) {
  return resources.map((resource) => {
    let count = 0;
    resource.addEventListener("dispose", () => count++);
    return () => count;
  });
}

function expectDisposal(observers, count) {
  for (const observe of observers) assert.equal(observe(), count);
}

const guard = "hmgrasv";
const vertex = 38 * 49 + 24;
const epsilon = 2e-8;

function observePose(root, Mesh) {
  const meshes = [];
  root.traverse((object) => { if (object instanceof Mesh) meshes.push(object); });
  const geometries = [...new Set(meshes.map(({ geometry }) => geometry))];
  const materials = [...new Set(meshes.map(({ material }) => material))];
  assert.equal(meshes.length, 67);
  assert.equal(geometries.length, 67);
  assert.equal(materials.length, 6);
  return { stem: root.children[0], geometries, materials, disposal: observeDisposal(geometries) };
}

function checkVertex(root, { Mesh, Vector3 }, expected) {
  const petal = root.getObjectByName(guard);
  assert.ok(petal instanceof Mesh);
  root.updateWorldMatrix(true, true);
  const actual = new Vector3().fromBufferAttribute(petal.geometry.getAttribute("position"), vertex)
    .applyMatrix4(petal.matrixWorld);
  assert.ok(actual.distanceTo(expected) <= epsilon, `Guard vertex ${actual.toArray()} != ${expected.toArray()}`);
}

test("detached original Rose preset host admits, steps and disposes only supported studies", async () => {
  for (const global of ["window", "document", "HTMLCanvasElement", "OffscreenCanvas"]) {
    assert.equal(global in globalThis, false, global);
  }
  let coldAbort;
  let first;
  let peer;
  const { expected, files, resolved, loaded, hooks } = observeModules(() => {
    assert.ok(coldAbort, "The adapter must remain cold until the in-flight case");
    coldAbort.controller.abort(coldAbort.reason);
  });
  try {
    // Warm and trace the caller's Three peer, not either LC package.
    const three = await import("three");
    assert.equal(three.REVISION, "185");
    const scene = new three.Scene();
    let additions = 0;
    scene.addEventListener("childadded", () => additions++);
    async function withoutSceneWork(operation) {
      const before = allocationMarker(three);
      const previousAdditions = additions;
      const previousChildren = [...scene.children];
      await operation();
      const delta = allocationMarker(three).map((id, i) => id - before[i] - 1);
      assert.deepEqual(delta, [0, 0, 0]);
      assert.equal(additions, previousAdditions);
      assert.deepEqual(scene.children, previousChildren);
      return delta;
    }
    const beforeRequests = resolved.size;
    await withoutSceneWork(async () => {
      for (const [change, message] of [
        [{ species: "tulip" }, "Use species rose"],
        [{ seed: 1235 }, "Use Rose seed 1234"],
        [{ capability: "webgl2-renderer" }, "Use three-scene-presets; this host provides no renderer or motion"],
      ]) {
        await assert.rejects(loadRosePreset({ ...request, ...change }), { name: "RosePresetUnsupportedError", message });
      }
      const signal = AbortSignal.abort();
      await assert.rejects(loadRosePreset({ ...request, signal }), (error) => error === signal.reason);
    });
    assert.equal(resolved.size, beforeRequests, "Preflight must not even request an LC import");

    const controller = new AbortController();
    const reason = new DOMException("Abort while loading the native Rose entry", "AbortError");
    coldAbort = { controller, reason };
    const inFlightAllocations = await withoutSceneWork(async () => {
      await assert.rejects(loadRosePreset({ ...request, signal: controller.signal }), (error) => error === reason);
    });
    assert.equal(controller.signal.reason, reason);
    coldAbort = undefined;

    const late = new AbortController();
    const lateAllocations = await withoutSceneWork(async () => {
      const ready = await loadRosePreset({ ...request, signal: late.signal });
      late.abort();
      assert.throws(() => ready.attach(scene), (error) => error === late.signal.reason);
    });
    const ready = await loadRosePreset(request);
    const { evaluateRose } = await import("@lc/species/rose");
    const reference = [0, 0.5, 1].map((bloom) => {
      const petal = evaluateRose({ seed, bloom }).meshes.find(({ id }) => id === guard);
      assert.ok(petal);
      return new three.Vector3().fromArray(petal.positions, vertex * 3);
    });
    assert.ok(reference[0].distanceTo(reference[1]) > 0.001);
    assert.ok(reference[1].distanceTo(reference[2]) > 0.001);

    first = ready.attach(scene);
    peer = ready.attach(scene);
    assert.equal(first.root.parent, scene);
    assert.equal(peer.root.parent, scene);
    assert.notEqual(first.root, peer.root);
    const bud = observePose(first.root, three.Mesh);
    const independent = observePose(peer.root, three.Mesh);
    const owned = observeDisposal(bud.materials);
    const peerOwned = observeDisposal(independent.materials);
    assert.ok(bud.geometries.every((item) => !independent.geometries.includes(item)));
    assert.ok(bud.materials.every((item) => !independent.materials.includes(item)));

    first.step(0);
    first.step(0.999);
    checkVertex(first.root, three, reference[0]);
    assert.equal(first.root.children[0], bud.stem);
    expectDisposal(bud.disposal, 0);
    first.step(1);
    checkVertex(first.root, three, reference[1]);
    expectDisposal(bud.disposal, 1);
    const half = observePose(first.root, three.Mesh);
    first.step(1.999);
    assert.equal(first.root.children[0], half.stem);
    checkVertex(first.root, three, reference[1]);
    expectDisposal(half.disposal, 0);
    first.step(2);
    checkVertex(first.root, three, reference[2]);
    expectDisposal(half.disposal, 1);
    const open = observePose(first.root, three.Mesh);
    assert.equal(first.root.parent, scene);
    assert.equal(peer.root.children[0], independent.stem);
    checkVertex(peer.root, three, reference[0]);
    expectDisposal(independent.disposal, 0);
    expectDisposal(owned, 0);
    expectDisposal(peerOwned, 0);

    first.dispose();
    first.dispose();
    assert.equal(first.root.parent, null);
    assert.deepEqual(first.root.children, []);
    assert.equal(peer.root.parent, scene);
    assert.equal(peer.root.children[0], independent.stem);
    checkVertex(peer.root, three, reference[0]);
    expectDisposal(open.disposal, 1);
    expectDisposal(owned, 1);
    expectDisposal(independent.disposal, 0);
    expectDisposal(peerOwned, 0);
    peer.dispose();
    assert.equal(peer.root.parent, null);
    assert.deepEqual(scene.children, []);
    expectDisposal(independent.disposal, 1);
    expectDisposal(peerOwned, 1);
    for (const pose of [bud, half, open]) expectDisposal(pose.disposal, 1);
    assert.equal(additions, 2);

    assert.deepEqual(resolved, expected);
    assert.deepEqual(new Set(loaded.keys()), new Set(files.values()));
    if (process.env.LC_ROSE_PRESET_RECEIPT === "1") {
      console.log(JSON.stringify({
        scope: "Private original Rose CPU scene presets; no RT-001 or QA signoff",
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        three: three.REVISION,
        seed,
        presetSteps: [[0, 0], [1, 0.5], [2, 1]],
        guardVertex: { organ: guard, vertex, epsilon, positions: reference.map((point) => point.toArray()) },
        rejected: ["unsupported species", "unsupported seed", "unavailable renderer", "pre-abort", "cold ESM abort", "late attach abort"],
        allocationOrder: ["Object3D", "BufferGeometry", "Material"],
        inFlightAllocations,
        lateAllocations,
        sceneAdditions: additions,
        importEdges: [...resolved].sort().map((edge) => JSON.parse(edge)),
        emittedSha256: Object.fromEntries([...loaded].sort()),
      }));
    }
  } finally {
    hooks.deregister();
    first?.dispose();
    peer?.dispose();
  }
});
