import { readFile, readdir } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { expectPaintedRose, observePageErrors } from "./rose-route-fixture";

const inspectionRoute = "/dev/inspection/";
const previewRoute = `${inspectionRoute}shared-previews/`;
const previewMarker = "rose-shared-pane-";
const previewSignature = /RoseSharedPreview|rose-shared-pane-|Shared Rose previews/;
const inspectionMarker = "rose-organ-context";
const desktop = { width: 1000, height: 720 };
const cold = { width: 480, height: 90 };
const ids = ["a", "b"] as const;
type Occurrence = (typeof ids)[number];
const names = { "0": "Bud", "0.5": "Half-open", "1": "Open" } as const;
type Bloom = keyof typeof names;
type Box = [x: number, y: number, width: number, height: number];
type Draw = { viewport: Box; scissor: Box | null; indexBuffer: number | null };
type Fault = "startup" | "link" | "draw";
type Attempt = { attached: boolean; lost: boolean };
type Frame = {
  id: Occurrence;
  viewport: Box;
  scissor: Box | null;
  controlsEnd: number;
  captionStart: number;
};
type NativeState = {
  attempts: number;
  contexts: Attempt[];
  current: number | null;
  drawCount: number;
  draws: Draw[];
  clears: number;
  indexedDisposals: number;
  readyOccurrences: string[];
  injected: Fault | null;
  link: { compiled: boolean; linked: boolean } | null;
};
type ProbeWindow = typeof window & {
  roseSharedNative: {
    read(canvas?: Element | null, since?: number): NativeState;
    lose(canvas: Element): Promise<{ trusted: boolean; lost: boolean }>;
  };
};

