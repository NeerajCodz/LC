import { expect, test, type Locator, type Page } from "@playwright/test";
import { observePageErrors, roseRoute } from "./rose-route-fixture";

const inspectionRoute = "/dev/inspection/";
const compareQuery = `${inspectionRoute}?compare=master`;
const unavailable =
  "Master / derivative comparison unavailable — no approved paired Rose artifacts";
const panes = ["context", "detail"] as const;
const stages = [
  { name: "Bud", bloom: "0" },
  { name: "Half-open", bloom: "0.5" },
  { name: "Open", bloom: "1" },
] as const;

type Bank = { x: number; y: number; width: number; height: number; draws: number };
type NativeSample = {
  contexts: number;
  context: number;
  detail: number;
  width: number;
  height: number;
};
type ProbeWindow = typeof window & {
  roseInspectionDraws: {
    read(canvas: HTMLCanvasElement): { contexts: number; banks: Bank[] };
  };
};

async function observeNativeDraws(page: Page) {
  await page.addInitScript(() => {
    type GL = WebGLRenderingContext | WebGL2RenderingContext;
    const contexts = new Map<GL, { active?: Bank; banks: Map<string, Bank> }>();
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        const context = Reflect.apply(getContext, this, [type, ...args]);
        if (
          context &&
          /^(?:experimental-)?webgl2?$/.test(type) &&
          !contexts.has(context)
        ) {
          contexts.set(context, { banks: new Map() });
        }
        return context;
      },
    });

    const prototype = WebGL2RenderingContext.prototype;
    const { viewport, drawArrays, drawElements } = prototype;
    prototype.viewport = function (x, y, width, height) {
      viewport.call(this, x, y, width, height);
      const state = contexts.get(this);
      if (!state) return;
      const key = `${x},${y},${width},${height}`;
      let bank = state.banks.get(key);
      if (!bank) {
        bank = { x, y, width, height, draws: 0 };
        state.banks.set(key, bank);
      }
      state.active = bank;
    };
    function record(gl: WebGL2RenderingContext, count: number) {
      const bank = contexts.get(gl)?.active;
      if (bank && count > 0) bank.draws++;
    }
    prototype.drawArrays = function (mode, first, count) {
      drawArrays.call(this, mode, first, count);
      record(this, count);
    };
    prototype.drawElements = function (mode, count, type, offset) {
      drawElements.call(this, mode, count, type, offset);
      record(this, count);
    };

    (window as ProbeWindow).roseInspectionDraws = {
      read(canvas) {
        for (const [gl, state] of contexts) {
          if (gl.canvas === canvas) {
            return { contexts: contexts.size, banks: [...state.banks.values()] };
          }
        }
        return { contexts: contexts.size, banks: [] };
      },
    };
  });
}

function readBanks(surface: Locator): Promise<NativeSample> {
  return surface.evaluate((root, names) => {
    const canvas = root.querySelector("canvas")!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const { contexts, banks } = (window as ProbeWindow).roseInspectionDraws.read(canvas);
    const [context, detail] = names.map((name) => {
      const pane = document
        .querySelector(`[data-testid="rose-organ-${name}"]`)!
        .getBoundingClientRect();
      // CSS boxes use a top-left origin; native viewports start at bottom-left.
      const x = (pane.left - rect.left) * scaleX;
      const y = (rect.bottom - pane.bottom) * scaleY;
      const width = pane.width * scaleX;
      const height = pane.height * scaleY;
      return banks.find((bank) =>
        Math.abs(bank.x - x) <= 2 &&
        Math.abs(bank.y - y) <= 2 &&
        Math.abs(bank.width - width) <= 2 &&
        Math.abs(bank.height - height) <= 2
      )?.draws ?? 0;
    });
    return { contexts, context, detail, width: canvas.width, height: canvas.height };
  }, panes);
}

async function samplePane(pane: Locator) {
  // Use composited browser pixels, not a synthetic readback or readiness alone.
  const screenshot = await pane.screenshot({ scale: "device" });
  const pixels = await pane.page().evaluate(async (png) => {
    const size = 80;
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    const crown: number[] = [];
    let foliage = 0;
    let foliageBelowCrown = 0;
    let left = size;
    let right = -1;
    for (let pixel = 0; pixel < size * size; pixel++) {
      const i = pixel * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r - g > 28 && r - b > 14) {
        crown.push(pixel);
        foliageBelowCrown = 0;
      } else if (g - r > 8 && g - b > 12) {
        foliage++;
        foliageBelowCrown++;
        const column = pixel % size;
        left = Math.min(left, column);
        right = Math.max(right, column);
      }
    }
    return { crown, foliage, foliageBelowCrown, foliageWidth: right - left + 1 };
  }, screenshot.toString("base64"));
  return { ...pixels, screenshot };
}

function changedCrown(before: number[], after: number[]) {
  const remaining = new Set(before);
  let added = 0;
  for (const pixel of after) if (!remaining.delete(pixel)) added++;
  return added + remaining.size;
}

