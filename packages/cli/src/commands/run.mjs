import { CatalogError, readPinnedCatalog } from "../catalog/local-metadata.mjs";
import {
  catalogReport,
  parseCatalogArgs,
  SpecimenSelectionError,
} from "./catalog.mjs";
import {
  buildDoctorReport,
  inspectCandidate,
  parseDoctorArgs,
} from "./doctor.mjs";

/** @typedef {"lc" | "script"} UsageStyle */

/** @param {string[]} args @param {UsageStyle} usageStyle */
export function runCatalog(args, usageStyle) {
  try {
    const options = parseCatalogArgs(args);
    if (options.help) {
      const command =
        usageStyle === "script" ? "node scripts/v2-catalog.mjs" : "lc catalog";
      process.stdout.write(
        `Usage: ${command} search <query> | list --catalog [--family <label>] | info <selector>\n` +
          "  info may instead use --slug <canonical-slug>; exact authored rows only, not a registry lookup.\n" +
          "  --metadata <local-file> --sha256 <expected-raw-sha256>\n" +
          "  For search or list only: [--limit <1..100>] [--offset <0..4096>]\n" +
          "  [--offline] [--json] [--help]\n" +
          "Always offline JSON over only the selected authored metadata. Use an independently known hash.\n" +
          "Does not load installed/cached artifacts or perform registry lookups.\n",
      );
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
}

/** @param {string[]} args @param {UsageStyle} usageStyle */
export function runDoctor(args, usageStyle) {
  try {
    let options;
    try {
      options = parseDoctorArgs(args, process.platform);
    } catch (error) {
      process.stderr.write(
        (error instanceof Error
          ? error.message
          : "Invalid arguments. See --help.") + "\n",
      );
      process.exitCode = 2;
      return;
    }
    const { help, locations } = options;
    if (help) {
      const command =
        usageStyle === "script" ? "node scripts/v2-doctor.mjs" : "lc doctor";
      const scope = usageStyle === "script" ? "checkout" : "host";
      process.stdout.write(
        `Usage: ${command} [--json] ` +
          "[--blender <path>] [--gltfpack <path>] [--toktx <path>]\n" +
          `Outputs JSON with read-only ${scope} observations. Optional paths ` +
          "must be absolute files (.exe on Windows). Encoders are candidates, " +
          "not supported toolchain selections. No tools are executed.\n",
      );
    } else {
      const report = buildDoctorReport(
        {
          nodeVersion: process.versions.node,
          platform: process.platform,
          path: process.env.PATH ?? "",
          probe: (candidate) => inspectCandidate(candidate, process.platform),
        },
        locations,
      );
      process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    }
  } catch {
    process.stderr.write(
      usageStyle === "script"
        ? "Unable to run checkout doctor.\n"
        : "Unable to run doctor.\n",
    );
    process.exitCode = 1;
  }
}