async function observeRenderer(page: Page, fault?: Fault) {
  await page.addInitScript((fault) => {
    type GL = WebGLRenderingContext | WebGL2RenderingContext;
    const attempts = new Set<HTMLCanvasElement>();
    const contexts = new Map<GL, number>();
    const draws: Draw[] = [];
    const buffers = new WeakMap<WebGLBuffer, number>();
    let nextBuffer = 0;
    let clears = 0;
    let indexedDisposals = 0;
    const readyOccurrences = new Set<string>();
    new MutationObserver((records) => {
      for (const { target, oldValue } of records) {
        const card = target as HTMLElement;
        const id = card.dataset.testid;
        if (id?.startsWith("rose-shared-card-") && (oldValue === "true" || card.dataset.ready === "true")) {
          readyOccurrences.add(id);
        }
      }
    }).observe(document, { attributes: true, attributeOldValue: true, attributeFilter: ["data-ready"], subtree: true });
    let injected: Fault | null = null;
    let injectedShader: WebGLShader | null = null;
    let link: NativeState["link"] = null;
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (/^(?:experimental-)?webgl2?$/.test(type)) {
          attempts.add(this);
          if (type === "webgl2" && !injected && fault === "startup") {
            injected = fault;
            throw new Error("LC_ROSE_SHARED_NATIVE_STARTUP");
          }
        }
        const context = Reflect.apply(getContext, this, [type, ...args]);
        if (context && attempts.has(this) && /^(?:experimental-)?webgl2?$/.test(type) && !contexts.has(context)) {
          contexts.set(context, contexts.size + 1);
        }
        return context;
      },
    });

    const prototype = WebGL2RenderingContext.prototype;
    const { clear, deleteBuffer, drawArrays, drawElements, shaderSource, linkProgram } = prototype;
    prototype.clear = function (mask) {
      clear.call(this, mask);
      if (contexts.has(this)) clears++;
    };
    prototype.deleteBuffer = function (buffer) {
      deleteBuffer.call(this, buffer);
      if (buffer && buffers.delete(buffer)) indexedDisposals++;
    };
    function record(gl: WebGL2RenderingContext, count: number, indexed: boolean) {
      if (!contexts.has(gl) || count <= 0 || gl.isContextLost()) return;
      let indexBuffer: number | null = null;
      if (indexed) {
        const buffer: WebGLBuffer | null = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
        if (buffer) {
          indexBuffer = buffers.get(buffer) ?? ++nextBuffer;
          buffers.set(buffer, indexBuffer);
        }
      }
      // Read actual native state at a non-empty draw, not Three's cached state
      // or a setter call that might be superseded before any submission.
      draws.push({
        viewport: Array.from(gl.getParameter(gl.VIEWPORT) as Int32Array) as Box,
        scissor: gl.isEnabled(gl.SCISSOR_TEST)
          ? Array.from(gl.getParameter(gl.SCISSOR_BOX) as Int32Array) as Box
          : null,
        indexBuffer,
      });
    }
    prototype.drawArrays = function (mode, first, count) {
      drawArrays.call(this, mode, first, count);
      record(this, count, false);
    };
    prototype.drawElements = function (mode, count, type, offset) {
      if (!injected && fault === "draw" && contexts.has(this) && count > 0) {
        injected = fault;
        throw new Error("LC_ROSE_SHARED_NATIVE_DRAW");
      }
      drawElements.call(this, mode, count, type, offset);
      record(this, count, true);
    };
    prototype.shaderSource = function (shader, source) {
      const diffuse = "vec4 diffuseColor = vec4( diffuse, opacity );";
      if (!injected && fault === "link" && contexts.has(this) &&
        source.includes("#define SHADER_TYPE MeshStandardMaterial") && source.includes(diffuse)) {
        // Same native failure as the canonical Rose fixture: an active fragment
        // input with no corresponding vertex output compiles but cannot link.
        injected = fault;
        injectedShader = shader;
        source = source.replace(
          "uniform vec3 diffuse;",
          "uniform vec3 diffuse;\nin highp vec3 lcSharedUnlinkedColor;",
        ).replace(diffuse, "vec4 diffuseColor = vec4( diffuse + lcSharedUnlinkedColor, opacity );");
      }
      shaderSource.call(this, shader, source);
    };
    prototype.linkProgram = function (program) {
      linkProgram.call(this, program);
      if (!injectedShader || !this.getAttachedShaders(program)?.includes(injectedShader)) return;
      link = {
        compiled: this.getShaderParameter(injectedShader, this.COMPILE_STATUS) === true,
        linked: this.getProgramParameter(program, this.LINK_STATUS) === true,
      };
    };
    (window as ProbeWindow).roseSharedNative = {
      read(canvas, since = 0) {
        let current: number | null = null;
        const snapshots = Array.from(contexts, ([gl, id]) => {
          if (gl.canvas === canvas) current = id;
          return { attached: (gl.canvas as HTMLCanvasElement).isConnected, lost: gl.isContextLost() };
        });
        return {
          attempts: attempts.size, contexts: snapshots, current,
          drawCount: draws.length, draws: draws.slice(since), clears, indexedDisposals,
          readyOccurrences: [...readyOccurrences], injected, link,
        };
      },
      lose(canvas) {
        const gl = [...contexts.keys()].find((context) => context.canvas === canvas);
        const extension = gl?.getExtension("WEBGL_lose_context");
        if (!gl || !extension) throw new Error("No native WEBGL_lose_context on the shared canvas");
        const { promise, resolve } = Promise.withResolvers<{ trusted: boolean; lost: boolean }>();
        canvas.addEventListener("webglcontextlost", (event) => {
          resolve({ trusted: event.isTrusted, lost: gl.isContextLost() });
        }, { once: true, capture: true });
        extension.loseContext();
        return promise;
      },
    };
  }, fault);
}

function card(page: Page, id: Occurrence) {
  return page.getByTestId(`rose-shared-card-${id}`);
}

function pane(page: Page, id: Occurrence) {
  return page.getByTestId(`${previewMarker}${id}`);
}

function canvas(page: Page) {
  return page.getByTestId("rose-shared-canvas").locator("canvas");
}

