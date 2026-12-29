import { expect, test, type Locator, type Page } from "@playwright/test";

const roseRoute = "/flower/rose/";
const canvasName = "3D rose study";

const bloomStage = (page: Page) =>
  page.getByRole("combobox", { name: "Bloom stage", exact: true });

function observePageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function expectRoseUnavailable(page: Page) {
  await expect(page.getByRole("status")).toHaveText(
    "The 3D rose study is unavailable. A working WebGL 2 renderer is required.",
  );
  await expect(page.locator("canvas")).toHaveCount(0);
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

async function expectPaintedRose(
  canvas: Locator,
  baselines: Record<string, PoseReference> = {},
) {
  const references = Object.entries(baselines).map(
    ([pose, { screenshot }]) => [pose, screenshot.toString("base64")] as const,
  );
  let painted!: {
    screenshot: Buffer;
    foreground: number;
    changed: Record<string, number>;
  };
  await expect(async () => {
    const screenshot = await canvas.screenshot({ scale: "css" });
    const { foreground, changed } = await canvas.page().evaluate(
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
        let foreground = 0;
        for (let i = 0; i < now.length; i += 4) {
          // The corner is the studio background; ignore small color changes.
          if (
            Math.abs(now[i] - now[0]) +
              Math.abs(now[i + 1] - now[1]) +
              Math.abs(now[i + 2] - now[2]) >
            65
          ) {
            foreground++;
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
        return { foreground, changed };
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
    for (const [pose, count] of Object.entries(changed)) {
      if (baselines[pose].samePose) {
        expect(count, `recovered canvas matches ${pose}`).toBeLessThanOrEqual(
          32,
        );
      } else {
        expect(
          count,
          `visible canvas pixels differing from ${pose}`,
        ).toBeGreaterThan(32);
      }
    }
    painted = { screenshot, foreground, changed };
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
  const baselines: Record<string, PoseReference> = {};
  const pixels = [];
  for (const { label, value, id } of poses) {
    if (value !== "0") await stage.selectOption({ label });
    await expect(stage).toHaveValue(value);
    const { screenshot, foreground, changed } = await expectPaintedRose(
      canvas,
      baselines,
    );
    baselines[id] = { screenshot };
    pixels.push({ pose: id, bloom: value, foreground, changed });
    await info.attach(`rose-${id}`, {
      body: screenshot,
      contentType: "image/png",
    });
  }
  await info.attach("rose-pose-pixels", {
    body: JSON.stringify(pixels),
    contentType: "application/json",
  });
  expect(errors).toEqual([]);
});

test("the Rose study remains readable without WebGL", async ({ page }) => {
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
  expect(errors).toEqual([]);
});

test("explicit retry after native WebGL context loss redraws the retained Rose stage", async ({
  page,
}, info) => {
  const errors = observePageErrors(page);
  await page.goto(roseRoute);
  const canvas = page.getByRole("img", { name: canvasName, exact: true });
  await expect(canvas).toBeVisible();
  const original = await canvas.elementHandle();
  const bud = await expectPaintedRose(canvas);
  const stage = bloomStage(page);
  await stage.selectOption({ label: "Half-open" });
  await expect(stage).toHaveValue("0.5");
  const halfOpen = await expectPaintedRose(canvas, { bud });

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
  test.skip(
    lost === "unsupported",
    "Browser does not expose WEBGL_lose_context",
  );
  expect(lost).toBe(true);
  await expectRoseUnavailable(page);
  await expect(stage).toBeEnabled();
  await expect(stage).toHaveValue("0.5");

  const retry = page.getByRole("button", { name: "Try 3D again", exact: true });
  await retry.click();
  await expect(canvas).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(await original.evaluate((element) => element.isConnected)).toBe(false);
  await expect(stage).toHaveValue("0.5");
  const recovered = await expectPaintedRose(canvas, {
    bud,
    "half-open": { screenshot: halfOpen.screenshot, samePose: true },
  });
  await info.attach("rose-half-open-after-retry", {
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
  await stage.selectOption({ label: "Half-open" });
  await expect(stage).toHaveValue("0.5");
  expect(errors).toEqual([]);
});
