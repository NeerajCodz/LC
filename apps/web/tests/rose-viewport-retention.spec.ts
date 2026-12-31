import { expect, test, type Page } from "@playwright/test";
import {
  bloomStage,
  canvasName,
  closeUpToggle,
  expectPaintedRose,
  observePageErrors,
  roseRoute,
} from "./rose-route-fixture";

type ViewportSample = {
  contexts: number;
  context: number | null;
  draws: number;
  canvasChanges: number;
  statusesAdded: number;
};

type ViewportProbeWindow = typeof window & {
  roseViewportProbe: {
    read(canvas?: Element): ViewportSample;
    watch(canvas: Element): void;
  };
};

function readViewportProbe(canvas: Element) {
  return (window as ViewportProbeWindow).roseViewportProbe.read(canvas);
}

function settleViewport(page: Page) {
  // Allow layout, observer delivery, and any queued demand render to run.
  return page.evaluate(() => {
    const { promise, resolve } = Promise.withResolvers<void>();
    let frames = 4;
    function nextFrame() {
      if (--frames === 0) resolve();
      else requestAnimationFrame(nextFrame);
    }
    requestAnimationFrame(nextFrame);
    return promise;
  });
}

test("Rose starts in view and resumes the same renderer and pose after offscreen resize", async ({
  page,
}, info) => {
  const errors = observePageErrors(page);
  const viewport = page.viewportSize()!;
  const shortViewport = { ...viewport, height: 160 };
  await page.setViewportSize(shortViewport);
  await page.addInitScript(() => {
    type GL = WebGLRenderingContext | WebGL2RenderingContext;
    const contexts = new Map<GL, { id: number; draws: number }>();
    let canvasChanges = 0;
    let statusesAdded = 0;
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        const context = Reflect.apply(getContext, this, [type, ...args]);
        if (
          context &&
          (type === "webgl2" ||
            type === "webgl" ||
            type === "experimental-webgl") &&
          !contexts.has(context)
        ) {
          contexts.set(context, { id: contexts.size + 1, draws: 0 });
        }
        return context;
      },
    });

    const prototype = WebGL2RenderingContext.prototype;
    const { drawArrays, drawElements } = prototype;
    prototype.drawArrays = function (mode, first, count) {
      drawArrays.call(this, mode, first, count);
      const context = contexts.get(this);
      if (context && count > 0) context.draws++;
    };
    prototype.drawElements = function (mode, count, type, offset) {
      drawElements.call(this, mode, count, type, offset);
      const context = contexts.get(this);
      if (context && count > 0) context.draws++;
    };

    (window as ViewportProbeWindow).roseViewportProbe = {
      read(canvas) {
        let current;
        for (const [context, sample] of contexts) {
          if (context.canvas === canvas) {
            current = sample;
            break;
          }
        }
        return {
          contexts: contexts.size,
          context: current?.id ?? null,
          draws: current?.draws ?? 0,
          canvasChanges,
          statusesAdded,
        };
      },
      watch(canvas) {
        const status = '[role="status"]';
        // Observe even a short-lived replacement canvas or restarted loader.
        new MutationObserver((records) => {
          for (const { addedNodes, removedNodes } of records) {
            for (const node of addedNodes) {
              if (!(node instanceof Element)) continue;
              if (node.matches("canvas") || node.querySelector("canvas")) {
                canvasChanges++;
              }
              if (node.matches(status) || node.querySelector(status)) {
                statusesAdded++;
              }
            }
            for (const node of removedNodes) {
              if (node.contains(canvas)) canvasChanges++;
            }
          }
        }).observe(document, { childList: true, subtree: true });
      },
    };
  });

  const response = await page.goto(roseRoute);
  expect(response?.status()).toBe(200);
  const frame = page.locator("[data-rose-study-frame]");
  const canvas = page.getByRole("img", { name: canvasName, exact: true });
  const stage = bloomStage(page);
  const toggle = closeUpToggle(page);
  const status = frame.getByRole("status");
  const activateToggle = () =>
    info.project.use.hasTouch ? toggle.tap() : toggle.click();

  await expect(frame).toBeAttached();
  expect(
    await frame.evaluate((element) => element.getBoundingClientRect().top),
  ).toBeGreaterThan(shortViewport.height);
  expect(
    await page.evaluate(
      () => (window as ViewportProbeWindow).roseViewportProbe.read().contexts,
    ),
  ).toBe(0);

  // Scroll only the controls into view. A successful React interaction proves
  // the page is hydrated while the studio is still below the fold.
  await toggle.evaluate((button) => {
    const bottom = button.getBoundingClientRect().bottom + window.scrollY;
    window.scrollTo(0, Math.ceil(bottom - window.innerHeight + 4));
  });
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await expect(frame).not.toBeInViewport();
  await activateToggle();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await stage.selectOption({ label: "Half-open" });
  await expect(stage).toHaveValue("0.5");
  await settleViewport(page);
  await expect(frame).not.toBeInViewport();
  expect(
    await page.evaluate(
      () => (window as ViewportProbeWindow).roseViewportProbe.read().contexts,
    ),
  ).toBe(0);

  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toBeInViewport();
  const original = await canvas.elementHandle();
  const read = () => original.evaluate(readViewportProbe);
  await expect.poll(async () => (await read()).draws).toBeGreaterThan(0);
  const firstDraw = await read();
  expect(firstDraw).toMatchObject({ contexts: 1, context: 1 });

  // A locator screenshot can scroll the page; only use it after native draws
  // have been observed in view, never to test whether a hidden frame is idle.
  await page.setViewportSize(viewport);
  await expect(frame).toBeInViewport();
  const first = await expectPaintedRose(canvas);
  await expect(status).toHaveCount(0);
  await original.evaluate((element) => {
    (window as ViewportProbeWindow).roseViewportProbe.watch(element);
  });
  await activateToggle();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const full = await expectPaintedRose(canvas, { "first close-up": first });
  await activateToggle();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const selected = await expectPaintedRose(
    canvas,
    {
      "first Half-open close-up": {
        screenshot: first.screenshot,
        samePose: true,
      },
      "full Half-open": full,
    },
    { fullCrown: full.crown },
  );

  await page.setViewportSize(shortViewport);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(frame).not.toBeInViewport();
  await settleViewport(page);
  const paused = await read();
  expect(paused).toMatchObject({
    contexts: 1,
    context: firstDraw.context,
    canvasChanges: 0,
    statusesAdded: 0,
  });

  const retainedCanvas = () =>
    canvas.evaluate((element, before) => element === before, original);
  async function expectPaused() {
    await expect(frame).not.toBeInViewport();
    await settleViewport(page);
    expect(await read()).toEqual(paused);
    expect(await retainedCanvas()).toBe(true);
    await expect(stage).toHaveValue("0.5");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(status).toHaveCount(0);
  }

  await page.evaluate(() => window.scrollTo(0, 48));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(48);
  await expectPaused();

  const frameWidth = () =>
    frame.evaluate((element) => element.getBoundingClientRect().width);
  const originalWidth = await frameWidth();
  await page.setViewportSize({
    width: Math.min(viewport.width - 48, 560),
    height: 192,
  });
  await expect.poll(frameWidth).toBeLessThan(originalWidth);
  await expectPaused();
  await page.setViewportSize(shortViewport);
  await expect.poll(frameWidth).toBe(originalWidth);
  await expectPaused();

  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toBeInViewport();
  await expect.poll(async () => (await read()).draws).toBeGreaterThan(paused.draws);
  const resumed = await read();
  expect(resumed).toEqual({ ...paused, draws: resumed.draws });
  await expect(stage).toHaveValue("0.5");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(await retainedCanvas()).toBe(true);
  await page.setViewportSize(viewport);
  await expect(frame).toBeInViewport();
  const repainted = await expectPaintedRose(canvas, {
    "pre-scroll Half-open close-up": {
      screenshot: selected.screenshot,
      samePose: true,
    },
    "full Half-open": full,
  });
  const painted = await read();
  expect(painted).toEqual({ ...resumed, draws: painted.draws });
  expect(await retainedCanvas()).toBe(true);
  await expect(status).toHaveCount(0);
  expect(errors).toEqual([]);

  await info.attach("rose-viewport-native-draws", {
    body: JSON.stringify({ firstDraw, paused, resumed, painted }),
    contentType: "application/json",
  });
  await info.attach("rose-viewport-first-frame", {
    body: first.screenshot,
    contentType: "image/png",
  });
  await info.attach("rose-viewport-reentry", {
    body: repainted.screenshot,
    contentType: "image/png",
  });
});
