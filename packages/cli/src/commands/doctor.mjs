import { accessSync, constants, statSync } from "node:fs";
import { posix, win32 } from "node:path";

/**
 * Checkout-only CLI-001 R4 discovery. A file reported here has not been
 * executed: its identity, version, and ability to run are unverified.
 */

const TOOLS = /** @type {const} */ ([
  { id: "blender", role: "authoring-candidate" },
  { id: "gltfpack", role: "encoder-candidate" },
  { id: "toktx", role: "encoder-candidate" },
]);

const MAX_PATH_CHARS = 32_768;
const MAX_DIRECTORIES = 64;
const MAX_LOCATION_CHARS = 4_096;

/** @typedef {(typeof TOOLS)[number]["id"]} ToolId */
/** @typedef {Partial<Record<ToolId, string>>} Locations */
/** @typedef {"candidate" | "absent" | "not-executable" | "access-denied" | "inspection-failed"} Observation */
/**
 * @typedef {{
 *   nodeVersion: string,
 *   platform: string,
 *   path: string,
 *   probe: (candidate: string) => Observation,
 * }} Host
 */
/**
 * @typedef {{
 *   statSync: (path: string) => { isFile: () => boolean, mode: number },
 *   accessSync: (path: string, mode: number) => void,
 * }} FileMetadata
 */

/**
 * Use only explicit drive-rooted Windows paths or absolute POSIX paths, not
 * shell expansion, drive-relative paths, UNC/device names, or dot traversal.
 * @param {string} value
 * @param {boolean} windows
 */
function normalizeLocalAbsolute(value, windows) {
  if (value.length > MAX_LOCATION_CHARS) return null;
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 32 || code === 127) return null;
  }
  if (windows) {
    if (!/^[a-z]:[\\/]/i.test(value)) return null;
    const components = value.slice(3).split(/[\\/]+/);
    if (
      components.some(
        (part) =>
          part === "." ||
          part === ".." ||
          /[<>:"|?*]|[. ]$/.test(part) ||
          /^(?:aux|con|nul|prn|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part),
      )
    ) {
      return null;
    }
    const normalized = win32.normalize(value);
    return normalized.length > 3 ? normalized.replace(/\\$/, "") : normalized;
  }

  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.split("/").some((part) => part === "." || part === "..")
  ) {
    return null;
  }
  const normalized = posix.normalize(value);
  return normalized === "/" ? normalized : normalized.replace(/\/$/, "");
}

/**
 * An oversized PATH is clipped only at an entry boundary. Skipped unsafe
 * entries are intentionally outside the scope; hitting a budget makes a
 * negative result inconclusive.
 * @param {string} rawPath
 * @param {boolean} windows
 */
function pathDirectories(rawPath, windows) {
  const separator = windows ? ";" : ":";
  let truncated = rawPath.length > MAX_PATH_CHARS;
  if (truncated) {
    const prefix = rawPath.slice(0, MAX_PATH_CHARS);
    rawPath = prefix.slice(0, Math.max(0, prefix.lastIndexOf(separator)));
  }
  const directories = new Set();
  let skippedEntries = 0;
  for (const entry of rawPath === "" ? [] : rawPath.split(separator)) {
    // Leave space to append the longest fixed command name and a separator.
    if (entry.length > MAX_LOCATION_CHARS - 16) {
      truncated = true;
      continue;
    }
    const directory = normalizeLocalAbsolute(entry, windows);
    if (!directory) {
      skippedEntries++;
    } else if (!directories.has(directory)) {
      if (directories.size === MAX_DIRECTORIES) {
        truncated = true;
        break;
      }
      directories.add(directory);
    }
  }
  return { directories: [...directories], skippedEntries, truncated };
}

/**
 * @param {string} value
 * @param {boolean} windows
 * @param {ToolId} id
 */
function explicitPath(value, windows, id) {
  const location = normalizeLocalAbsolute(value, windows);
  if (
    !location ||
    value.endsWith("/") ||
    (windows && value.endsWith("\\")) ||
    (windows && !/\.exe$/i.test(location))
  ) {
    throw new Error(
      "Use an absolute file path for --" +
        id +
        (windows ? " ending in .exe." : "."),
    );
  }
  return location;
}

/**
 * Accept only the checkout tool's fixed flags and do not echo arguments.
 * @param {string[]} args
 * @param {string} platform
 * @returns {{ help: boolean, locations: Locations }}
 */
