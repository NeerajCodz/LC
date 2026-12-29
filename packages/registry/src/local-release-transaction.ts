import { createHash } from "node:crypto";
import type { LocalObjectStore } from "./local-object-store.js";
import {
  parseRegistryRecords,
  type RegistryRecords,
} from "./manifest-schema.js";

export type LocalReleaseIdentity = {
  readonly sha256: string;
  readonly byteLength: number;
};

export type LocalReleasePointer = {
  read(): Promise<LocalReleaseIdentity | null>;
  /** Atomically compare both fields (or null) by value; only success changes the pointer. */
  compareAndSwap(
    expected: LocalReleaseIdentity | null,
    next: LocalReleaseIdentity,
  ): Promise<boolean>;
};

export type LocalReleaseTransaction = {
  stage(
    input: unknown,
    objects: ReadonlyMap<string, Uint8Array>,
    expected: LocalReleaseIdentity | null,
  ): Promise<LocalReleaseIdentity>;
  select(
    expected: LocalReleaseIdentity | null,
    next: LocalReleaseIdentity,
  ): Promise<void>;
  read(): Promise<RegistryRecords | null>;
};

const encoder = new TextEncoder();
// Retain a BOM so the JSON parser rejects it instead of silently stripping it.
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function snapshotIdentity({
  sha256,
  byteLength,
}: LocalReleaseIdentity): LocalReleaseIdentity {
  if (
    typeof sha256 !== "string" ||
    sha256.length !== 64 ||
    !/^[0-9a-f]{64}$/.test(sha256)
  ) {
    throw new TypeError(
      "Manifest identity requires a lowercase SHA-256 digest",
    );
  }
  if (!Number.isSafeInteger(byteLength) || byteLength < 1) {
    throw new TypeError(
      "Manifest identity requires a positive safe byte length",
    );
  }
  return Object.freeze({ sha256, byteLength });
}

function referencedObjects(records: RegistryRecords) {
  const references = new Map<string, LocalReleaseIdentity>();
  for (const {
    artifact: { sha256, byteLength },
  } of records.published) {
    const previous = references.get(sha256);
    if (previous === undefined) {
      references.set(sha256, { sha256, byteLength });
    } else if (previous.byteLength !== byteLength) {
      throw new Error(
        `Conflicting byte lengths for referenced object ${sha256}`,
      );
    }
  }
  return references;
}

/** @internal Validate bytes already verified against the manifest identity. */
export function parseCanonicalLocalReleaseManifest(
  bytes: Uint8Array,
  identity: LocalReleaseIdentity,
) {
  let input: unknown;
  let text: string;
  try {
    text = decoder.decode(bytes);
    input = JSON.parse(text);
  } catch (cause) {
    throw new Error(
      `Local release manifest ${identity.sha256} is not valid UTF-8 JSON`,
      { cause },
    );
  }
  const records = parseRegistryRecords(input);
  // The schema parser reconstructs every record in fixed field order and preserves array order.
  if (JSON.stringify(records) !== text) {
    throw new Error(
      `Local release manifest ${identity.sha256} is not canonical JSON`,
    );
  }
  return { records, references: referencedObjects(records) };
}

async function requireStored(
  store: LocalObjectStore,
  identity: LocalReleaseIdentity,
  kind: "manifest" | "object",
): Promise<Uint8Array> {
  // LocalObjectStore.read verifies the exact byte length and SHA-256.
  const bytes = await store.read(identity);
  if (bytes === null) {
    throw new Error(`Missing local release ${kind} ${identity.sha256}`);
  }
  return bytes;
}

/**
 * Uses two caller-owned, distinct immutable stores and an atomic local pointer.
 * This transaction is for synthetic records only: hashes and receipt bindings
 * verify consistency, not origin, approval, or permission to distribute.
 * Unselected immutable writes can be reused and are not pruned here.
 */
export function createLocalReleaseTransaction(options: {
  objects: LocalObjectStore;
  manifests: LocalObjectStore;
  pointer: LocalReleasePointer;
}): LocalReleaseTransaction {
  const { objects, manifests, pointer } = options;
  if (objects === manifests) {
    throw new Error(
      "Local releases require distinct object and manifest stores",
    );
  }

  async function readRelease(
    identity: LocalReleaseIdentity,
  ): Promise<RegistryRecords> {
    const bytes = await requireStored(manifests, identity, "manifest");
    const { records, references } = parseCanonicalLocalReleaseManifest(
      bytes,
      identity,
    );
    for (const address of references.values()) {
      await requireStored(objects, address, "object");
    }
    return records;
  }

  async function changePointer(
    expected: LocalReleaseIdentity | null,
    next: LocalReleaseIdentity,
  ): Promise<void> {
    if (!(await pointer.compareAndSwap(expected, next))) {
      throw new Error(
        "Local release pointer conflict: expected identity no longer matches",
      );
    }
  }

  return {
    async stage(input, inputObjects, expected) {
      const prior = expected === null ? null : snapshotIdentity(expected);
      const records = parseRegistryRecords(input);
      const references = referencedObjects(records);
      for (const sha256 of inputObjects.keys()) {
        if (!references.has(sha256)) {
          throw new Error(`Unexpected input object ${sha256}`);
        }
      }
      const transfers: { address: LocalReleaseIdentity; bytes: Uint8Array }[] =
        [];
      for (const address of references.values()) {
        const bytes = inputObjects.get(address.sha256);
        if (bytes === undefined) {
          throw new Error(`Missing input object ${address.sha256}`);
        }
        transfers.push({ address, bytes });
      }

      const manifest = encoder.encode(JSON.stringify(records));
      const next = Object.freeze({
        sha256: createHash("sha256").update(manifest).digest("hex"),
        byteLength: manifest.byteLength,
      });
      for (const { address, bytes } of transfers) {
        await objects.put(address, bytes);
        await requireStored(objects, address, "object");
      }
      await manifests.put(next, manifest);
      await requireStored(manifests, next, "manifest");
      await changePointer(prior, next);
      return next;
    },

    async select(expected, next) {
      const prior = expected === null ? null : snapshotIdentity(expected);
      const target = snapshotIdentity(next);
      await readRelease(target);
      await changePointer(prior, target);
    },

    async read() {
      const current = await pointer.read();
      return current === null ? null : readRelease(snapshotIdentity(current));
    },
  };
}
