import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
  AuthoredCatalogView,
  AuthoredLookup,
} from "../../packages/taxonomy/src/catalog-views.js";

const sourceRoot = new URL("../../packages/taxonomy/src/", import.meta.url);
const historicalInventoryPath = "data/taxonomy/inventory-tax003-a342126.json";
const currentInventoryPath = "data/taxonomy/inventory.json";
const historicalInventoryURL = new URL(
  "../../" + historicalInventoryPath,
  import.meta.url,
);
const currentInventoryURL = new URL(
  "../../" + currentInventoryPath,
  import.meta.url,
);
const receiptURL = new URL(
  "../../tests/evidence/tickets/TAX-003/catalog-status-matrix.json",
  import.meta.url,
);
const documentURL = new URL("../../docs/specimen-metadata.md", import.meta.url);
const historicalInventoryPin =
  "a2570f4f73560e6eb400a759815091af13235a9cc141c349917fd3b987991e9c";
const receiptPin =
  "f52dbae712101b35f9c9538b689ba695f2ecf1a9a6e3903092f78f643d1ff3bb";
const generatedModulePath =
  "packages/taxonomy/src/generated/authored-catalog.ts";
const pinnedSources = [
  [
    "catalog-views.ts",
    "ffb882d8886598ef8d7a9114c49801819c37c7bfcd3312553770b9e391b1dda2",
    [
      ["./catalog.js", "catalog.ts"],
      ["./index.js", "index.ts"],
    ],
  ],
  [
    "catalog.ts",
    "e872cfe6dc3c1ca248674b6057f6076591748714244b6c1a93a71f8a3e523405",
    [["./generated/authored-catalog.js", "generated/authored-catalog.ts"]],
  ],
  [
    "index.ts",
    "c9e8b130d111a98c8ce16b4c63d059bf1c6c0a6f25cc79a98b0db6a45e1e44a2",
    [],
  ],
  [
    "generated/authored-catalog.ts",
    "97636a9ae36bdc317578fa5ac3f7a6f7d42dc638ab767612cd4e3b8db755a9f1",
    [],
  ],
] as const;

