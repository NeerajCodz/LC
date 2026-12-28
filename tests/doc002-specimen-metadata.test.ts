import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import type * as SpecimenMetadata from "../scripts/docs/specimen-metadata.mjs";

const generator = new URL(
  "../scripts/docs/specimen-metadata.mts",
  import.meta.url,
);
const document = new URL("../docs/specimen-metadata.md", import.meta.url);
const historicalInventoryPath = "data/taxonomy/inventory-tax003-a342126.json";
const currentInventoryPath = "data/taxonomy/inventory.json";
const scriptPath = fileURLToPath(generator);
const load = () => import(generator.href) as Promise<typeof SpecimenMetadata>;

function checkedMarkdown() {
  return readFileSync(document, "utf8").replaceAll("\r\n", "\n");
}

function launchGenerator(path: string, cwd: string, ...args: string[]) {
  const result = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--disable-warning=ExperimentalWarning",
      path,
      ...args,
    ],
    {
      cwd,
      env: {
        NODE_ENV: "test",
        ...(process.env.SystemRoot
          ? { SystemRoot: process.env.SystemRoot }
          : {}),
      },
      encoding: "utf8",
      timeout: 10_000,
    },
  );
  assert.ifError(result.error);
  return result;
}

function markdownRows(markdown: string, heading: string) {
  const section = markdown
    .split("\n## " + heading + "\n")[1]
    ?.split("\n## ")[0];
  assert.ok(section, heading);
  return section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    )
    .filter(([, second]) => !/^-+$/.test(second ?? ""));
}

interface InventoryFixture {
  readonly source: { readonly version: string; readonly license: string };
  readonly inventoryTaxa: number;
  readonly ranks: Record<string, number>;
  readonly archiveSha256: string;
  readonly documentSha256: string;
  readonly catalogStudies: number;
  readonly matchedAuthoredStudies: number;
}

test("historical targets and locators, current name matches and local approvals remain separate", async () => {
  const { readCheckoutInputs, renderSpecimenMetadata } = await load();
  const fixture = await readCheckoutInputs();
  const archivedRose = fixture.authored.lookup("rose");
  assert.equal(fixture.authored.entries.length, 87);
  assert.equal(fixture.authored.lookup("wfo-0000743296").status, "not-found");
  assert.equal(fixture.authored.lookup("Rose").status, "not-found");
  assert.throws(
    () => fixture.authored.lookup("not-in-the-observed-lookups"),
    /No actual authored lookup was observed/,
  );
  assert.equal(archivedRose.status, "authored");
  assert.equal(archivedRose.via, "canonical");
  assert.deepEqual(archivedRose.record.entrypoint, {
    kind: "legacy-v1-module",
    path: "components/flowers/rose/Rose.tsx",
    exportName: "Rose",
  });
  assert.equal(archivedRose.identity, null);
  assert.equal(fixture.approvedArtifactRecords.length, 0);

  const markdown = renderSpecimenMetadata(fixture);
  const rows = markdownRows(markdown, "Separate inventories and evidence");
  assert.deepEqual(
    rows.slice(1).map((row) => row.slice(0, 2)),
    [
      ["Historical TAX-003 taxonomy targets", "396,788"],
      ["Historical TAX-003 authored V1 locators", "87"],
      ["Historical TAX-003 exact accepted-name matches", "83"],
      ["Current V1 authored studies", "92"],
      ["Current V1 exact accepted-name matches", "88"],
      ["Historical TAX-003 reviewed identity bindings", "0"],
      ["Approved artifact records", "0"],
    ],
  );
  assert.match(
    rows[1]?.[2] ?? "",
    /World Flora Online .+2026-06.+not implemented or downloadable/,
  );
  assert.match(
    rows[2]?.[2] ?? "",
    /not reviewed identities or released assets/,
  );
  assert.match(rows[6]?.[2] ?? "", /Not supplied/);
  assert.match(rows[7]?.[2] ?? "", /only/);
  assert.match(
    markdown,
    /Exact accepted-name matches are not verified specimen identities\./,
  );
  assert.match(
    markdown,
    /They do not establish anatomy, calibration, or release status\./,
  );
  for (const path of [historicalInventoryPath, currentInventoryPath]) {
    assert.ok(markdown.includes(`[\`${path}\`](../${path})`), path);
  }
  assert.match(
    markdown,
    /historical TAX-003 receipt records no verified published artifacts/i,
  );
  assert.match(
    markdown,
    /No approved release manifest was supplied to this checkout view, so download availability, artifact filenames, versions, licenses, and sizes are not verified here\./,
  );
  assert.match(
    markdown,
    /registry and release-candidate inventory were not checked\. A zero local count does not establish global absence\./i,
  );
  assert.deepEqual(
    markdownRows(markdown, "Historical TAX-003 authored example: Rose").slice(
      1,
    ),
    [
      ["Canonical authored slug", "`rose`"],
      ["Authored display name", "Rose"],
      ["Authored scientific label", "Rosa × hybrida"],
      ["Authored family label", "Rosaceae"],
      ["Reviewed identity binding", "Not supplied"],
    ],
  );
  assert.doesNotMatch(
    markdown,
    /components\/flowers|wfo-0000743296|CC0|132643291|75f1ad1f/,
  );
});

