import { expect, test, type Locator, type Page } from "@playwright/test";

const roseRoute = "/flower/rose/";
const canvasName = "3D rose study";

const bloomStage = (page: Page) =>
  page.getByRole("combobox", { name: "Bloom stage", exact: true });
const closeUpToggle = (page: Page) =>
  page.getByRole("button", { name: "Rose close-up", exact: true });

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

function observePageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function expectRoseUnavailable(page: Page) {
  const status = page.getByRole("status");
  await expect(status).toBeVisible();
  await expect(status).toHaveText(
    "The 3D rose study is unavailable. A working WebGL 2 renderer is required.",
  );
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(bloomStage(page)).toBeEnabled();
  await expect(closeUpToggle(page)).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Try 3D again", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Rose study", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "This private study shows a rose at three fixed bloom stages: bud, half-open, and open.",
      { exact: true },
    ),
  ).toBeVisible();
}

type PoseReference = { screenshot: Buffer; samePose?: true };
type Crown = {
  area: number;
  bounds: { left: number; top: number; right: number; bottom: number };
  edgeClearance: number;
};
type PaintedRose = {
  screenshot: Buffer;
  foreground: number;
  changed: Record<string, number>;
  crown: Crown;
};

async function expectPaintedRose(
  canvas: Locator,
  baselines: Record<string, PoseReference> = {},
  { fullCrown, prompt = false }: { fullCrown?: Crown; prompt?: boolean } = {},
): Promise<PaintedRose> {
  const references = Object.entries(baselines).map(
    ([pose, { screenshot }]) => [pose, screenshot.toString("base64")] as const,
  );
  async function inspect() {
    const screenshot = await canvas.screenshot({ scale: "css" });
    const { foreground, crown, changed } = await canvas.page().evaluate(
      async ({ current, previous }) => {
        // Decode the compositor output, not the GPU buffer or a frame counter.
        const size = 64;
        const probe = document.createElement("canvas");
        probe.width = probe.height = size;
        const context = probe.getContext("2d")!;
        const sample = async (png: string) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
          await image.decode();
          context.clearRect(0, 0, size, size);
          context.drawImage(image, 0, 0, size, size);
          return context.getImageData(0, 0, size, size).data;
        };
        const now = await sample(current);
        // Sample the studio above the crown, away from rounded corners.
        const studio = (2 * size + size / 2) * 4;
        let foreground = 0;
        let area = 0;
        let left = size;
        let top = size;
        let right = -1;
        let bottom = -1;
        for (let i = 0; i < now.length; i += 4) {
          const red = now[i];
          const green = now[i + 1];
          const blue = now[i + 2];
          if (
            Math.abs(red - now[studio]) +
              Math.abs(green - now[studio + 1]) +
              Math.abs(blue - now[studio + 2]) >
            65
          ) {
            foreground++;
          }
          // Mask the red/pink petal crown, not green foliage or studio beige.
          if (red - green > 28 && red - blue > 14) {
            const x = (i / 4) % size;
            const y = Math.floor(i / 4 / size);
            area++;
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x);
            bottom = Math.max(bottom, y);
          }
        }
        const changed: Record<string, number> = {};
        for (const [pose, png] of previous) {
          const baseline = await sample(png);
          let count = 0;
          for (let i = 0; i < now.length; i += 4) {
            if (
              Math.abs(now[i] - baseline[i]) +
                Math.abs(now[i + 1] - baseline[i + 1]) +
                Math.abs(now[i + 2] - baseline[i + 2]) >
              65
            ) {
              count++;
            }
          }
          changed[pose] = count;
        }
        return {
          foreground,
          changed,
          crown: {
            area,
            bounds: { left, top, right, bottom },
            edgeClearance: Math.min(
              left,
              top,
              size - 1 - right,
              size - 1 - bottom,
            ),
          },
        };
      },
      {
        current: screenshot.toString("base64"),
        previous: references,
      },
    );
    expect(
      foreground,
      "visible Rose pixels against the studio background",
    ).toBeGreaterThan(32);
    expect(crown.area, "visible petal crown pixels").toBeGreaterThan(12);
    if (fullCrown) {
      expect(crown.area, "close-up petal area vs. full view").toBeGreaterThan(
        fullCrown.area * 1.5,
      );
      const closeWidth = crown.bounds.right - crown.bounds.left + 1;
      const fullWidth = fullCrown.bounds.right - fullCrown.bounds.left + 1;
      expect(closeWidth, "close-up crown width vs. full view").toBeGreaterThan(
        fullWidth * 1.15,
      );
      expect(
        crown.edgeClearance,
        `close-up crown stays inside the canvas (${JSON.stringify(crown.bounds)})`,
      ).toBeGreaterThanOrEqual(1);
    }
    for (const [pose, count] of Object.entries(changed)) {
      if (baselines[pose].samePose) {
        expect(count, `canvas matches ${pose}`).toBeLessThanOrEqual(32);
      } else {
        expect(
          count,
          `visible canvas pixels differing from ${pose}`,
        ).toBeGreaterThan(32);
      }
    }
    return { screenshot, foreground, changed, crown };
  }

  if (prompt) {
    // Give the demand renderer a paint opportunity, then sample once rather
    // than polling until a view animation could happen to finish.
    await canvas.page().evaluate(() => {
      const { promise, resolve } = Promise.withResolvers<void>();
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      return promise;
    });
    return inspect();
  }

  let painted!: PaintedRose;
  await expect(async () => {
    painted = await inspect();
  }).toPass({ timeout: 20_000 });
  return painted;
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
  expect(errors).toEqual([]);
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
