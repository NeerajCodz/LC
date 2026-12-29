import type {
  Capabilities,
  PublishedArtifact,
  RegistryRecords,
} from "./manifest-schema.js";
import {
  resolvePublishedArtifact,
  type PublishedArtifactRequest,
  type PublishedArtifactResolution,
} from "./resolve-published.js";

export type CapabilityKey = keyof Capabilities;

// Keep decisions and reported changes in lexical order. The manifest type
// ensures this list includes every capability and no other keys.
const capabilityFields = {
  bloom: true,
  contact: true,
  glb: true,
  master: true,
  react: true,
  usd: true,
  wilting: true,
  wind: true,
} satisfies Capabilities;
const capabilityKeys = Object.keys(capabilityFields) as CapabilityKey[];
const fixedFields = ["specimenId", "version", "format", "variant"] as const;
const empty = Object.freeze([] as const);

export interface CompatibilityFallback {
  /** One exact slot; only its profile and profile revision may differ. */
  readonly request: PublishedArtifactRequest;
  /** Full caller declaration for the missing request, not inferred from records. */
  readonly requestedCapabilities: Capabilities;
  /** Authorizes differences from that declaration, in either direction. */
  readonly allowCapabilityChanges: readonly CapabilityKey[];
}

export interface CompatibilityOptions {
  /** Applies only when the exact requested slot is unpublished. */
  readonly fallback?: CompatibilityFallback;
  /** Capabilities the selected publication must advertise as true. */
  readonly requireCapabilities?: readonly CapabilityKey[];
}

export interface CapabilityChange {
  readonly capability: CapabilityKey;
  readonly from: boolean;
  readonly to: boolean;
}

export type CompatibilityUnavailableReason =
  | { readonly code: "exact-unavailable" }
  | { readonly code: "fallback-unavailable" }
  | {
      readonly code: "fallback-mismatch";
      readonly field: (typeof fixedFields)[number];
    }
  | {
      readonly code: "required-capability-unavailable";
      readonly capability: CapabilityKey;
    }
  | ({ readonly code: "capability-change-not-allowed" } & CapabilityChange);

export type CompatibleResolution =
  | {
      readonly status: "resolved";
      readonly mode: "exact" | "fallback";
      readonly requested: PublishedArtifactRequest;
      readonly selected: PublishedArtifactRequest;
      readonly artifact: PublishedArtifact;
      readonly capabilityChanges: readonly CapabilityChange[];
    }
  | {
      readonly status: "unavailable";
      readonly requested: PublishedArtifactRequest;
      /** Informational alternatives from the original exact lookup, not authorization. */
      readonly alternatives: readonly PublishedArtifactRequest[];
      readonly reason: CompatibilityUnavailableReason;
    };

function unavailable(
  requested: PublishedArtifactRequest,
  exact: PublishedArtifactResolution,
  reason: CompatibilityUnavailableReason,
): CompatibleResolution {
  return {
    status: "unavailable",
    requested,
    alternatives: exact.status === "unavailable" ? exact.alternatives : empty,
    reason,
  };
}

function validateCapabilityList(
  keys: readonly CapabilityKey[],
  field: string,
): void {
  if (!Array.isArray(keys)) {
    throw new TypeError(
      `${field} must be an array of manifest capability keys`,
    );
  }
  for (const key of keys) {
    if (
      typeof key !== "string" ||
      !Object.prototype.hasOwnProperty.call(capabilityFields, key)
    ) {
      throw new TypeError(`${field} contains an unsupported capability key`);
    }
  }
}

function validateBaseline(capabilities: Capabilities): void {
  const field = "fallback.requestedCapabilities";
  if (
    capabilities === null ||
    typeof capabilities !== "object" ||
    Array.isArray(capabilities)
  ) {
    throw new TypeError(`${field} must declare all manifest capabilities`);
  }
  for (const key of capabilityKeys) {
    const entry = Object.getOwnPropertyDescriptor(capabilities, key);
    if (typeof entry?.value !== "boolean") {
      throw new TypeError(`${field}.${key} must be an own boolean declaration`);
    }
  }
  if (Reflect.ownKeys(capabilities).length !== capabilityKeys.length) {
    throw new TypeError(`${field} contains unsupported capability keys`);
  }
}

/**
 * Resolves published metadata, not verified bytes or authorization for use.
 * Specimen ID, specimen version, format, and material variant are hard exact
 * requirements. Capability permissions (including glb and usd) cannot change
 * those slot fields or waive a requirement to advertise a capability.
 * Invalid exact keys throw as in the exact resolver; valid but unsupported
 * selections return a typed reason. A published exact slot is never replaced
 * by a fallback just because it fails a capability requirement.
 */
export function resolveCompatiblePublishedArtifact(
  records: RegistryRecords,
  requested: PublishedArtifactRequest,
  options?: CompatibilityOptions,
): CompatibleResolution {
  const exact = resolvePublishedArtifact(records, requested);
  const required = options?.requireCapabilities;
  if (required !== undefined) {
    validateCapabilityList(required, "requireCapabilities");
  }

  let artifact: PublishedArtifact;
  let fallback: CompatibilityFallback | undefined;
  if (exact.status === "resolved") {
    artifact = exact.artifact;
  } else {
    fallback = options?.fallback;
    if (fallback === undefined) {
      return unavailable(requested, exact, { code: "exact-unavailable" });
    }
    const alternative = resolvePublishedArtifact(records, fallback.request);
    for (const field of fixedFields) {
      if (fallback.request[field] !== requested[field]) {
        return unavailable(requested, exact, {
          code: "fallback-mismatch",
          field,
        });
      }
    }
    if (alternative.status === "unavailable") {
      return unavailable(requested, exact, { code: "fallback-unavailable" });
    }
    validateBaseline(fallback.requestedCapabilities);
    validateCapabilityList(
      fallback.allowCapabilityChanges,
      "fallback.allowCapabilityChanges",
    );
    artifact = alternative.artifact;
  }

  let changes: CapabilityChange[] | undefined;
  for (const capability of capabilityKeys) {
    const to = artifact.capabilities[capability];
    if (!to && required?.includes(capability)) {
      return unavailable(requested, exact, {
        code: "required-capability-unavailable",
        capability,
      });
    }
    if (!fallback) continue;
    const from = fallback.requestedCapabilities[capability];
    if (from === to) continue;
    if (!fallback.allowCapabilityChanges.includes(capability)) {
      return unavailable(requested, exact, {
        code: "capability-change-not-allowed",
        capability,
        from,
        to,
      });
    }
    (changes ??= []).push({ capability, from, to });
  }

  return {
    status: "resolved",
    mode: fallback ? "fallback" : "exact",
    requested,
    selected: fallback?.request ?? requested,
    artifact,
    capabilityChanges: changes ?? empty,
  };
}