test("approval definitions and eight independent capability rows are not assigned badges", async () => {
  const { readCheckoutInputs, renderSpecimenMetadata } = await load();
  const output = renderSpecimenMetadata(await readCheckoutInputs());
  const legend = markdownRows(output, "Approval legend");
  assert.deepEqual(
    legend.slice(1).map(([label]) => label),
    [
      "Target",
      "Draft",
      "Authored",
      "Anatomically reviewed",
      "Master validated",
      "Runtime validated",
      "Calibrated",
      "Deprecated",
    ],
  );
  assert.match(legend[7]?.[1] ?? "", /measurements and conditions/i);
  assert.match(legend[7]?.[1] ?? "", /not blanket scientific certification/);
  assert.match(output, /does not award the Authored approval/);
  const capabilities = markdownRows(
    output,
    "Capability evidence for Rose",
  ).slice(1);
  assert.deepEqual(capabilities, [
    ["Master", "Not evidenced"],
    ["GLB", "Baseline: not evidenced. Enhanced: not evidenced."],
    ["USD", "Not evidenced"],
    ["React", "Not evidenced"],
    ["Bloom", "Not evidenced"],
    ["Wind", "Not evidenced"],
    ["Contact", "Not evidenced"],
    ["Wilting", "Not evidenced"],
  ]);
  assert.match(output, /does not mean unsupported/);
  assert.match(output, /stills and video are noninteractive/i);
  assert.doesNotMatch(
    output,
    /\]\([^)]*\.(glb|usd|blend)\)|verified renderer/i,
  );
});

test("the sealed historical summary rejects tampering and swapped inventory sources", async () => {
  const { readCheckoutInputs, renderSpecimenMetadata } = await load();
  const fixture = await readCheckoutInputs();
  const historicalBytes = Buffer.from(fixture.historicalInventoryBytes);
  const inventory = JSON.parse(
    historicalBytes.toString("utf8"),
  ) as InventoryFixture;
  const species = (inventory.ranks.species ?? 0) + 1;
  const pinnedSummaryError =
    /pinned historical TAX-003 inventory summary bytes do not match/i;
  for (const changed of [
    { ...inventory, source: { ...inventory.source, version: "2026-07" } },
    {
      ...inventory,
      inventoryTaxa: inventory.inventoryTaxa + 1,
      ranks: { ...inventory.ranks, species },
    },
    { ...inventory, ranks: { ...inventory.ranks, species } },
    { ...inventory, ranks: { ...inventory.ranks, species: "347476" } },
    { ...inventory, archiveSha256: "0".repeat(64) },
    { ...inventory, documentSha256: "f".repeat(64) },
  ]) {
    assert.throws(
      () =>
        renderSpecimenMetadata({
          ...fixture,
          historicalInventoryBytes: Buffer.from(
            JSON.stringify(changed, null, 2) + "\n",
          ),
        }),
      pinnedSummaryError,
    );
  }
  assert.throws(
    () =>
      renderSpecimenMetadata({
        ...fixture,
        historicalInventoryBytes: Buffer.concat([
          historicalBytes,
          Buffer.from("\n"),
        ]),
      }),
    pinnedSummaryError,
  );
  assert.throws(
    () =>
      renderSpecimenMetadata({
        ...fixture,
        historicalInventoryBytes: readFileSync(
          new URL("../" + currentInventoryPath, import.meta.url),
        ),
        currentInventory: inventory,
      }),
    pinnedSummaryError,
  );
});

test("the historical TAX-003 receipt and authored locator module stay pinned", async () => {
  const { readCheckoutInputs, renderSpecimenMetadata } = await load();
  const fixture = await readCheckoutInputs();
  const driftedReceipt = Buffer.concat([
    Buffer.from(fixture.receiptBytes),
    Buffer.from("\n"),
  ]);
  assert.throws(
    () => renderSpecimenMetadata({ ...fixture, receiptBytes: driftedReceipt }),
    /pinned TAX-003 receipt/i,
  );

  const driftedModule = Buffer.concat([
    Buffer.from(fixture.authoredModuleBytes),
    Buffer.from("\n"),
  ]);
  assert.throws(
    () =>
      renderSpecimenMetadata({
        ...fixture,
        authoredModuleBytes: driftedModule,
      }),
    /authored module digest/i,
  );
});

