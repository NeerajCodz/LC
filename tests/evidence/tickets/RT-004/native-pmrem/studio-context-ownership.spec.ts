import { expect, test, type Locator } from "@playwright/test";
import { expectScreenshotFlower } from "../../../../browser/pixel-content";
import {
  installStudioContextProbe,
  type StudioContext,
} from "./studio-context-probe";

const readContext = (canvas: Locator) =>
  canvas.evaluate((node) =>
    window.lcStudioProbe.snapshot(node as HTMLCanvasElement),
  );

function studioSample(context: StudioContext) {
  expect(context.samples).toHaveLength(1);
  return context.samples[0];
}

async function sampleFrames(canvas: Locator, previous?: StudioContext) {
  await expect(canvas).toBeVisible({ timeout: 60_000 });
  const prior = previous && studioSample(previous);
  await expect
    .poll(
      async () => {
        const context = await readContext(canvas);
        return (
          context?.samples.find(
            (sample) => !prior || sample.targetId === prior.targetId,
          )?.frames ?? 0
        );
      },
      {
        timeout: 30_000,
        message:
          "The visible canvas must draw new frames sampling its studio PMREM",
      },
    )
    .toBeGreaterThanOrEqual((prior?.frames ?? 0) + 3);
  const context = await readContext(canvas);
  if (!context) throw new Error("The visible canvas had no observed renderer");
  expect(context.losses).toBe(0);
  const sample = studioSample(context);
  expect(sample.disposalCount).toBe(0);
  if (previous && prior) {
    expect(context.id).toBe(previous.id);
    expect(sample.targetId).toBe(prior.targetId);
  }
  return context;
}

