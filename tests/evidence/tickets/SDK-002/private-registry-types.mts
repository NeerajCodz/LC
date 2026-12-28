// Compile-only consumer of the installed tarball's public declarations.
import {
  parseRegistryRecords,
  resolvePublishedArtifact,
  type PublishedArtifactRequest,
  type PublishedArtifactResolution,
  type RegistryRecords,
} from "@lc/registry/preview";
import {
  createLocalObjectStore,
  planCacheReachability,
  type LocalObjectStore,
} from "@lc/registry/preview/local-objects";

const request: PublishedArtifactRequest = {
  specimenId: "detached-fixture",
  version: "0.0.0-fixture.1",
  profile: "fixture-profile",
  profileRevision: "fixture-profile-r1",
  format: "glb",
  variant: "open",
};

export async function consume(
  input: unknown,
  root: string,
  bytes: Uint8Array,
  signal: AbortSignal,
) {
  const records: RegistryRecords = parseRegistryRecords(input);
  const result: PublishedArtifactResolution = resolvePublishedArtifact(
    records,
    request,
  );
  if (result.status === "unavailable") {
    const alternatives: readonly PublishedArtifactRequest[] =
      result.alternatives;
    return { alternatives };
  }
  const { sha256, byteLength } = result.artifact.artifact;
  const store: LocalObjectStore = await createLocalObjectStore({
    root,
    maxObjectBytes: 1024,
  });
  await store.put({ sha256, byteLength }, bytes, { signal });
  const copied: Uint8Array | null = await store.read(
    { sha256, byteLength },
    { signal },
  );
  const plan = await planCacheReachability({
    root,
    installedDigests: [sha256],
    pinnedMasterDigests: [],
    maxEntries: 1,
  });
  const retained: string[] = plan.retained;
  const unreachable: string[] = plan.unreachable;
  return { copied, retained, unreachable };
}

export function rejectedCalls(
  records: RegistryRecords,
  store: LocalObjectStore,
  root: string,
) {
  // @ts-expect-error A declared request is readonly.
  request.variant = "closed";
  // @ts-expect-error Profile revisions are exact strings, not numbers.
  resolvePublishedArtifact(records, { ...request, profileRevision: 1 });
  // @ts-expect-error Specimen identity by itself is not a complete selector.
  resolvePublishedArtifact(records, { specimenId: request.specimenId });
  // @ts-expect-error The selector does not accept fallback policy.
  resolvePublishedArtifact(records, { ...request, fallback: true });
  // @ts-expect-error Parsed collections are readonly.
  records.published.pop();
  const result = resolvePublishedArtifact(records, request);
  if (result.status === "resolved") {
    // @ts-expect-error Parsed artifact metadata is readonly.
    result.artifact.artifact.byteLength = 0;
  } else {
    // @ts-expect-error Unavailable results do not supply a guessed artifact.
    void result.artifact;
    // @ts-expect-error Alternative requests form a readonly collection.
    result.alternatives.push(request);
  }
  // @ts-expect-error The store needs a digest and exact byte length, not a string key.
  void store.read("not-an-address");
  // @ts-expect-error The store accepts bytes, not text.
  void store.put({ sha256: "not-a-digest", byteLength: 3 }, "abc");
  void planCacheReachability({
    root,
    installedDigests: [],
    pinnedMasterDigests: [],
    maxEntries: 0,
    // @ts-expect-error Reachability classifies an owned cache without deleting entries.
    delete: true,
  });
}