export function parseDoctorArgs(args, platform) {
  /** @type {Locations} */
  const locations = {};
  if (args.length === 1 && args[0] === "--help")
    return { help: true, locations };
  let json = false;
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === "--json") {
      if (json) throw new Error("Do not repeat --json.");
      json = true;
      continue;
    }
    const tool = TOOLS.find(({ id }) => argument === "--" + id);
    if (!tool) throw new Error("Unknown argument. See --help.");
    if (locations[tool.id]) throw new Error("Do not repeat --" + tool.id + ".");
    locations[tool.id] = explicitPath(
      args[++index] ?? "",
      platform === "win32",
      tool.id,
    );
  }
  return { help: false, locations };
}

/**
 * @param {unknown} error
 * @param {boolean} executableCheck
 * @returns {Observation}
 */
function fsFailure(error, executableCheck) {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : undefined;
  if (code === "ENOENT" || code === "ENOTDIR") return "absent";
  if (code === "EACCES" || code === "EPERM") {
    return executableCheck ? "not-executable" : "access-denied";
  }
  return "inspection-failed";
}

/**
 * Inspect file metadata and Unix access only. Do not read file contents,
 * import the file, execute it, or query its version.
 * @param {string} candidate
 * @param {string} platform
 * @param {FileMetadata} [fs]
 * @returns {Observation}
 */
export function inspectCandidate(
  candidate,
  platform,
  fs = { statSync, accessSync },
) {
  const windows = platform === "win32";
  if (
    !normalizeLocalAbsolute(candidate, windows) ||
    (windows && !/\.exe$/i.test(candidate))
  ) {
    return "inspection-failed";
  }
  try {
    const stats = fs.statSync(candidate);
    if (!stats.isFile() || (!windows && !(stats.mode & 0o111))) {
      return "not-executable";
    }
  } catch (error) {
    return fsFailure(error, false);
  }
  if (!windows) {
    try {
      fs.accessSync(candidate, constants.X_OK);
    } catch (error) {
      return fsFailure(error, true);
    }
  }
  return "candidate";
}

/**
 * Emit only stable public diagnostics; no private search paths or OS error
 * messages. An unprobed optional tool must never be treated as passing.
 * @param {Host} host
 * @param {Locations} [locations]
 */
export function buildDoctorReport(host, locations = {}) {
  const windows = host.platform === "win32";
  const path = windows ? win32 : posix;
  const search = pathDirectories(host.path, windows);
  const tools = TOOLS.map(({ id, role }) => {
    const command = windows ? id + ".exe" : id;
    const candidates = search.directories.map((directory) => ({
      location: path.join(directory, command),
      source: "path",
    }));
    const explicit = locations[id];
    if (explicit !== undefined) {
      candidates.unshift({
        location: explicitPath(explicit, windows, id),
        source: "explicit",
      });
    }

    const observations = new Set();
    const seen = new Set();
    for (const { location, source } of candidates) {
      if (seen.has(location)) continue;
      seen.add(location);
      const finding = host.probe(location);
      if (finding === "candidate") {
        return {
          id,
          role,
          command,
          state: "detected-unverified",
          version: null,
          source,
          reason: "candidate-not-run",
          detail:
            "File candidate found; identity and version were not checked.",
        };
      }
      observations.add(finding);
    }
    let reason = "no-candidate-in-search";
    if (observations.has("access-denied")) reason = "candidate-access-denied";
    else if (observations.has("inspection-failed")) {
      reason = "candidate-inspection-failed";
    } else if (search.truncated) reason = "search-truncated";
    else if (observations.has("not-executable")) {
      reason = "not-executable-in-search";
    }
    const missing =
      reason === "no-candidate-in-search" ||
      reason === "not-executable-in-search";
    return {
      id,
      role,
      command,
      state: missing ? "missing" : "inconclusive",
      version: null,
      source: null,
      reason,
      detail:
        (missing
          ? "No executable candidate found in the searched locations. "
          : "Search was incomplete. ") +
        "Check PATH or give an accessible full file path with --" +
        id +
        ".",
    };
  });
  return {
    node: { state: "observed", version: host.nodeVersion },
    tools,
    backend: {
      state: "not-probed",
      detail: "No rendering backend was started or checked.",
    },
    gpu: {
      state: "not-probed",
      detail: "No GPU or driver probe was run.",
    },
    search: {
      pathDirectories: search.directories.length,
      skippedEntries: search.skippedEntries,
      truncated: search.truncated,
    },
  };
}