if (process.env.DEV_INSPECTION === "1") {
  test("Rose inspection draws both banks of one retained renderer at all three native stages", async ({
    page,
    hasTouch,
  }, info) => {
    const errors = observePageErrors(page);
    const rendererMessages: string[] = [];
    page.on("console", (message) => {
      if (/GL_INVALID|THREE\.WebGLProgram|WebGL context lost|could not draw/i.test(message.text())) {
        rendererMessages.push(message.text());
      }
    });
    const comparisonRequests: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (/(?:^|[/_.-])(?:compare|comparison|master|derivative)(?:[/_.-]|$)/i.test(pathname)) {
        comparisonRequests.push(request.url());
      }
    });
    await observeNativeDraws(page);
    const response = await page.goto(compareQuery);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Rose organ inspection", exact: true })).toBeVisible();
    for (const name of ["Full plant", "Middle compound leaf"]) {
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    }
    await expect(page.getByText(unavailable, { exact: true })).toBeVisible();
    const main = page.getByRole("main");
    for (const role of ["button", "link", "combobox", "tab", "checkbox", "radio", "switch"] as const) {
      await expect(main.getByRole(role, { name: /compare|comparison|master|derivative|profile|tier/i })).toHaveCount(0);
    }

    const surface = page.getByTestId("rose-organ-canvas");
    const context = page.getByTestId("rose-organ-context");
    const detail = page.getByTestId("rose-organ-detail");
    const canvas = surface.locator("canvas");
    const stageButton = (name: (typeof stages)[number]["name"]) =>
      main.getByRole("button", { name, exact: true });
    await surface.scrollIntoViewIfNeeded();
    await expect(canvas).toBeVisible();
    const original = await canvas.elementHandle();
    const detailElement = await detail.elementHandle();
    const viewport = page.viewportSize()!;
    const arePanesStacked = () => context.evaluate(
      (node, other) => node.getBoundingClientRect().bottom <= other!.getBoundingClientRect().top + 1,
      detailElement,
    );
    await expect.poll(arePanesStacked).toBe(viewport.width < 768);

    async function capture(name: string, bloom: string, previous?: NativeSample) {
      for (const stage of stages) {
        await expect(stageButton(stage.name)).toHaveAttribute("aria-pressed", String(stage.bloom === bloom));
      }
      await expect(surface).toHaveAttribute("data-ready", "true");
      await expect(surface).toHaveAttribute("data-bloom", bloom);
      await expect(async () => {
        const sample = await readBanks(surface);
        expect(sample.contexts, "one actual WebGL context for both viewports").toBe(1);
        expect(sample.context, "fresh full-plant WebGL draws").toBeGreaterThan(previous?.context ?? 0);
        expect(sample.detail, "fresh detail WebGL draws").toBeGreaterThan(previous?.detail ?? 0);
      }).toPass({ timeout: 15_000 });
      await expect(page.locator("canvas")).toHaveCount(1);
      expect(await canvas.evaluate((node, before) => node === before, original)).toBe(true);
      await expect(main.getByRole("button", { name: "Try again", exact: true })).toHaveCount(0);

      const full = await samplePane(context);
      const leaf = await samplePane(detail);
      expect(full.crown.length, "the full-plant bank shows the petal crown").toBeGreaterThan(12);
      expect(full.foliageBelowCrown, "the full-plant bank shows foliage below the crown").toBeGreaterThan(12);
      expect(leaf.foliage, "detail magnifies native foliage pixels").toBeGreaterThan(Math.max(100, full.foliage * 1.25));
      expect(leaf.foliageWidth, "detail shows broad leaf tissue rather than a stem alone").toBeGreaterThan(30);
      expect(leaf.crown.length, "detail is foliage, not a duplicate crown close-up").toBeLessThan(leaf.foliage / 4);
      await info.attach(`${name}-full-plant`, { body: full.screenshot, contentType: "image/png" });
      await info.attach(`${name}-middle-compound-leaf`, { body: leaf.screenshot, contentType: "image/png" });
      return { crown: full.crown, draws: await readBanks(surface) };
    }

    const crowns: number[][] = [];
    let previous: NativeSample | undefined;
    for (const { name, bloom } of stages) {
      if (bloom !== "0") {
        const button = stageButton(name);
        if (hasTouch) await button.tap();
        else await button.click();
      }
      const frame = await capture(name, bloom, previous);
      for (const earlier of crowns) {
        expect(changedCrown(earlier, frame.crown), "each selected stage changes rendered crown pixels").toBeGreaterThan(16);
      }
      crowns.push(frame.crown);
      previous = frame.draws;
    }

    const resized = { ...viewport, width: viewport.width >= 768 ? 680 : viewport.width + 80 };
    await page.setViewportSize(resized);
    await surface.scrollIntoViewIfNeeded();
    await expect.poll(arePanesStacked).toBe(true);
    await expect.poll(async () => (await readBanks(surface)).width).not.toBe(previous!.width);
    await capture("Open-resized", "1");

    await page.setViewportSize(viewport);
    await surface.scrollIntoViewIfNeeded();
    await expect.poll(arePanesStacked).toBe(viewport.width < 768);
    await expect.poll(async () => {
      const { width, height } = await readBanks(surface);
      return { width, height };
    }).toEqual({ width: previous!.width, height: previous!.height });
    const restored = await capture("Open-restored", "1", previous);
    expect(changedCrown(crowns[2], restored.crown), "restoring layout retains the open-pose pixels").toBeLessThanOrEqual(16);
    expect(comparisonRequests).toEqual([]);
    expect(rendererMessages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("ordinary routes do not discover the opted-in inspection", async ({ page }) => {
    const inspectionRequests: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (/\/dev\/inspection(?:[/_.-]|$)|rose[-_]?organ[-_]?inspection/i.test(pathname)) {
        inspectionRequests.push(request.url());
      }
    });
    for (const route of ["/", "/gallery/", roseRoute]) {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      await expect(page.locator('a[href*="/dev/inspection"]')).toHaveCount(0);
      await expect(page.getByTestId("rose-organ-canvas")).toHaveCount(0);
    }
    expect(inspectionRequests).toEqual([]);
  });
} else {
  // Run with the Playwright opt-in unset against either default dev or production.
  test("Rose organ inspection returns 404 outside opted-in development", async ({ request }) => {
    for (const route of [inspectionRoute, compareQuery]) {
      const response = await request.get(route, { maxRedirects: 0 });
      expect(response.status(), route).toBe(404);
    }
  });
}
