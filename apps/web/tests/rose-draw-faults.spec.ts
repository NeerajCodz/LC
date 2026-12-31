import { expect, test, type Locator } from "@playwright/test";
import {
  bloomStage,
  canvasName,
  closeUpToggle,
  expectPaintedRose,
  expectRoseUnavailable,
  observePageErrors,
  roseRoute,
} from "./rose-route-fixture";

type IndexedDraws = { context: number; attempted: number; completed: number };
type DrawFault = IndexedDraws & { name: string; indexCount: number };
type DrawProbeWindow = typeof window & {
  roseDrawProbe?: {
    arm(canvas: Element, toggle: Element): void;
    read(canvas: Element): {
      draws: IndexedDraws;
      contexts: number;
      faults: DrawFault[];
      replacements: number;
    };
  };
};

function readDraws(canvas: Element) {
  const probe = (window as DrawProbeWindow).roseDrawProbe;
  if (!probe) throw new Error("The Rose draw probe was not installed");
  return probe.read(canvas);
}

test("a native indexed draw exception stops the Rose until explicit retry", async ({
  page,
}, info) => {
  const errors = observePageErrors(page);
  await page.addInitScript((label) => {
    const prototype = WebGL2RenderingContext.prototype;
    const { drawElements } = prototype;
    const contexts = new Map<WebGL2RenderingContext, IndexedDraws>();
    const faults: DrawFault[] = [];
    const replacements = new Set<Element>();
    let armed: { context: WebGL2RenderingContext; toggle: Element } | undefined;

    prototype.drawElements = function (mode, count, type, offset) {
      let draws = contexts.get(this);
      if (!draws) {
        if (
          !(this.canvas instanceof HTMLCanvasElement) ||
          !this.canvas.isConnected ||
          this.canvas.getAttribute("aria-label") !== label
        ) {
          return drawElements.call(this, mode, count, type, offset);
        }
        draws = { context: contexts.size + 1, attempted: 0, completed: 0 };
        contexts.set(this, draws);
      }
      draws.attempted++;
      if (
        armed?.context === this &&
        armed.toggle.getAttribute("aria-pressed") === "true" &&
        count > 0
      ) {
        armed = undefined;
        try {
          // Use the original binding and receiver. Web IDL must reject a
          // Symbol for the numeric offset before submitting the indexed draw.
          Reflect.apply(drawElements, this, [mode, count, type, Symbol()]);
        } catch (error) {
          faults.push({
            ...draws,
            name: error instanceof TypeError ? error.name : "unexpected error",
            indexCount: count,
          });
          throw error;
        }
        return;
      }
      drawElements.call(this, mode, count, type, offset);
      if (count > 0) draws.completed++;
    };

    function observationFor(canvas: Element) {
      for (const entry of contexts) {
        if (entry[0].canvas === canvas) return entry;
      }
      throw new Error("No indexed draws on the study canvas");
    }

    (window as DrawProbeWindow).roseDrawProbe = {
      arm(canvas, toggle) {
        const [context] = observationFor(canvas);
        // Arm at the real click, and only intercept after its pressed state
        // commits. An earlier queued demand frame cannot consume the fault.
        toggle.addEventListener(
          "click",
          (event) => {
            if (event.isTrusted) armed = { context, toggle };
          },
          { capture: true, once: true },
        );
        // Detect even a short-lived or never-painted replacement canvas.
        new MutationObserver((records) => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (!(node instanceof Element)) continue;
              if (node !== canvas && node.matches("canvas")) {
                replacements.add(node);
              }
              for (const added of node.querySelectorAll("canvas")) {
                if (added !== canvas) replacements.add(added);
              }
            }
          }
        }).observe(document, { childList: true, subtree: true });
      },
      read(canvas) {
        const [, draws] = observationFor(canvas);
        return {
          draws,
          contexts: contexts.size,
          faults,
          replacements: replacements.size,
        };
      },
    };
  }, canvasName);

  const response = await page.goto(roseRoute);
  expect(response?.status()).toBe(200);
  const canvas = page.getByRole("img", { name: canvasName, exact: true });
  const stage = bloomStage(page);
  const toggle = closeUpToggle(page);
  const activate = (button: Locator) =>
    info.project.use.hasTouch ? button.tap() : button.click();
  const original = await canvas.elementHandle();
  const bud = await expectPaintedRose(canvas);
  const initial = await original.evaluate(readDraws);
  expect(initial.contexts).toBe(1);
  expect(initial.draws.completed).toBeGreaterThan(0);

  await stage.selectOption({ label: "Half-open" });
  await expect(stage).toHaveValue("0.5");
  const full = await expectPaintedRose(canvas, { bud });
  await activate(toggle);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const close = await expectPaintedRose(
    canvas,
    { "full Half-open": full },
    { fullCrown: full.crown },
  );
  const beforeRestoringFullView = await original.evaluate(readDraws);
  await activate(toggle);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(async () => (await original.evaluate(readDraws)).draws.completed)
    .toBeGreaterThan(beforeRestoringFullView.draws.completed);

  await toggle.evaluate((element, oldCanvas) => {
    const probe = (window as DrawProbeWindow).roseDrawProbe;
    if (!probe) throw new Error("The Rose draw probe was not installed");
    probe.arm(oldCanvas, element);
  }, original);
  await activate(toggle);
  await expectRoseUnavailable(page);
  await expect(page).toHaveURL(roseRoute);
  await expect(stage).toHaveValue("0.5");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  // Let queued demand and repaint work run before checking the failed epoch.
  await page.evaluate(() => {
    const { promise, resolve } = Promise.withResolvers<void>();
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    return promise;
  });
  await expectRoseUnavailable(page);
  const failed = await original.evaluate(readDraws);
  expect(failed.faults).toHaveLength(1);
  const fault = failed.faults[0]!;
  expect(fault.name).toBe("TypeError");
  expect(fault.indexCount).toBeGreaterThan(0);
  expect(fault.context).toBe(initial.draws.context);
  expect(failed.draws).toEqual({
    context: fault.context,
    attempted: fault.attempted,
    completed: fault.completed,
  });
  expect(failed.contexts).toBe(1);
  expect(failed.replacements).toBe(0);

  const retry = page.getByRole("button", { name: "Try 3D again", exact: true });
  await activate(retry);
  await expect(retry).toHaveCount(0);
  await expect(page).toHaveURL(roseRoute);
  await expect(stage).toHaveValue("0.5");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(await original.evaluate((element) => element.isConnected)).toBe(false);
  expect(
    await canvas.evaluate((element, old) => element !== old, original),
  ).toBe(true);
  const recovered = await expectPaintedRose(
    canvas,
    {
      "pre-fault close-up Half-open": {
        screenshot: close.screenshot,
        samePose: true,
      },
      "full Half-open": full,
    },
    { fullCrown: full.crown },
  );
  const fresh = await canvas.evaluate(readDraws);
  expect(fresh.contexts).toBe(2);
  expect(fresh.replacements).toBe(1);
  expect(fresh.draws.context).not.toBe(fault.context);
  expect(fresh.draws.completed).toBeGreaterThan(0);

  await activate(toggle);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(stage).toHaveValue("0.5");
  const updated = await expectPaintedRose(canvas, {
    "pre-fault full Half-open": { screenshot: full.screenshot, samePose: true },
    "recovered close-up Half-open": recovered,
  });
  const afterUpdate = await canvas.evaluate(readDraws);
  expect(afterUpdate.draws.context).toBe(fresh.draws.context);
  expect(afterUpdate.draws.completed).toBeGreaterThan(fresh.draws.completed);
  const oldAfterRetry = await original.evaluate(readDraws);
  expect(oldAfterRetry).toEqual({ ...failed, contexts: 2, replacements: 1 });
  expect(errors).toEqual([]);

  await info.attach("rose-native-indexed-draws", {
    body: JSON.stringify({ initial, failed, fresh, afterUpdate }),
    contentType: "application/json",
  });
  await info.attach("rose-draw-retry-retained-close-up", {
    body: recovered.screenshot,
    contentType: "image/png",
  });
  await info.attach("rose-draw-retry-updated-full-view", {
    body: updated.screenshot,
    contentType: "image/png",
  });
});
