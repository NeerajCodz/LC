import { constants, type BigIntStats } from "node:fs";
import {
  lstat,
  open,
  readFile,
  readlink,
  type FileHandle,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { openLocalObjectReader } from "./local-object-store.js";
import { openLocalReleasePointerReader } from "./local-release-pointer.js";
import { parseCanonicalLocalReleaseManifest } from "./local-release-transaction.js";
import { readSelectedLocalArtifact } from "./read-selected-local-artifact.js";
import type { CompatibilityOptions } from "./resolve-compatible.js";
import type { PublishedArtifactRequest } from "./resolve-published.js";

async function requireLinuxMountConfinement(
  roots: readonly { path: string; identity: BigIntStats }[],
): Promise<void> {
  const directories: FileHandle[] = [];
  const candidates: {
    path: string;
    prefix: string;
    mountId: string;
    seen: boolean;
  }[] = [];
  try {
    for (const { path, identity } of roots) {
      const directory = await open(
        path,
        constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
      );
      directories.push(directory);
      const stats = await directory.stat({ bigint: true });
      if (
        !stats.isDirectory() ||
        stats.dev !== identity.dev ||
        stats.ino !== identity.ino
      ) {
        throw new Error(`Local release root changed while opening: ${path}`);
      }
      const fdinfo = await readFile(
        `/proc/self/fdinfo/${directory.fd}`,
        "utf8",
      );
      const mountId = /^mnt_id:[\t ]+(\d+)$/m.exec(fdinfo)?.[1];
      // Use the kernel's spelling, not the caller's spelling on a casefolded filesystem.
      const physicalPath = await readlink(`/proc/self/fd/${directory.fd}`);
      if (!mountId || !physicalPath.startsWith("/")) {
        throw new Error(
          `Unrecognized Linux mount identity for local release root: ${path}`,
        );
      }
      candidates.push({
        path,
        prefix: physicalPath === "/" ? "/" : `${physicalPath}/`,
        mountId,
        seen: false,
      });
    }

    const mountinfo = await readFile("/proc/self/mountinfo", "utf8");
    for (const line of mountinfo.trimEnd().split("\n")) {
      // Fields one, four, and five are the mount ID, filesystem root, and mountpoint.
      const entry = /^(\d+) \d+ \d+:\d+ ([^ ]+) ([^ ]+) /.exec(line);
      const mountId = entry?.[1];
      const mountRoot = entry?.[2];
      const encodedMountpoint = entry?.[3];
      if (
        !mountId ||
        !mountRoot?.startsWith("/") ||
        !encodedMountpoint?.startsWith("/")
      ) {
        throw new Error(
          "Invalid Linux mount information for local release roots",
        );
      }
      const mountpoint = encodedMountpoint.replace(
        /\\(040|011|012|134)/g,
        (_, octal: string) => String.fromCharCode(Number.parseInt(octal, 8)),
      );
      for (const candidate of candidates) {
        if (mountpoint !== "/" && mountpoint.startsWith(candidate.prefix)) {
          throw new Error(
            `Local release root contains a nested mount: ${candidate.path}`,
          );
        }
        if (mountId === candidate.mountId) {
          if (mountRoot !== "/") {
            throw new Error(
              `Local release root requires a filesystem-root mount, not a subdirectory mount: ${candidate.path}`,
            );
          }
          candidate.seen = true;
        }
      }
    }

    for (const { path, seen } of candidates) {
      if (!seen)
        throw new Error(`Local release root mount was not found: ${path}`);
    }
  } finally {
    await Promise.all(directories.map((directory) => directory.close()));
  }
}

async function requireDisjointRoots(paths: readonly string[]): Promise<void> {
  const roots = await Promise.all(
    paths.map(async (input) => {
      const path = resolve(input);
      return { path, identity: await lstat(path, { bigint: true }) };
    }),
  );
  const inspected = new Map(
    roots.map(({ path, identity }) => [path, identity]),
  );
  for (const root of roots) {
    let { path, identity } = root;
    for (;;) {
      if (
        roots.some(
          (other) =>
            other !== root &&
            other.identity.dev === identity.dev &&
            other.identity.ino === identity.ino,
        )
      ) {
        throw new Error(
          "Local release pointer, object, and manifest roots must be distinct and non-overlapping",
        );
      }
      const parent = dirname(path);
      if (parent === path) break;
      path = parent;
      const known = inspected.get(path);
      if (known !== undefined) {
        identity = known;
      } else {
        identity = await lstat(path, { bigint: true });
        inspected.set(path, identity);
      }
    }
  }
  // Inode ancestry alone cannot see the source parents of a Linux bind mount.
  if (process.platform === "linux") {
    await requireLinuxMountConfinement(roots);
  }
}

/** Open an existing local release without provisioning or reading unrelated payloads.
 * Use private owner-local directories, not aliased roots or a changing mount namespace.
 */
export async function openReadOnlyLocalRelease({
  pointerRoot,
  objectsRoot,
  manifestsRoot,
  maxObjectBytes,
  maxManifestBytes,
}: {
  pointerRoot: string;
  objectsRoot: string;
  manifestsRoot: string;
  maxObjectBytes: number;
  maxManifestBytes: number;
}): Promise<{
  read(
    request: PublishedArtifactRequest,
    options?: { compatibility?: CompatibilityOptions; signal?: AbortSignal },
  ): ReturnType<typeof readSelectedLocalArtifact>;
  close(): void;
}> {
  // Each opener must validate the original path before comparing identities.
  const objects = await openLocalObjectReader({
    root: objectsRoot,
    maxObjectBytes,
  });
  const manifests = await openLocalObjectReader({
    root: manifestsRoot,
    maxObjectBytes: maxManifestBytes,
  });
  const pointer = await openLocalReleasePointerReader({ root: pointerRoot });
  try {
    await requireDisjointRoots([pointerRoot, objectsRoot, manifestsRoot]);
  } catch (error) {
    pointer.close();
    throw error;
  }

  let closed = false;
  return {
    async read(request, { compatibility, signal } = {}) {
      if (closed) throw new Error("Local release reader is closed");
      signal?.throwIfAborted();
      const readOptions = signal === undefined ? undefined : { signal };
      const result = await readSelectedLocalArtifact({
        request,
        ...(compatibility === undefined ? {} : { compatibility }),
        release: {
          async read() {
            const identity = await pointer.read(signal);
            signal?.throwIfAborted();
            if (identity === null) return null;
            const bytes = await manifests.read(identity, readOptions);
            if (bytes === null) {
              throw new Error(
                `Missing local release manifest ${identity.sha256}`,
              );
            }
            return parseCanonicalLocalReleaseManifest(bytes, identity).records;
          },
        },
        objects: { read: (address) => objects.read(address, readOptions) },
      });
      signal?.throwIfAborted();
      return result;
    },
    close() {
      if (closed) return;
      pointer.close();
      closed = true;
    },
  };
}
