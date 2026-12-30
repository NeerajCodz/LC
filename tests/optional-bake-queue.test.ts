import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { createOptionalBakeQueue } from "../lib/gpu/bake-queue";

test("one-time tissue and studio bakes serialize and share results by id", async () => {
  const queue = createOptionalBakeQueue();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const order: string[] = [];
  const tissueData = { pixels: new Uint8Array([1, 2, 3, 255]), size: 1 };
  const studioData = {
    radiance: new Uint16Array([0x3c00]),
    width: 1,
    height: 1,
  };

  assert.equal(queue.getState("tissue"), "idle");
  assert.equal(queue.getState("studio"), "idle");
  const tissue = queue.queue("tissue", {
    supported: () => true,
    async run() {
      order.push("tissue starts");
      started.resolve();
      await release.promise;
      order.push("tissue finishes");
      return tissueData;
    },
  });
  const studio = queue.queue("studio", {
    supported: () => true,
    async run() {
      order.push("studio runs");
      return studioData;
    },
  });
  const duplicate = {
    supported: () => false,
    async run() {
      order.push("duplicate runs");
      return tissueData;
    },
  };
  assert.equal(queue.queue("tissue", duplicate), tissue);
  assert.equal(queue.getState("tissue"), "pending");
  assert.equal(queue.getState("studio"), "pending");
  await started.promise;
  assert.deepEqual(order, ["tissue starts"]);

  release.resolve();
  const tissueResult = await tissue;
  const studioResult = await studio;
  assert.ok(tissueResult.state === "complete");
  assert.equal(tissueResult.value, tissueData);
  assert.ok(studioResult.state === "complete");
  assert.equal(studioResult.value, studioData);
  assert.equal(queue.getState("tissue"), "complete");
  assert.equal(queue.getState("studio"), "complete");
  assert.equal(queue.queue("tissue", duplicate), tissue);
  assert.deepEqual(order, ["tissue starts", "tissue finishes", "studio runs"]);
});

test("cancelling a queued bake settles it before the active job and skips its work", async () => {
  const queue = createOptionalBakeQueue();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<Uint8Array>();
  const tissue = queue.queue("tissue", {
    supported: () => true,
    run() {
      started.resolve();
      return release.promise;
    },
  });
  await started.promise;
  let studioRuns = 0;
  const studioOptions = {
    supported: () => true,
    async run() {
      studioRuns++;
      return new Uint16Array([0x3c00]);
    },
  };
  const studio = queue.queue("studio", studioOptions);
  queue.cancel("studio");
  assert.equal(queue.getState("studio"), "cancelled");
  assert.deepEqual(await studio, { state: "cancelled" });
  assert.equal(queue.getState("tissue"), "pending");

  const data = new Uint8Array([255]);
  release.resolve(data);
  assert.deepEqual(await tissue, { state: "complete", value: data });
  assert.equal(queue.queue("studio", studioOptions), studio);
  await setImmediate();
  assert.equal(studioRuns, 0);
});

test("cancelling an active bake suppresses a late result without releasing its slot", async () => {
  const queue = createOptionalBakeQueue();
  const started = Promise.withResolvers<AbortSignal>();
  const release = Promise.withResolvers<void>();
  const order: string[] = [];
  const tissue = queue.queue("tissue", {
    supported: () => true,
    async run(signal) {
      order.push("tissue starts");
      started.resolve(signal);
      // Simulate work that must finish unwinding even after its signal aborts.
      await release.promise;
      order.push("tissue unwinds");
      return new Uint8Array([255]);
    },
  });
  const studio = queue.queue("studio", {
    supported: () => true,
    async run() {
      order.push("studio runs");
      return new Uint16Array([0x3c00]);
    },
  });
  const signal = await started.promise;
  queue.cancel("tissue");
  assert.equal(signal.aborted, true);
  assert.equal(queue.getState("tissue"), "cancelled");
  assert.deepEqual(await tissue, { state: "cancelled" });
  await setImmediate();
  assert.equal(queue.getState("studio"), "pending");
  assert.deepEqual(order, ["tissue starts"]);

  release.resolve();
  assert.deepEqual(await studio, {
    state: "complete",
    value: new Uint16Array([0x3c00]),
  });
  assert.deepEqual(order, ["tissue starts", "tissue unwinds", "studio runs"]);
  assert.equal(queue.getState("tissue"), "cancelled");
});

test("a rejected bake records its error without retrying or blocking the next job", async () => {
  const queue = createOptionalBakeQueue();
  const error = new Error("device lost");
  let tissueRuns = 0;
  const tissueOptions = {
    supported: () => true,
    async run(): Promise<Uint8Array> {
      tissueRuns++;
      throw error;
    },
  };
  const tissue = queue.queue("tissue", tissueOptions);
  const studio = queue.queue("studio", {
    supported: () => true,
    run: async () => new Uint16Array([0x3c00]),
  });

  const failure = await tissue;
  assert.ok(failure.state === "failed");
  assert.equal(failure.error, error);
  assert.equal(queue.getState("tissue"), "failed");
  assert.equal(queue.queue("tissue", tissueOptions), tissue);
  assert.deepEqual(await studio, {
    state: "complete",
    value: new Uint16Array([0x3c00]),
  });
  assert.equal(tissueRuns, 1);
});

test("unavailable capability is terminal and needs no GPU slot", async () => {
  const queue = createOptionalBakeQueue();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<Uint8Array>();
  const tissue = queue.queue("tissue", {
    supported: () => true,
    run() {
      started.resolve();
      return release.promise;
    },
  });
  await started.promise;
  let studioRuns = 0;
  const studioOptions = {
    supported: () => false,
    async run() {
      studioRuns++;
      return new Uint16Array([0x3c00]);
    },
  };
  const studio = queue.queue("studio", studioOptions);
  assert.deepEqual(await studio, { state: "unsupported" });
  assert.equal(queue.getState("studio"), "unsupported");
  assert.equal(queue.getState("tissue"), "pending");
  assert.equal(
    queue.queue("studio", { ...studioOptions, supported: () => true }),
    studio,
  );

  release.resolve(new Uint8Array([255]));
  await tissue;
  await setImmediate();
  assert.equal(studioRuns, 0);
});
