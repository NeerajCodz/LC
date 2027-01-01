import {
  expect,
  test,
  type Locator,
  type Page,
  type Request,
  type Response,
  type TestInfo,
} from "@playwright/test";
import { expectPaintedRose } from "./rose-route-fixture";

const roseRoute = "/flower/rose/";
const previewPane = (page: Page) =>
  page.locator("[data-gallery-rose-preview]");

// All ten rows on the first browse page also match "i".
const pageOne = [
  "Black Bat Flower",
  "Jade Vine",
  "Red Kangaroo Paw",
  "Love-in-a-Mist",
  "Borage",
  "Gloriosa Lily",
  "Great White Trillium",
  "Devil’s Trumpet",
  "Giant Allium",
  "Rosemary Grevillea",
];
const filteredPageTwo = [
  "Yellow Slipperwort",
  "Gazania",
  "Scarlet Sage",
  "Flowering Tobacco",
  "Purple Coneflower",
  "Rose",
  "Lotus",
  "Marigold",
  "Sunflower",
  "Tulip",
];

// Use literals unique to the draw code, the Three study host, and the species
// evaluator to identify their emitted bundles, not build-specific chunk names.
const roseScriptMarkers = {
  canvas: "The Rose study renderer could not draw a frame.",
  host: "Rose study host is disposed",
  evaluator: "Garden rose study, no cultivar or scientific assertion",
};
const inspectionScriptMarkers = {
  organInspection: "rose-organ-context",
  sharedPreview: "rose-shared-pane-",
};
const galleryRendererMarker = "The Rose preview was removed.";
const scriptMarkers = {
  ...roseScriptMarkers,
  ...inspectionScriptMarkers,
  galleryRenderer: galleryRendererMarker,
  canonicalControls: "Rose close-up",
};

function observePrivateRequests(page: Page, origin: string) {
  const requests: Request[] = [];
  type Inspection = { markers?: string[]; bodyError?: string };
  const scripts = new Map<Request, Promise<Inspection>>();
  const recordRequest = (request: Request) => {
    if (new URL(request.url()).origin === origin) requests.push(request);
  };
  const inspectScript = (response: Response) => {
    const request = response.request();
    if (new URL(response.url()).origin !== origin || !response.ok()) return;
    const contentType = response.headers()["content-type"] ?? "";
    if (
      request.resourceType() !== "script" &&
      !/javascript|ecmascript/i.test(contentType)
    )
      return;
    scripts.set(
      request,
      response.text().then(
        (body) => ({
          markers: Object.entries(scriptMarkers)
            .filter(([, literal]) => body.includes(literal))
            .map(([name]) => name),
        }),
        (error: unknown) => ({ bodyError: String(error) }),
      ),
    );
  };
  page.on("request", recordRequest);
  page.on("response", inspectScript);

  // Phase boundaries use request initiation: a slow response cannot turn an
  // offscreen preload into a legitimate on-screen fetch.
  let intersection: number | undefined;
  return {
    allowIntersection() {
      intersection = requests.length;
    },
    async finish(selectedDocument: Request, info: TestInfo) {
      page.off("request", recordRequest);
      page.off("response", inspectScript);
      const selection = requests.indexOf(selectedDocument);
      expect(
        selection,
        "the click initiates a native Rose document request",
      ).toBeGreaterThan(0);
      const traffic = await Promise.all(
        requests.map(async (request) => ({
          url: request.url(),
          method: request.method(),
          resourceType: request.resourceType(),
          ...(await scripts.get(request)),
        })),
      );
      const beforeSelection = traffic.slice(0, selection);
      const selectedRose = traffic.slice(selection);
      const cold = beforeSelection.slice(0, intersection ?? selection);
      const preview =
        intersection === undefined ? [] : beforeSelection.slice(intersection);
      await info.attach("collection-and-rose-network", {
        body: JSON.stringify(
          { beforeSelection, intersection, selectedRose },
          null,
          2,
        ),
        contentType: "application/json",
      });

      expect(
        traffic.filter(({ bodyError }) => bodyError),
        "observed JavaScript bodies are readable",
      ).toEqual([]);
      expect(
        cold.filter(({ markers }) => markers?.length),
        "no Rose runtime on a no-Rose page, below the gallery fold, or anywhere on home",
      ).toEqual([]);
      expect(
        beforeSelection.filter(({ url }) =>
          /\/flower\/rose(?:[/.]|$)/.test(new URL(url).pathname),
        ),
        "no canonical Rose document, Flight, or segment request before selection",
      ).toEqual([]);
      expect(
        beforeSelection.filter(({ markers }) => markers?.includes("canonicalControls")),
        "the gallery preview must not download the canonical study controls",
      ).toEqual([]);
      expect(
        traffic.filter(({ url, markers }) =>
          /\/dev\/inspection(?:[/_.-]|$)/.test(new URL(url).pathname) ||
          markers?.some((name) => Object.hasOwn(inspectionScriptMarkers, name)),
        ),
        "neither collection nor canonical Rose loads inspection routes or clients",
      ).toEqual([]);

      const coldPaths = new Set(cold.map(({ url }) => new URL(url).pathname));
      for (const name of Object.keys(roseScriptMarkers)) {
        const bundles = (intersection === undefined ? selectedRose : preview)
          .filter(({ markers }) => markers?.includes(name));
        expect(
          bundles,
          `${intersection === undefined ? "the canonical study" : "the intersecting gallery pane"} loads the authored Rose ${name}`,
        ).not.toHaveLength(0);
        for (const { url } of bundles) {
          expect(
            coldPaths.has(new URL(url).pathname),
            `no cold request for ${url}`,
          ).toBe(false);
        }
      }
      expect(
        preview.some(({ markers }) => markers?.includes("galleryRenderer")),
        "only gallery intersection fetches the dedicated preview renderer",
      ).toBe(intersection !== undefined);
      expect(
        selectedRose.some(({ markers }) => markers?.includes("galleryRenderer")),
        "the canonical study does not fetch the gallery renderer",
      ).toBe(false);
      expect(
        selectedRose.some(({ markers }) => markers?.includes("canonicalControls")),
        "canonical control code is fetched only after explicit navigation",
      ).toBe(true);
    },
  };
}

