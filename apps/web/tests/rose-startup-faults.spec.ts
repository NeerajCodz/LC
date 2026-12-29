import { expect, test } from "@playwright/test";
import {
  bloomStage,
  canvasName,
  expectPaintedRose,
  expectRoseUnavailable,
  observePageErrors,
  roseRoute,
} from "./rose-route-fixture";

const startupFaults = [
  {
    method: "getContext(webgl2)",
    code: "LC_ROSE_TEST_GET_CONTEXT_THROW",
  },
  {
    method: "getParameter(MAX_TEXTURE_IMAGE_UNITS)",
    code: "LC_ROSE_TEST_MAX_TEXTURE_IMAGE_UNITS_THROW",
  },
] as const;

type StartupFault = (typeof startupFaults)[number];
type StartupAttempt = {
  connected: boolean;
  obtainedContext: boolean;
  maxTextureImageUnits: number | null;
  draws: number;
  fault: (StartupFault & { connected: boolean; draws: number }) | null;
};
type StartupProbeWindow = typeof window & {
  readRoseStartup: () => StartupAttempt[];
};

for (const fault of startupFaults) {
  test(`Rose recovers only on retry after a startup throw in ${fault.method}`, async ({
    page,
  }, info) => {
    const errors = observePageErrors(page);
    await page.addInitScript(
      ({ fault, route }) => {
        if (location.pathname !== route) return;

        type Attempt = Omit<StartupAttempt, "connected"> & {
          canvas: WeakRef<HTMLCanvasElement>;
        };
        const attempts: Attempt[] = [];
        const contexts = new WeakMap<WebGL2RenderingContext, Attempt>();
        let injected = false;
        (window as StartupProbeWindow).readRoseStartup = () =>
          attempts.map(({ canvas, ...attempt }) => ({
            ...attempt,
            connected: canvas.deref()?.isConnected ?? false,
          }));

        function fail(attempt: Attempt): never {
          injected = true;
          attempt.fault = {
            ...fault,
            connected: attempt.canvas.deref()?.isConnected ?? false,
            draws: attempt.draws,
          };
          throw new Error(fault.code);
        }

        const getContext = HTMLCanvasElement.prototype.getContext;
        Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
          value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
            // Three sets data-engine before requesting the context; the app
            // applies the accessible canvas label only after configure succeeds.
            if (
              type !== "webgl2" ||
              !this.isConnected ||
              !this.dataset.engine?.startsWith("three.js r")
            ) {
              return Reflect.apply(getContext, this, [type, ...args]);
            }
            const attempt: Attempt = {
              canvas: new WeakRef(this),
              obtainedContext: false,
              maxTextureImageUnits: null,
              draws: 0,
              fault: null,
            };
            attempts.push(attempt);
            if (!injected && fault.method === "getContext(webgl2)") {
              fail(attempt);
            }
            const context = Reflect.apply(getContext, this, [type, ...args]);
            if (
              context instanceof WebGL2RenderingContext &&
              context.canvas === this
            ) {
              attempt.obtainedContext = true;
              contexts.set(context, attempt);
            }
            return context;
          },
        });

        const prototype = WebGL2RenderingContext.prototype;
        const { getParameter, drawArrays, drawElements } = prototype;
        prototype.getParameter = function (parameter) {
          const value = getParameter.call(this, parameter);
          const attempt = contexts.get(this);
          if (attempt && parameter === this.MAX_TEXTURE_IMAGE_UNITS) {
            attempt.maxTextureImageUnits =
              typeof value === "number" ? value : null;
            // This native query is in Three's WebGLCapabilities constructor,
            // before the renderer can be returned to Fiber or draw a frame.
            if (
              !injected &&
              fault.method === "getParameter(MAX_TEXTURE_IMAGE_UNITS)"
            ) {
              fail(attempt);
            }
          }
          return value;
        };
        prototype.drawArrays = function (mode, first, count) {
          drawArrays.call(this, mode, first, count);
          const attempt = contexts.get(this);
          if (attempt) attempt.draws++;
        };
        prototype.drawElements = function (mode, count, type, offset) {
          drawElements.call(this, mode, count, type, offset);
          const attempt = contexts.get(this);
          if (attempt) attempt.draws++;
        };
      },
      { fault, route: roseRoute },
    );
    const readAttempts = () =>
      page.evaluate(() => (window as StartupProbeWindow).readRoseStartup());

    const response = await page.goto(roseRoute);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(roseRoute);
    await expectRoseUnavailable(page);
    const failedWithContext =
      fault.method === "getParameter(MAX_TEXTURE_IMAGE_UNITS)";
    const unavailable = await readAttempts();
    expect(unavailable).toEqual([
      {
        connected: false,
        obtainedContext: failedWithContext,
        maxTextureImageUnits: failedWithContext ? expect.any(Number) : null,
        draws: 0,
        fault: { ...fault, connected: true, draws: 0 },
      },
    ]);
    if (failedWithContext) {
      expect(unavailable[0].maxTextureImageUnits).toBeGreaterThan(0);
    }

    const stage = bloomStage(page);
    const closeUp = page.getByRole("button", {
      name: "Rose close-up",
      exact: true,
    });
    const retry = page.getByRole("button", { name: "Try 3D again", exact: true });
    await stage.selectOption({ label: "Half-open" });
    await closeUp.click();
    await expect(stage).toHaveValue("0.5");
    await expect(closeUp).toHaveAttribute("aria-pressed", "true");
    // Give the control updates and any demand draw a paint opportunity without
    // clicking retry. Neither may create another native context.
    await page.evaluate(() => {
      const { promise, resolve } = Promise.withResolvers<void>();
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      return promise;
    });
    await expectRoseUnavailable(page);
    expect(await readAttempts()).toEqual(unavailable);
    expect(errors).toEqual([]);

    await retry.click();
    const canvas = page.getByRole("img", { name: canvasName, exact: true });
    await expect(canvas).toBeVisible();
    await expect(retry).toHaveCount(0);
    await expect(page).toHaveURL(roseRoute);
    await expect(stage).toHaveValue("0.5");
    await expect(closeUp).toHaveAttribute("aria-pressed", "true");
    const recovered = await expectPaintedRose(canvas);
    await expect(page.getByRole("status")).toHaveCount(0);

    // Compare the first recovered pixels to Half-open and close-up reapplied
    // on the working canvas, not just to the retained control values.
    await closeUp.click();
    await stage.selectOption({ label: "Bud" });
    await stage.selectOption({ label: "Half-open" });
    const full = await expectPaintedRose(canvas, {
      "recovered close-up": recovered,
    });
    await closeUp.click();
    await expectPaintedRose(
      canvas,
      {
        "recovered Half-open close-up": {
          screenshot: recovered.screenshot,
          samePose: true,
        },
      },
      { fullCrown: full.crown },
    );

    const live = await readAttempts();
    expect(live).toEqual([
      unavailable[0],
      {
        connected: true,
        obtainedContext: true,
        maxTextureImageUnits: expect.any(Number),
        draws: expect.any(Number),
        fault: null,
      },
    ]);
    expect(live[1].maxTextureImageUnits).toBeGreaterThan(0);
    expect(live[1].draws).toBeGreaterThan(0);
    await expect(page.locator("canvas")).toHaveCount(1);
    await info.attach("rose-native-startup", {
      body: JSON.stringify({ unavailable, live }),
      contentType: "application/json",
    });
    await info.attach("rose-half-open-close-up-after-retry", {
      body: recovered.screenshot,
      contentType: "image/png",
    });
    expect(errors).toEqual([]);

    if (failedWithContext) {
      const sentinel = "LC_ROSE_TEST_UNRELATED_PAGE_ERROR";
      const reported = page.waitForEvent("pageerror");
      await page.evaluate((message) => {
        setTimeout(() => {
          throw new Error(message);
        }, 0);
      }, sentinel);
      expect((await reported).message).toBe(sentinel);
      expect(errors).toEqual([sentinel]);
    }
  });
}
