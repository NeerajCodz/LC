import { expect, test, type Page } from "@playwright/test";

const storageKey = "living-colors-theme";
const palette = {
  current: {
    label: "Theme: Current. Switch to Black theme",
    background: "rgb(16, 23, 19)", // #101713
    ink: "rgb(240, 238, 228)",
  },
  black: {
    label: "Theme: Black. Switch to White theme",
    background: "rgb(9, 9, 9)", // #090909
    ink: "rgb(242, 240, 236)",
  },
  white: {
    label: "Theme: White. Switch to Current theme",
    background: "rgb(245, 243, 237)", // #f5f3ed
    ink: "rgb(37, 41, 35)",
  },
};

type Theme = keyof typeof palette;
const header = (page: Page) => page.getByRole("banner");
const themeButton = (page: Page) =>
  header(page).getByRole("button", { name: /^Theme:/ });
const homeLink = (page: Page) =>
  header(page).getByRole("link", { name: "Living Colors home", exact: true });

async function expectPalette(page: Page, theme: Theme) {
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    palette[theme].background,
  );
  await expect(page.locator("body")).toHaveCSS("color", palette[theme].ink);
}

async function expectTheme(page: Page, theme: Theme) {
  const button = themeButton(page);
  await expect(button).toHaveCount(1);
  await expect(button).toHaveAccessibleName(palette[theme].label);
  const selected = button.locator(".lc-theme-icon[data-selected]");
  await expect(selected).toHaveAttribute("data-theme", theme);
  await expect(selected).toHaveCSS("color", palette[theme].background);
  await expect
    .poll(() =>
      button.evaluate((element) => {
        const thumb = element
          .querySelector(".lc-theme-thumb")!
          .getBoundingClientRect();
        const icon = element
          .querySelector(".lc-theme-icon[data-selected]")!
          .getBoundingClientRect();
        return Math.abs(thumb.x + thumb.width / 2 - (icon.x + icon.width / 2));
      }),
    )
    .toBeLessThan(5);
  await expectPalette(page, theme);
}

async function advanceTheme(page: Page, hasTouch: boolean, key = "Enter") {
  const button = themeButton(page);
  if (hasTouch) {
    await button.tap();
    return;
  }

  await homeLink(page).focus();
  for (let tab = 0; tab < 4; tab++) {
    await page.keyboard.press("Tab");
    if (await button.evaluate((element) => element.matches(":focus-visible"))) {
      break;
    }
  }
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-style", "solid");
  await page.keyboard.press(key);
  await expect(button).toBeFocused();
}

test("the Living Colors wordmarks and SVG favicon identify the home shell", async ({
  page,
  request,
}, { project }) => {
  await page.goto("/gallery/");
  const home = homeLink(page);
  await expect(home.getByText("LC", { exact: true })).toBeVisible();
  await expect(home.locator("svg")).toBeVisible();
  await expect(home).toHaveAttribute("href", "/");
  if (project.use.hasTouch) await home.tap();
  else await home.click();
  await expect(page).toHaveURL("/");

  const footer = page.getByRole("contentinfo");
  await expect(
    footer.getByText("living colors", { exact: true }),
  ).toBeVisible();
  await expect(footer.locator("svg")).toBeVisible();

  const icon = page.locator('head link[rel="icon"]');
  await expect(icon).toHaveAttribute("href", /^\/icon\.svg(?:\?|$)/);
  const favicon = await request.get((await icon.getAttribute("href"))!);
  await expect(favicon).toBeOK();
  expect(favicon.headers()["content-type"]).toMatch(/^image\/svg\+xml(?:;|$)/i);
  expect(await favicon.text()).toMatch(/<svg\b[\s\S]*<\/svg>/);
});

test("one theme control cycles with keyboard or touch and restores all three palettes after reload", async ({
  page,
}, { project }) => {
  await page.goto("/");
  await expectTheme(page, "current");

  for (const [theme, key] of [
    ["black", "Enter"],
    ["white", "Space"],
    ["current", "Enter"],
  ] as const) {
    await advanceTheme(page, project.use.hasTouch === true, key);
    await expectTheme(page, theme);
    await page.reload();
    await expectTheme(page, theme);
  }
});