type NativeWindow = typeof window & {
  galleryRoseProbe: {
    read(): {
      attempts: number;
      contexts: number;
      current: number | null;
      lost: boolean | null;
      draws: number;
      clears: number;
      petalPixels: number;
    };
    lose(canvas: Element): Promise<boolean | "unsupported">;
  };
};

async function observeNativeCanvas(page: Page) {
  await page.addInitScript(() => {
    type GL = WebGL2RenderingContext;
    const attempts = new Set<HTMLCanvasElement>();
    const contexts = new Map<GL, {
      id: number;
      petalPixels: number;
      queuedSample: boolean;
    }>();
    let draws = 0;
    let clears = 0;

    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (/^(?:experimental-)?webgl2?$/.test(type)) attempts.add(this);
        const gl = Reflect.apply(getContext, this, [type, ...args]);
        if (type === "webgl2" && gl && !contexts.has(gl)) {
          contexts.set(gl, {
            id: contexts.size + 1,
            petalPixels: 0,
            queuedSample: false,
          });
        }
        return gl;
      },
    });

    function recordDraw(gl: GL, count: number) {
      const context = contexts.get(gl);
      if (!context || count <= 0 || gl.isContextLost()) return;
      draws++;
      if (context.queuedSample || context.petalPixels > 12) return;
      context.queuedSample = true;
      // Sample after the draw calls, before the compositor can discard the
      // default buffer; don't request preserveDrawingBuffer to make it testable.
      queueMicrotask(() => {
        context.queuedSample = false;
        const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
        if (
          !width || !height || gl.isContextLost() ||
          gl.getParameter(gl.FRAMEBUFFER_BINDING) !== null
        ) return;
        const rgba = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        let petals = 0;
        for (let y = 0; y < 64; y++) {
          const row = Math.floor((y + 0.5) * height / 64) * width;
          for (let x = 0; x < 64; x++) {
            const i = (row + Math.floor((x + 0.5) * width / 64)) * 4;
            // Same crown mask as the compositor witness, not studio beige.
            if (rgba[i] - rgba[i + 1] > 28 && rgba[i] - rgba[i + 2] > 14) petals++;
          }
        }
        context.petalPixels = petals;
      });
    }

    const prototype = WebGL2RenderingContext.prototype;
    const {
      clear, drawArrays, drawElements, drawArraysInstanced, drawElementsInstanced,
    } = prototype;
    prototype.clear = function (mask) {
      clear.call(this, mask);
      if (contexts.has(this)) clears++;
    };
    prototype.drawArrays = function (mode, first, count) {
      drawArrays.call(this, mode, first, count);
      recordDraw(this, count);
    };
    prototype.drawElements = function (mode, count, type, offset) {
      drawElements.call(this, mode, count, type, offset);
      recordDraw(this, count);
    };
    prototype.drawArraysInstanced = function (mode, first, count, instances) {
      drawArraysInstanced.call(this, mode, first, count, instances);
      if (instances > 0) recordDraw(this, count);
    };
    prototype.drawElementsInstanced = function (mode, count, type, offset, instances) {
      drawElementsInstanced.call(this, mode, count, type, offset, instances);
      if (instances > 0) recordDraw(this, count);
    };

    function findContext(canvas: Element | null) {
      for (const gl of contexts.keys()) {
        if (gl.canvas === canvas) return gl;
      }
    }

    (window as NativeWindow).galleryRoseProbe = {
      read() {
        const gl = findContext(document.querySelector("canvas"));
        const context = gl && contexts.get(gl);
        return {
          attempts: attempts.size,
          contexts: contexts.size,
          current: context?.id ?? null,
          lost: gl?.isContextLost() ?? null,
          draws,
          clears,
          petalPixels: context?.petalPixels ?? 0,
        };
      },
      async lose(canvas) {
        const gl = findContext(canvas);
        const extension = gl?.getExtension("WEBGL_lose_context");
        if (!gl || !extension) return "unsupported";
        const { promise, resolve } = Promise.withResolvers<boolean>();
        canvas.addEventListener(
          "webglcontextlost",
          (event) => resolve(event.isTrusted && gl.isContextLost()),
          { once: true },
        );
        extension.loseContext();
        return promise;
      },
    };
  });
}

