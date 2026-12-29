import { expect, type Locator, type Page } from "@playwright/test";

export const roseRoute = "/flower/rose/";
export const canvasName = "3D rose study";

export const bloomStage = (page: Page) =>
  page.getByRole("combobox", { name: "Bloom stage", exact: true });
export const closeUpToggle = (page: Page) =>
  page.getByRole("button", { name: "Rose close-up", exact: true });

export function observePageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

export async function expectRoseUnavailable(page: Page) {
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
export type PaintedRose = {
  screenshot: Buffer;
  foreground: number;
  changed: Record<string, number>;
  crown: Crown;
};

export async function expectPaintedRose(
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
