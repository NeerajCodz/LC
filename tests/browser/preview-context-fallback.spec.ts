import { expect, test } from "@playwright/test";
import { FLOWER_VIEWS } from "../../lib/flowers/views";

test("angle gallery can recover its own context without interrupting the specimen", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/flower/lotus/");

  const specimen = page.getByRole("region", {
    name: "Interactive botanical specimen",
    exact: true,
  });
  const hero = specimen.locator("canvas");
  await expect(hero).toHaveAttribute("data-render-frames", /\d+/, {
    timeout: 60000,
  });
  const originalHero = await hero.elementHandle();
  await specimen
    .getByRole("link", { name: "View every angle", exact: true })
    .click();

  const gallery = page.getByRole("region", {
    name: "Beautiful from every angle.",
    exact: true,
  });
  const stage = gallery.locator(".preview-stage");
  const canvas = stage.locator("canvas");
  const cards = stage.locator(".flower-preview");
  const bloom = gallery.getByRole("slider", { name: "Angle gallery bloom" });
  for (let index = 0; index < FLOWER_VIEWS.length; index++) {
    const card = cards.nth(index);
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveAttribute("data-scene-id", /.+/);
  }
  await expect(canvas).toHaveAttribute("data-render-frames", /\d+/, {
    timeout: 60000,
  });
  await canvas.evaluate((element: HTMLCanvasElement) => {
    const extension = element
      .getContext("webgl2")
      ?.getExtension("WEBGL_lose_context");
    if (!extension)
      throw new Error("Context-loss extension missing in test browser");
    extension.loseContext();
  });

  const retry = gallery.getByRole("button", {
    name: "Try 3D again",
    exact: true,
  });
  const placeholders = stage.getByText("3D preview unavailable", {
    exact: true,
  });
  await expect(retry).toBeVisible();
  await expect(canvas).toHaveCount(0);
  await expect(placeholders).toHaveCount(FLOWER_VIEWS.length);
  await expect(stage).toHaveAttribute(
    "data-retained-scenes",
    String(FLOWER_VIEWS.length),
  );
  await expect(
    gallery.getByRole("heading", { name: "Macro view" }),
  ).toBeVisible();
  await expect(
    gallery.getByRole("link", { name: "Explore the growing collection" }),
  ).toHaveAttribute("href", "/");
  await bloom.fill("0.37");

  const framesBefore = Number(await hero.getAttribute("data-render-frames"));
  await specimen
    .getByRole("heading", { name: "Lotus.", exact: true })
    .scrollIntoViewIfNeeded();
  await expect
    .poll(async () => Number(await hero.getAttribute("data-render-frames")))
    .toBeGreaterThan(framesBefore);
  await expect(
    specimen.getByRole("button", { name: "Try 3D again", exact: true }),
  ).toHaveCount(0);

  if (isMobile) await retry.tap();
  else {
    await retry.press("Enter");
    await expect(stage).toBeFocused();
  }
  await expect(retry).toHaveCount(0);
  await expect(placeholders).toHaveCount(0);
  await expect(bloom).toHaveValue("0.37");
  await expect(stage).toHaveAttribute(
    "data-retained-scenes",
    String(FLOWER_VIEWS.length),
  );
  await cards.first().scrollIntoViewIfNeeded();
  await expect(cards.first()).toHaveAttribute("data-scene-id", /.+/);
  await expect(canvas).toHaveAttribute("data-render-frames", /\d+/, {
    timeout: 60000,
  });
  expect(await originalHero.evaluate((element) => element.isConnected)).toBe(
    true,
  );
  expect(errors).toEqual([]);
});