export interface SourceClaimsInputs {
  readonly historicalInventoryBytes: Uint8Array;
  readonly currentInventory: unknown;
  readonly receiptBytes: Uint8Array;
  readonly authoredModuleBytes: Uint8Array;
  readonly authored: AuthoredCatalogView;
  readonly approvedArtifactRecords: readonly unknown[];
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function readFixedFile(url: URL, label: string): Buffer {
  const maximumBytes = 256 * 1024;
  const path = fileURLToPath(url);
  try {
    const stats = lstatSync(path);
    if (
      !stats.isFile() ||
      realpathSync(path) !== path ||
      stats.size < 1 ||
      stats.size > maximumBytes
    ) {
      throw new Error("invalid source file");
    }
    const bytes = readFileSync(path);
    if (bytes.length < 1 || bytes.length > maximumBytes) {
      throw new Error("invalid source length");
    }
    if (!bytes.includes(0x0d)) return bytes;

    // Git can check these tracked text files out as CRLF. Recover the
    // canonical LF bytes before checking pins or comparing generated Markdown.
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    if (/\r(?!\n)|(?<!\r)\n/u.test(text)) {
      throw new Error("invalid source line endings");
    }
    return Buffer.from(text.replaceAll("\r\n", "\n"), "utf8");
  } catch {
    throw new Error(label + ": expected the fixed local regular source file");
  }
}

interface StagedSource {
  readonly bytes: Buffer;
  readonly imports: ReadonlyMap<string, string>;
}

function readPinnedTaxonomySources(): Map<string, StagedSource> {
  const sources = new Map<string, StagedSource>();
  for (const [path, expected, imports] of pinnedSources) {
    const url = new URL(path, sourceRoot);
    const bytes = readFixedFile(url, "Taxonomy source");
    if (sha256(bytes) !== expected) {
      throw new Error(
        "Taxonomy source bytes do not match this checkout's reviewed pins",
      );
    }
    sources.set(url.href, {
      bytes,
      imports: new Map<string, string>(
        imports.map(([from, to]) => [from, new URL(to, sourceRoot).href]),
      ),
    });
  }
  return sources;
}

// Node 22.12 has the async register API and experimental type stripping, but
// not registerHooks. Keep the async hook in a disposable Node process so no
// hook survives in the docs checker, test runner, or any other caller.
const nativeHook = `
let sources;
export function initialize(data) {
  sources = new Map(data.map(([url, entry]) => [
    url,
    { text: entry.text, imports: new Map(entry.imports) },
  ]));
}
export async function resolve(specifier, context, nextResolve) {
  const from = sources.get(context.parentURL);
  if (!from) {
    return sources.has(specifier)
      ? { url: specifier, shortCircuit: true }
      : nextResolve(specifier, context);
  }
  const expected = from.imports.get(specifier);
  if (!expected) throw new Error("Unexpected dependency in pinned taxonomy source");
  return { url: expected, shortCircuit: true };
}
export async function load(url, context, nextLoad) {
  const source = sources.get(url);
  if (!source) return nextLoad(url, context);
  return { format: "module-typescript", source: source.text, shortCircuit: true };
}
`;

const nativeProgram = `
import { register } from "node:module";
let payload = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) {
  payload += chunk;
  if (payload.length > 2 * 1024 * 1024) {
    throw new Error("Oversized pinned taxonomy source envelope");
  }
}
const { entry, hook, sources, absenceProbes } = JSON.parse(payload);
register("data:text/javascript;base64," + Buffer.from(hook, "utf8").toString("base64"), {
  data: sources,
});
const { createAuthoredCatalog, publishedArtifacts } = await import(entry);
const authored = createAuthoredCatalog();
const canonical = authored.entries.map((row) => {
  const found = authored.lookup(row.slug);
  if (found.status !== "authored" || found.via !== "canonical" ||
      found.record !== row || found.identity !== null) {
    throw new Error("Unexpected canonical authored receipt");
  }
  return row.slug;
});
const notFound = absenceProbes.map((slug) => {
  if (authored.lookup(slug).status !== "not-found") {
    throw new Error("Unexpected authored result for the non-catalog evidence probe");
  }
  return slug;
});
if (!Array.isArray(publishedArtifacts) || publishedArtifacts.length !== 0) {
  throw new Error("Approved manifest inputs require a separately reviewed capability adapter");
}
process.stdout.write(JSON.stringify({
  kind: authored.kind,
  sourceRevision: authored.sourceRevision,
  entries: authored.entries,
  canonical,
  notFound,
  approvedArtifactCount: publishedArtifacts.length,
}));
`;

const absenceProbes = ["Rose", "wfo-0000743296"] as const;

// Reattach each witnessed canonical lookup to its exact transmitted row. This
// replays the native view's observed results only; it is not a new slug,
// alias, or taxon resolver and cannot assert absence for unprobed selectors.
function replayAuthoredReadback(input: unknown): AuthoredCatalogView {
  const proof = record(input, "Pinned taxonomy read-back");
  const { entries, canonical, notFound } = proof;
  if (
    proof.kind !== "authored-catalog" ||
    proof.sourceRevision !== null ||
    proof.approvedArtifactCount !== 0 ||
    !Array.isArray(entries) ||
    !Array.isArray(canonical) ||
    canonical.length !== entries.length ||
    !Array.isArray(notFound) ||
    notFound.length !== absenceProbes.length ||
    !absenceProbes.every((probe, index) => notFound[index] === probe)
  ) {
    throw new Error("Invalid pinned taxonomy read-back");
  }
  const observed = new Map<string, AuthoredLookup>();
  for (const probe of absenceProbes) {
    observed.set(probe, Object.freeze({ status: "not-found" }));
  }
  const rows: AuthoredCatalogView["entries"][number][] = entries.map(
    (value: unknown, index: number) => {
      const row = record(value, "Canonical authored read-back");
      const {
        slug,
        displayName,
        authoredScientificLabel,
        authoredFamilyLabel,
      } = row;
      const locator = record(row.entrypoint, "Authored locator read-back");
      if (
        row.kind !== "authored" ||
        typeof slug !== "string" ||
        canonical[index] !== slug ||
        observed.has(slug) ||
        typeof displayName !== "string" ||
        typeof authoredScientificLabel !== "string" ||
        typeof authoredFamilyLabel !== "string" ||
        locator.kind !== "legacy-v1-module" ||
        typeof locator.path !== "string" ||
        typeof locator.exportName !== "string"
      ) {
        throw new Error("Invalid canonical authored row read-back");
      }
      const literalRow = Object.freeze({
        kind: "authored" as const,
        slug,
        displayName,
        authoredScientificLabel,
        authoredFamilyLabel,
        entrypoint: Object.freeze({
          kind: "legacy-v1-module" as const,
          path: locator.path,
          exportName: locator.exportName,
        }),
      });
      observed.set(
        slug,
        Object.freeze({
          status: "authored",
          via: "canonical",
          record: literalRow,
          identity: null,
        }),
      );
      return literalRow;
    },
  );
  return Object.freeze({
    kind: "authored-catalog",
    sourceRevision: null,
    entries: Object.freeze(rows),
    lookup(slug: string) {
      const found = observed.get(slug);
      if (found === undefined) {
        throw new Error(
          "No actual authored lookup was observed for this selector",
        );
      }
      return found;
    },
  });
}

let authoredReadback: AuthoredCatalogView | undefined;

function runNativeCatalog(
  sources: ReadonlyMap<string, StagedSource>,
): AuthoredCatalogView {
  const decode = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const envelope = {
    hook: nativeHook,
    entry: new URL("catalog-views.ts", sourceRoot).href,
    absenceProbes,
    sources: [...sources].map(([url, source]) => {
      const text = decode.decode(source.bytes);
      // Returning a string avoids transferring a Buffer backing store through
      // the async hook. Require an exact round trip before native parsing.
      if (!Buffer.from(text, "utf8").equals(source.bytes)) {
        throw new Error("Pinned taxonomy source is not lossless UTF-8");
      }
      return [url, { text, imports: [...source.imports] }] as const;
    }),
  };
  const result = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--input-type=module",
      "--eval",
      nativeProgram,
    ],
    {
      env: {
        NODE_ENV: "production",
        ...(process.env.SystemRoot
          ? { SystemRoot: process.env.SystemRoot }
          : {}),
      },
      cwd: fileURLToPath(new URL("../../", import.meta.url)),
      input: JSON.stringify(envelope),
      encoding: "utf8",
      timeout: 8_000,
      maxBuffer: 512 * 1024,
    },
  );
  if (result.error || result.status !== 0) {
    throw new Error(
      "Unable to evaluate the exact pinned taxonomy source with native Node",
    );
  }
  return replayAuthoredReadback(
    json(Buffer.from(result.stdout), "Pinned taxonomy output"),
  );
}

