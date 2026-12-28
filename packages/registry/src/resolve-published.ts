import type { PublishedArtifact, RegistryRecords } from "./manifest-schema.js";

const keyFields = [
  "specimenId",
  "version",
  "profile",
  "profileRevision",
  "format",
  "variant",
] as const;

export type PublishedArtifactRequest = Readonly<
  Pick<PublishedArtifact, (typeof keyFields)[number]>
>;

export type PublishedArtifactResolution =
  | { readonly status: "resolved"; readonly artifact: PublishedArtifact }
  | {
      readonly status: "unavailable";
      readonly alternatives: readonly PublishedArtifactRequest[];
    };

/** Resolves metadata from parsed records, not verified bytes or permission for offline use. */
export function resolvePublishedArtifact(
  records: RegistryRecords,
  request: PublishedArtifactRequest,
): PublishedArtifactResolution {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    throw new TypeError("Published artifact request must be an object");
  }
  for (const field of keyFields) {
    const value = Object.getOwnPropertyDescriptor(request, field)?.value;
    if (
      typeof value !== "string" ||
      !value ||
      value !== value.trim() ||
      /[\u0000-\u001f\u007f]/.test(value)
    ) {
      throw new TypeError(
        `Published artifact request.${field} must be an own non-empty, unpadded string without control characters`,
      );
    }
  }
  if (Reflect.ownKeys(request).length !== keyFields.length) {
    throw new TypeError(
      "Published artifact request contains unsupported fields",
    );
  }

  const artifact = records.published.find((candidate) => {
    for (const field of keyFields) {
      if (candidate[field] !== request[field]) return false;
    }
    return true;
  });
  if (artifact) return { status: "resolved", artifact };

  const alternatives: PublishedArtifactRequest[] = [];
  for (const entry of records.published) {
    const { specimenId, version, profile, profileRevision, format, variant } =
      entry;
    if (specimenId !== request.specimenId || version !== request.version)
      continue;
    alternatives.push({
      specimenId,
      version,
      profile,
      profileRevision,
      format,
      variant,
    });
  }
  alternatives.sort((a, b) => {
    for (const field of keyFields) {
      if (a[field] !== b[field]) return a[field] < b[field] ? -1 : 1;
    }
    return 0;
  });
  return { status: "unavailable", alternatives };
}
