import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";
import { expectScreenshotFlower } from "../../../browser/pixel-content.ts";

const directory = process.argv[2];
if (!directory) throw new Error("Supply a new private output directory");
await mkdir(directory);
const browser = await chromium.launch({
  // Use full pinned Chromium, which ships DXC on Windows; not its headless shell.
  channel: "chromium",
  headless: true,
  args: [
    "--enable-gpu",
    "--enable-unsafe-webgpu",
    "--use-angle=d3d11",
    "--disable-software-rasterizer",
  ],
});
const receipt = {
  browser: browser.version(),
  node: process.version,
  errors: [],
};
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (error) => receipt.errors.push(error.message));
  await page.addInitScript(() => {
    const events = [];
    const gate = Promise.withResolvers();
    const emit = (kind, data = {}) =>
      events.push({ kind, ...data, milliseconds: performance.now() });
    let sequence = 0;
    const presentations = [];
    const inputs = [];
    const studioTextures = new WeakMap();
    window.lcObservedBakes = {
      events,
      presentations,
      inputs,
      release: gate.resolve,
    };
    const diagnostics = new EventTarget();
    window.__THREE_DEVTOOLS__ = diagnostics;
    let rendererId = 0;
    diagnostics.addEventListener("observe", ({ detail: renderer }) => {
      if (!renderer.domElement || !renderer.setRenderTarget) return;
      const context = ++rendererId;
      const targets = new WeakMap();
      const setTarget = renderer.setRenderTarget;
      renderer.setRenderTarget = function (target, ...args) {
        if (target && !targets.has(target.texture)) {
          const state = { context, disposed: 0 };
          targets.set(target.texture, state);
          target.addEventListener("dispose", () => state.disposed++);
        }
        return setTarget.call(this, target, ...args);
      };
      const render = renderer.render;
      renderer.render = function (scene, ...args) {
        const input = scene.material?.uniforms?.envMap?.value;
        if (input?.name === "Botanical studio radiance") {
          let state = studioTextures.get(input);
          if (!state) {
            state = { contexts: [], disposed: 0 };
            studioTextures.set(input, state);
            inputs.push(state);
            input.addEventListener("dispose", () => state.disposed++);
          }
          if (!state.contexts.includes(context)) state.contexts.push(context);
        }
        const seen = targets.get(scene.environment);
        const result = render.call(this, scene, ...args);
        if (seen && !presentations.includes(seen)) presentations.push(seen);
        return result;
      };
    });
    if (!navigator.gpu) return;
    const map = GPUBuffer.prototype.mapAsync;
    GPUBuffer.prototype.mapAsync = function (...args) {
      emit("readback", { bytes: this.size });
      return map.apply(this, args);
    };
    const request = navigator.gpu.requestAdapter.bind(navigator.gpu);
    navigator.gpu.requestAdapter = async (...args) => {
      const id = ++sequence;
      emit("request", { id });
      await gate.promise;
      const adapter = await request(...args);
      if (!adapter) {
        emit("no-adapter", { id });
        return adapter;
      }
      const { vendor, architecture, device, description, isFallbackAdapter } =
        adapter.info;
      emit("adapter", {
        id,
        vendor,
        architecture,
        device,
        description,
        isFallbackAdapter,
      });
      const requestDevice = adapter.requestDevice.bind(adapter);
      adapter.requestDevice = async (...options) => {
        try {
          const device = await requestDevice(...options);
          const destroy = device.destroy.bind(device);
          device.destroy = () => {
            emit("destroy", { id });
            return destroy();
          };
          emit("device", { id });
          return device;
        } catch (error) {
          emit("rejected", { id, error: String(error) });
          throw error;
        }
      };
      return adapter;
    };
  });
  await page.goto("http://localhost:1607/flower/rose/");
  const canvas = page.locator(".flower-canvas canvas");
  const observe = async (backend, artifact) => {
    await expect(canvas).toHaveAttribute("data-surface-detail", backend, {
      timeout: 30_000,
    });
    await expect(canvas).toHaveAttribute("data-lighting-backend", backend, {
      timeout: 30_000,
    });
    await expect(page.locator(".bloom-loader--overlay")).toHaveCount(0);
    const pixels = await canvas.screenshot({
      path: join(directory, `${artifact}.png`),
    });
    await expectScreenshotFlower(canvas, pixels, 0.01);
    return {
      sha256: createHash("sha256").update(pixels).digest("hex"),
      ...(await canvas.evaluate((node) => {
        const gl = node.getContext("webgl2");
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return {
          renderer: gl.getParameter(
            ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER,
          ),
          width: node.width,
          height: node.height,
          milliseconds: performance.now(),
        };
      })),
    };
  };
  try {
    receipt.first = await observe("webgl", "first-webgl");
    const events = () => page.evaluate(() => window.lcObservedBakes.events);
    await expect
      .poll(async () => (await events()).map(({ kind }) => kind))
      .toEqual(["request"]);
    await page.evaluate(() => window.lcObservedBakes.release());
    receipt.upgraded = await observe("vgpu", "upgraded");
    await canvas.evaluate((node) => {
      const lost = node.getContext("webgl2").getExtension("WEBGL_lose_context");
      if (!lost) throw new Error("Context loss extension is unavailable");
      lost.loseContext();
    });
    await expect(canvas).toHaveCount(0);
    await page
      .locator(".experience")
      .getByRole("button", { name: "Try 3D again" })
      .click();
    receipt.recovered = await observe("vgpu", "recovered");
    const sequence = (await events()).filter(({ kind }) =>
      ["request", "readback", "destroy"].includes(kind),
    );
    assert.deepEqual(
      sequence.map(({ kind }) => kind),
      ["request", "readback", "destroy", "request", "readback", "destroy"],
    );
    assert.deepEqual(
      sequence.filter(({ kind }) => kind === "destroy").map(({ id }) => id),
      [1, 2],
    );
    assert.ok(
      (await events())
        .filter(({ kind }) => kind === "adapter")
        .every(({ isFallbackAdapter }) => isFallbackAdapter === false),
    );
    const presentations = await page.evaluate(
      () => window.lcObservedBakes.presentations,
    );
    receipt.presentations = presentations;
    const first = presentations[0]?.context;
    assert.equal(
      presentations.filter(
        ({ context, disposed }) => context === first && disposed === 1,
      ).length,
      2,
    );
    assert.ok(
      presentations.some(
        ({ context, disposed }) => context !== first && disposed === 0,
      ),
    );
    const inputs = await page.evaluate(() => window.lcObservedBakes.inputs);
    receipt.studioSourceTextures = inputs;
    assert.equal(inputs.length, 4);
    assert.ok(
      inputs.every(
        ({ contexts, disposed }) => contexts.length === 1 && disposed === 1,
      ),
    );
    assert.deepEqual(receipt.errors, []);
    receipt.status = "complete";
  } finally {
    receipt.events = await page.evaluate(() => window.lcObservedBakes.events);
  }
} catch (error) {
  receipt.status = "failed";
  receipt.failure = String(error);
  throw error;
} finally {
  await browser.close();
  await writeFile(
    join(directory, "run.json"),
    `${JSON.stringify(receipt, null, 2)}\n`,
  );
}