test("losing the Lotus specimen context preserves the angle gallery's CPU studio PMREM", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    const text = message.text();
    if (
      message.type() === "error" ||
      text.startsWith(
        "Project LC switched to botanical browsing after a scene failure.",
      )
    ) {
      errors.push(text);
    }
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(installStudioContextProbe);
  await page.goto("/flower/lotus/");

  const hero = page.locator(".experience");
  const specimen = hero.locator(".flower-canvas canvas");
  const gallery = page.locator(".angle-gallery .preview-stage");
  const preview = gallery.locator("canvas");
  const firstPreview = gallery.locator(".flower-preview").first();
  const readTarget = (id: number) =>
    page.evaluate((targetId) => window.lcStudioProbe.target(targetId), id);
  const scrollToOverlap = () =>
    hero.evaluate((node) => {
      // Both clocks can run at the hero's bottom edge. On mobile the specimen
      // canvas sits above the controls and need not intersect the viewport.
      window.scrollBy({
        top: node.getBoundingClientRect().bottom - 24,
        behavior: "instant",
      });
    });
  const expectCpuStudio = (canvas: Locator) =>
    expect(canvas).toHaveAttribute("data-lighting-backend", "webgl", {
      timeout: 60_000,
    });
  async function sampleTogether(
    priorSpecimen: StudioContext,
    priorPreview: StudioContext,
  ) {
    const scrollY = await page.evaluate(() => window.scrollY);
    const contexts = await Promise.all([
      sampleFrames(specimen, priorSpecimen),
      sampleFrames(preview, priorPreview),
    ]);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
    return contexts;
  }
  async function expectSpecimenFlower() {
    await specimen.scrollIntoViewIfNeeded();
    await sampleFrames(specimen);
    await expect(hero.locator(".bloom-loader--overlay")).toHaveCount(0);
    const clip = await specimen.evaluate((node) => {
      const view = node.getBoundingClientRect();
      const section = node.closest(".experience")!;
      const bounds = (selector: string) =>
        section.querySelector(selector)!.getBoundingClientRect();
      const copy = bounds(".specimen-copy");
      const controls = bounds(".view-controls");
      const pagination = bounds(".specimen-pagination");
      // The narrow layout puts the copy above the flower and the controls
      // below it; the wide layout puts them in the side columns.
      const stacked = view.top > section.getBoundingClientRect().top;
      const left = stacked ? view.left : Math.max(copy.right, pagination.right);
      const right = stacked
        ? view.right
        : Math.min(controls.left, bounds(".right-annotation").left);
      const top = stacked ? copy.bottom : bounds(".site-header").bottom;
      const bottom = stacked
        ? Math.min(controls.top, pagination.top)
        : bounds(".bloom-panel").top;
      const x = Math.ceil(Math.max(0, view.left, left));
      const y = Math.ceil(Math.max(0, view.top, top));
      return {
        x,
        y,
        width: Math.floor(Math.min(window.innerWidth, view.right, right)) - x,
        height:
          Math.floor(Math.min(window.innerHeight, view.bottom, bottom)) - y,
      };
    });
    expect(clip.width).toBeGreaterThan(0);
    expect(clip.height).toBeGreaterThan(0);
    // Read the composed image, not the non-preserved WebGL drawing buffer.
    const png = await page.screenshot({ clip, scale: "css", caret: "initial" });
    await expectScreenshotFlower(specimen, png);
  }
  async function captureGalleryFlower(name: string) {
    await expect(
      firstPreview.locator(".flower-preview-unavailable"),
    ).toHaveCount(0);
    const clip = await firstPreview.evaluate((node) => {
      const view = node.getBoundingClientRect();
      const label = node.parentElement?.querySelector(".angle-frame-number");
      // Crop to the visible scissor view, below the overlay label and above
      // the caption, so DOM lettering cannot satisfy the pixel check.
      const x = Math.ceil(Math.max(0, view.left));
      const y = Math.ceil(
        Math.max(
          0,
          view.top,
          label?.getBoundingClientRect().bottom ?? view.top,
        ),
      );
      return {
        x,
        y,
        width: Math.floor(Math.min(window.innerWidth, view.right)) - x,
        height: Math.floor(Math.min(window.innerHeight, view.bottom)) - y,
      };
    });
    expect(clip.width).toBeGreaterThan(0);
    expect(clip.height).toBeGreaterThan(0);
    const png = await page.screenshot({ clip, scale: "css", caret: "initial" });
    await expectScreenshotFlower(preview, png, 0.01);
    await info.attach(name, { body: png, contentType: "image/png" });
  }
  async function liveTarget(context: StudioContext) {
    const { targetId } = studioSample(context);
    const target = await readTarget(targetId);
    if (!target)
      throw new Error(`No native studio PMREM trace for ${targetId}`);
    expect(target).toMatchObject({ renderers: [context.id], disposalCount: 0 });
    expect(target.sourceId).toBeGreaterThan(0);
    return target;
  }

  await expectCpuStudio(specimen);
  // The two optional jobs (tissue and studio) each received no WebGPU adapter.
  // This is real WebGL 2 evidence for the running browser, not a WebGPU upgrade,
  // physical mobile device, GPU acceleration, or driver memory reclamation test.
  await expect
    .poll(() => page.evaluate(() => window.lcStudioProbe.adapterRequests()))
    .toBe(2);
  await expectSpecimenFlower();
  await firstPreview.scrollIntoViewIfNeeded();
  await expectCpuStudio(preview);
  await sampleFrames(preview);
  await captureGalleryFlower("studio-angle-gallery-before-loss");
  await scrollToOverlap();
  const [initialSpecimen, initialPreview] = await Promise.all([
    sampleFrames(specimen),
    sampleFrames(preview),
  ]);
  const [specimenBefore, previewBefore] = await sampleTogether(
    initialSpecimen,
    initialPreview,
  );
  const specimenId = studioSample(specimenBefore).targetId;
  const previewId = studioSample(previewBefore).targetId;
  expect(specimenBefore.id).not.toBe(previewBefore.id);
  expect(specimenId).not.toBe(previewId);
  const [specimenTarget, previewTarget] = await Promise.all([
    liveTarget(specimenBefore),
    liveTarget(previewBefore),
  ]);
  expect(previewTarget.sourceId).toBe(specimenTarget.sourceId);
  expect(errors).toEqual([]);

  const lostCanvas = await specimen.elementHandle();
  await lostCanvas.evaluate((node) => {
    const extension = (node as HTMLCanvasElement)
      .getContext("webgl2")
      ?.getExtension("WEBGL_lose_context");
    if (!extension) throw new Error("Native WEBGL_lose_context is required");
    extension.loseContext();
  });
  await expect(specimen).toHaveCount(0);
  const retry = hero.getByRole("button", { name: "Try 3D again", exact: true });
  await expect(retry).toBeVisible();
  const readLost = () =>
    lostCanvas.evaluate((node) => ({
      connected: node.isConnected,
      trace: window.lcStudioProbe.snapshot(node as HTMLCanvasElement),
    }));
  await expect
    .poll(async () => (await readLost()).trace?.samples[0]?.disposalCount)
    .toBe(1);
  const lost = await readLost();
  expect(lost).toMatchObject({
    connected: false,
    trace: {
      id: specimenBefore.id,
      losses: 1,
      samples: [{ targetId: specimenId, disposalCount: 1 }],
    },
  });
  const disposedTarget = { ...specimenTarget, disposalCount: 1 };
  // Loss can discard native resources without a GL delete. The actual Three
  // PMREM render target must be disposed exactly once regardless of the driver.
  expect(await readTarget(specimenId)).toEqual(disposedTarget);
  const previewAtLoss = await readContext(preview);
  if (!previewAtLoss)
    throw new Error("The surviving renderer was not observed");
  expect(previewAtLoss.id).toBe(previewBefore.id);
  expect(studioSample(previewAtLoss).targetId).toBe(previewId);
  const surviving = await sampleFrames(preview, previewAtLoss);
  expect(await readTarget(previewId)).toEqual(previewTarget);
  await firstPreview.scrollIntoViewIfNeeded();
  await captureGalleryFlower("studio-angle-gallery-after-loss");

  await retry.click();
  await expect(retry).toHaveCount(0);
  await expectCpuStudio(specimen);
  await expectSpecimenFlower();
  await scrollToOverlap();
  const [initialRetry, previewAtRetry] = await Promise.all([
    sampleFrames(specimen),
    sampleFrames(preview, surviving),
  ]);
  const [retried, stillSurviving] = await sampleTogether(
    initialRetry,
    previewAtRetry,
  );
  const retryId = studioSample(retried).targetId;
  expect(new Set([specimenBefore.id, previewBefore.id, retried.id]).size).toBe(
    3,
  );
  expect(new Set([specimenId, previewId, retryId]).size).toBe(3);
  const retryTarget = await liveTarget(retried);
  expect(retryTarget.sourceId).toBe(specimenTarget.sourceId);
  expect(await readTarget(previewId)).toEqual(previewTarget);
  expect(await readTarget(specimenId)).toEqual(disposedTarget);
  expect(await readLost()).toEqual(lost);
  const finalAdapterRequests = await page.evaluate(() =>
    window.lcStudioProbe.adapterRequests(),
  );
  expect(finalAdapterRequests).toBe(2);
  expect(errors).toEqual([]);
  await info.attach("studio-context-ownership", {
    body: JSON.stringify(
      {
        specimenBefore,
        previewBefore,
        specimenTarget,
        previewTarget,
        lost,
        disposedTarget,
        surviving,
        retried,
        retryTarget,
        stillSurviving,
        adapterRequests: finalAdapterRequests,
      },
      null,
      2,
    ),
    contentType: "application/json",
  });
});
