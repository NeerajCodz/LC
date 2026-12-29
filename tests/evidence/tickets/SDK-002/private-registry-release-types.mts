// Compile-only consumer of declarations installed from the tarball.
import type { PublishedArtifactRequest } from "@lc/registry/preview";
import {
  createLocalObjectStore,
  type LocalObjectStore,
} from "@lc/registry/preview/local-objects";
import {
  createLocalReleaseTransaction,
  openLocalReleasePointer,
  openReadOnlyLocalRelease,
  readSelectedLocalArtifact,
  type CompatibilityOptions,
  type CompatibleResolution,
  type LocalReleaseIdentity,
  type LocalReleasePointer,
  type LocalReleaseTransaction,
} from "@lc/registry/preview/local-releases";

export async function consume(
  input: unknown,
  payloads: ReadonlyMap<string, Uint8Array>,
  roots: { objects: string; manifests: string; pointer: string },
  request: PublishedArtifactRequest,
  compatibility: CompatibilityOptions,
) {
  const maxObjectBytes = 64 * 1024;
  const [objects, manifests] = await Promise.all([
    createLocalObjectStore({ root: roots.objects, maxObjectBytes }),
    createLocalObjectStore({ root: roots.manifests, maxObjectBytes }),
  ]);
  const pointer: LocalReleasePointer & { close(): void } =
    openLocalReleasePointer({
      root: roots.pointer,
    });
  try {
    const release: LocalReleaseTransaction = createLocalReleaseTransaction({
      objects,
      manifests,
      pointer,
    });
    const previous: LocalReleaseIdentity | null = await pointer.read();
    const selected: LocalReleaseIdentity = await release.stage(
      input,
      payloads,
      previous,
    );
    const result = await readSelectedLocalArtifact({
      release,
      objects,
      request,
      compatibility,
    });
    if (previous !== null) await release.select(selected, previous);
    if (result.status === "no-selected-release") return result;
    const resolution: CompatibleResolution = result;
    if (result.status === "resolved") {
      const bytes: Uint8Array = result.bytes;
      const selectedRequest: PublishedArtifactRequest = result.selected;
      return { resolution, bytes, selectedRequest };
    }
    return resolution;
  } finally {
    pointer.close();
  }
}

export async function consumeReadOnly(
  roots: { objects: string; manifests: string; pointer: string },
  request: PublishedArtifactRequest,
  compatibility: CompatibilityOptions,
  signal: AbortSignal,
) {
  const reader = await openReadOnlyLocalRelease({
    pointerRoot: roots.pointer,
    objectsRoot: roots.objects,
    manifestsRoot: roots.manifests,
    maxObjectBytes: 64 * 1024,
    maxManifestBytes: 64 * 1024,
  });
  try {
    const result = await reader.read(request, { compatibility, signal });
    if (result.status !== "resolved") return result;
    const resolution: CompatibleResolution = result;
    const bytes: Uint8Array = result.bytes;
    const selectedRequest: PublishedArtifactRequest = result.selected;
    return { resolution, bytes, selectedRequest };
  } finally {
    reader.close();
  }
}

export async function rejectedCalls(
  release: LocalReleaseTransaction,
  objects: LocalObjectStore,
  request: PublishedArtifactRequest,
  identity: LocalReleaseIdentity,
) {
  // @ts-expect-error The release identity includes both SHA-256 and byte length.
  await release.select(identity, { sha256: identity.sha256 });
  // @ts-expect-error Release identities are immutable values.
  identity.byteLength = 0;
  void readSelectedLocalArtifact({
    release,
    objects,
    // @ts-expect-error Selecting by specimen alone must not imply the remaining slot fields.
    request: { specimenId: request.specimenId },
  });
  void readSelectedLocalArtifact({
    release,
    objects,
    request,
    // @ts-expect-error Compatibility may require only declared manifest capabilities.
    compatibility: { requireCapabilities: ["arbitrary"] },
  });
  const result = await readSelectedLocalArtifact({ release, objects, request });
  if (result.status !== "resolved") {
    // @ts-expect-error An unavailable or unselected result cannot supply payload bytes.
    void result.bytes;
  }
}