function bloomButton(page: Page, id: Occurrence, bloom: Bloom) {
  return card(page, id).getByRole("button", { name: names[bloom], exact: true });
}

async function select(page: Page, id: Occurrence, bloom: Bloom, offscreen = false) {
  const button = bloomButton(page, id, bloom);
  if (offscreen) {
    // Use the actual keyboard control without implicitly scrolling a pane
    // into viewport (Playwright's click() does auto-scroll).
    await button.evaluate((node) => node.focus({ preventScroll: true }));
    await page.keyboard.press("Enter");
  } else {
    await button.click();
  }
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, id)).toHaveAttribute("data-requested-bloom", bloom);
}

async function painted(page: Page, id: Occurrence, bloom: Bloom) {
  await expect(card(page, id)).toHaveAttribute("data-ready", "true");
  await expect(card(page, id)).toHaveAttribute("data-painted-bloom", bloom);
}

async function notPainted(page: Page, id: Occurrence) {
  await expect(card(page, id)).not.toHaveAttribute("data-ready", "true");
  expect(await card(page, id).getAttribute("data-painted-bloom")).toBeNull();
}

function settleFrames(page: Page) {
  // Drain scroll/resize/IntersectionObserver delivery and queued demand frames.
  return page.evaluate(() => {
    const { promise, resolve } = Promise.withResolvers<void>();
    let remaining = 4;
    function nextFrame() {
      if (--remaining) requestAnimationFrame(nextFrame);
      else resolve();
    }
    requestAnimationFrame(nextFrame);
    return promise;
  });
}

function nativeState(page: Page) {
  return page.evaluate(() => (window as ProbeWindow).roseSharedNative.read(
    document.querySelector('[data-testid="rose-shared-canvas"] canvas'),
    Number.MAX_SAFE_INTEGER,
  ));
}

async function openPreview(page: Page) {
  expect((await page.goto(previewRoute))?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Shared Rose previews", exact: true })).toBeVisible();
  for (const id of ids) {
    await expect(page.getByRole("group", { name: `Rose ${id.toUpperCase()}`, exact: true })).toBeVisible();
    await expect(pane(page, id)).toBeVisible();
  }
}

async function showOnlyA(page: Page) {
  const frame = pane(page, "a");
  const height = await frame.evaluate((node) => Math.ceil(node.getBoundingClientRect().height) + 12);
  const width = page.viewportSize()!.width;
  await page.setViewportSize({ width, height });
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toBeInViewport({ ratio: 0.95 });
  await expect(pane(page, "b")).not.toBeInViewport();
}

async function showBoth(page: Page) {
  await page.setViewportSize(desktop);
  await pane(page, "a").scrollIntoViewIfNeeded();
  for (const id of ids) await expect(pane(page, id)).toBeInViewport({ ratio: 0.99 });
}

async function hideBoth(page: Page, width: number) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.setViewportSize({ width, height: cold.height });
  for (const id of ids) await expect(pane(page, id)).not.toBeInViewport();
  await settleFrames(page);
}

