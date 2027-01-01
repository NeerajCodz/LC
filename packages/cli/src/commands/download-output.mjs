import {
  linkSync,
  lstatSync,
  mkdtempSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
} from "node:fs";
import { open, writeFile } from "node:fs/promises";
import {
  dirname,
  isAbsolute,
  join,
  normalize,
  parse,
  relative,
  sep,
} from "node:path";

/** @typedef {"UNSAFE_OUTPUT" | "OUTPUT_EXISTS" | "OUTPUT_IO" | "ABORTED"} OutputCode */

export class OutputError extends Error {
  /** @param {OutputCode} code @param {ErrorOptions} [options] */
  constructor(code, options) {
    super(code, options);
    this.name = "OutputError";
    this.code = code;
  }
}

const windows = process.platform === "win32";
const separators = windows ? /[\\/]/u : "/";
const device =
  /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/iu;

function localPath(value) {
  if (
    typeof value !== "string" ||
    !isAbsolute(value) ||
    /[\p{Cc}\p{Cs}]/u.test(value)
  ) {
    throw new OutputError("UNSAFE_OUTPUT");
  }
  const { root } = parse(value);
  if (windows && !/^[a-z]:[\\/]$/iu.test(root)) {
    throw new OutputError("UNSAFE_OUTPUT");
  }
  // Check the raw components before normalizing can erase aliases.
  const tail = value.slice(root.length);
  if (
    tail &&
    tail
      .split(separators)
      .some(
        (part) =>
          part === "" ||
          part === "." ||
          part === ".." ||
          (windows &&
            (/[:<>"|?*]/u.test(part) ||
              /[. ]$/u.test(part) ||
              device.test(part))),
      )
  ) {
    throw new OutputError("UNSAFE_OUTPUT");
  }
  return normalize(value);
}

function samePath(first, second) {
  // The drive letter's spelling is not returned consistently by Windows APIs.
  return windows
    ? first.slice(0, 2).toUpperCase() === second.slice(0, 2).toUpperCase() &&
        first.slice(2) === second.slice(2)
    : first === second;
}

function inspect(path) {
  return lstatSync(path, { bigint: true, throwIfNoEntry: false });
}

function directory(path) {
  const entry = inspect(path);
  if (!entry?.isDirectory()) throw new OutputError("UNSAFE_OUTPUT");
  return entry;
}

function requireCanonical(path) {
  if (!samePath(realpathSync.native(path), path)) {
    throw new OutputError("UNSAFE_OUTPUT");
  }
}

function parentEntries(parent) {
  const paths = [parent];
  for (let path = parent; path !== dirname(path);) {
    path = dirname(path);
    paths.push(path);
  }
  return paths.reverse().map((path) => ({ path, entry: directory(path) }));
}

function sameEntry(first, second) {
  return first.dev === second.dev && first.ino === second.ino;
}

function unchangedParents(parents) {
  return parents.every(({ path, entry }) => {
    const current = inspect(path);
    return current?.isDirectory() && sameEntry(current, entry);
  });
}

function inside(root, output) {
  const child = relative(root, output);
  return child !== ".." && !child.startsWith(`..${sep}`) && !isAbsolute(child);
}

function checkAbort(signal) {
  if (signal?.aborted) {
    throw new OutputError("ABORTED", { cause: signal.reason });
  }
}

function ensureAbsent(output) {
  // lstat counts even a dangling symlink as an occupied name, without following it.
  if (inspect(output)) throw new OutputError("OUTPUT_EXISTS");
}

/** @param {string} output @param {readonly string[]} protectedRoots @param {AbortSignal} [signal] */
function inspectOutput(output, protectedRoots, signal) {
  checkAbort(signal);
  const destination = localPath(output);
  const parent = dirname(destination);
  if (parent === destination) throw new OutputError("UNSAFE_OUTPUT");

  const parents = parentEntries(parent);
  requireCanonical(parent);
  for (const input of protectedRoots) {
    const root = localPath(input);
    if (inside(root, destination)) throw new OutputError("UNSAFE_OUTPUT");
    const entry = directory(root);
    requireCanonical(root);
    if (parents.some((candidate) => sameEntry(candidate.entry, entry))) {
      throw new OutputError("UNSAFE_OUTPUT");
    }
  }
  ensureAbsent(destination);
  return { destination, parent, parents };
}

function asOutputError(error, signal) {
  if (error instanceof OutputError) return error;
  if (signal?.aborted) {
    return new OutputError("ABORTED", { cause: signal.reason });
  }
  if (["ENOENT", "ENOTDIR", "ELOOP"].includes(error.code)) {
    return new OutputError("UNSAFE_OUTPUT", { cause: error });
  }
  return new OutputError("OUTPUT_IO", { cause: error });
}

/**
 * Refuse an invalid destination before producing bytes. Publication repeats
 * admission; this read-only check does not reserve the destination.
 * @param {{output: string, protectedRoots: readonly string[], signal?: AbortSignal}} options
 */
export function preflightLocalOutput({ output, protectedRoots, signal }) {
  try {
    inspectOutput(output, protectedRoots, signal);
  } catch (error) {
    throw asOutputError(error, signal);
  }
}

function removeStage(parents, stage, stageEntry, staged, stagedEntry) {
  if (!unchangedParents(parents)) return;
  const currentStage = inspect(stage);
  if (!currentStage?.isDirectory() || !sameEntry(currentStage, stageEntry))
    return;
  const currentFile = inspect(staged);
  if (currentFile) {
    if (!stagedEntry || !sameEntry(currentFile, stagedEntry)) return;
    unlinkSync(staged);
  }
  rmdirSync(stage);
}

/**
 * Publish into an existing destination directory controlled by the caller, who
 * must also control its ancestors for the duration of the call. Node's
 * path-based APIs cannot isolate these operations from hostile directory swaps.
 *
 * @param {{output: string, protectedRoots: readonly string[], bytes: Uint8Array, signal?: AbortSignal}} options
 * @returns {Promise<string>}
 */
export async function publishLocalOutput({
  output,
  protectedRoots,
  bytes,
  signal,
}) {
  try {
    const { destination, parent, parents } = inspectOutput(
      output,
      protectedRoots,
      signal,
    );

    // Stage on the destination filesystem; Windows inherits the caller's ACL.
    const stage = mkdtempSync(join(parent, ".lc-output-"));
    const stageEntry = directory(stage);
    const staged = join(stage, "payload");
    let stagedEntry;
    try {
      const file = await open(staged, "wx", 0o600);
      try {
        stagedEntry = await file.stat({ bigint: true });
        await writeFile(file, bytes, { signal });
        await file.sync();
      } finally {
        await file.close();
      }

      if (!unchangedParents(parents))
        throw new OutputError("UNSAFE_OUTPUT");
      requireCanonical(parent);
      const currentStage = inspect(stage);
      const currentFile =
        currentStage?.isDirectory() && sameEntry(currentStage, stageEntry)
          ? inspect(staged)
          : undefined;
      if (!currentFile?.isFile() || !sameEntry(currentFile, stagedEntry)) {
        throw new OutputError("UNSAFE_OUTPUT");
      }
      // No event-loop gap between cancellation and the no-replace commit.
      checkAbort(signal);
      try {
        linkSync(staged, destination);
      } catch (error) {
        if (error.code === "EEXIST") {
          throw new OutputError("OUTPUT_EXISTS", { cause: error });
        }
        throw error;
      }
      return destination;
    } finally {
      try {
        removeStage(parents, stage, stageEntry, staged, stagedEntry);
      } catch {
        // Cleanup must not mask a refusal or report failure after commitment.
        // Never recurse or remove the destination to recover an orphaned stage.
      }
    }
  } catch (error) {
    throw asOutputError(error, signal);
  }
}
