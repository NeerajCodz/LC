import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
} from "node:fs";

const MAX_BYTES = 1024 * 1024;
export const MAX_ROWS = 4096;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const fields = ["slug", "name", "scientificName", "family"];
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

const messages = {
  USAGE:
    "Use an explicit local metadata file and its independently known lowercase SHA-256. See --help.",
  METADATA_CACHE_MISS:
    "The selected metadata file is missing. Provide the intended local snapshot.",
  METADATA_INTEGRITY_MISMATCH:
    "The selected bytes do not match the expected SHA-256.",
  METADATA_UNAVAILABLE:
    "The selected metadata could not be read as a local regular file.",
  METADATA_INVALID:
    "Expected a bounded UTF-8 catalog in the exact authored exporter format.",
};

/** @typedef {keyof typeof messages} CatalogErrorCode */
/** @typedef {{slug: string, name: string, scientificName: string, family: string}} CatalogRow */
/** @typedef {{sha256: string, entries: CatalogRow[]}} VerifiedCatalog */

export class CatalogError extends Error {
  /** @param {CatalogErrorCode} code */
  constructor(code) {
    super(messages[code]);
    this.code = code;
  }
}

/** @param {string} value */
export function isCatalogPin(value) {
  return value.length === 64 && /^[0-9a-f]+$/u.test(value);
}

/** @param {string} value */
export function isLocalMetadataPath(value) {
  if (
    !value ||
    value === "-" ||
    value.trim() !== value ||
    /[\p{Cc}\p{Cs}]/u.test(value) ||
    /^[\\/]{2}/u.test(value)
  )
    return false;
  if (process.platform !== "win32") return !/^[a-z][a-z0-9+.-]*:/iu.test(value);

  // A drive prefix must be rooted. Other namespaces, DOS devices, and
  // alternate streams are not a regular checkout metadata location.
  const rootedDrive = /^[a-z]:[\\/]/iu.test(value);
  const local = rootedDrive ? value.slice(3) : value;
  return (
    !/^[\\/]/u.test(local) &&
    !/[:?*<>|"]/u.test(local) &&
    !local
      .split(/[\\/]/u)
      .some((part) =>
        /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(?:[ .]|$)/iu.test(
          part,
        ),
      )
  );
}

/** @param {unknown} value @param {number} limit @returns {value is string} */
function unpadded(value, limit) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= limit &&
    value.trim() === value &&
    !/[\p{Cc}\p{Cs}]/u.test(value)
  );
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {Uint8Array} bytes @param {string} expectedSha256 @returns {VerifiedCatalog} */
export function verifyCatalogBytes(bytes, expectedSha256) {
  if (!isCatalogPin(expectedSha256)) throw new CatalogError("USAGE");
  if (bytes.length > MAX_BYTES) throw new CatalogError("METADATA_INVALID");

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== expectedSha256)
    throw new CatalogError("METADATA_INTEGRITY_MISMATCH");

  /** @type {unknown} */
  let parsed;
  let text;
  try {
    text = decoder.decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    throw new CatalogError("METADATA_INVALID");
  }
  if (
    !Buffer.from(text, "utf8").equals(bytes) ||
    !Array.isArray(parsed) ||
    parsed.length > MAX_ROWS
  ) {
    throw new CatalogError("METADATA_INVALID");
  }

  /** @type {CatalogRow[]} */
  const entries = [];
  const slugs = new Set();
  for (/** @type {unknown} */ const row of parsed) {
    if (
      !isRecord(row) ||
      Object.keys(row).length !== fields.length ||
      !fields.every((key) => Object.hasOwn(row, key))
    ) {
      throw new CatalogError("METADATA_INVALID");
    }
    const { slug, name, scientificName, family } = row;
    if (
      !unpadded(slug, 128) ||
      !slugPattern.test(slug) ||
      slugs.has(slug) ||
      !unpadded(name, 256) ||
      !unpadded(scientificName, 256) ||
      !unpadded(family, 256)
    )
      throw new CatalogError("METADATA_INVALID");

    slugs.add(slug);
    entries.push({ slug, name, scientificName, family });
  }
  // Canonical writer round-trip also rejects duplicate keys that JSON.parse
  // would otherwise accept, and ensures the pin describes the exporter bytes.
  if (text !== JSON.stringify(entries, null, 2) + "\n")
    throw new CatalogError("METADATA_INVALID");
  return { sha256, entries };
}

/** @param {import("node:fs").BigIntStats} stats */
function checkRegularFile(stats) {
  if (!stats.isFile()) throw new CatalogError("METADATA_UNAVAILABLE");
  if (stats.size > BigInt(MAX_BYTES))
    throw new CatalogError("METADATA_INVALID");
}

/** @param {import("node:fs").BigIntStats} left @param {import("node:fs").BigIntStats} right */
function sameFile(left, right) {
  return left.dev === right.dev && left.ino === right.ino;
}

/** @param {string} path */
function readCatalogBytes(path) {
  try {
    const before = lstatSync(path, { bigint: true });
    checkRegularFile(before);
    const fd = openSync(
      path,
      constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0),
    );
    try {
      const opened = fstatSync(fd, { bigint: true });
      checkRegularFile(opened);
      const leaf = lstatSync(path, { bigint: true });
      checkRegularFile(leaf);
      if (!sameFile(before, opened) || !sameFile(leaf, opened)) {
        throw new CatalogError("METADATA_UNAVAILABLE");
      }

      const buffer = Buffer.allocUnsafe(MAX_BYTES + 1);
      let used = 0;
      while (used < buffer.length) {
        const length = readSync(fd, buffer, used, buffer.length - used, used);
        if (length === 0) return buffer.subarray(0, used);
        used += length;
      }
      throw new CatalogError("METADATA_INVALID");
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    if (isRecord(error) && error.code === "ENOENT")
      throw new CatalogError("METADATA_CACHE_MISS");
    throw new CatalogError("METADATA_UNAVAILABLE");
  }
}

/** @param {string} path @param {string} expectedSha256 */
export function readPinnedCatalog(path, expectedSha256) {
  if (!isLocalMetadataPath(path) || !isCatalogPin(expectedSha256))
    throw new CatalogError("USAGE");
  return verifyCatalogBytes(readCatalogBytes(path), expectedSha256);
}
