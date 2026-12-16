import {
  CatalogError,
  isCatalogPin,
  isLocalMetadataPath,
  MAX_ROWS,
} from "../catalog/local-metadata.mjs";

/** @typedef {{metadata: string, sha256: string}} CatalogInput */
/** @typedef {CatalogInput & {command: "search" | "list", query?: string, family?: string, limit: number, offset: number}} PagedCatalogOptions */
/** @typedef {CatalogInput & {command: "info", selector: {kind: "exact" | "slug", value: string}}} InfoCatalogOptions */
/** @typedef {PagedCatalogOptions | InfoCatalogOptions} CatalogOptions */
/** @typedef {import("../catalog/local-metadata.mjs").CatalogRow} CatalogRow */

const candidateLimit = 8;

export class SpecimenSelectionError extends Error {
  /** @param {CatalogRow[]} candidates */
  constructor(candidates) {
    const totalCandidates = candidates.length;
    const ambiguous = totalCandidates > 1;
    super(
      ambiguous
        ? "More than one authored row matches. Use --slug to choose an exact row."
        : "No authored row matches. Use search to find a record or check the exact slug.",
    );
    this.code = ambiguous ? "SPECIMEN_AMBIGUOUS" : "SPECIMEN_NOT_FOUND";
    this.details = ambiguous
      ? {
          candidateSlugs: candidates
            .slice(0, candidateLimit)
            .map(({ slug }) => slug),
          totalCandidates,
          truncated: totalCandidates > candidateLimit,
        }
      : undefined;
  }
}

/** @param {string} value @param {number} minimum @param {number} maximum */
function decimal(value, minimum, maximum) {
  if (!/^(?:0|[1-9][0-9]*)$/u.test(value)) throw new CatalogError("USAGE");
  const number = Number(value);
  if (number < minimum || number > maximum) throw new CatalogError("USAGE");
  return number;
}

/** @param {string} value */
function queryText(value) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 256 || /[\p{Cc}\p{Cs}]/u.test(value))
    throw new CatalogError("USAGE");
  return trimmed;
}

/** @param {string[]} args @returns {{help:true} | ({help:false} & CatalogOptions)} */
export function parseCatalogArgs(args) {
  const helpCount = args.filter((arg) => arg === "--help").length;
  if (helpCount === 1) return { help: true };
  if (helpCount > 1) throw new CatalogError("USAGE");

  const [command, ...rest] = args;
  if (command !== "search" && command !== "list" && command !== "info")
    throw new CatalogError("USAGE");

  let metadata;
  let sha256;
  let query;
  let exactSlug;
  let family;
  let limit = 25;
  let offset = 0;
  const seen = new Set();
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index];
    if (arg === undefined) throw new CatalogError("USAGE");
    if (!arg.startsWith("-")) {
      if (command === "list" || query !== undefined || exactSlug !== undefined)
        throw new CatalogError("USAGE");
      query = queryText(arg);
      continue;
    }
    if (seen.has(arg)) throw new CatalogError("USAGE");
    seen.add(arg);
    if (
      arg === "--offline" ||
      arg === "--json" ||
      (command === "list" && arg === "--catalog")
    )
      continue;

    const value = rest[++index];
    if (value === undefined || value.startsWith("-"))
      throw new CatalogError("USAGE");
    switch (arg) {
      case "--metadata":
        metadata = value;
        break;
      case "--sha256":
        sha256 = value;
        break;
      case "--limit":
        if (command === "info") throw new CatalogError("USAGE");
        limit = decimal(value, 1, 100);
        break;
      case "--offset":
        if (command === "info") throw new CatalogError("USAGE");
        offset = decimal(value, 0, MAX_ROWS);
        break;
      case "--slug":
        if (
          command !== "info" ||
          query !== undefined ||
          value.length > 128 ||
          !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value)
        )
          throw new CatalogError("USAGE");
        exactSlug = value;
        break;
      case "--family":
        if (command !== "list" || queryText(value) !== value)
          throw new CatalogError("USAGE");
        family = value;
        break;
      default:
        throw new CatalogError("USAGE");
    }
  }
  if (
    metadata === undefined ||
    !isLocalMetadataPath(metadata) ||
    sha256 === undefined ||
    !isCatalogPin(sha256) ||
    (command === "search" && query === undefined) ||
    (command === "list" && !seen.has("--catalog"))
  )
    throw new CatalogError("USAGE");

  if (command === "info") {
    const value = exactSlug ?? query;
    if (value === undefined) throw new CatalogError("USAGE");
    return {
      help: false,
      command,
      metadata,
      sha256,
      selector: { kind: exactSlug === undefined ? "exact" : "slug", value },
    };
  }

  return {
    help: false,
    command,
    metadata,
    sha256,
    ...(query !== undefined ? { query } : {}),
    ...(family !== undefined ? { family } : {}),
    limit,
    offset,
  };
}

/** @param {InfoCatalogOptions} options @param {import("../catalog/local-metadata.mjs").VerifiedCatalog} catalog */
function infoReport(options, catalog) {
  const { kind, value } = options.selector;
  const displayLabel = kind === "exact" ? value.toLowerCase() : undefined;
  // Count matching rows, not matching fields. A name on a different
  // row must not be overridden by an otherwise exact slug.
  const candidates = catalog.entries.filter(
    ({ slug, name }) =>
      slug === value ||
      (displayLabel !== undefined && name.toLowerCase() === displayLabel),
  );
  const [entry] = candidates;
  if (entry === undefined || candidates.length !== 1) {
    throw new SpecimenSelectionError(candidates);
  }
  const unavailable = "not-present-in-authored-metadata";

  return {
    schemaVersion: 1,
    command: "info",
    mode: "catalog",
    source: {
      kind: "caller-pinned-local-authored-metadata",
      sha256: catalog.sha256,
    },
    entry: {
      kind: "authored",
      slug: entry.slug,
      name: entry.name,
      authoredScientificLabel: entry.scientificName,
      authoredFamilyLabel: entry.family,
    },
    unresolved: {
      acceptedTaxon: unavailable,
      identityCertainty: unavailable,
      references: unavailable,
      license: unavailable,
      formats: unavailable,
      profiles: unavailable,
      qualityCapabilities: unavailable,
      artifactVersion: unavailable,
      artifactHashes: unavailable,
    },
  };
}

/** @param {CatalogOptions} options @param {import("../catalog/local-metadata.mjs").VerifiedCatalog} catalog */
export function catalogReport(options, catalog) {
  if (options.command === "info") return infoReport(options, catalog);

  const { command, offset, limit } = options;
  const query = options.query?.toLowerCase();
  const family = options.family?.toLowerCase();
  const matching = catalog.entries.filter((entry) => {
    if (command === "search") {
      return (
        query !== undefined &&
        [entry.slug, entry.name, entry.scientificName, entry.family].some(
          (label) => label.toLowerCase().includes(query),
        )
      );
    }
    return family === undefined || entry.family.toLowerCase() === family;
  });

  return {
    schemaVersion: 1,
    command,
    mode: "catalog",
    source: {
      kind: "caller-pinned-local-authored-metadata",
      sha256: catalog.sha256,
    },
    total: matching.length,
    offset,
    limit,
    entries: matching
      .slice(offset, offset + limit)
      .map(({ slug, name, scientificName, family }) => ({
        kind: "authored",
        slug,
        name,
        authoredScientificLabel: scientificName,
        authoredFamilyLabel: family,
      })),
  };
}
