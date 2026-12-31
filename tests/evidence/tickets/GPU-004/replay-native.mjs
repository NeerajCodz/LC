import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { init as createGpuHost, effect, target } from "vgpu/node";
import { createOptionalBakeQueue } from "../../../../lib/gpu/bake-queue.ts";
import { renderTissue } from "../../../../lib/gpu/render-tissue.ts";
import { renderStudio } from "../../../../lib/gpu/render-studio.ts";

const tissueShader = new URL(
  "../../../../lib/gpu/shaders/petal-tissue.wgsl",
  import.meta.url,
);
const studioShader = new URL(
  "../../../../lib/gpu/shaders/studio-lighting.wgsl",
  import.meta.url,
);
const log = (event, details = {}) =>
  console.log(JSON.stringify({ event, ...details }));
const source = (url) => readFile(url, "utf8");

async function withDevice(id, signal, work) {
  let gpu;
  try {
    signal.throwIfAborted();
    gpu = await createGpuHost();
    log("device", { id, adapter: gpu.adapter });
    signal.throwIfAborted();
    return await work(gpu);
  } finally {
    if (gpu) {
      gpu.dispose();
      log("disposed", { id });
    }
  }
}

async function successReplay() {
  const queue = createOptionalBakeQueue();
  const starts = { tissue: 0, studio: 0 };
  const order = [];
  const published = [];
  function job(id, shader, render) {
    return {
      supported: () => true,
      run: async (signal) => {
        starts[id]++;
        order.push(`${id}:start`);
        log("start", { scenario: "success", id });
        try {
          signal.throwIfAborted();
          const code = await source(shader);
          signal.throwIfAborted();
          return await withDevice(id, signal, async (gpu) => {
            const pixels = await render(gpu, code);
            signal.throwIfAborted();
            return pixels;
          });
        } finally {
          order.push(`${id}:end`);
          log("end", { scenario: "success", id });
        }
      },
    };
  }
  const tissue = queue.queue(
    "tissue",
    job("tissue", tissueShader, (gpu, code) => renderTissue(gpu, code, 256)),
  );
  const studio = queue.queue(
    "studio",
    job("studio", studioShader, (gpu, code) =>
      renderStudio(gpu, code, 256, 128),
    ),
  );
  assert.strictEqual(
    queue.queue("tissue", {
      supported: () => true,
      run: () => {
        throw new Error("duplicate ran");
      },
    }),
    tissue,
  );
  assert.strictEqual(
    queue.queue("studio", {
      supported: () => true,
      run: () => {
        throw new Error("duplicate ran");
      },
    }),
    studio,
  );
  for (const [id, promise, length] of [
    ["tissue", tissue, 256 * 256 * 4],
    ["studio", studio, 256 * 128 * 4],
  ]) {
    const result = await promise;
    if (result.state === "failed") throw result.error;
    assert.equal(result.state, "complete", `${id} did not complete`);
    assert.equal(result.value.length, length);
    published.push(id);
    log("published", { scenario: "success", id, elements: length });
  }
  assert.deepEqual(starts, { tissue: 1, studio: 1 });
  assert.deepEqual(order, [
    "tissue:start",
    "tissue:end",
    "studio:start",
    "studio:end",
  ]);
  assert.deepEqual(published, ["tissue", "studio"]);
}

async function queuedCancellation() {
  const queue = createOptionalBakeQueue();
  let release;
  let started;
  const startedPromise = new Promise((resolve) => {
    started = resolve;
  });
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let ran = false;
  const active = queue.queue("tissue", {
    supported: () => true,
    run: async () => {
      started();
      await gate;
      return "done";
    },
  });
  const queued = queue.queue("studio", {
    supported: () => true,
    run: async () => {
      ran = true;
      return "unexpected";
    },
  });
  await startedPromise;
  queue.cancel("studio");
  assert.equal((await queued).state, "cancelled");
  release();
  assert.equal((await active).state, "complete");
  assert.equal(ran, false);
  log("queued-cancel", { state: queue.getState("studio"), ran });
}

async function activeCancellation() {
  const queue = createOptionalBakeQueue();
  let finishCleanup;
  const cleaned = new Promise((resolve) => {
    finishCleanup = resolve;
  });
  let published = false;
  let sawAbort = false;
  let readStarted = false;
  let cleanupError;
  const resultPromise = queue.queue("tissue", {
    supported: () => true,
    run: async (signal) => {
      log("start", { scenario: "active-cancel", id: "tissue" });
      try {
        signal.throwIfAborted();
        const code = await source(tissueShader);
        signal.throwIfAborted();
        return await withDevice("active-cancel:tissue", signal, async (gpu) => {
          const output = target(gpu, {
            size: [256, 256],
            format: "rgba8unorm",
            label: "Cancellation replay",
          });
          const tissue = effect(gpu, code, { label: "Cancellation replay" });
          await tissue.compile(output);
          signal.throwIfAborted();
          tissue.draw(output);
          const readback = output.read();
          readStarted = true;
          queue.cancel("tissue");
          sawAbort = signal.aborted;
          // vgpu read() has no AbortSignal; drain it before disposing the device.
          const pixels = await readback;
          signal.throwIfAborted();
          return pixels;
        });
      } catch (error) {
        if (!signal.aborted || error !== signal.reason) cleanupError = error;
        throw error;
      } finally {
        log("end", { scenario: "active-cancel", id: "tissue" });
        finishCleanup();
      }
    },
  });
  const result = await resultPromise;
  if (result.state === "complete") published = true;
  await cleaned;
  if (cleanupError) throw cleanupError;
  assert.equal(result.state, "cancelled");
  assert.equal(readStarted, true);
  assert.equal(sawAbort, true);
  assert.equal(published, false);
  log("active-cancel", {
    state: result.state,
    readStarted,
    sawAbort,
    published,
  });
}

async function controls() {
  const queue = createOptionalBakeQueue();
  let ran = false;
  const unsupported = await queue.queue("tissue", {
    supported: () => false,
    run: async () => {
      ran = true;
    },
  });
  assert.equal(unsupported.state, "unsupported");
  assert.equal(ran, false);
  log("unsupported-control", { state: unsupported.state, ran });
  const failure = new Error("intentional failure control");
  const failed = await queue.queue("studio", {
    supported: () => true,
    run: async () => {
      throw failure;
    },
  });
  assert.equal(failed.state, "failed");
  assert.strictEqual(failed.error, failure);
  log("failure-control", { state: failed.state, message: failure.message });
}

try {
  await successReplay();
  await queuedCancellation();
  await activeCancellation();
  await controls();
  log("replay-complete");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