const readNative = (page: Page) =>
  page.evaluate(() => (window as NativeWindow).galleryRoseProbe.read());

async function settleViewport(page: Page) {
  await page.evaluate(() => {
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

async function expectColdCanvas(page: Page) {
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(await readNative(page), "no offscreen WebGL initialization or draw").toMatchObject({
    attempts: 0,
    contexts: 0,
    draws: 0,
    clears: 0,
  });
}

async function enterPane(pane: Locator) {
  await pane.scrollIntoViewIfNeeded();
  await expect(pane).toBeInViewport();
}

async function leavePane(page: Page, pane: Locator) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect(pane).not.toBeInViewport();
  await settleViewport(page);
}

async function expectNativePaint(page: Page, pane: Locator, attempt = 1) {
  const canvas = pane.locator("canvas").and(
    pane.getByRole("img", { name: "3D rose preview", exact: true }),
  );
  await expect(canvas).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(1);
  await expect
    .poll(async () => (await readNative(page)).petalPixels, {
      message: "native default framebuffer contains authored Rose petal pixels",
    })
    .toBeGreaterThan(12);
  const native = await readNative(page);
  expect(native).toMatchObject({
    attempts: attempt,
    contexts: attempt,
    current: attempt,
    lost: false,
  });
  expect(native.draws).toBeGreaterThan(0);
  await expect(pane.getByRole("status")).toHaveCount(0);
  return canvas;
}

const searchBox = (page: Page) =>
  page.getByRole("searchbox", {
    name: "Search authored specimens",
    exact: true,
  });
const pagination = (page: Page) =>
  page.getByRole("navigation", { name: "Collection pagination", exact: true });

async function expectResults(
  page: Page,
  location: string,
  query: string,
  names: string[],
) {
  await expect(page).toHaveURL(location);
  await expect(
    page.getByRole("heading", { name: "Authored collection", exact: true }),
  ).toBeVisible();
  await expect(searchBox(page)).toHaveValue(query);
  await expect(
    page.getByRole("main").getByRole("heading", { level: 2 }),
  ).toHaveText(names);
  const hasPreview = location.startsWith("/gallery/") && names.includes("Rose");
  await expect(previewPane(page)).toHaveCount(hasPreview ? 1 : 0);
  if (!hasPreview) await expect(page.locator("canvas")).toHaveCount(0);
}

async function navigateBy(
  page: Page,
  location: string,
  action: () => Promise<void>,
) {
  const url = new URL(location, page.url()).href;
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === url && response.request().isNavigationRequest(),
    ),
    action(),
  ]);
  expect(response.request().method()).toBe("GET");
  expect(response.status()).toBe(200);
  await page.waitForLoadState("load");
  return response;
}