function measureDraws(page: Page, since: number): Promise<NativeState & { frames: Frame[] }> {
  return canvas(page).evaluate((element, { prefix, ids, since }) => {
    const canvas = element as HTMLCanvasElement;
    const surface = canvas.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const scaleX = canvas.width / surface.width;
    const scaleY = canvas.height / surface.height;
    const snap = (x0: number, y0: number, x1: number, y1: number): Box => {
      const left = Math.round((x0 - surface.left) * scaleX);
      const right = Math.round((x1 - surface.left) * scaleX);
      const bottom = Math.round((surface.bottom - y1) * scaleY);
      const top = Math.round((surface.bottom - y0) * scaleY);
      return [left, bottom, right - left, top - bottom];
    };
    const frames = ids.map((id) => {
      const card = document.querySelector(`[data-testid="rose-shared-card-${id}"]`)!;
      const frame = card.querySelector(`[data-testid="${prefix}${id}"]`)!.getBoundingClientRect();
      const lastControl = card.querySelector("button:last-of-type")!.getBoundingClientRect();
      const caption = card.querySelector('[role="status"]')!.getBoundingClientRect();
      const left = Math.max(frame.left, surface.left, 0);
      const top = Math.max(frame.top, surface.top, 0);
      const right = Math.min(frame.right, surface.right, clientWidth);
      const bottom = Math.min(frame.bottom, surface.bottom, clientHeight);
      return {
        id,
        viewport: snap(frame.left, frame.top, frame.right, frame.bottom),
        scissor: right > left && bottom > top ? snap(left, top, right, bottom) : null,
        controlsEnd: lastControl.bottom - frame.top,
        captionStart: caption.top - frame.bottom,
      };
    });
    return { frames, ...((window as ProbeWindow).roseSharedNative.read(canvas, since)) };
  }, { prefix: previewMarker, ids, since });
}

function aligned(actual: Box, expected: Box) {
  return actual.every((edge, i) => edge === expected[i]);
}

async function expectDraws(page: Page, since: number, visible: readonly Occurrence[]) {
  let sample!: NativeState & { frames: Frame[] };
  const indexed = new Map<Occurrence, number[]>();
  await expect(async () => {
    sample = await measureDraws(page, since);
    for (const { id, viewport, scissor, controlsEnd, captionStart } of sample.frames) {
      expect(controlsEnd, `${id}: controls end before the native pane`).toBeLessThanOrEqual(0);
      expect(captionStart, `${id}: the caption starts beyond the native pane`).toBeGreaterThanOrEqual(0);
      const bank = sample.draws.filter((draw) => aligned(draw.viewport, viewport));
      if (!visible.includes(id)) {
        expect(scissor, `${id}: the DOM pane is fully hidden`).toBeNull();
        expect(bank, `${id}: a hidden pane submits no native draws`).toHaveLength(0);
        continue;
      }
      expect(scissor, `${id}: visible DOM clip`).not.toBeNull();
      expect(bank.at(-1)?.scissor, `${id}: latest native draw uses current DOM viewport and scissor edges`).toEqual(scissor);
      const clipped = bank.filter((draw) => draw.scissor && aligned(draw.scissor, scissor!));
      const buffers = new Set(clipped.flatMap(({ indexBuffer }) => indexBuffer === null ? [] : [indexBuffer]));
      expect(buffers.size, `${id}: actual indexed Rose geometry in this pane`).toBeGreaterThan(0);
      indexed.set(id, [...buffers].sort((a, b) => a - b));
    }
  }).toPass({ timeout: 15_000 });
  return { ...sample, indexed };
}

async function captureGap(page: Page) {
  const clip = await pane(page, "a").evaluate((node, otherTestId) => {
    const a = node.getBoundingClientRect();
    const b = document.querySelector(`[data-testid="${otherTestId}"]`)!.getBoundingClientRect();
    const x = Math.ceil(a.right) + 2;
    return {
      x,
      y: Math.ceil(Math.max(a.top, b.top)) + 20,
      width: Math.floor(b.left) - x - 2,
      height: Math.floor(Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) - 40,
    };
  }, `${previewMarker}b`);
  expect(clip.width, "desktop layout leaves a physical gap between the panes").toBeGreaterThan(0);
  const screenshot = await page.screenshot({ clip, scale: "css" });
  const botanicalPixels = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if ((r - g > 28 && r - b > 14) || (g - r > 8 && g - b > 12)) count++;
    }
    return count;
  }, screenshot.toString("base64"));
  expect(botanicalPixels, "no petal or foliage pixels bleed through the in-flow gap").toBe(0);
  return screenshot;
}

