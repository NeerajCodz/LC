import { expect, test, type Locator } from "@playwright/test";
import { expectRenderedFlower } from "./pixel-content";
import {
  installTissueContextProbe,
  type TissueContext,
} from "./tissue-context-probe";

const readContext = (canvas: Locator) =>
  canvas.evaluate((node) =>
    window.lcTissueProbe.snapshot(node as HTMLCanvasElement),
  );

function atlasOf(context: TissueContext) {
  expect(context.unmatchedDraws).toBe(0);
  expect(context.samples).toHaveLength(1);
  const [atlas] = context.samples;
  expect(atlas.width).toBeGreaterThan(1);
  expect(atlas.height).toBe(atlas.width);
  expect(atlas.uploads).toEqual([
    { bytes: atlas.bytes, width: atlas.width, height: atlas.height },
  ]);
  return atlas;
}

test("losing one specimen canvas preserves the other canvas's tissue resources", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(installTissueContextProbe);
  await page.goto("/flower/lotus/");

  const hero = page.locator(".experience");
  const specimen = hero.locator(".flower-canvas canvas");
  const preview = page.locator(".angle-gallery .preview-stage canvas");
  const adapterRequests = () =>
    page.evaluate(() => window.lcTissueProbe.adapterRequests());
  const showTogether = () =>
    hero.evaluate((node) => {
      // Native layout: keep the hero's bottom edge in view while the first
      // angle previews enter the viewport. Both existing clocks stay active.
      window.scrollBy({
        top: node.getBoundingClientRect().bottom - 24,
        behavior: "instant",
      });
    });
  async function sampleFrames(canvas: Locator, previousFrames = 0) {
    await expect(canvas).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () => (await readContext(canvas))?.frames ?? 0, {
        timeout: 30_000,
      })
      .toBeGreaterThanOrEqual(previousFrames + 3);
    const context = await readContext(canvas);
    if (!context)
      throw new Error("The visible canvas had no observed Three renderer");
    expect(context.losses).toBe(0);
    return context;
  }

  await expect(specimen).toHaveAttribute("data-surface-detail", "webgl");
  await expect(specimen).toHaveAttribute("data-lighting-backend", "webgl");
  // Optional tissue and studio jobs each discovered no adapter. The CPU atlas
  // must be shared by reference; this case does not exercise a successful GPU upgrade.
  await expect.poll(adapterRequests).toBe(2);
  await expectRenderedFlower(specimen);
  await showTogether();
  const [initialPreview, initialSpecimen] = await Promise.all([
    sampleFrames(preview),
    sampleFrames(specimen),
  ]);
  const [previewBefore, specimenBefore] = await Promise.all([
    sampleFrames(preview, initialPreview.frames),
    sampleFrames(specimen, initialSpecimen.frames),
  ]);
  const previewAtlas = atlasOf(previewBefore);
  const specimenAtlas = atlasOf(specimenBefore);
  expect(specimenBefore.id).not.toBe(previewBefore.id);
  expect(specimenAtlas.wrapper).not.toBe(previewAtlas.wrapper);
  expect(specimenAtlas.native).not.toBe(previewAtlas.native);
  expect(specimenAtlas.bytes).toBe(previewAtlas.bytes);
  expect(specimenAtlas.disposals).toBe(0);
  expect(previewAtlas.disposals).toBe(0);
  expect(specimenAtlas.deletions).toBe(0);
  expect(previewAtlas.deletions).toBe(0);

  await specimen.evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const extension = canvas
      .getContext("webgl2")
      ?.getExtension("WEBGL_lose_context");
    if (!extension)
      throw new Error("WEBGL_lose_context is required for this test");
    extension.loseContext();
  });
  await expect(specimen).toHaveCount(0);
  const retry = hero.getByRole("button", { name: "Try 3D again" });
  await expect(retry).toBeVisible();
  const readLost = () =>
    page.evaluate((id) => window.lcTissueProbe.snapshot(id), specimenBefore.id);
  await expect
    .poll(async () => (await readLost())?.samples[0]?.disposals)
    .toBe(1);
  const lost = await readLost();
  if (!lost) throw new Error("The lost renderer's trace was not retained");
  expect(lost).toMatchObject({ connected: false, losses: 1 });
  // A lost context can discard its native resources without a successful GL
  // delete; assert the real Three wrapper's disposal without requiring GL deletion.
  expect(atlasOf(lost)).toMatchObject({
    wrapper: specimenAtlas.wrapper,
    native: specimenAtlas.native,
    bytes: specimenAtlas.bytes,
    disposals: 1,
  });
  const previewAtLoss = await readContext(preview);
  if (!previewAtLoss)
    throw new Error("The surviving renderer was not observed");
  expect(previewAtLoss.id).toBe(previewBefore.id);
  const surviving = await sampleFrames(preview, previewAtLoss.frames);
  expect(surviving.id).toBe(previewBefore.id);
  expect(atlasOf(surviving)).toEqual(previewAtlas);
  await expectRenderedFlower(preview, 0.01);
  await info.attach("angle-gallery-after-loss", {
    body: await page.screenshot(),
    contentType: "image/png",
  });

  await retry.click();
  await expect(specimen).toHaveAttribute("data-surface-detail", "webgl");
  await expectRenderedFlower(specimen);
  await showTogether();
  const [newSpecimen, previewAfterRetry] = await Promise.all([
    sampleFrames(specimen),
    sampleFrames(preview, surviving.frames),
  ]);
  const [retried, stillSurviving] = await Promise.all([
    sampleFrames(specimen, newSpecimen.frames),
    sampleFrames(preview, previewAfterRetry.frames),
  ]);
  const retryAtlas = atlasOf(retried);
  expect(new Set([specimenBefore.id, previewBefore.id, retried.id]).size).toBe(
    3,
  );
  expect(
    new Set([specimenAtlas.wrapper, previewAtlas.wrapper, retryAtlas.wrapper])
      .size,
  ).toBe(3);
  expect(
    new Set([specimenAtlas.native, previewAtlas.native, retryAtlas.native])
      .size,
  ).toBe(3);
  expect(retryAtlas.bytes).toBe(specimenAtlas.bytes);
  expect(retryAtlas.disposals).toBe(0);
  expect(retryAtlas.deletions).toBe(0);
  expect(stillSurviving.id).toBe(previewBefore.id);
  expect(atlasOf(stillSurviving)).toEqual(previewAtlas);
  expect(await readLost()).toEqual(lost);
  const finalAdapterRequests = await adapterRequests();
  expect(finalAdapterRequests).toBe(2);
  expect(errors).toEqual([]);
  await info.attach("tissue-context-ownership", {
    body: JSON.stringify(
      {
        specimenBefore,
        previewBefore,
        lost,
        surviving,
        retried,
        stillSurviving,
        adapterRequests: finalAdapterRequests,
      },
      null,
      2,
    ),
    contentType: "application/json",
  });
});