test("changing either current V1 count changes only its current row", async () => {
  const { readCheckoutInputs, renderSpecimenMetadata } = await load();
  const fixture = await readCheckoutInputs();
  const inventory = fixture.currentInventory as InventoryFixture;
  const baseline = renderSpecimenMetadata(fixture);
  const lines = baseline.split("\n");
  for (const [field, label] of [
    ["catalogStudies", "Current V1 authored studies"],
    ["matchedAuthoredStudies", "Current V1 exact accepted-name matches"],
  ] as const) {
    const row = lines.find((line) => line.startsWith(`| ${label} `));
    assert.ok(row, label);
    const count = inventory[field];
    const updatedRow = row.replace(`| ${count} `, `| ${count + 1} `);
    assert.notEqual(updatedRow, row, label);
    assert.equal(
      renderSpecimenMetadata({
        ...fixture,
        currentInventory: { ...inventory, [field]: count + 1 },
      }),
      baseline.replace(row, updatedRow),
      label,
    );
  }
});

test("current V1 summaries reject missing, malformed and impossible counts", async () => {
  const { readCheckoutInputs, renderSpecimenMetadata } = await load();
  const fixture = await readCheckoutInputs();
  const inventory = fixture.currentInventory as InventoryFixture;
  for (const currentInventory of [
    {},
    { ...inventory, catalogStudies: String(inventory.catalogStudies) },
    { ...inventory, matchedAuthoredStudies: -1 },
    { ...inventory, matchedAuthoredStudies: inventory.catalogStudies + 1 },
  ]) {
    assert.throws(
      () => renderSpecimenMetadata({ ...fixture, currentInventory }),
      /current V1 inventory summary/i,
    );
  }
});

test("irrelevant dataset fields are not copied as artifact metadata and nonempty input fails closed", async () => {
  const { readCheckoutInputs, renderSpecimenMetadata } = await load();
  const fixture = await readCheckoutInputs();
  const inventory = fixture.currentInventory as InventoryFixture;
  const unrelated = {
    ...inventory,
    source: {
      ...inventory.source,
      license: "Definitely not an artifact license",
      bytes: 12345678,
      archive: "not-a-product.glb",
    },
    documentSha256: "f".repeat(64),
  };
  assert.equal(
    renderSpecimenMetadata({ ...fixture, currentInventory: unrelated }),
    renderSpecimenMetadata(fixture),
  );
  // A fail-closed sentinel, not an invented artifact manifest.
  assert.throws(
    () =>
      renderSpecimenMetadata({ ...fixture, approvedArtifactRecords: [null] }),
    /approved manifest.*adapter/i,
  );
});

test("an authored label cannot insert HTML, a link or a table column", async () => {
  const { readCheckoutInputs, renderSpecimenMetadata } = await load();
  const fixture = await readCheckoutInputs();
  const original = fixture.authored.lookup("rose");
  assert.equal(original.status, "authored");
  for (const label of [
    "<em>Rose</em>",
    "[Rose](rose.glb)",
    "Rose | Runtime validated",
  ]) {
    const row = { ...original.record, displayName: label };
    const view = {
      ...fixture.authored,
      entries: fixture.authored.entries.map((record) =>
        record.slug === "rose" ? row : record,
      ),
      lookup: (slug: string) =>
        slug === "rose"
          ? { ...original, record: row }
          : fixture.authored.lookup(slug),
    };
    assert.throws(
      () => renderSpecimenMetadata({ ...fixture, authored: view }),
      /literal authored display label/i,
    );
  }
});

test("the source byte check rejects stale claims and noncanonical Markdown", async () => {
  const { assertCheckedMarkdown, readCheckoutInputs, renderSpecimenMetadata } =
    await load();
  const fresh = renderSpecimenMetadata(await readCheckoutInputs());
  assert.doesNotThrow(() =>
    assertCheckedMarkdown(Buffer.from(checkedMarkdown()), fresh),
  );
  for (const corrupt of [
    fresh + "\n[GLB download](rose.glb)\n",
    fresh.replace("Not evidenced", "Verified renderer"),
    fresh.replace("Not supplied", "Runtime validated"),
    fresh.replace("\n| Bloom", "\n| Calibrated | Bloom"),
    fresh.replaceAll("\n", "\r\n"),
  ]) {
    assert.notEqual(corrupt, fresh);
    assert.throws(
      () => assertCheckedMarkdown(Buffer.from(corrupt), fresh),
      /stale/i,
    );
  }
});