async function expectUnavailable(page: Page) {
  const unavailable = page.getByTestId("rose-shared-unavailable");
  await expect(unavailable).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  const retry = page.getByRole("button", { name: "Try again", exact: true });
  await expect(retry).toBeEnabled();
  for (const id of ids) {
    await expect(bloomButton(page, id, "1")).toBeEnabled();
  }
  return retry;
}

function observeScripts(page: Page) {
  const scripts: Promise<{ url: string; body: string }>[] = [];
  page.on("response", (response: Response) => {
    if (response.ok() && (response.request().resourceType() === "script" ||
      /javascript|ecmascript/i.test(response.headers()["content-type"] ?? ""))) {
      scripts.push(response.text().then((body) => ({ url: response.url(), body })));
    }
  });
  return scripts;
}

if (process.env.DEV_INSPECTION === "1") {
  for (const [route, heading, included, excluded] of [
    [`${inspectionRoute}?compare=master`, "Rose organ inspection", inspectionMarker, previewMarker],
    [previewRoute, "Shared Rose previews", previewMarker, inspectionMarker],
  ] as const) {
    test(`${heading} loads only its own route client`, async ({ page }) => {
      const scripts = observeScripts(page);
      expect((await page.goto(route))?.status()).toBe(200);
      await expect(page).toHaveURL(route);
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      await expect.poll(async () => (await Promise.all(scripts)).some(({ body }) => body.includes(included))).toBe(true);
      const leaked = (await Promise.all(scripts)).filter(({ body }) => body.includes(excluded));
      expect(leaked.map(({ url }) => url), "chunks containing the other inspection client").toEqual([]);
    });
  }

  test("one lazy canvas draws two independently retained Roses in current DOM bounds", async ({ page }, info) => {
    const errors = observePageErrors(page);
    const rendererMessages: string[] = [];
    page.on("console", (message) => {
      if (/GL_INVALID|THREE\.WebGLProgram|WebGL context lost|could not draw/i.test(message.text())) {
        rendererMessages.push(message.text());
      }
    });
    await observeRenderer(page);
    await page.setViewportSize(cold);
    await openPreview(page);
    await select(page, "a", "0.5", true);
    await select(page, "a", "0", true);
    await settleFrames(page);
    for (const id of ids) {
      await expect(pane(page, id)).not.toBeInViewport();
      await notPainted(page, id);
    }
    await expect(page.locator("canvas")).toHaveCount(0);
    expect(await nativeState(page)).toMatchObject({ attempts: 0, contexts: [], drawCount: 0 });

    await showOnlyA(page);
    await painted(page, "a", "0");
    await notPainted(page, "b");
    const aOnly = await expectDraws(page, 0, ["a"]);
    expect(aOnly).toMatchObject({
      attempts: 1, contexts: [{ attached: true, lost: false }], current: 1,
      readyOccurrences: ["rose-shared-card-a"],
    });
    await expect(page.locator("canvas")).toHaveCount(1);
    const original = (await canvas(page).elementHandle())!;
    expect(await canvas(page).evaluate((element) => getComputedStyle(element).pointerEvents)).toBe("none");
    await expect(page.getByTestId("rose-shared-canvas")).toHaveAttribute("aria-hidden", "true");
    await expectPaintedRose(pane(page, "a"));

    const beforeBoth = (await nativeState(page)).drawCount;
    await showBoth(page);
    await painted(page, "b", "0");
    const both = await expectDraws(page, beforeBoth, ids);
    expect(both.current).toBe(1);
    expect(both.indexed.get("a")).toEqual(aOnly.indexed.get("a"));
    expect(both.indexed.get("a")!.filter((buffer) => both.indexed.get("b")!.includes(buffer)),
      "same authored Rose and bloom use separate native geometry in each occurrence").toEqual([]);
    const aBud = await expectPaintedRose(pane(page, "a"));
    const bBud = await expectPaintedRose(pane(page, "b"));

    const beforeHalf = (await nativeState(page)).drawCount;
    await select(page, "a", "0.5");
    await painted(page, "a", "0.5");
    await painted(page, "b", "0");
    const half = await expectDraws(page, beforeHalf, ids);
    expect(half.indexed.get("b")).toEqual(both.indexed.get("b"));
    const aHalf = await expectPaintedRose(pane(page, "a"), { bud: aBud });
    await expectPaintedRose(pane(page, "b"), { bud: { ...bBud, samePose: true } });

    await select(page, "a", "1");
    await painted(page, "a", "1");
    const aOpen = await expectPaintedRose(pane(page, "a"), { bud: aBud, half: aHalf });
    await select(page, "b", "0.5");
    await painted(page, "b", "0.5");
    const bHalf = await expectPaintedRose(pane(page, "b"), { bud: bBud });
    await select(page, "b", "1");
    await painted(page, "b", "1");
    const bOpen = await expectPaintedRose(pane(page, "b"), { bud: bBud, half: bHalf });
    await expectPaintedRose(pane(page, "a"), { open: { ...aOpen, samePose: true } });
    const gap = await captureGap(page);
    await info.attach("open-a", { body: aOpen.screenshot, contentType: "image/png" });
    await info.attach("open-b", { body: bOpen.screenshot, contentType: "image/png" });
    await info.attach("preview-gap", { body: gap, contentType: "image/png" });

    const beforePartial = (await nativeState(page)).drawCount;
    // A short viewport and a known top crop force a scissor smaller than the
    // viewport. The full native viewport must not reframe the clipped plant.
    await page.setViewportSize({ ...desktop, height: 245 });
    await pane(page, "a").evaluate((node) => {
      window.scrollTo({ top: window.scrollY + node.getBoundingClientRect().top + 30, behavior: "instant" });
    });
    const partial = await expectDraws(page, beforePartial, ids);
    for (const { viewport, scissor } of partial.frames) {
      expect(scissor![3], "partial scrolling clips the scissor only").toBeLessThan(viewport[3]);
    }

    await hideBoth(page, desktop.width);
    const idle = await nativeState(page);
    await page.setViewportSize(cold);
    await select(page, "a", "0", true);
    await select(page, "a", "0.5", true);
    for (const id of ids) {
      await expect(pane(page, id)).not.toBeInViewport();
      await painted(page, id, "1");
    }
    await settleFrames(page);
    expect(await nativeState(page)).toEqual(idle);

    await showOnlyA(page);
    await painted(page, "a", "0.5");
    const resumedA = await expectDraws(page, idle.drawCount, ["a"]);
    expect(resumedA.current).toBe(1);
    expect(resumedA.indexedDisposals, "the newly visible A now replaces its old pose geometry")
      .toBeGreaterThan(idle.indexedDisposals);
    await showBoth(page);
    await painted(page, "b", "1");
    const restored = await expectDraws(page, resumedA.drawCount, ids);
    expect(restored).toMatchObject({ attempts: 1, contexts: [{ attached: true, lost: false }], current: 1 });
    expect(restored.indexed.get("b")).toEqual(partial.indexed.get("b"));
    expect(await canvas(page).evaluate((node, previous) => node === previous, original)).toBe(true);
    await expectPaintedRose(pane(page, "a"), { half: { ...aHalf, samePose: true }, open: aOpen });
    await expectPaintedRose(pane(page, "b"), { open: { ...bOpen, samePose: true } });
    expect(rendererMessages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("native shared-context loss while hidden needs explicit retry and the replacement is released on leave", async ({ page }) => {
    const errors = observePageErrors(page);
    await observeRenderer(page);
    await page.setViewportSize(desktop);
    await openPreview(page);
    await showBoth(page);
    await select(page, "a", "0.5");
    await select(page, "b", "1");
    await painted(page, "a", "0.5");
    await painted(page, "b", "1");
    const aHalf = await expectPaintedRose(pane(page, "a"));
    const bOpen = await expectPaintedRose(pane(page, "b"));
    const original = (await canvas(page).elementHandle())!;

    await hideBoth(page, desktop.width);
    const idle = await nativeState(page);
    expect(await original.evaluate((node) => (window as ProbeWindow).roseSharedNative.lose(node)))
      .toEqual({ trusted: true, lost: true });
    await expectUnavailable(page);
    for (const id of ids) await notPainted(page, id);
    await showBoth(page);
    await settleFrames(page);
    const retry = await expectUnavailable(page);
    expect(await nativeState(page)).toMatchObject({
      attempts: 1, contexts: [{ attached: false, lost: true }], drawCount: idle.drawCount, clears: idle.clears,
    });
    await expect(bloomButton(page, "a", "0.5")).toHaveAttribute("aria-pressed", "true");
    await expect(bloomButton(page, "b", "1")).toHaveAttribute("aria-pressed", "true");

    await retry.click();
    await showBoth(page);
    await painted(page, "a", "0.5");
    await painted(page, "b", "1");
    await expect(page.getByTestId("rose-shared-unavailable")).toHaveCount(0);
    await expect(page.locator("canvas")).toHaveCount(1);
    const recovered = await expectDraws(page, idle.drawCount, ids);
    expect(recovered).toMatchObject({
      attempts: 2, current: 2,
      contexts: [{ attached: false, lost: true }, { attached: true, lost: false }],
    });
    expect(await canvas(page).evaluate((node, before) => node === before, original)).toBe(false);
    await expectPaintedRose(pane(page, "a"), { half: { ...aHalf, samePose: true } });
    await expectPaintedRose(pane(page, "b"), { open: { ...bOpen, samePose: true } });

    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Gallery" }).click();
    await expect(page).toHaveURL("/gallery/");
    await expect(page.getByRole("heading", { name: "Authored collection", exact: true })).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect.poll(async () => (await nativeState(page)).contexts).toEqual([
      { attached: false, lost: true }, { attached: false, lost: true },
    ]);
    expect(errors).toEqual([]);
  });

  for (const fault of ["startup", "link", "draw"] as const) {
    test(`a shared ${fault} failure never reports the first paint and recovers only on retry`, async ({ page }) => {
      const errors = observePageErrors(page);
      await observeRenderer(page, fault);
      await page.setViewportSize(desktop);
      await openPreview(page);
      await expectUnavailable(page);
      const failed = await nativeState(page);
      expect(failed).toMatchObject({ attempts: 1, current: null, injected: fault, readyOccurrences: [] });
      if (fault === "link") expect(failed.link).toEqual({ compiled: true, linked: false });
      if (fault === "startup") expect(failed.contexts).toEqual([]);
      if (fault === "draw") expect(failed.drawCount).toBe(0);
      for (const id of ids) await notPainted(page, id);

      await select(page, "a", "0.5");
      await select(page, "b", "1");
      await hideBoth(page, desktop.width);
      await showBoth(page);
      await settleFrames(page);
      const retry = await expectUnavailable(page);
      expect(await nativeState(page)).toMatchObject({ attempts: 1, drawCount: failed.drawCount });
      await retry.click();
      await showBoth(page);
      await painted(page, "a", "0.5");
      await painted(page, "b", "1");
      const recovered = await expectDraws(page, failed.drawCount, ids);
      expect(recovered.attempts).toBe(2);
      const healthy = { attached: true, lost: false };
      await expect.poll(async () => (await nativeState(page)).contexts).toEqual(
        fault === "startup" ? [healthy] : [{ attached: false, lost: true }, healthy],
      );
      await expectPaintedRose(pane(page, "a"));
      await expectPaintedRose(pane(page, "b"));
      expect(errors).toEqual([]);
    });
  }
} else {
  // Unflagged test process: run against ordinary dev or the production server,
  // even when its build/start received DEV_INSPECTION=1.
  test("disabled shared previews return 404 without exposing a client module", async ({ page, request }) => {
    expect((await request.get(inspectionRoute, { maxRedirects: 0 })).status()).toBe(404);

    const scripts = observeScripts(page);
    const document = (await page.goto(previewRoute))!;
    expect(document.status(), previewRoute).toBe(404);
    await expect(page).toHaveURL(previewRoute);
    const html = await document.text();
    expect(document.headers()["content-type"]).toContain("text/html");
    const flight = await request.get(`${previewRoute}?_rsc=`, { headers: { RSC: "1" } });
    expect(flight.status(), "Flight request cannot resolve the private route").toBe(404);
    const fragment = await request.get(previewRoute, {
      headers: { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": "/_tree" },
    });
    expect([204, 404], "there is no private fragment to prefetch").toContain(fragment.status());
    const references = new Set<string>();
    for (const [name, body] of [
      ["HTML", html], ["Flight", await flight.text()], ["fragment", await fragment.text()],
    ]) {
      expect(body, `${name} does not reference the preview client`).not.toMatch(previewSignature);
      for (const match of body.matchAll(/\/_next\/static\/[^"'\\\s<>]+?\.[cm]?js\b/g)) {
        references.add(match[0]);
      }
    }
    expect(references.size, "inspect the actual JS references in the Next fallback").toBeGreaterThan(0);
    const referencedScripts = await Promise.all([...references].map(async (url) => {
      const response = await request.get(url, { maxRedirects: 0 });
      expect(response.ok(), `404 fallback references a readable script: ${url}`).toBe(true);
      return { url, body: await response.text() };
    }));
    const loadedScripts = await Promise.all(scripts);
    expect(loadedScripts, "the browser loads the public app shell").not.toHaveLength(0);
    expect(
      [...loadedScripts, ...referencedScripts].filter(({ body }) => previewSignature.test(body)).map(({ url }) => url),
      "neither browser downloads nor 404 manifest references expose the preview",
    ).toEqual([]);
  });

  test("production output contains no shared preview route, Flight entry, or static JS", async () => {
    const distDir = process.env.LC_WEB_TEST_PRODUCTION_DIST_DIR;
    if (!distDir) {
      test.skip(true, "Set LC_WEB_TEST_PRODUCTION_DIST_DIR to the absolute path of the fresh app production build.");
      return;
    }
    expect(isAbsolute(distDir), "explicit build output directory").toBe(true);
    const buildId = await readFile(join(distDir, "BUILD_ID"), "utf8");
    expect(buildId.trim()).not.toBe("");
    const appPaths = JSON.parse(await readFile(join(distDir, "server", "app-paths-manifest.json"), "utf8"));
    expect(appPaths).toHaveProperty(`${inspectionRoute}page`);
    expect(appPaths).not.toHaveProperty(`${previewRoute}page`);

    const appPath = join(distDir, "server", "app");
    const staticPath = join(distDir, "static");
    const [appFiles, staticFiles] = await Promise.all([
      readdir(appPath, { recursive: true, withFileTypes: true }),
      readdir(staticPath, { recursive: true, withFileTypes: true }),
    ]);
    const pageArtifacts = appFiles.filter((entry) =>
      entry.isFile() && /(?:\.(?:html|rsc)|_client-reference-manifest\.js)$/.test(entry.name),
    );
    const staticScripts = staticFiles.filter((entry) => entry.isFile() && /\.[cm]?js$/.test(entry.name));
    expect(pageArtifacts.some(({ name }) => name.endsWith(".html")), "built app HTML").toBe(true);
    expect(pageArtifacts.some(({ name }) => name.endsWith(".segment.rsc")), "built app Flight fragments").toBe(true);
    expect(staticScripts, "built app static JavaScript").not.toHaveLength(0);
    const exposed: string[] = [];
    for (const entry of [...pageArtifacts, ...staticScripts]) {
      const path = join(entry.parentPath, entry.name);
      if (previewSignature.test(await readFile(path, "utf8"))) exposed.push(path);
    }
    expect(exposed).toEqual([]);
  });
}
