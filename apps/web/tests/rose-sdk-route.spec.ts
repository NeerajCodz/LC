import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  bloomStage,
  canvasName,
  closeUpToggle,
  expectPaintedRose,
  expectRoseUnavailable,
  observePageErrors,
  roseRoute,
  type PaintedRose,
} from "./rose-route-fixture";

const studyDetails = (page: Page) =>
  page.getByRole("main").locator("details").filter({
    has: page.getByText("Study details", { exact: true }),
  });

async function activate(button: Locator, hasTouch: boolean) {
  if (hasTouch) await button.tap();
  else await button.click();
}

async function switchFrame(
  page: Page,
  hasTouch: boolean,
  key: "Enter" | "Space",
) {
  const toggle = closeUpToggle(page);
  if (hasTouch) {
    await toggle.tap();
    return;
  }

  for (let tabs = 0; tabs < 10; tabs++) {
    if (await toggle.evaluate((element) => element.matches(":focus-visible"))) {
      break;
    }
    await page.keyboard.press("Tab");
  }
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "solid");
  expect(
    await toggle.evaluate((element) =>
      parseFloat(getComputedStyle(element).outlineWidth),
    ),
    "keyboard focus has a visible outline",
  ).toBeGreaterThan(0);
  await page.keyboard.press(key);
  await expect(toggle).toBeFocused();
}

