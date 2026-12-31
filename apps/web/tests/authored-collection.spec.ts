import {
  expect,
  test,
  type Page,
  type Request,
  type Response,
  type TestInfo,
} from "@playwright/test";

const roseRoute = "/flower/rose/";
// All ten rows on the first browse page also match "i".
const pageOne = [
  "Black Bat Flower",
  "Jade Vine",
  "Red Kangaroo Paw",
  "Love-in-a-Mist",
  "Borage",
  "Gloriosa Lily",
  "Great White Trillium",
  "Devil’s Trumpet",
  "Giant Allium",
  "Rosemary Grevillea",
];
const filteredPageTwo = [
  "Yellow Slipperwort",
  "Gazania",
  "Scarlet Sage",
  "Flowering Tobacco",
  "Purple Coneflower",
  "Rose",
  "Lotus",
  "Marigold",
  "Sunflower",
  "Tulip",
];

// Runtime literals from RoseStudyCanvas, the Three study host, and the species
// evaluator respectively. Identify their actual emitted response URLs; neither
// build-specific chunk names nor the absence of a canvas identify these scripts.
const roseScriptMarkers = {
  canvas: "Preparing the 3D rose study",
  host: "Rose study host is disposed",
  evaluator: "Garden rose study, no cultivar or scientific assertion",
};
const scriptMarkers = { ...roseScriptMarkers, sharedPreview: "rose-shared-pane-" };

function observePrivateRequests(page: Page, origin: string) {
  const requests: Request[] = [];
  type Inspection = { markers?: string[]; bodyError?: string };
  const scripts = new Map<Request, Promise<Inspection>>();
  const recordRequest = (request: Request) => {
    if (new URL(request.url()).origin === origin) requests.push(request);
  };
  const inspectScript = (response: Response) => {
    const request = response.request();
    if (new URL(response.url()).origin !== origin || !response.ok()) return;
    const contentType = response.headers()["content-type"] ?? "";
    if (
      request.resourceType() !== "script" &&
      !/javascript|ecmascript/i.test(contentType)
    )
      return;
    scripts.set(
      request,
      response.text().then(
        (body) => ({
          markers: Object.entries(scriptMarkers)
            .filter(([, literal]) => body.includes(literal))
            .map(([name]) => name),
        }),
        (error: unknown) => ({ bodyError: String(error) }),
      ),
    );
  };
  page.on("request", recordRequest);
  page.on("response", inspectScript);

  return async (selectedDocument: Request, info: TestInfo) => {
    page.off("request", recordRequest);
    page.off("response", inspectScript);
    const selection = requests.indexOf(selectedDocument);
    expect(
      selection,
      "the click initiates a native Rose document request",
    ).toBeGreaterThan(0);
    const traffic = await Promise.all(
      requests.map(async (request) => ({
        url: request.url(),
        method: request.method(),
        resourceType: request.resourceType(),
        ...(await scripts.get(request)),
      })),
    );
    const beforeSelection = traffic.slice(0, selection);
    const selectedRose = traffic.slice(selection);
    await info.attach("collection-and-rose-network", {
      body: JSON.stringify({ beforeSelection, selectedRose }, null, 2),
      contentType: "application/json",
    });

    expect(
      traffic.filter(({ bodyError }) => bodyError),
      "observed JavaScript bodies are readable",
    ).toEqual([]);
    expect(
      beforeSelection.filter(({ url }) =>
        /\/flower\/rose(?:[/.]|$)/.test(new URL(url).pathname),
      ),
      "no Rose document or route-data request before selection",
    ).toEqual([]);
    expect(
      beforeSelection.filter(({ markers }) => markers?.length),
      "no collection JavaScript response contains the witnessed Rose runtime or shared preview",
    ).toEqual([]);
    expect(
      traffic.filter(({ markers }) => markers?.includes("sharedPreview")),
      "the canonical Rose study does not load the private shared preview either",
    ).toEqual([]);
    expect(
      traffic.filter(({ url }) => /\/dev\/inspection(?:[/_.-]|$)/.test(new URL(url).pathname)),
      "neither ordinary collection nor the canonical Rose study requests inspection",
    ).toEqual([]);

    const preselectionPaths = new Set(
      beforeSelection.map(({ url }) => new URL(url).pathname),
    );
    for (const name of Object.keys(roseScriptMarkers)) {
      const bundles = selectedRose.filter(({ markers }) =>
        markers?.includes(name),
      );
      expect(
        bundles,
        `the real Rose response loads JavaScript containing the ${name}`,
      ).not.toHaveLength(0);
      for (const { url } of bundles) {
        expect(
          preselectionPaths.has(new URL(url).pathname),
          `no early request for ${url}`,
        ).toBe(false);
      }
    }
  };
}

