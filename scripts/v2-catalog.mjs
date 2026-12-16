import {
  CatalogError,
  readPinnedCatalog,
} from "../packages/cli/src/catalog/local-metadata.mjs";
import {
  catalogReport,
  parseCatalogArgs,
  SpecimenSelectionError,
} from "../packages/cli/src/commands/catalog.mjs";

const usage =
  "Usage: node scripts/v2-catalog.mjs search <query> | list --catalog [--family <label>] | info <selector>\n" +
  "  info may instead use --slug <canonical-slug>; exact authored rows only, not a registry lookup.\n" +
  "  --metadata <local-file> --sha256 <expected-raw-sha256>\n" +
  "  For search or list only: [--limit <1..100>] [--offset <0..4096>]\n" +
  "  [--offline] [--json] [--help]\n" +
  "Always offline JSON over only the selected authored metadata. Use an independently known hash.\n" +
  "Does not load installed/cached artifacts or perform registry lookups.\n";

try {
  const options = parseCatalogArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(usage);
  } else {
    const catalog = readPinnedCatalog(options.metadata, options.sha256);
    process.stdout.write(
      JSON.stringify(catalogReport(options, catalog), null, 2) + "\n",
    );
  }
} catch (error) {
  const safe =
    error instanceof CatalogError || error instanceof SpecimenSelectionError
      ? error
      : new CatalogError("METADATA_UNAVAILABLE");
  const details =
    safe instanceof SpecimenSelectionError ? safe.details : undefined;
  process.stderr.write(
    JSON.stringify({
      schemaVersion: 1,
      error: {
        code: safe.code,
        message: safe.message,
        ...(details === undefined ? {} : { details }),
      },
    }) + "\n",
  );
  process.exitCode = safe.code === "USAGE" ? 2 : 1;
}