function json(bytes: Uint8Array, label: string): unknown {
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    ) as unknown;
  } catch {
    throw new Error(label + ": invalid UTF-8 JSON");
  }
}

export async function readCheckoutInputs(): Promise<SourceClaimsInputs> {
  const historicalInventoryBytes = readFixedFile(
    historicalInventoryURL,
    "Historical TAX-003 inventory summary",
  );
  const currentInventory = json(
    readFixedFile(currentInventoryURL, "Current V1 inventory summary"),
    "Current V1 inventory summary",
  );
  const receiptBytes = readFixedFile(receiptURL, "TAX-003 evidence receipt");
  const sources = readPinnedTaxonomySources();
  const generated = sources.get(
    new URL("generated/authored-catalog.ts", sourceRoot).href,
  );
  if (!generated)
    throw new Error("The pinned authored module was not supplied");
  authoredReadback ??= runNativeCatalog(sources);
  return {
    historicalInventoryBytes,
    currentInventory,
    receiptBytes,
    authoredModuleBytes: generated.bytes,
    authored: authoredReadback,
    // The native source read-back is admitted only after observing zero here.
    approvedArtifactRecords: Object.freeze([]),
  };
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(label + ": expected a record");
  }
  return value as Record<string, unknown>;
}

function count(value: unknown, label: string, minimum = 1): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > 1_000_000
  ) {
    throw new Error(label + ": expected a bounded count");
  }
  return value;
}

