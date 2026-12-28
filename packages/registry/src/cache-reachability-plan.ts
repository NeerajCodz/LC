import { lstat, opendir } from "node:fs/promises";
import { join } from "node:path";
import {
  inspectLocalObjectStoreLayout,
  isLocalObjectDigest,
} from "./local-object-store.js";

/**
 * Classify object filenames in an explicitly owned, quiescent local store.
 * The caller must control the root and its ancestors and supply the complete
 * installed and pinned-master digest sets. The plan neither verifies object
 * bytes nor authorizes or applies deletion.
 */
export async function planCacheReachability(input: {
  root: string;
  installedDigests: readonly string[];
  pinnedMasterDigests: readonly string[];
  maxEntries: number;
}): Promise<{ retained: string[]; unreachable: string[] }> {
  const { root, installedDigests, pinnedMasterDigests, maxEntries } = input;
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 0) {
    throw new RangeError("maxEntries must be a non-negative safe integer");
  }

  const missing = new Set<string>();
  for (const digests of [installedDigests, pinnedMasterDigests]) {
    if (!Array.isArray(digests)) {
      throw new TypeError("Installed and pinned master digests must be arrays");
    }
    for (const digest of digests) {
      if (!isLocalObjectDigest(digest)) {
        throw new TypeError(
          "Object SHA-256 must be 64 lowercase hexadecimal digits",
        );
      }
      missing.add(digest);
      if (missing.size > maxEntries) {
        throw new RangeError("Retained digests exceed maxEntries");
      }
    }
  }

  const objects = await inspectLocalObjectStoreLayout(root);
  const retained: string[] = [];
  const unreachable: string[] = [];
  const directory = await opendir(objects, { bufferSize: 1 });
  for await (const { name } of directory) {
    if (retained.length + unreachable.length === maxEntries) {
      throw new RangeError("Object store entries exceed maxEntries");
    }
    if (!isLocalObjectDigest(name)) {
      throw new Error(`Unrecognized object store entry: ${name}`);
    }
    if (!(await lstat(join(objects, name))).isFile()) {
      throw new Error(`Not a regular object file: ${name}`);
    }
    if (missing.delete(name)) retained.push(name);
    else unreachable.push(name);
  }
  if (missing.size > 0) {
    throw new Error(
      `Missing retained object: ${missing.values().next().value}`,
    );
  }

  return { retained: retained.sort(), unreachable: unreachable.sort() };
}
