import { constants as bufferConstants } from "node:buffer";
import { createHash } from "node:crypto";
import { constants, linkSync, type BigIntStats } from "node:fs";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  opendir,
  rmdir,
  unlink,
  type FileHandle,
} from "node:fs/promises";
import { dirname, isAbsolute, join, parse, resolve } from "node:path";
import { types } from "node:util";

type ObjectAddress = Readonly<{ sha256: string; byteLength: number }>;
type OperationOptions = Readonly<{ signal?: AbortSignal }>;

type RootPaths = { root: string; parents: string[] };
type StoreLayout = RootPaths & {
  objects: string;
  ownedRoot: BigIntStats;
  ownedObjects: BigIntStats;
};

export type LocalObjectStore = Readonly<{
  put(
    expected: ObjectAddress,
    bytes: Uint8Array,
    options?: OperationOptions,
  ): Promise<void>;
  read(
    expected: ObjectAddress,
    options?: OperationOptions,
  ): Promise<Uint8Array | null>;
}>;

const markerName = ".registry-object-store";
const markerBytes = Buffer.from("lc-registry-object-store:v1\n");
const objectDirectory = "objects-v1";
const chunkBytes = 64 * 1024;

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

async function inspect(path: string): Promise<BigIntStats | null> {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if (hasCode(error, "ENOENT")) return null;
    throw error;
  }
}

function requireDirectory(
  path: string,
  stats: BigIntStats | null,
): BigIntStats {
  if (!stats?.isDirectory()) throw new Error(`Not a real directory: ${path}`);
  return stats;
}

function isSameEntry(first: BigIntStats, second: BigIntStats): boolean {
  return first.dev === second.dev && first.ino === second.ino;
}

async function withRegularFile<T>(
  path: string,
  consume: (file: FileHandle, stats: BigIntStats) => Promise<T>,
): Promise<T | null> {
  const before = await inspect(path);
  if (!before) return null;
  if (!before.isFile()) throw new Error(`Not a regular file: ${path}`);

  const file = await open(
    path,
    constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0),
  );
  try {
    const stats = await file.stat({ bigint: true });
    if (!stats.isFile() || !isSameEntry(before, stats)) {
      throw new Error(`File changed while opening: ${path}`);
    }
    return await consume(file, stats);
  } finally {
    await file.close();
  }
}

