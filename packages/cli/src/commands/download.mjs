import { isAbsolute } from "node:path";
import {
  DownloadOutputError,
  publishOfflineDownload,
} from "./download-output.mjs";

const MAX_OBJECT_BYTES = 128 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 16 * 1024 * 1024;

const usage =
  "Usage: lc download <specimenId> --offline --format <glb|usd>\n" +
  "  --quality <profile> --profile-revision <revision> --version <version> --variant <variant>\n" +
  "  --pointer-root <absolute-dir> --objects-root <absolute-dir> --manifests-root <absolute-dir>\n" +
  "  --out <absolute-new-file>\n\n" +
  "Copy the verified bytes of one exact artifact from the selected local release.\n" +
  "Use existing local roots and a new output file in an existing local directory.\n" +
  "No network, fallback, extraction, or overwriting. Use --help or -h alone.\n";

const valueFlags = [
  "--format",
  "--quality",
  "--profile-revision",
  "--version",
  "--variant",
  "--pointer-root",
  "--objects-root",
  "--manifests-root",
  "--out",
];

const messages = {
  USAGE: "Invalid download arguments. See lc download --help.",
  OFFLINE_MISS: "No local release is selected.",
  UNAVAILABLE:
    "The selected local release does not include the exact artifact.",
  OFFLINE_READ: "Could not read or verify the selected local release artifact.",
  UNSAFE_OUTPUT: "The output path is not safe for download.",
  OUTPUT_EXISTS: "The output path already exists.",
  ABORTED: "Download interrupted.",
  OUTPUT_IO: "Could not write the download output.",
};

/** @param {string | undefined} value @returns {value is string} */
function isExactValue(value) {
  return (
    value !== undefined &&
    value.length > 0 &&
    value === value.trim() &&
    !value.startsWith("-") &&
    !/\p{Cc}/u.test(value)
  );
}

/** @param {string} path */
function isAbsoluteLocalRoot(path) {
  return (
    isAbsolute(path) &&
    (process.platform !== "win32" || /^[a-z]:[\\/]/i.test(path))
  );
}

/** @param {string[]} args */
function parseDownloadArgs(args) {
  const specimenId = args[0];
  if (!isExactValue(specimenId)) return null;

  const values = new Map();
  let offline = false;
  for (let index = 1; index < args.length; index++) {
    const flag = args[index];
    if (flag === "--offline" && !offline) {
      offline = true;
      continue;
    }
    if (!valueFlags.includes(flag) || values.has(flag)) return null;
    const value = args[++index];
    if (!isExactValue(value)) return null;
    values.set(flag, value);
  }
  if (!offline || values.size !== valueFlags.length) return null;

  const format = values.get("--format");
  const pointerRoot = values.get("--pointer-root");
  const objectsRoot = values.get("--objects-root");
  const manifestsRoot = values.get("--manifests-root");
  const output = values.get("--out");
  if (
    (format !== "glb" && format !== "usd") ||
    !isAbsoluteLocalRoot(pointerRoot) ||
    !isAbsoluteLocalRoot(objectsRoot) ||
    !isAbsoluteLocalRoot(manifestsRoot) ||
    !isAbsolute(output)
  ) {
    return null;
  }

  return {
    request: {
      specimenId,
      version: values.get("--version"),
      profile: values.get("--quality"),
      profileRevision: values.get("--profile-revision"),
      format,
      variant: values.get("--variant"),
    },
    pointerRoot,
    objectsRoot,
    manifestsRoot,
    output,
  };
}

/**
 * @param {NonNullable<ReturnType<typeof parseDownloadArgs>>} options
 * @param {AbortSignal} signal
 */
async function readOfflineArtifact(
  { request, pointerRoot, objectsRoot, manifestsRoot },
  signal,
) {
  const { openReadOnlyLocalRelease } =
    await import("@lc/registry/preview/local-releases");
  signal.throwIfAborted();
  const release = await openReadOnlyLocalRelease({
    pointerRoot,
    objectsRoot,
    manifestsRoot,
    maxObjectBytes: MAX_OBJECT_BYTES,
    maxManifestBytes: MAX_MANIFEST_BYTES,
  });
  try {
    // Omit compatibility options so the Registry cannot select another slot.
    return await release.read(request, { signal });
  } finally {
    release.close();
  }
}

/** @param {keyof typeof messages} code @param {object} [details] */
function reportError(code, details) {
  process.stderr.write(
    JSON.stringify({
      schemaVersion: 1,
      error: {
        code,
        message: messages[code],
        ...(details === undefined ? {} : { details }),
      },
    }) + "\n",
  );
  process.exitCode = code === "USAGE" ? 2 : 1;
}

/** @param {string[]} args */
export async function runDownload(args) {
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    process.stdout.write(usage);
    return;
  }
  const options = parseDownloadArgs(args);
  if (options === null) {
    reportError("USAGE");
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  const interrupt = () => controller.abort();
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    let result;
    try {
      result = await readOfflineArtifact(options, signal);
      signal.throwIfAborted();
    } catch {
      // The Registry does not expose a stable distinction for integrity errors.
      reportError(signal.aborted ? "ABORTED" : "OFFLINE_READ");
      return;
    }

    if (result.status === "no-selected-release") {
      reportError("OFFLINE_MISS");
      return;
    }
    if (result.status === "unavailable") {
      reportError("UNAVAILABLE", { alternatives: result.alternatives });
      return;
    }

    const { pointerRoot, objectsRoot, manifestsRoot } = options;
    let output;
    try {
      output = await publishOfflineDownload({
        output: options.output,
        protectedRoots: [pointerRoot, objectsRoot, manifestsRoot],
        bytes: result.bytes,
        signal,
      });
    } catch (error) {
      reportError(
        error instanceof DownloadOutputError ? error.code : "OUTPUT_IO",
      );
      return;
    }

    // Publication is already committed. A late interrupt cannot undo it.
    const { selected, artifact } = result;
    const { sha256, byteLength } = artifact.artifact;
    process.stdout.write(
      JSON.stringify({
        schemaVersion: 1,
        status: "resolved",
        mode: "offline",
        artifact: { ...selected, sha256, byteLength },
        output,
      }) + "\n",
    );
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}