function digest(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/u.test(value)) {
    throw new Error(label + ": expected a lowercase SHA-256 pin");
  }
  return value;
}

function literal(value: unknown, label: string): string {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > 160 ||
    value !== value.trim() ||
    !/^[\p{L}\p{M}\p{N} ×.,'’()-]+$/u.test(value)
  ) {
    throw new Error("Expected a safe literal " + label + " label");
  }
  return value;
}

function targetSummary(
  summary: Record<string, unknown>,
  witness: Record<string, unknown>,
) {
  const origin = record(
    summary.source,
    "Historical WFO inventory summary source",
  );
  const version = origin.version;
  if (
    typeof version !== "string" ||
    !/^\d{4}-(?:0[1-9]|1[0-2])$/u.test(version)
  ) {
    throw new Error("WFO inventory summary has no valid edition");
  }
  const inventoryCount = count(
    summary.inventoryTaxa,
    "WFO inventory summary count",
  );
  const ranks = Object.values(record(summary.ranks, "WFO summary ranks"));
  const rankTotal = ranks.reduce<number>(
    (total, value) => total + count(value, "WFO rank count"),
    0,
  );
  if (!Number.isSafeInteger(rankTotal) || rankTotal !== inventoryCount) {
    throw new Error("WFO rank total does not match the inventory summary");
  }
  const trusted = record(witness.source, "TAX-003 target source");
  if (
    trusted.authority !== "WFO" ||
    trusted.version !== version ||
    witness.inventoryCount !== inventoryCount ||
    digest(summary.archiveSha256, "WFO summary archive") !==
      digest(witness.archiveSha256, "TAX-003 archive") ||
    digest(summary.documentSha256, "WFO summary document") !==
      digest(witness.canonicalMarkdownSha256, "TAX-003 document")
  ) {
    throw new Error("WFO target source does not match the sealed TAX-003 pins");
  }
  return { version, inventoryCount };
}

function studyCounts(summary: Record<string, unknown>, label: string) {
  const studies = count(
    summary.catalogStudies,
    label + " authored study count",
  );
  const matches = count(
    summary.matchedAuthoredStudies,
    label + " exact accepted-name match count",
    0,
  );
  if (matches > studies) {
    throw new Error(
      label +
        ": exact accepted-name match count exceeds the authored study count",
    );
  }
  return { studies, matches };
}