function getRootPaths(root: string): RootPaths {
  const windows = process.platform === "win32";
  if (typeof root !== "string" || !isAbsolute(root) || root.includes("\0")) {
    throw new TypeError("Object store root must be an absolute local path");
  }
  const anchor = parse(root).root;
  if (windows && !/^[a-z]:[\\/]$/i.test(anchor)) {
    throw new TypeError("Object store root must be on a local drive");
  }
  const segments = root.slice(anchor.length).split(windows ? /[\\/]/ : "/");
  if (
    segments.some(
      (part) =>
        part === "." ||
        part === ".." ||
        (windows && (/[:<>"|?*]/.test(part) || /[. ]$/.test(part))),
    )
  ) {
    throw new TypeError("Object store root must not contain path aliases");
  }
  const absolute = resolve(root);
  if (absolute === parse(absolute).root) {
    throw new TypeError("Object store root cannot be a filesystem root");
  }
  const parents = [];
  for (let parent = dirname(absolute); ; parent = dirname(parent)) {
    parents.push(parent);
    if (parent === dirname(parent)) break;
  }
  return { root: absolute, parents: parents.reverse() };
}

async function checkParents(parents: readonly string[]): Promise<void> {
  for (const parent of parents) requireDirectory(parent, await inspect(parent));
}

async function matchMarker(path: string): Promise<true | null> {
  return withRegularFile(path, async (file, stats) => {
    const wrongMarker = () =>
      new Error(`Unrecognized object store marker: ${path}`);
    if (stats.size !== BigInt(markerBytes.length)) throw wrongMarker();
    const bytes = Buffer.allocUnsafe(markerBytes.length);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await file.read(
        bytes,
        offset,
        bytes.length - offset,
        offset,
      );
      if (bytesRead === 0) throw wrongMarker();
      offset += bytesRead;
    }
    if (
      !bytes.equals(markerBytes) ||
      (await file.stat()).size !== bytes.length
    ) {
      throw wrongMarker();
    }
    return true as const;
  });
}

async function inspectExistingLayout(path: string): Promise<StoreLayout> {
  const { root, parents } = getRootPaths(path);
  await checkParents(parents);
  const ownedRoot = requireDirectory(root, await inspect(root));

  const marker = join(root, markerName);
  if (!(await matchMarker(marker))) {
    throw new Error(`Missing object store marker: ${marker}`);
  }
  const objects = join(root, objectDirectory);
  const ownedObjects = requireDirectory(objects, await inspect(objects));

  // Check the actual names too, even on case-insensitive filesystems.
  let hasMarker = false;
  let hasObjects = false;
  const directory = await opendir(root, { bufferSize: 1 });
  for await (const { name } of directory) {
    if (name === markerName && !hasMarker) hasMarker = true;
    else if (name === objectDirectory && !hasObjects) hasObjects = true;
    else throw new Error(`Unrecognized object store root entry: ${name}`);
  }
  if (!hasMarker || !hasObjects) {
    throw new Error(`Incomplete object store layout: ${root}`);
  }

  return { root, parents, objects, ownedRoot, ownedObjects };
}

/** @internal Inspect an existing store without provisioning it. */
export async function inspectLocalObjectStoreLayout(
  path: string,
): Promise<string> {
  return (await inspectExistingLayout(path)).objects;
}

/** @internal Check a digest before using it as an object filename. */
export function isLocalObjectDigest(digest: unknown): digest is string {
  return (
    typeof digest === "string" &&
    digest.length === 64 &&
    /^[0-9a-f]{64}$/.test(digest)
  );
}

function requireMaxObjectBytes(maxObjectBytes: number): void {
  if (
    !Number.isSafeInteger(maxObjectBytes) ||
    maxObjectBytes < 1 ||
    maxObjectBytes > bufferConstants.MAX_LENGTH
  ) {
    throw new RangeError(
      "maxObjectBytes must be a positive supported byte count",
    );
  }
}

async function checkStore({
  root,
  parents,
  objects,
  ownedRoot,
  ownedObjects,
}: StoreLayout): Promise<void> {
  await checkParents(parents);
  const currentRoot = requireDirectory(root, await inspect(root));
  if (!isSameEntry(ownedRoot, currentRoot)) {
    throw new Error("Object store root was replaced");
  }
  const currentObjects = requireDirectory(objects, await inspect(objects));
  if (!isSameEntry(ownedObjects, currentObjects)) {
    throw new Error("Object store object directory was replaced");
  }
}

function address(
  expected: ObjectAddress,
  maxObjectBytes: number,
): ObjectAddress {
  const { sha256, byteLength } = expected;
  if (!isLocalObjectDigest(sha256)) {
    throw new TypeError(
      "Object SHA-256 must be 64 lowercase hexadecimal digits",
    );
  }
  if (
    !Number.isSafeInteger(byteLength) ||
    byteLength < 0 ||
    byteLength > maxObjectBytes
  ) {
    throw new RangeError("Object byte length is outside the configured limit");
  }
  return { sha256, byteLength };
}

function requireSize(actual: bigint, expected: ObjectAddress): void {
  if (actual !== BigInt(expected.byteLength)) {
    throw new Error(
      `Object ${expected.sha256} does not match its expected byte length`,
    );
  }
}

async function verifyObject(
  file: FileHandle,
  expected: ObjectAddress,
  signal: AbortSignal | undefined,
  output?: Uint8Array,
): Promise<void> {
  const hash = createHash("sha256");
  const buffer =
    output ?? Buffer.allocUnsafe(Math.min(expected.byteLength, chunkBytes));
  for (let offset = 0; offset < expected.byteLength;) {
    signal?.throwIfAborted();
    const start = output ? offset : 0;
    const length = Math.min(chunkBytes, expected.byteLength - offset);
    const { bytesRead } = await file.read(buffer, start, length, offset);
    if (bytesRead === 0) {
      throw new Error(
        `Object ${expected.sha256} ended before its expected byte length`,
      );
    }
    hash.update(buffer.subarray(start, start + bytesRead));
    offset += bytesRead;
  }
  requireSize((await file.stat({ bigint: true })).size, expected);
  signal?.throwIfAborted();
  if (hash.digest("hex") !== expected.sha256) {
    throw new Error(
      `Object ${expected.sha256} does not match its expected SHA-256 digest`,
    );
  }
}

function makeObjectRead(
  layout: StoreLayout,
  maxObjectBytes: number,
): LocalObjectStore["read"] {
  return async (expected, { signal } = {}) => {
    signal?.throwIfAborted();
    const target = address(expected, maxObjectBytes);
    await checkStore(layout);
    signal?.throwIfAborted();
    const result = await withRegularFile(
      join(layout.objects, target.sha256),
      async (file, stats) => {
        requireSize(stats.size, target);
        signal?.throwIfAborted();
        const bytes = new Uint8Array(target.byteLength);
        await verifyObject(file, target, signal, bytes);
        return bytes;
      },
    );
    signal?.throwIfAborted();
    return result;
  };
}

/**
 * @internal Open an existing store for verified reads without provisioning it.
 * Callers must control the root and its ancestors for the reader's lifetime.
 */
export async function openLocalObjectReader(options: {
  root: string;
  maxObjectBytes: number;
}): Promise<Pick<LocalObjectStore, "read">> {
  const { maxObjectBytes } = options;
  requireMaxObjectBytes(maxObjectBytes);
  const layout = await inspectExistingLayout(options.root);
  return { read: makeObjectRead(layout, maxObjectBytes) };
}

async function removeIfPresent(
  remove: (path: string) => Promise<void>,
  path: string,
) {
  try {
    await remove(path);
  } catch (error) {
    if (!hasCode(error, "ENOENT")) throw error;
  }
}

/**
 * Provision a private store in a caller-selected absolute local directory. Its
 * parent must already exist, and no ancestor, root, marker or object directory
 * may be a symlink. A missing or empty root is claimed with an exclusive version
 * marker; a nonempty unmarked root is never adopted. Serialize first provision.
 *
 * Callers must control the root and its ancestors for the store's lifetime.
 * Node's path-based operations cannot defend against a hostile writer racing
 * directory/entry replacement. Publication requires same-filesystem hard links;
 * atomic visibility is not a power-loss durability guarantee. The marker is a
 * layout identifier and the digest verifies exact bytes, not origin or approval.
 */
export async function createLocalObjectStore(options: {
  root: string;
  maxObjectBytes: number;
}): Promise<LocalObjectStore> {
  const { maxObjectBytes } = options;
  requireMaxObjectBytes(maxObjectBytes);
  const { root, parents } = getRootPaths(options.root);

  await checkParents(parents);
  let rootStats = await inspect(root);
  if (!rootStats) {
    await mkdir(root, { mode: 0o700 });
    rootStats = await inspect(root);
  }
  const ownedRoot = requireDirectory(root, rootStats);
  const marker = join(root, markerName);
  if (!(await matchMarker(marker))) {
    const directory = await opendir(root, { bufferSize: 1 });
    try {
      if (await directory.read())
        throw new Error(`Object store root is not empty: ${root}`);
    } finally {
      await directory.close();
    }
    const file = await open(marker, "wx", 0o600);
    try {
      await file.writeFile(markerBytes);
    } finally {
      await file.close();
    }
  }

  const objects = join(root, objectDirectory);
  let objectsStats = await inspect(objects);
  if (!objectsStats) {
    await mkdir(objects, { mode: 0o700 });
    objectsStats = await inspect(objects);
  }
  const ownedObjects = requireDirectory(objects, objectsStats);
  const layout = { root, parents, objects, ownedRoot, ownedObjects };

  return {
    async put(expected, bytes, { signal } = {}) {
      signal?.throwIfAborted();
      const target = address(expected, maxObjectBytes);
      if (
        !types.isUint8Array(bytes) ||
        bytes.byteLength !== target.byteLength
      ) {
        throw new TypeError(
          "Object bytes must be a Uint8Array of the expected byte length",
        );
      }
      await checkStore(layout);
      signal?.throwIfAborted();
      const destination = join(objects, target.sha256);
      const stage = await mkdtemp(join(objects, ".stage-"));
      const staged = join(stage, "object");
      let created = false;
      try {
        signal?.throwIfAborted();
        const file = await open(staged, "wx+", 0o600);
        created = true;
        try {
          for (let offset = 0; offset < target.byteLength;) {
            signal?.throwIfAborted();
            const length = Math.min(chunkBytes, target.byteLength - offset);
            const { bytesWritten } = await file.write(
              bytes,
              offset,
              length,
              offset,
            );
            if (bytesWritten === 0)
              throw new Error("Could not write staged object bytes");
            offset += bytesWritten;
          }
          await verifyObject(file, target, signal);
        } finally {
          await file.close();
        }

        // Keep cancellation and the atomic commitment in one turn. A queued
        // async link could still publish after the signal had been aborted.
        signal?.throwIfAborted();
        try {
          linkSync(staged, destination);
        } catch (error) {
          if (!hasCode(error, "EEXIST")) {
            throw new Error(
              "Atomic object publication requires a usable hard link",
              { cause: error },
            );
          }
          const existing = await withRegularFile(
            destination,
            async (current, stats) => {
              requireSize(stats.size, target);
              await verifyObject(current, target, signal);
              return true;
            },
          );
          signal?.throwIfAborted();
          if (!existing)
            throw new Error(`Existing object ${target.sha256} disappeared`);
        }
      } finally {
        if (created) await removeIfPresent(unlink, staged);
        await removeIfPresent(rmdir, stage);
      }
    },

    read: makeObjectRead(layout, maxObjectBytes),
  };
}