test("saved palettes paint before hydration without announcing the wrong theme", async ({
  page,
}, { project }) => {
  await page.goto("/");
  await expectTheme(page, "current");

  for (const saved of ["black", "white"] as const) {
    await advanceTheme(page, project.use.hasTouch === true);
    await expectTheme(page, saved);

    // Leave the page's real HTML, CSS and inline startup code enabled.
    await page.route("**/*", (route) =>
      route.request().resourceType() === "script"
        ? route.abort()
        : route.continue(),
    );
    await page.reload();
    await expectPalette(page, saved);
    await expect(header(page).getByRole("button")).toHaveAccessibleName(
      "Color theme",
    );

    await page.unroute("**/*");
    await page.reload();
    await expectTheme(page, saved);
  }
});

type StorageChange = Pick<
  StorageEvent,
  "key" | "oldValue" | "newValue" | "url"
>;
type StorageWitness = Window &
  typeof globalThis & { themeStorageChanges?: StorageChange[] };

test("open same-origin tabs follow native theme storage writes and clears", async ({
  context,
  page,
}, { project }) => {
  const peer = await context.newPage();
  await Promise.all([page.goto("/"), peer.goto("/gallery/")]);
  await Promise.all([
    expectTheme(page, "current"),
    expectTheme(peer, "current"),
  ]);

  await peer.evaluate(() => {
    const changes: StorageChange[] = [];
    (window as StorageWitness).themeStorageChanges = changes;
    window.addEventListener("storage", (event) => {
      if (event.isTrusted && event.storageArea === window.localStorage) {
        const { key, oldValue, newValue, url } = event;
        changes.push({ key, oldValue, newValue, url });
      }
    });
  });

  await advanceTheme(page, project.use.hasTouch === true);
  await Promise.all([expectTheme(page, "black"), expectTheme(peer, "black")]);
  await page.evaluate(() => window.localStorage.clear());
  await expectTheme(peer, "current");
  expect(
    await peer.evaluate(() => (window as StorageWitness).themeStorageChanges),
  ).toEqual([
    { key: storageKey, oldValue: null, newValue: "black", url: page.url() },
    { key: null, oldValue: null, newValue: null, url: page.url() },
  ]);
});

test("theme switching survives denied storage access for the current document", async ({
  page,
}, { project }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage access denied", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await expectTheme(page, "current");
  await advanceTheme(page, project.use.hasTouch === true);
  await expectTheme(page, "black");
  await page.reload();
  await expectTheme(page, "current");
  expect(errors).toEqual([]);
});

test("the Rose fallback keeps Retry and its focus ring visible at narrow width with larger text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 340, height: 760 });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (/^(?:experimental-)?webgl2?$/i.test(type)) return null;
        return Reflect.apply(getContext, this, [type, ...args]);
      },
    });
  });
  await page.goto("/flower/rose/");
  await page.addStyleTag({ content: "html { font-size: 20px; }" });
  const status = page.getByRole("status").filter({
    hasText:
      "The 3D rose study is unavailable. A working WebGL 2 renderer is required.",
  });
  const card = status.locator("..");
  const retry = card.getByRole("button", { name: "Try 3D again", exact: true });
  await expect(retry).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);

  await page.keyboard.press("Tab");
  await retry.evaluate((element) => {
    // Scroll only the page, not any ancestor that might clip the fallback.
    element.focus({ preventScroll: true });
    const { y, height } = element.getBoundingClientRect();
    window.scrollBy(
      0,
      y + height / 2 - document.documentElement.clientHeight / 2,
    );
  });
  await expect(retry).toBeFocused();
  await expect(retry).toHaveCSS("outline-style", "solid");

  const { outline, clearance } = await retry.evaluate((element) => {
    const card = element.parentElement!;
    const studio = card.parentElement!;
    const viewport = document.documentElement;
    const button = element.getBoundingClientRect();
    const studioRect = studio.getBoundingClientRect();
    const { outlineWidth, outlineOffset } = getComputedStyle(element);
    return {
      outline: parseFloat(outlineWidth) + parseFloat(outlineOffset),
      clearance: Object.entries({
        card: card.getBoundingClientRect(),
        studio: new DOMRect(
          studioRect.x + studio.clientLeft,
          studioRect.y + studio.clientTop,
          studio.clientWidth,
          studio.clientHeight,
        ),
        viewport: new DOMRect(
          0,
          0,
          viewport.clientWidth,
          viewport.clientHeight,
        ),
      }).map(([area, bounds]) => ({
        area,
        inset: Math.min(
          button.left - bounds.left,
          button.top - bounds.top,
          bounds.right - button.right,
          bounds.bottom - button.bottom,
        ),
      })),
    };
  });
  for (const { area, inset } of clearance) {
    expect(
      inset,
      `Retry's full focus ring fits inside the ${area}`,
    ).toBeGreaterThanOrEqual(outline);
  }
});

