import type { LocalObjectStore } from "./local-object-store.js";
import type { LocalReleaseTransaction } from "./local-release-transaction.js";
import {
  resolveCompatiblePublishedArtifact,
  type CompatibilityOptions,
  type CompatibleResolution,
} from "./resolve-compatible.js";
import type { PublishedArtifactRequest } from "./resolve-published.js";

/** Resolves one selected release snapshot and reads the chosen payload by digest. */
export async function readSelectedLocalArtifact({
  release,
  objects,
  request,
  compatibility,
}: {
  release: Pick<LocalReleaseTransaction, "read">;
  objects: Pick<LocalObjectStore, "read">;
  request: PublishedArtifactRequest;
  compatibility?: CompatibilityOptions;
}): Promise<
  | { status: "no-selected-release" }
  | Extract<CompatibleResolution, { status: "unavailable" }>
  | (Extract<CompatibleResolution, { status: "resolved" }> & {
      bytes: Uint8Array;
    })
> {
  const records = await release.read();
  if (records === null) return { status: "no-selected-release" };

  const resolution = resolveCompatiblePublishedArtifact(
    records,
    request,
    compatibility,
  );
  if (resolution.status === "unavailable") return resolution;

  const { sha256, byteLength } = resolution.artifact.artifact;
  const bytes = await objects.read({ sha256, byteLength });
  if (bytes === null) {
    throw new Error(
      `Missing selected local artifact payload ${sha256} (${byteLength} bytes)`,
    );
  }
  return { ...resolution, bytes };
}