const searchBox = (page: Page) =>
  page.getByRole("searchbox", {
    name: "Search authored specimens",
    exact: true,
  });
const pagination = (page: Page) =>
  page.getByRole("navigation", { name: "Collection pagination", exact: true });

async function expectResults(
  page: Page,
  location: string,
  query: string,
  names: string[],
) {
  await expect(page).toHaveURL(location);
  await expect(
    page.getByRole("heading", { name: "Authored collection", exact: true }),
  ).toBeVisible();
  await expect(searchBox(page)).toHaveValue(query);
  await expect(
    page.getByRole("main").getByRole("heading", { level: 2 }),
  ).toHaveText(names);
  await expect(page.locator("canvas")).toHaveCount(0);
}

async function navigateBy(
  page: Page,
  location: string,
  action: () => Promise<void>,
) {
  const url = new URL(location, page.url()).href;
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === url && response.request().isNavigationRequest(),
    ),
    action(),
  ]);
  expect(response.request().method()).toBe("GET");
  expect(response.status()).toBe(200);
  await page.waitForLoadState("load");
  return response;
}

async function expectRose(page: Page) {
  await expect(page).toHaveURL(roseRoute);
  await expect(
    page.getByRole("heading", { name: "Rose study", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("combobox", { name: "Bloom stage", exact: true })
      .getByRole("option"),
  ).toHaveText(["Bud", "Half-open", "Open"]);
}

for (const path of ["/", "/gallery/"] as const) {
  test(`${path} does not fetch Rose before selection and restores collection history`, async ({
    page,
    baseURL,
    hasTouch,
  }, info) => {
    const finishTrace = observePrivateRequests(
      page,
      new URL(path, baseURL).origin,
    );
    const initial = await page.goto(path);
    expect(initial?.status()).toBe(200);
    await expectResults(page, path, "", pageOne);

    const search = searchBox(page);
    const query = "i";
    const searched = `${path}?q=${query}`;
    const second = `${searched}&page=2`;
    await search.pressSequentially(query);
    await navigateBy(page, searched, () => search.press("Enter"));
    await expectResults(page, searched, query, pageOne);
    const next = pagination(page).getByRole("link", {
      name: "Next",
      exact: true,
    });
    await expect(next).toHaveAttribute("href", second);
    const results = await navigateBy(page, second, () => next.click());
    expect(await results.text()).not.toMatch(
      /legacy-v1-module|components\/flowers\//,
    );
    await expectResults(page, second, query, filteredPageTwo);

    const main = page.getByRole("main");
    const rose = main.getByRole("link", {
      name: "Open Rose study",
      exact: true,
    });
    const lotus = main.getByRole("listitem").filter({
      has: page.getByRole("heading", { name: "Lotus", exact: true }),
    });
    await expect(
      lotus.getByText("Nelumbo nucifera", { exact: true }),
    ).toBeVisible();
    await expect(
      lotus.getByText("Nelumbonaceae", { exact: true }),
    ).toBeVisible();
    await expect(
      lotus.getByText("Study unavailable in this preview", { exact: true }),
    ).toBeVisible();
    await expect(lotus.getByRole("link")).toHaveCount(0);
    await expect(main.getByRole("button")).toHaveText(["Search"]);
    await expect(main.getByRole("combobox")).toHaveCount(0);
    await expect(main.locator("[download]")).toHaveCount(0);
    expect(
      await main
        .locator("a[href]")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    ).toEqual([roseRoute, searched, `${searched}&page=3`]);

    await rose.scrollIntoViewIfNeeded();
    await expect(rose).toBeInViewport();
    // Absence is bounded: leave the visible link, then the hovered link, idle
    // long enough for scheduled browser/router prefetch to have an opportunity.
    await page.waitForTimeout(750);
    await expect(page.locator("canvas")).toHaveCount(0);
    if (!hasTouch) {
      await rose.hover();
      await expect(rose.and(page.locator(":hover"))).toHaveCount(1);
      await page.waitForTimeout(750);
      await expect(page.locator("canvas")).toHaveCount(0);
    }
    const chosen = await navigateBy(page, roseRoute, () =>
      hasTouch ? rose.tap() : rose.click(),
    );
    await expectRose(page);
    await finishTrace(chosen.request(), info);

    await page.goBack();
    await expectResults(page, second, query, filteredPageTwo);
    expect((await page.reload())?.status()).toBe(200);
    await expectResults(page, second, query, filteredPageTwo);
    await page.goBack();
    await expectResults(page, searched, query, pageOne);
    await page.goForward();
    await expectResults(page, second, query, filteredPageTwo);
    await page.goForward();
    await expectRose(page);
  });
}

test("searching a restored slug finds an authored specimen without offering a study", async ({
  page,
}) => {
  const query = "calceolaria";
  const location = `/gallery/?q=${query}`;
  expect((await page.goto("/gallery/"))?.status()).toBe(200);
  const main = page.getByRole("main");
  const search = main.getByRole("button", { name: "Search", exact: true });
  await searchBox(page).fill(query);
  await navigateBy(page, location, () => search.click());
  await expectResults(page, location, query, ["Yellow Slipperwort"]);

  const specimen = main.getByRole("listitem");
  await expect(
    main.getByText("1 authored specimen", { exact: true }),
  ).toBeVisible();
  await expect(
    specimen.getByText("Calceolaria integrifolia", { exact: true }),
  ).toBeVisible();
  await expect(
    specimen.getByText("Calceolariaceae", { exact: true }),
  ).toBeVisible();
  await expect(
    specimen.getByText("Study unavailable in this preview", { exact: true }),
  ).toBeVisible();
  await expect(main.getByRole("link")).toHaveCount(0);
  await expect(main.getByRole("button")).toHaveText(["Search"]);
  await expect(main.getByRole("combobox")).toHaveCount(0);
  await expect(main.locator("[download]")).toHaveCount(0);
});

test("a direct query with a line break matches the visible search value", async ({
  page,
}) => {
  const location = "/?q=Ro%0Ase";
  expect((await page.goto(location))?.status()).toBe(200);
  await expectResults(page, location, "Rose", [
    "Rosemary Grevillea",
    "Rose",
    "Primrose",
    "Hollyhock",
    "Tuberose",
  ]);
  await expect(
    page.getByRole("link", { name: "Open Rose study", exact: true }),
  ).toHaveAttribute("href", roseRoute);
});

test("the Rose alias redirects to its study; unimplemented and unknown direct slugs are 404", async ({
  page,
}) => {
  const response = await page.goto("/?flower=rose");
  expect(response?.status()).toBe(200);
  const redirect = await response?.request().redirectedFrom()?.response();
  expect(redirect?.status()).toBe(308);
  await expectRose(page);

  for (const location of [
    "/flower/lotus/",
    "/flower/not-an-authored-specimen/",
  ]) {
    expect((await page.goto(location))?.status()).toBe(404);
    await expect(page).toHaveURL(location);
    await expect(
      page.getByRole("heading", { name: "Rose study", exact: true }),
    ).toHaveCount(0);
    await expect(page.locator("canvas")).toHaveCount(0);
  }
});
