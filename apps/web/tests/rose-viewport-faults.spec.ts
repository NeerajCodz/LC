import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  bloomStage,
  canvasName,
  closeUpToggle,
  expectPaintedRose,
  expectRoseUnavailable,
  observePageErrors,
  roseRoute,
} from "./rose-route-fixture";

function settleViewport(page: Page) {
  return page.evaluate(() => {
    // Give intersection callbacks and the next demand frame a turn.
    const { promise, resolve } = Promise.withResolvers<void>();
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    return promise;
  });
}

test("native context loss offscreen requires explicit Rose recovery and releases both attempts on leave", async ({
  page,
  hasTouch,
}, info) => {
  const errors = observePageErrors(page);
  const activate = (control: Locator) =>
    hasTouch ? control.tap() : control.click();
  // The whole canvas fits, but the page can scroll it completely below the viewport.
  await page.setViewportSize({ width: 390, height: 300 });
  await page.goto(roseRoute);
  const frame = page.locator("[data-rose-study-frame]");
  const canvas = page.getByRole("img", { name: canvasName, exact: true });
  const stage = bloomStage(page);
  const toggle = closeUpToggle(page);
  await frame.scrollIntoViewIfNeeded();
  const bud = await expectPaintedRose(canvas);
  await stage.selectOption({ label: "Half-open" });
  await expect(stage).toHaveValue("0.5");
  const halfOpen = await expectPaintedRose(canvas, { bud });
  await activate(toggle);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const closeUp = await expectPaintedRose(
    canvas,
    { "full Half-open": halfOpen },
    { fullCrown: halfOpen.crown },
  );
  await expect(frame).toBeInViewport({ ratio: 0.9 });

  const original = await frame.evaluateHandle((element) => {
    const canvas = element.querySelector("canvas")!;
    const context = canvas.getContext("webgl2")!;
    const canvases = new Set([canvas]);
    // Count even a short-lived replacement that never submits a draw.
    const observer = new MutationObserver((records) => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (node instanceof HTMLCanvasElement) canvases.add(node);
          if (node instanceof Element) {
            node.querySelectorAll("canvas").forEach((added) => canvases.add(added));
          }
        }
      }
    });
    observer.observe(element, { childList: true, subtree: true });
    return { element, canvas, context, canvases, observer };
  });

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(frame).not.toBeInViewport();
  await settleViewport(page);
  const loss = await original.evaluate(({ element, canvas, context }) => {
    const extension = context.getExtension("WEBGL_lose_context");
    if (!extension) throw new Error("Native WEBGL_lose_context is unavailable");
    const { promise, resolve } = Promise.withResolvers<{
      offscreen: boolean;
      attached: boolean;
      trusted: boolean;
      lost: boolean;
    }>();
    canvas.addEventListener(
      "webglcontextlost",
      (event) =>
        resolve({
          offscreen: element.getBoundingClientRect().top >= window.innerHeight,
          attached: canvas.isConnected,
          trusted: event.isTrusted,
          lost: context.isContextLost(),
        }),
      { capture: true, once: true },
    );
    extension.loseContext();
    return promise;
  });
  expect(loss).toEqual({
    offscreen: true,
    attached: true,
    trusted: true,
    lost: true,
  });
  await expectRoseUnavailable(page);
  await expect(frame).not.toBeInViewport();
  await expect(page).toHaveURL(roseRoute);
  await expect(stage).toHaveValue("0.5");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  // Reentering the viewport alone must leave the failed attempt unavailable.
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toBeInViewport();
  await settleViewport(page);
  await expectRoseUnavailable(page);
  expect(
    await original.evaluate(({ canvas, context, canvases }) => ({
      attached: canvas.isConnected,
      lost: context.isContextLost(),
      attempts: canvases.size,
    })),
  ).toEqual({ attached: false, lost: true, attempts: 1 });

  const retry = page.getByRole("button", { name: "Try 3D again", exact: true });
  await activate(retry);
  await expect(retry).toHaveCount(0);
  await expect(page).toHaveURL(roseRoute);
  await expect(stage).toHaveValue("0.5");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const recovered = await expectPaintedRose(
    canvas,
    {
      bud,
      "full Half-open": halfOpen,
      "pre-loss close-up Half-open": {
        screenshot: closeUp.screenshot,
        samePose: true,
      },
    },
    { fullCrown: halfOpen.crown },
  );
  const fresh = await canvas.evaluateHandle((element) => {
    const canvas = element as HTMLCanvasElement;
    return { canvas, context: canvas.getContext("webgl2")! };
  });
  expect(
    await original.evaluate(
      ({ canvas, context, canvases }, next) => ({
        newCanvas: next.canvas !== canvas && canvases.has(next.canvas),
        newContext: next.context !== context && !next.context.isContextLost(),
        attempts: canvases.size,
      }),
      fresh,
    ),
  ).toEqual({ newCanvas: true, newContext: true, attempts: 2 });

  // A real same-document navigation leaves both old nodes inspectable. The
  // replacement context must be lost by teardown, not by the test extension.
  await activate(page.getByRole("link", { name: "Gallery", exact: true }));
  await expect(page).toHaveURL("/gallery/");
  await expect(
    page.getByRole("heading", { name: "Authored collection", exact: true }),
  ).toBeVisible();
  await expect(frame).toHaveCount(0);
  await expect(canvas).toHaveCount(0);
  await expect
    .poll(() =>
      original.evaluate(
        ({ element, canvas, context, canvases }, next) => ({
          frameDetached: !element.isConnected,
          failedDetached: !canvas.isConnected,
          failedContextLost: context.isContextLost(),
          recoveredDetached: !next.canvas.isConnected,
          recoveredContextLost: next.context.isContextLost(),
          attempts: canvases.size,
        }),
        fresh,
      ),
    )
    .toEqual({
      frameDetached: true,
      failedDetached: true,
      failedContextLost: true,
      recoveredDetached: true,
      recoveredContextLost: true,
      attempts: 2,
    });
  await original.evaluate(({ observer }) => observer.disconnect());
  expect(errors).toEqual([]);

  await info.attach("rose-native-context-loss-offscreen", {
    body: JSON.stringify(loss),
    contentType: "application/json",
  });
  await info.attach("rose-close-up-half-open-after-hidden-loss", {
    body: recovered.screenshot,
    contentType: "image/png",
  });
});
