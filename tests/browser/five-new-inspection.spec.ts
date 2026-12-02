import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";
import {
  expectInspectionLoaded,
  expectInspectionReady,
} from "./inspection-ready";
import { observeRendering } from "./cymes-and-spikes-cases";
import { expectRenderedFlower, expectScreenshotFlower } from "./pixel-content";

test.use({ deviceScaleFactor: 1 });

const FIVE_NEW_SPECIES = [
  "bat-flower",
  "jade-vine",
  "kangaroo-paw",
  "nigella",
  "borage",
] as const;

const species = FIVE_NEW_SPECIES.filter(
  (slug) =>
    !process.env.SPECIMENS_TO_INSPECT ||
    process.env.SPECIMENS_TO_INSPECT.split(",").includes(slug),
);

async function expectDarkTilePixels(
  page: import("@playwright/test").Page,
  png: Buffer,
) {
  const { coverage, maxDiff } = await page.evaluate(async (encoded) => {
    const image = new Image();
    const loaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Screenshot decode failed"));
    });
    image.src = `data:image/png;base64,${encoded}`;
    await loaded;
    const probe = document.createElement("canvas");
    probe.width = probe.height = 64;
    const context = probe.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, 64, 64);
    const pixels = context.getImageData(0, 0, 64, 64).data;
    let contrasting = 0;
    let maxDiff = 0;
    for (let i = 4; i < pixels.length; i += 4) {
      if (pixels[i + 3] <= 0) continue;
      const diff =
        Math.abs(pixels[i] - pixels[0]) +
        Math.abs(pixels[i + 1] - pixels[1]) +
        Math.abs(pixels[i + 2] - pixels[2]);
      if (diff > maxDiff) maxDiff = diff;
      if (diff > 28) contrasting++;
    }
    return { coverage: contrasting / (64 * 64), maxDiff };
  }, png.toString("base64"));
  expect(
    coverage,
    "The dark-specimen tile screenshot must contain visible non-background pixels",
  ).toBeGreaterThan(0.01);
  expect(maxDiff).toBeGreaterThanOrEqual(40);
}

if (process.env.DEV_INSPECTION === "1") {
  for (const slug of species) {
    for (const detail of ["specimen", "overview"] as const) {
      test(`${slug}: ${detail} seven-view anatomy review`, async ({
        page,
      }, info) => {
        test.setTimeout(180000);
        await page.setViewportSize({ width: 1600, height: 1100 });
        const healthy = await observeRendering(page);
        const constrained = info.project.name === "mobile";
        await page.goto("/dev/inspection/");
        await expectInspectionLoaded(page);
        await expect(
          page.getByRole("combobox", {
            name: "Inspection device tier",
            exact: true,
          }),
        ).toHaveValue(constrained ? "constrained" : "standard");
        await page
          .getByRole("combobox", {
            name: "Inspection device tier",
            exact: true,
          })
          .selectOption(constrained ? "constrained" : "standard");
        await page
          .getByRole("combobox", { name: "Inspection detail", exact: true })
          .selectOption(detail);
        await page
          .getByRole("combobox", { name: "Inspection species", exact: true })
          .selectOption(slug);

        const views = [
          "Front · full",
          "Side · full",
          "45° · full",
          "Macro · full",
          "Front · bud",
          "Front · half",
          "Side · bud",
        ];
        await expect(page.locator("[data-inspection-view]")).toHaveCount(
          views.length,
        );
        for (const name of views) {
          const quality =
            detail === "overview"
              ? "overview"
              : constrained
                ? name === "Macro · full"
                  ? "medium"
                  : "low"
                : name === "Macro · full"
                  ? "ultra"
                  : "high";
          await expect(
            page.locator(`[data-inspection-view="${name}"]`),
          ).toHaveAttribute("data-inspection-quality", quality);
        }

        await expectInspectionReady(page);
        await expectRenderedFlower(page.locator("canvas"), 0.004);
        await expect(page.locator("canvas")).toHaveAttribute(
          "data-render-budget",
          constrained ? "mobile" : "desktop",
        );
        const buffer = await page.locator("canvas").evaluate((canvas) => ({
          width: (canvas as HTMLCanvasElement).width,
          height: (canvas as HTMLCanvasElement).height,
        }));
        expect(buffer.width * buffer.height).toBeLessThanOrEqual(
          constrained ? 1_500_000 : 6_000_000,
        );

        const outDir = resolve("dist/five-new-inspection");
        await mkdir(outDir, { recursive: true });

        for (const [index, name] of views.entries()) {
          const view = page.locator(`[data-inspection-view="${name}"] > div`);
          const png = await view.screenshot();
          if (slug === "bat-flower") {
            await expectDarkTilePixels(page, png);
            if (name === "Macro · full") {
              await expectScreenshotFlower(page.locator("canvas"), png, 0.004);
            }
          } else {
            await expectScreenshotFlower(page.locator("canvas"), png, 0.004);
          }
          await info.attach(`${detail}-${index + 1}-${name}`, {
            body: png,
            contentType: "image/png",
          });
        }

        const capturedQuality =
          detail === "overview"
            ? "overview"
            : constrained
              ? "low-medium"
              : "high-ultra";
        const boardPath = resolve(
          outDir,
          `${slug}-${info.project.name}-${capturedQuality}-seven-view.png`,
        );
        await page.screenshot({ path: boardPath });
        await info.attach(`${detail}-seven-view`, {
          path: boardPath,
          contentType: "image/png",
        });
        await healthy();
      });
    }
  }
}
