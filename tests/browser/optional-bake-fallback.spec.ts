import { expect, test } from "@playwright/test";
import { expectScreenshotFlower } from "./pixel-content";

for (const mode of ["disabled", "no adapter", "rejected"] as const) {
  test(`first specimen pixels do not depend on ${mode} WebGPU`, async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((failure) => {
      const attempts: number[] = [];
      let reject: () => void = () => {};
      Object.assign(window, {
        lcBakeProbe: { attempts, release: () => reject() },
      });
      Object.defineProperty(navigator, "gpu", {
        configurable: true,
        value:
          failure === "disabled"
            ? undefined
            : {
                requestAdapter() {
                  attempts.push(performance.now());
                  if (failure === "no adapter") return Promise.resolve(null);
                  if (attempts.length > 1)
                    return Promise.reject(
                      new Error("Controlled adapter rejection"),
                    );
                  return new Promise((_, rejectPending) => {
                    reject = () =>
                      rejectPending(new Error("Controlled adapter rejection"));
                  });
                },
              },
      });
    }, mode);
    const attempts = () =>
      page.evaluate(
        () =>
          (
            window as typeof window & {
              lcBakeProbe: { attempts: number[] };
            }
          ).lcBakeProbe.attempts.length,
      );

    await page.goto("/flower/rose/");
    const canvas = page.locator(".flower-canvas canvas");
    await expect(canvas).toHaveAttribute("data-surface-detail", "webgl");
    await expect(canvas).toHaveAttribute("data-lighting-backend", "webgl");
    await expect(page.locator(".bloom-loader--overlay")).toHaveCount(0);
    if (mode === "rejected") await expect.poll(attempts).toBe(1);
    if (mode === "no adapter") await expect.poll(attempts).toBe(2);
    const pixels = await canvas.screenshot();
    await expectScreenshotFlower(canvas, pixels, 0.01);
    await info.attach("fallback-first-frame", {
      body: pixels,
      contentType: "image/png",
    });

    if (mode === "rejected") {
      expect(await attempts()).toBe(1);
      await page.evaluate(() =>
        (
          window as typeof window & {
            lcBakeProbe: { release(): void };
          }
        ).lcBakeProbe.release(),
      );
      await expect.poll(attempts).toBe(2);
    }
    await canvas.evaluate((node) => {
      const context = (node as HTMLCanvasElement).getContext("webgl2")!;
      context.getExtension("WEBGL_lose_context")!.loseContext();
    });
    await page
      .locator(".experience")
      .getByRole("button", { name: "Try 3D again" })
      .click();
    await expect(canvas).toHaveAttribute("data-surface-detail", "webgl");
    await expect(canvas).toHaveAttribute("data-lighting-backend", "webgl");
    await expect(page.locator(".bloom-loader--overlay")).toHaveCount(0);
    await expectScreenshotFlower(canvas, await canvas.screenshot(), 0.01);
    expect(await attempts()).toBe(mode === "disabled" ? 0 : 2);
    expect(errors).toEqual([]);
  });
}