async function expectBodyPaint(page: Page, theme: Theme) {
  // The outer gutter is bare body, outside the shell and the Rose studio.
  const gutter = await page.screenshot({
    clip: { x: 1, y: 1, width: 4, height: 4 },
    scale: "css",
  });
  const pixel = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    const context = probe.getContext("2d")!;
    context.drawImage(image, -1, -1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  }, gutter.toString("base64"));
  const [r, g, b] = palette[theme].background.match(/\d+/g)!.map(Number);
  expect(pixel, `${theme} body background in the compositor`).toEqual([
    r, g, b, 255,
  ]);
}

function inspectRosePixels(page: Page, screenshot: Buffer, reference?: Buffer) {
  return page.evaluate(
    async ({ png, previous }) => {
      // Read the actual composited canvas. Exclude the edges, where the rounded
      // studio container can clip the canvas against the changing shell color.
      const probe = document.createElement("canvas");
      const context = probe.getContext("2d")!;
      const readInterior = async (encoded: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${encoded}`;
        await image.decode();
        const inset = 10;
        probe.width = image.naturalWidth - inset * 2;
        probe.height = image.naturalHeight - inset * 2;
        context.drawImage(image, -inset, -inset);
        return context.getImageData(0, 0, probe.width, probe.height);
      };

      const { data, width, height } = await readInterior(png);
      if (previous) {
        const baseline = await readInterior(previous);
        return (
          width === baseline.width &&
          height === baseline.height &&
          data.every((channel, index) => channel === baseline.data[index])
        );
      }

      let foreground = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (
          Math.abs(data[i] - data[0]) +
            Math.abs(data[i + 1] - data[1]) +
            Math.abs(data[i + 2] - data[2]) >
          65
        ) {
          foreground++;
        }
      }
      return foreground > (width * height) / 128;
    },
    {
      png: screenshot.toString("base64"),
      previous: reference?.toString("base64"),
    },
  );
}

test("switching the shell theme leaves the selected Rose canvas and rendered pixels intact", async ({
  page,
}, { project }) => {
  await page.goto("/flower/rose/");
  await expectTheme(page, "current");
  await expectBodyPaint(page, "current");
  const stage = page.getByRole("combobox", {
    name: "Bloom stage",
    exact: true,
  });
  const toggle = page.getByRole("button", { name: "Rose close-up", exact: true });
  const hasTouch = project.use.hasTouch === true;
  const canvas = page.getByRole("img", { name: "3D rose study", exact: true });
  await expect(canvas).toBeVisible();
  const original = await canvas.elementHandle();
  await stage.selectOption({ label: "Half-open" });
  if (hasTouch) await toggle.tap();
  else await toggle.click();
  await expect(stage).toHaveValue("0.5");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Preparing the 3D rose study…")).toHaveCount(0);
  // Let the demand renderer draw the selected pose and view before sampling.
  await page.evaluate(() => {
    const { promise, resolve } = Promise.withResolvers<void>();
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    return promise;
  });
  let baseline!: Buffer;
  await expect(async () => {
    const screenshot = await canvas.screenshot({ scale: "css" });
    expect(
      await inspectRosePixels(page, screenshot),
      "visible Rose pixels",
    ).toBe(true);
    baseline = screenshot;
  }).toPass({ timeout: 20_000 });

  for (const theme of ["black", "white"] as const) {
    await advanceTheme(page, hasTouch);
    // Sample without polling or waiting for the indicator's animation.
    await expectBodyPaint(page, theme);
    await expectTheme(page, theme);
    await expect(stage).toHaveValue("0.5");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(
      await canvas.evaluate((element, before) => element === before, original),
    ).toBe(true);
    const after = await canvas.screenshot({ scale: "css" });
    expect(
      await inspectRosePixels(page, after, baseline),
      `the close-up Rose pose and studio pixels are unchanged in ${theme}`,
    ).toBe(true);
  }
});