async function expectRose(page: Page) {
  await expect(page).toHaveURL(roseRoute);
  await expect(
    page.getByRole("heading", { name: "Rose study", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("combobox", { name: "Bloom stage", exact: true })
      .getByRole("option"),
  ).toHaveText(["Bud", "Half-open", "Open"]);
}

for (const path of ["/", "/gallery/"] as const) {
  const gallery = path === "/gallery/";
  const behavior = gallery
    ? "loads only the intersecting authored Rose"
    : "does not fetch Rose before selection";
  test(`${path} ${behavior} and restores collection history`, async ({
    page,
    baseURL,
    hasTouch,
  }, info) => {
    const trace = observePrivateRequests(page, new URL(path, baseURL).origin);
    await observeNativeCanvas(page);
    const initial = await page.goto(path);
    expect(initial?.status()).toBe(200);
    await expectResults(page, path, "", pageOne);
    await settleViewport(page);
    await expectColdCanvas(page);

    const search = searchBox(page);
    const query = "i";
    const searched = `${path}?q=${query}`;
    const second = `${searched}&page=2`;
    await search.pressSequentially(query);
    await navigateBy(page, searched, () => search.press("Enter"));
    await expectResults(page, searched, query, pageOne);
    await settleViewport(page);
    await expectColdCanvas(page);
    const next = pagination(page).getByRole("link", {
      name: "Next",
      exact: true,
    });
    await expect(next).toHaveAttribute("href", second);
    const results = await navigateBy(page, second, () => next.click());
    expect(await results.text()).not.toMatch(
      /legacy-v1-module|components\/flowers\//,
    );
    await expectResults(page, second, query, filteredPageTwo);

    const main = page.getByRole("main");
    const rose = main.getByRole("link", {
      name: "Open Rose study",
      exact: true,
    });
    const lotus = main.getByRole("listitem").filter({
      has: page.getByRole("heading", { name: "Lotus", exact: true }),
    });
    await expect(
      lotus.getByText("Nelumbo nucifera", { exact: true }),
    ).toBeVisible();
    await expect(
      lotus.getByText("Nelumbonaceae", { exact: true }),
    ).toBeVisible();
    await expect(
      lotus.getByText("Study unavailable in this preview", { exact: true }),
    ).toBeVisible();
    await expect(lotus.getByRole("link")).toHaveCount(0);
    await expect(main.getByRole("button")).toHaveText(["Search"]);
    await expect(main.getByRole("combobox")).toHaveCount(0);
    await expect(main.locator("[download]")).toHaveCount(0);
    expect(
      await main
        .locator("a[href]")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    ).toEqual([roseRoute, searched, `${searched}&page=3`]);

    const pane = previewPane(page);
    if (gallery) {
      const reserved = await pane.evaluate((node, href) => {
        const { top, width, height } = node.getBoundingClientRect();
        const anchor = node.closest("li")?.querySelector(`a[href="${href}"]`);
        return {
          belowFold: top >= window.innerHeight,
          followsAnchor: !!anchor &&
            !!(anchor.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING),
          width,
          height,
        };
      }, roseRoute);
      expect(reserved).toMatchObject({ belowFold: true, followsAnchor: true });
      expect(reserved.height).toBeGreaterThan(0);
      expect(Math.abs(reserved.width - reserved.height * 4 / 3)).toBeLessThanOrEqual(2);
      // Expose the canonical link without intersecting the pane.
      await pane.evaluate((node) => {
        const viewport = window.visualViewport;
        const bottom = viewport
          ? viewport.offsetTop + viewport.height
          : window.innerHeight;
        window.scrollBy({
          top: node.getBoundingClientRect().top - bottom - 4,
          behavior: "instant",
        });
      });
      await expect(pane).not.toBeInViewport();
    } else {
      await rose.scrollIntoViewIfNeeded();
    }
    await expect(rose).toBeInViewport({ ratio: gallery ? 0.5 : 1 });
    // Bound the absence witness long enough for deferred prefetch to run.
    await page.waitForTimeout(750);
    await expectColdCanvas(page);
    if (!hasTouch) {
      await rose.hover();
      await expect(rose.and(page.locator(":hover"))).toHaveCount(1);
      await page.waitForTimeout(750);
      await expectColdCanvas(page);
    }

    if (gallery) {
      await expect(pane).not.toBeInViewport();
      trace.allowIntersection();
      await enterPane(pane);
      const canvas = await expectNativePaint(page, pane);
      const initialPixels = await expectPaintedRose(canvas);
      await info.attach("gallery-visible-rose", {
        body: initialPixels.screenshot,
        contentType: "image/png",
      });
      const original = await canvas.elementHandle();
      const viewport = page.viewportSize()!;
      await leavePane(page, pane);
      const paused = await readNative(page);
      await page.setViewportSize({ ...viewport, width: viewport.width - 24 });
      await expect(pane).not.toBeInViewport();
      await settleViewport(page);
      await page.setViewportSize(viewport);
      await settleViewport(page);
      await expect(pane).not.toBeInViewport();
      expect(
        await readNative(page),
        "offscreen resizing submits no draws or clears",
      ).toEqual(paused);
      await expect(page.locator("canvas")).toHaveCount(1);
      expect(
        await canvas.evaluate((node, before) => node === before, original),
      ).toBe(true);

      await enterPane(pane);
      await expect
        .poll(async () => (await readNative(page)).draws)
        .toBeGreaterThan(paused.draws);
      expect(
        await canvas.evaluate((node, before) => node === before, original),
      ).toBe(true);
      expect(await readNative(page)).toMatchObject({
        attempts: 1,
        contexts: 1,
        current: 1,
        lost: false,
      });
      await expectPaintedRose(canvas, {
        initial: { screenshot: initialPixels.screenshot, samePose: true },
      });
    }

    const chosen = await navigateBy(page, roseRoute, () =>
      hasTouch ? rose.tap() : rose.click(),
    );
    await expectRose(page);
    await trace.finish(chosen.request(), info);

    await page.goBack();
    await expectResults(page, second, query, filteredPageTwo);
    expect((await page.reload())?.status()).toBe(200);
    await expectResults(page, second, query, filteredPageTwo);
    await page.goBack();
    await expectResults(page, searched, query, pageOne);
    await page.goForward();
    await expectResults(page, second, query, filteredPageTwo);
    await page.goForward();
    await expectRose(page);
  });
}

for (const departure of ["scrolling offscreen", "leaving the route"] as const) {
  test(`a blocked gallery Rose import cannot start WebGL after ${departure}`, async ({
    page,
    hasTouch,
  }, info) => {
    const location = "/gallery/?q=i&page=2";
    await observeNativeCanvas(page);
    expect((await page.goto(location))?.status()).toBe(200);
    await expectResults(page, location, "i", filteredPageTwo);
    const pane = previewPane(page);
    await expect(pane).not.toBeInViewport();
    await expectColdCanvas(page);

    const origin = new URL(page.url()).origin;
    const release = Promise.withResolvers<void>();
    let blocked: Request | undefined;
    await page.route(
      (url) => url.origin === origin && /^\/_next\/static\/.*\.[cm]?js$/.test(url.pathname),
      async (route) => {
        const response = await route.fetch();
        const drawCode = response.ok() &&
          (await response.text()).includes(galleryRendererMarker);
        if (drawCode && !blocked) {
          blocked = route.request();
          await release.promise;
        }
        await route.fulfill({ response });
      },
    );

    try {
      await enterPane(pane);
      await expect
        .poll(() => blocked?.url(), {
          message: "positive intersection requests the real Gallery Rose renderer",
        })
        .toBeDefined();
      await expectColdCanvas(page);

      if (departure === "leaving the route") {
        // Keep the old document alive so its import can actually complete
        // after the gallery has unmounted, rather than being canceled by a reload.
        const root = page.locator("html");
        const document = await root.elementHandle();
        const home = page
          .getByRole("navigation", { name: "Main navigation", exact: true })
          .getByRole("link", { name: "Home", exact: true });
        if (hasTouch) await home.tap();
        else await home.click();
        await expectResults(page, "/", "", pageOne);
        expect(
          await root.evaluate((node, before) => node === before, document),
          "client navigation retains the document that started the import",
        ).toBe(true);
      } else {
        await leavePane(page, pane);
      }

      const downloaded = page.waitForEvent(
        "requestfinished",
        (request) => request === blocked,
      );
      release.resolve();
      await downloaded;
      await settleViewport(page);
      if (departure === "scrolling offscreen") {
        await expect(pane).not.toBeInViewport();
      }
      await expectColdCanvas(page);

      if (departure === "leaving the route") {
        await page.goBack();
        await expectResults(page, location, "i", filteredPageTwo);
      }
      await enterPane(pane);
      await expect
        .poll(async () => (await readNative(page)).draws)
        .toBeGreaterThan(0);
      const resumed = await readNative(page);
      expect(resumed).toMatchObject({
        attempts: 1, contexts: 1, current: 1, lost: false,
      });
      await info.attach("gallery-rose-blocked-import", {
        body: JSON.stringify({ heldScript: blocked?.url(), resumed }),
        contentType: "application/json",
      });
    } finally {
      release.resolve();
      await page.unrouteAll({ behavior: "wait" });
    }
  });
}

test("the gallery Rose falls back after native context loss until explicitly retried", async ({
  page,
  hasTouch,
}) => {
  const location = "/gallery/?q=i&page=2";
  await observeNativeCanvas(page);
  expect((await page.goto(location))?.status()).toBe(200);
  await expectResults(page, location, "i", filteredPageTwo);
  const pane = previewPane(page);
  await enterPane(pane);
  const canvas = await expectNativePaint(page, pane);
  const original = await canvas.elementHandle();
  await leavePane(page, pane);
  const lost = await original.evaluate(
    (node) => (window as NativeWindow).galleryRoseProbe.lose(node),
  );
  test.skip(lost === "unsupported", "Native WEBGL_lose_context is unavailable");
  expect(lost, "the browser lost the original preview context").toBe(true);

  await enterPane(pane);
  await expect(pane.getByRole("status")).toHaveText(
    "The 3D rose study is unavailable. A working WebGL 2 renderer is required.",
  );
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(await readNative(page)).toMatchObject({ attempts: 1, contexts: 1 });
  await expectResults(page, location, "i", filteredPageTwo);
  await expect(page.getByRole("link", { name: "Open Rose study", exact: true }))
    .toHaveAttribute("href", roseRoute);

  const retry = pane.getByRole("button", { name: "Try 3D again", exact: true });
  if (hasTouch) await retry.tap();
  else await retry.click();
  const recovered = await expectNativePaint(page, pane, 2);
  expect(await recovered.evaluate((node, before) => node === before, original)).toBe(false);
  await expectResults(page, location, "i", filteredPageTwo);
});

if (process.env.DEV_INSPECTION !== "1") {
  test("disabled inspection cannot be opened or prefetched from ordinary browsing", async ({
    request,
  }) => {
    for (const route of ["/dev/inspection/", "/dev/inspection/shared-previews/"]) {
      const [document, flight, segment] = await Promise.all([
        request.get(route, { maxRedirects: 0 }),
        request.get(`${route}?_rsc=`, { headers: { RSC: "1" } }),
        request.get(route, {
          headers: {
            RSC: "1",
            "Next-Router-Prefetch": "1",
            "Next-Router-Segment-Prefetch": "/_tree",
          },
        }),
      ]);
      expect(document.status(), `${route} document`).toBe(404);
      expect(flight.status(), `${route} Flight`).toBe(404);
      const [html, routeData, fragment] = await Promise.all([
        document.text(), flight.text(), segment.text(),
      ]);
      if (route === "/dev/inspection/" && segment.status() === 200) {
        // Next can prefetch the static route tree even though neither the
        // document nor its Flight navigation can expose the inspection page.
        expect(segment.headers()["content-type"]).toMatch(/^text\/x-component(?:;|$)/);
        expect(fragment).not.toMatch(/^[\da-f]+:I|\/_next\/static\/[^"'\\\s<>]+?\.[cm]?js\b/im);
        const rows = fragment.split(/\r?\n/).filter(Boolean);
        const model = rows.filter((row) => row.startsWith("0:"));
        expect(model, "one static tree record").toHaveLength(1);
        expect(JSON.parse(model[0]!.slice(2))).toMatchObject({
          tree: {
            name: "",
            slots: {
              children: {
                name: "dev",
                slots: {
                  children: {
                    name: "inspection",
                    slots: { children: { name: "__PAGE__", slots: null } },
                  },
                },
              },
            },
          },
        });
        for (const row of rows) {
          if (row.startsWith("0:")) continue;
          const hint = row.match(/^[\da-f]*:HL(\[.*\])$/i)?.[1];
          expect(hint, "only CSS preload hints may accompany the tree").toBeDefined();
          const [href, kind] = JSON.parse(hint!);
          expect(href).toMatch(/^\/_next\/static\/[^?\s]+\.css(?:\?.*)?$/);
          expect(kind).toBe("style");
        }
      } else {
        expect([204, 404], `${route} prefetched segment`).toContain(segment.status());
      }
      for (const body of [html, routeData, fragment]) {
        for (const marker of Object.values(inspectionScriptMarkers)) {
          expect(body).not.toContain(marker);
        }
      }
    }
  });
}

test("searching a restored slug finds an authored specimen without offering a study", async ({
  page,
}) => {
  const query = "calceolaria";
  const location = `/gallery/?q=${query}`;
  expect((await page.goto("/gallery/"))?.status()).toBe(200);
  const main = page.getByRole("main");
  const search = main.getByRole("button", { name: "Search", exact: true });
  await searchBox(page).fill(query);
  await navigateBy(page, location, () => search.click());
  await expectResults(page, location, query, ["Yellow Slipperwort"]);

  const specimen = main.getByRole("listitem");
  await expect(
    main.getByText("1 authored specimen", { exact: true }),
  ).toBeVisible();
  await expect(
    specimen.getByText("Calceolaria integrifolia", { exact: true }),
  ).toBeVisible();
  await expect(
    specimen.getByText("Calceolariaceae", { exact: true }),
  ).toBeVisible();
  await expect(
    specimen.getByText("Study unavailable in this preview", { exact: true }),
  ).toBeVisible();
  await expect(main.getByRole("link")).toHaveCount(0);
  await expect(main.getByRole("button")).toHaveText(["Search"]);
  await expect(main.getByRole("combobox")).toHaveCount(0);
  await expect(main.locator("[download]")).toHaveCount(0);
});

test("a direct query with a line break matches the visible search value", async ({
  page,
}) => {
  const location = "/?q=Ro%0Ase";
  expect((await page.goto(location))?.status()).toBe(200);
  await expectResults(page, location, "Rose", [
    "Rosemary Grevillea",
    "Rose",
    "Primrose",
    "Hollyhock",
    "Tuberose",
  ]);
  await expect(
    page.getByRole("link", { name: "Open Rose study", exact: true }),
  ).toHaveAttribute("href", roseRoute);
});

test("the Rose alias redirects to its study; unimplemented and unknown direct slugs are 404", async ({
  page,
}) => {
  const response = await page.goto("/?flower=rose");
  expect(response?.status()).toBe(200);
  const redirect = await response?.request().redirectedFrom()?.response();
  expect(redirect?.status()).toBe(308);
  await expectRose(page);

  for (const location of [
    "/flower/lotus/",
    "/flower/not-an-authored-specimen/",
  ]) {
    expect((await page.goto(location))?.status()).toBe(404);
    await expect(page).toHaveURL(location);
    await expect(
      page.getByRole("heading", { name: "Rose study", exact: true }),
    ).toHaveCount(0);
    await expect(page.locator("canvas")).toHaveCount(0);
  }
});