test("direct generator print and check are stable, offline and read-only from another cwd", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "lc-doc002-direct-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const launch = (...args: string[]) =>
    launchGenerator(scriptPath, cwd, ...args);
  const priorDoc = readFileSync(document);
  const first = launch();
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stderr, "");
  assert.equal(first.stdout, checkedMarkdown());
  assert.equal(launch().stdout, first.stdout);
  const checked = launch("--check");
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(checked.stdout, "");
  assert.equal(checked.stderr, "");
  const bad = launch("--check", "private-unallowed-path");
  assert.equal(bad.status, 2, bad.stderr);
  assert.equal(bad.stdout, "");
  assert.match(bad.stderr, /Usage/);
  assert.doesNotMatch(bad.stderr, /private-unallowed-path/);
  assert.deepEqual(readFileSync(document), priorDoc);
  assert.deepEqual(readdirSync(cwd), []);
});

test("the CLI checks a CRLF checkout without allowing content changes to pinned inputs", (t) => {
  const root = mkdtempSync(join(tmpdir(), "lc-doc002-crlf-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const receipt = "tests/evidence/tickets/TAX-003/catalog-status-matrix.json";
  for (const path of [
    "scripts/docs/specimen-metadata.mts",
    "docs/specimen-metadata.md",
    currentInventoryPath,
    historicalInventoryPath,
    "packages/taxonomy/src/catalog-views.ts",
    "packages/taxonomy/src/catalog.ts",
    "packages/taxonomy/src/index.ts",
    "packages/taxonomy/src/generated/authored-catalog.ts",
    receipt,
  ]) {
    const from = new URL("../" + path, import.meta.url);
    const to = join(root, path);
    mkdirSync(dirname(to), { recursive: true });
    // The WFO inventories have an explicit LF attribute; the other tracked
    // files are converted by Git when core.autocrlf is enabled.
    writeFileSync(
      to,
      path === currentInventoryPath || path === historicalInventoryPath
        ? readFileSync(from)
        : readFileSync(from, "utf8").replace(/\r?\n/g, "\r\n"),
    );
  }

  const script = join(root, "scripts/docs/specimen-metadata.mts");
  const checked = launchGenerator(script, root, "--check");
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(checked.stdout, "");

  const receiptPath = join(root, receipt);
  const receiptText = readFileSync(receiptPath, "utf8");
  writeFileSync(receiptPath, receiptText.replace("\r\n", " \r\n"));
  const changed = launchGenerator(script, root, "--check");
  assert.equal(changed.status, 1, changed.stderr);
  assert.equal(changed.stdout, "");
  assert.match(changed.stderr, /pinned TAX-003 receipt bytes do not match/i);
});

test("the generated checkout view works without the synchronous module-hook API", () => {
  const withoutSyncHooks = [
    'import assert from "node:assert/strict";',
    'import nodeModule, { syncBuiltinESMExports } from "node:module";',
    'if ("registerHooks" in nodeModule) {',
    "  nodeModule.registerHooks = undefined;",
    "  syncBuiltinESMExports();",
    "}",
    'assert.equal((await import("node:module")).registerHooks, undefined);',
    "const docs = await import(process.argv[1]);",
    "const inputs = await docs.readCheckoutInputs();",
    "assert.equal(inputs.authored.entries.length, 87);",
    'assert.equal(inputs.authored.lookup("rose").record.displayName, "Rose");',
    'assert.equal(inputs.authored.lookup("Rose").status, "not-found");',
    'assert.equal(inputs.authored.lookup("wfo-0000743296").status, "not-found");',
    'await assert.rejects(() => import(process.argv[2]), { code: "ERR_MODULE_NOT_FOUND" });',
    "process.stdout.write(docs.renderSpecimenMetadata(inputs));",
  ].join("\n");
  const catalogSource = new URL(
    "../packages/taxonomy/src/catalog-views.ts",
    import.meta.url,
  );
  const result = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--disable-warning=ExperimentalWarning",
      "--input-type=module",
      "--eval",
      withoutSyncHooks,
      generator.href,
      catalogSource.href,
    ],
    {
      env: {
        NODE_ENV: "test",
        ...(process.env.SystemRoot
          ? { SystemRoot: process.env.SystemRoot }
          : {}),
      },
      encoding: "utf8",
      timeout: 10_000,
    },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, checkedMarkdown());
});