test("the canonical Rose study draws the selected authored pose", async ({
  page,
  request,
}, info) => {
  const errors = observePageErrors(page);

  const redirect = await request.get("/flower/rose", { maxRedirects: 0 });
  expect(redirect.status()).toBe(308);
  expect(new URL(redirect.headers().location, redirect.url()).href).toBe(
    new URL(roseRoute, redirect.url()).href,
  );

  const response = await page.goto(roseRoute);
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(roseRoute);
  await expect(
    page.getByRole("heading", { name: "Rose study", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Seed 1234 · Three authored poses", { exact: true }),
  ).toBeVisible();

  const stage = bloomStage(page);
  const toggle = closeUpToggle(page);
  const hasTouch = info.project.use.hasTouch === true;
  await expect(toggle).toHaveJSProperty("tagName", "BUTTON");
  await expect(toggle).toHaveAttribute("type", "button");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const poses = [
    { label: "Bud", value: "0", id: "bud" },
    { label: "Half-open", value: "0.5", id: "half-open" },
    { label: "Open", value: "1", id: "open" },
  ] as const;
  await expect(stage.getByRole("option")).toHaveText(
    poses.map(({ label }) => label),
  );

  const canvas = page.getByRole("img", { name: canvasName, exact: true });
  await expect(canvas).toBeVisible();
  const original = await canvas.elementHandle();
  const full: Record<string, PaintedRose> = {};
  const close: Record<string, PaintedRose> = {};
  const pixels = [];
  for (const { label, value, id } of poses) {
    if (value !== "0") await stage.selectOption({ label });
    await expect(stage).toHaveValue(value);
    const frame = await expectPaintedRose(canvas, full);
    full[id] = frame;
    const { screenshot, ...metrics } = frame;
    pixels.push({ view: "full", pose: id, bloom: value, ...metrics });
    await info.attach(`rose-full-${id}`, {
      body: screenshot,
      contentType: "image/png",
    });
  }

  await switchFrame(page, hasTouch, "Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const [bud, halfOpen, open] = poses;
  for (const { label, value, id } of [open, bud, halfOpen]) {
    if (id !== open.id) await stage.selectOption({ label });
    await expect(stage).toHaveValue(value);
    const frame = await expectPaintedRose(
      canvas,
      { ...close, [`full ${label}`]: full[id] },
      { fullCrown: full[id].crown, prompt: id === open.id },
    );
    close[id] = frame;
    const { screenshot, ...metrics } = frame;
    expect(
      await canvas.evaluate((element, before) => element === before, original),
      "close-up and pose changes retain the canvas",
    ).toBe(true);
    pixels.push({ view: "close-up", pose: id, bloom: value, ...metrics });
    await info.attach(`rose-close-up-${id}`, {
      body: screenshot,
      contentType: "image/png",
    });
  }

  await switchFrame(page, hasTouch, "Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(stage).toHaveValue(halfOpen.value);
  const restored = await expectPaintedRose(
    canvas,
    {
      "initial full Half-open": {
        screenshot: full[halfOpen.id].screenshot,
        samePose: true,
      },
      "close-up Half-open": close[halfOpen.id],
    },
    { prompt: true },
  );
  expect(
    await canvas.evaluate((element, before) => element === before, original),
    "the full-view round trip retains the canvas",
  ).toBe(true);
  await info.attach("rose-full-half-open-round-trip", {
    body: restored.screenshot,
    contentType: "image/png",
  });
  await info.attach("rose-pose-pixels", {
    body: JSON.stringify(pixels),
    contentType: "application/json",
  });
  await expect(studyDetails(page).locator("summary")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the Rose study switches static frames with reduced motion", async ({
  page,
}, { project }) => {
  const errors = observePageErrors(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(roseRoute);
  const toggle = closeUpToggle(page);
  const canvas = page.getByRole("img", { name: canvasName, exact: true });
  const hasTouch = project.use.hasTouch === true;
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const full = await expectPaintedRose(canvas);
  const original = await canvas.elementHandle();

  await switchFrame(page, hasTouch, "Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const close = await expectPaintedRose(
    canvas,
    { "full Bud": full },
    { fullCrown: full.crown, prompt: true },
  );
  await expectPaintedRose(
    canvas,
    { "first close-up Bud frame": { screenshot: close.screenshot, samePose: true } },
    { prompt: true },
  );
  await switchFrame(page, hasTouch, "Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(bloomStage(page)).toHaveValue("0");
  await expectPaintedRose(
    canvas,
    {
      "original full Bud": { screenshot: full.screenshot, samePose: true },
      "close-up Bud": close,
    },
    { prompt: true },
  );
  expect(
    await canvas.evaluate((element, before) => element === before, original),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("the Rose study remains readable without WebGL", async ({
  page,
}, { project }) => {
  const errors = observePageErrors(page);
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (/^(?:experimental-)?webgl2?$/i.test(type)) return null;
        return Reflect.apply(getContext, this, [type, ...args]);
      },
    });
  });

  const response = await page.goto(roseRoute);
  expect(response?.status()).toBe(200);
  await expectRoseUnavailable(page);
  const toggle = closeUpToggle(page);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await activate(toggle, project.use.hasTouch === true);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expectRoseUnavailable(page);
  await expect(studyDetails(page).locator("summary")).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe(() => {
  test.use({ javaScriptEnabled: false });

  test("the server-rendered Rose study details open and close without JavaScript", async ({
    page,
    hasTouch,
  }) => {
    const response = await page.goto(roseRoute);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("Rose study | Living Colors");
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { name: "Rose study", exact: true }),
    ).toBeVisible();

    const details = studyDetails(page);
    const summary = details.locator(":scope > summary");
    const scientificLabel = details.getByText("Rosa × hybrida", { exact: true });
    await expect(summary).toBeVisible();
    await expect(details).toHaveJSProperty("open", false);
    await expect(scientificLabel).toBeHidden();

    if (hasTouch) {
      await summary.tap();
    } else {
      for (let tabs = 0; tabs < 10; tabs++) {
        await page.keyboard.press("Tab");
        if (await summary.and(page.locator(":focus-visible")).count()) break;
      }
      await expect(summary).toBeFocused();
      await page.keyboard.press("Enter");
    }
    await expect(details).toHaveJSProperty("open", true);
    await expect(scientificLabel).toBeVisible();

    // Assert the complete disclosure: just the authored Rose catalog labels
    // and the limits recorded in the private Rose study metadata.
    const fields = [
      "Study details",
      "Authored scientific label:?\\s*Rosa × hybrida",
      "Authored family label:?\\s*Rosaceae",
      "Taxon identity:?\\s*Unverified",
      "Distribution rights:?\\s*Unresolved",
      "Public artifact:?\\s*Not established",
      "Motion:?\\s*Not supported",
    ];
    await expect(details).toHaveText(new RegExp(`^\\s*${fields.join("\\s*")}\\s*$`));
    await expect(main.getByRole("link", { includeHidden: true })).toHaveCount(0);
    await expect(main.locator("[download]")).toHaveCount(0);
    await expect(
      main.getByRole("button", { name: /download/i, includeHidden: true }),
    ).toHaveCount(0);

    if (hasTouch) {
      await summary.tap();
    } else {
      await expect(summary).toBeFocused();
      await page.keyboard.press("Space");
    }
    await expect(details).toHaveJSProperty("open", false);
    await expect(scientificLabel).toBeHidden();
  });
});

test("explicit retry after native WebGL context loss redraws the retained Rose stage and close-up", async ({
  page,
}, info) => {
  const errors = observePageErrors(page);
  await page.goto(roseRoute);
  const canvas = page.getByRole("img", { name: canvasName, exact: true });
  await expect(canvas).toBeVisible();
  const original = await canvas.elementHandle();
  const bud = await expectPaintedRose(canvas);
  const stage = bloomStage(page);
  const toggle = closeUpToggle(page);
  const hasTouch = info.project.use.hasTouch === true;
  await stage.selectOption({ label: "Half-open" });
  await expect(stage).toHaveValue("0.5");
  const halfOpen = await expectPaintedRose(canvas, { bud });
  await activate(toggle, hasTouch);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const close = await expectPaintedRose(
    canvas,
    { "full Half-open": halfOpen },
    { fullCrown: halfOpen.crown },
  );

  expect(
    await canvas.evaluate((element, before) => element === before, original),
    "the native context loss targets the current close-up canvas",
  ).toBe(true);
  const lost = await original.evaluate(
    async (element): Promise<boolean | "unsupported"> => {
      const gl = (element as HTMLCanvasElement).getContext("webgl2")!;
      const extension = gl.getExtension("WEBGL_lose_context");
      if (!extension) return "unsupported";
      const { promise, resolve } = Promise.withResolvers<boolean>();
      element.addEventListener(
        "webglcontextlost",
        (event) => resolve(event.isTrusted && gl.isContextLost()),
        { once: true },
      );
      extension.loseContext();
      return await promise;
    },
  );
  await info.attach("rose-native-context-loss", {
    body: JSON.stringify({ witness: lost }),
    contentType: "application/json",
  });
  test.skip(
    lost === "unsupported",
    "Native context loss NOT VERIFIED: browser does not expose WEBGL_lose_context",
  );
  expect(lost).toBe(true);
  await expectRoseUnavailable(page);
  await expect(page).toHaveURL(roseRoute);
  await expect(stage).toBeEnabled();
  await expect(stage).toHaveValue("0.5");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  const retry = page.getByRole("button", { name: "Try 3D again", exact: true });
  await activate(retry, hasTouch);
  await expect(canvas).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(await original.evaluate((element) => element.isConnected)).toBe(false);
  await expect(page).toHaveURL(roseRoute);
  await expect(stage).toHaveValue("0.5");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const recovered = await expectPaintedRose(
    canvas,
    {
      bud,
      "full Half-open": halfOpen,
      "pre-loss close-up Half-open": {
        screenshot: close.screenshot,
        samePose: true,
      },
    },
    { fullCrown: halfOpen.crown },
  );
  await info.attach("rose-close-up-half-open-after-retry", {
    body: recovered.screenshot,
    contentType: "image/png",
  });
  expect(errors).toEqual([]);
});

type RoseLinkWitness = { fragmentCompiled: boolean; programLinked: boolean };
type RoseProbeWindow = Window & { roseNativeLink?: RoseLinkWitness };

test("a genuine Rose shader link failure leaves the study readable", async ({
  page,
}, info) => {
  const errors = observePageErrors(page);
  await page.addInitScript((label) => {
    const prototype = WebGL2RenderingContext.prototype;
    const { shaderSource, linkProgram } = prototype;
    const diffuse = "vec4 diffuseColor = vec4( diffuse, opacity );";
    let injected: WebGLShader | undefined;
    prototype.shaderSource = function (shader, source) {
      if (
        !injected &&
        this.canvas instanceof HTMLCanvasElement &&
        this.canvas.getAttribute("aria-label") === label &&
        source.includes("#define SHADER_TYPE MeshStandardMaterial") &&
        source.includes(diffuse)
      ) {
        // An active input with no corresponding vertex output compiles but
        // fails the native linker. Touch only the first stock Rose fragment.
        injected = shader;
        source = source
          .replace(
            "uniform vec3 diffuse;",
            "uniform vec3 diffuse;\nin highp vec3 lcRoseUnlinkedColor;",
          )
          .replace(
            diffuse,
            "vec4 diffuseColor = vec4( diffuse + lcRoseUnlinkedColor, opacity );",
          );
      }
      shaderSource.call(this, shader, source);
    };
    prototype.linkProgram = function (program) {
      linkProgram.call(this, program);
      if (!injected || !this.getAttachedShaders(program)?.includes(injected))
        return;
      (window as RoseProbeWindow).roseNativeLink = {
        fragmentCompiled:
          this.getShaderParameter(injected, this.COMPILE_STATUS) === true,
        programLinked:
          this.getProgramParameter(program, this.LINK_STATUS) === true,
      };
    };
  }, canvasName);

  const response = await page.goto(roseRoute);
  expect(response?.status()).toBe(200);
  let witness: RoseLinkWitness | undefined;
  await expect
    .poll(async () => {
      witness = await page.evaluate(
        () => (window as RoseProbeWindow).roseNativeLink,
      );
      return witness;
    })
    .toEqual({ fragmentCompiled: true, programLinked: false });
  await info.attach("rose-native-link", {
    body: JSON.stringify(witness),
    contentType: "application/json",
  });
  await expectRoseUnavailable(page);
  const stage = bloomStage(page);
  const toggle = closeUpToggle(page);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await stage.selectOption({ label: "Half-open" });
  await activate(toggle, info.project.use.hasTouch === true);
  await expect(stage).toHaveValue("0.5");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expectRoseUnavailable(page);
  expect(errors).toEqual([]);
});