function comma(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function table(
  header: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const columns = header.map((cell, index) =>
    Math.max(3, cell.length, ...rows.map((row) => (row[index] ?? "").length)),
  );
  const format = (row: readonly string[]) =>
    "| " +
    columns
      .map((width, index) => (row[index] ?? "").padEnd(width))
      .join(" | ") +
    " |";
  return [
    format(header),
    format(columns.map((width) => "-".repeat(width))),
    ...rows.map(format),
  ].join("\n");
}

const approvalDefinitions = [
  ["Target", "The taxon is listed, not implemented."],
  ["Draft", "Geometry or materials are incomplete."],
  [
    "Authored",
    "The model is plausible and inferred parameters are documented.",
  ],
  [
    "Anatomically reviewed",
    "Required anatomy was reviewed and limitations were recorded.",
  ],
  [
    "Master validated",
    "The high-quality master passed the declared visual and geometry tests.",
  ],
  [
    "Runtime validated",
    "The published tier passed interaction, deformation, and performance tests.",
  ],
  [
    "Calibrated",
    "Measurements and conditions validate specified traits, not blanket scientific certification.",
  ],
  [
    "Deprecated",
    "An existing asset is retained for reproducibility, with a replacement linked.",
  ],
] as const;

const capabilityEvidence = [
  ["Master", "Not evidenced"],
  ["GLB", "Baseline: not evidenced. Enhanced: not evidenced."],
  ["USD", "Not evidenced"],
  ["React", "Not evidenced"],
  ["Bloom", "Not evidenced"],
  ["Wind", "Not evidenced"],
  ["Contact", "Not evidenced"],
  ["Wilting", "Not evidenced"],
] as const;

export function renderSpecimenMetadata(inputs: SourceClaimsInputs): string {
  if (
    !Array.isArray(inputs.approvedArtifactRecords) ||
    inputs.approvedArtifactRecords.length !== 0
  ) {
    throw new Error(
      "Approved manifest inputs require a separately reviewed capability adapter",
    );
  }
  if (
    inputs.historicalInventoryBytes.length !== 1_386 ||
    sha256(inputs.historicalInventoryBytes) !== historicalInventoryPin
  ) {
    throw new Error(
      "The pinned historical TAX-003 inventory summary bytes do not match",
    );
  }
  if (sha256(inputs.receiptBytes) !== receiptPin) {
    throw new Error("The pinned TAX-003 receipt bytes do not match");
  }
  const evidence = record(
    json(inputs.receiptBytes, "TAX-003 receipt"),
    "TAX-003 receipt",
  );
  if (evidence.schema !== "lc-tax003-catalog-status-matrix/1") {
    throw new Error("The pinned TAX-003 receipt has an unsupported schema");
  }
  const views = record(evidence.views, "TAX-003 views");
  const historicalLabel = "Historical TAX-003 inventory summary";
  const historicalInventory = record(
    json(inputs.historicalInventoryBytes, historicalLabel),
    historicalLabel,
  );
  const { version, inventoryCount } = targetSummary(
    historicalInventory,
    record(views.target, "TAX-003 targets"),
  );
  const historical = studyCounts(historicalInventory, historicalLabel);
  const currentLabel = "Current V1 inventory summary";
  const current = studyCounts(
    record(inputs.currentInventory, currentLabel),
    currentLabel,
  );
  const authoredWitness = record(views.authored, "TAX-003 authored view");
  if (
    authoredWitness.generatedModule !== generatedModulePath ||
    sha256(inputs.authoredModuleBytes) !==
      digest(authoredWitness.generatedModuleSha256, "TAX-003 authored digest")
  ) {
    throw new Error(
      "The authored module digest does not match the TAX-003 receipt",
    );
  }
  const authoredCount = count(
    inputs.authored.entries.length,
    "Historical authored catalog count",
  );
  if (
    inputs.authored.kind !== "authored-catalog" ||
    authoredCount !== authoredWitness.actualV1LocatorCount ||
    authoredCount !== historical.studies
  ) {
    throw new Error(
      "The historical authored count does not match the TAX-003 receipt and inventory summary",
    );
  }
  let reviewedBindings = 0;
  for (const item of inputs.authored.entries) {
    const lookup = inputs.authored.lookup(item.slug);
    if (
      lookup.status !== "authored" ||
      lookup.via !== "canonical" ||
      lookup.record !== item
    ) {
      throw new Error(
        "The authored catalog does not resolve its canonical rows consistently",
      );
    }
    if (lookup.identity !== null) reviewedBindings++;
  }
  if (
    reviewedBindings !== 0 ||
    reviewedBindings !== authoredWitness.actualVerifiedLcIdentityBindingCount ||
    record(views.published, "TAX-003 published view")
      .actualVerifiedPublishedArtifacts !== 0
  ) {
    throw new Error(
      "New reviewed identity or release evidence requires a separately verified projection",
    );
  }
  const sample = inputs.authored.lookup("rose");
  if (
    sample.status !== "authored" ||
    sample.via !== "canonical" ||
    sample.record.slug !== "rose"
  ) {
    throw new Error("The exact authored Rose row was not supplied");
  }
  const rose = {
    name: literal(sample.record.displayName, "authored display"),
    scientific: literal(
      sample.record.authoredScientificLabel,
      "authored scientific",
    ),
    family: literal(sample.record.authoredFamilyLabel, "authored family"),
  };

  return (
    [
      "# Specimen metadata",
      "Generated from tracked LC metadata. This is a source-only checkout view, not a download catalog.",
      "## Separate inventories and evidence",
      `Historical TAX-003 inventory summary (revision \`a342126\`): [\`${historicalInventoryPath}\`](../${historicalInventoryPath}). Current V1 tracking inventory: [\`${currentInventoryPath}\`](../${currentInventoryPath}).`,
      table(
        ["Record class", "Count", "Meaning"],
        [
          [
            "Historical TAX-003 taxonomy targets",
            comma(inventoryCount),
            "World Flora Online edition " +
              version +
              "; targets, not implemented or downloadable specimens.",
          ],
          [
            "Historical TAX-003 authored V1 locators",
            comma(authoredCount),
            "Authoring labels and legacy entrypoints, not reviewed identities or released assets.",
          ],
          [
            "Historical TAX-003 exact accepted-name matches",
            comma(historical.matches),
            "Name matches reported by the archived WFO inventory summary.",
          ],
          [
            "Current V1 authored studies",
            comma(current.studies),
            "Studies recorded in the tracking inventory, not a fresh locator or runtime read-back.",
          ],
          [
            "Current V1 exact accepted-name matches",
            comma(current.matches),
            "Name matches reported by the current tracking inventory.",
          ],
          [
            "Historical TAX-003 reviewed identity bindings",
            comma(reviewedBindings),
            "Not supplied in the historical catalog. This is not a reviewed unresolved or conflicted identity.",
          ],
          [
            "Approved artifact records",
            comma(inputs.approvedArtifactRecords.length),
            "Records supplied to this checkout projection only.",
          ],
        ],
      ),
      "Exact accepted-name matches are not verified specimen identities. They do not establish anatomy, calibration, or release status.",
      "The historical TAX-003 receipt records no verified published artifacts. No approved release manifest was supplied to this checkout view, so download availability, artifact filenames, versions, licenses, and sizes are not verified here.",
      "The registry and release-candidate inventory were not checked. A zero local count does not establish global absence.",
      "## Historical TAX-003 authored example: " + rose.name,
      table(
        ["Field", "Source value"],
        [
          ["Canonical authored slug", "`rose`"],
          ["Authored display name", rose.name],
          ["Authored scientific label", rose.scientific],
          ["Authored family label", rose.family],
          ["Reviewed identity binding", "Not supplied"],
        ],
      ),
      "## Approval legend",
      "These are independent definitions, not badges assigned by this page. Showing an authored row does not award the Authored approval.",
      table(["Label", "Meaning"], approvalDefinitions),
      "## Capability evidence for " + rose.name,
      table(
        ["Capability", "Approved artifact evidence in this checkout"],
        capabilityEvidence,
      ),
      "Not evidenced does not mean unsupported. A static master does not validate lifecycle or physics.",
      "Stills and video are noninteractive reference media. No media, format, importer, or runtime support is verified by this view.",
    ].join("\n\n") + "\n"
  );
}

export function assertCheckedMarkdown(
  current: Uint8Array,
  generated: string,
): void {
  if (!Buffer.from(generated, "utf-8").equals(current)) {
    throw new Error(
      "The checked specimen metadata is stale; regenerate the exact Markdown",
    );
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
    process.stderr.write(
      "Usage: node --experimental-strip-types scripts/docs/specimen-metadata.mts [--check]\n",
    );
    process.exitCode = 2;
  } else {
    try {
      const generated = renderSpecimenMetadata(await readCheckoutInputs());
      if (args[0] === "--check") {
        assertCheckedMarkdown(
          readFixedFile(documentURL, "Checked specimen metadata"),
          generated,
        );
      } else {
        process.stdout.write(generated);
      }
    } catch (error) {
      process.stderr.write(
        (error instanceof Error
          ? error.message
          : "Unable to render specimen metadata") + "\n",
      );
      process.exitCode = 1;
    }
  }
}
