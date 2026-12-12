import { authoredCatalog, type AuthoredSpecimenRecord } from "./catalog.js";
import {
  lookupIdentityRoute,
  readIdentityRegister,
  validateIdentityRegisterTransition,
  type IdentityRegister,
  type SpecimenTaxonomicIdentity,
} from "./index.js";

type Sha256 = (bytes: Uint8Array) => string;
const hexDigest = /^[0-9a-f]{64}$/;
const wfoIdentifier = /^wfo-[0-9]{10}$/;
const gitDigest = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;

function record(
  value: unknown,
  keys: readonly string[],
  field: string,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`${field}: expected record`);
  }
  const fields = Object.keys(value);
  if (
    fields.length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key))
  ) {
    throw new TypeError(`${field}: unexpected or missing fields`);
  }
  return value as Record<string, unknown>;
}

function exactText(value: unknown, field: string): string {
  if (
    typeof value !== "string" ||
    !value ||
    value.trim() !== value ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new TypeError(`${field}: expected exact nonempty string`);
  }
  return value;
}

function digest(value: unknown, field: string): string {
  if (typeof value !== "string" || !hexDigest.test(value)) {
    throw new TypeError(`${field}: expected lowercase SHA-256`);
  }
  return value;
}

/** The producer emits UTF-8 JSON with ASCII escapes. No platform text codec is required. */
function asciiJson(
  bytes: Uint8Array,
  maximumBytes: number,
  field: string,
): unknown {
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.length < 1 ||
    bytes.length > maximumBytes
  ) {
    throw new TypeError(`${field}: invalid byte length`);
  }
  const pieces: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    const chunk = bytes.subarray(offset, offset + 8192);
    if (chunk.some((byte) => byte > 127))
      throw new TypeError(`${field}: expected ASCII-escaped JSON bytes`);
    pieces.push(String.fromCharCode(...chunk));
  }
  try {
    return JSON.parse(pieces.join(""));
  } catch {
    throw new TypeError(`${field}: invalid JSON bytes`);
  }
}

export interface TargetSource {
  readonly authority: "WFO";
  readonly version: string;
  readonly archiveSha256: string;
  readonly documentSha256: string;
}

interface TargetMember {
  readonly taxonId: string;
  readonly rank: string;
}

export interface TaxonomyTarget extends TargetMember {
  readonly kind: "taxonomy-target";
  readonly source: TargetSource;
  readonly implemented: false;
  readonly downloadable: false;
}

/** Explicit opt-in to source data. The private package never loads a target index itself. */
export function readTargetCatalog(
  bytes: Uint8Array,
  trust: {
    readonly source: TargetSource;
    readonly count: number;
    readonly membershipSha256: string;
    readonly sha256: Sha256;
  },
) {
  const data = record(
    asciiJson(bytes, 64 * 1024 * 1024, "target index"),
    ["schema", "source", "count", "membershipSha256", "targets"],
    "target index",
  );
  if (data.schema !== "lc-tax003-target-index/1")
    throw new TypeError("target index: unsupported schema");
  const origin = record(
    data.source,
    ["authority", "version", "archiveSha256", "documentSha256"],
    "target source",
  );
  const source = Object.freeze({
    authority: "WFO" as const,
    version: exactText(origin.version, "target source version"),
    archiveSha256: digest(origin.archiveSha256, "target source archive"),
    documentSha256: digest(origin.documentSha256, "target source document"),
  });
  if (
    origin.authority !== "WFO" ||
    trust.source.authority !== "WFO" ||
    source.version !== trust.source.version ||
    source.archiveSha256 !== trust.source.archiveSha256 ||
    source.documentSha256 !== trust.source.documentSha256
  ) {
    throw new TypeError(
      "target source does not match the supplied provenance pins",
    );
  }
  const membershipSha256 = digest(
    data.membershipSha256,
    "target membership digest",
  );
  const count = data.count;
  if (
    typeof count !== "number" ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count > 1_000_000 ||
    !Array.isArray(data.targets) ||
    count !== data.targets.length
  ) {
    throw new TypeError(
      "target index count does not match the supplied members",
    );
  }
  let previous = "";
  const lines: string[] = [];
  const members: TargetMember[] = [];
  for (const input of data.targets) {
    const entry = record(input, ["taxonId", "rank"], "target row");
    const taxonId = exactText(entry.taxonId, "target taxonId");
    const rank = exactText(entry.rank, "target rank");
    // WFO identifiers are ASCII. Exact string order is therefore byte order.
    if (!wfoIdentifier.test(taxonId))
      throw new TypeError("target taxonId is outside WFO identifier grammar");
    if (taxonId <= previous)
      throw new TypeError("target members must be in strict ordinal ID order");
    if (!/^[\x20-\x7e]{1,128}$/.test(rank))
      throw new TypeError(
        "target rank is outside the supported printable ASCII form",
      );
    previous = taxonId;
    lines.push(`${taxonId}\t${rank}\n`);
    members.push(Object.freeze({ taxonId, rank }));
  }
  const witness = lines.join("");
  const ascii = new Uint8Array(witness.length);
  for (let index = 0; index < witness.length; index++)
    ascii[index] = witness.charCodeAt(index);
  if (
    digest(trust.sha256(ascii), "computed target membership digest") !==
    membershipSha256
  ) {
    throw new TypeError("target membership digest mismatch");
  }

  if (
    trust.count !== count ||
    digest(trust.membershipSha256, "trusted target membership digest") !==
      membershipSha256
  ) {
    throw new TypeError(
      "target index does not match the separately trusted membership pins",
    );
  }

  const lookup = (taxonId: string): TaxonomyTarget | null => {
    if (!wfoIdentifier.test(taxonId)) return null;
    let lower = 0;
    let upper = members.length - 1;
    while (lower <= upper) {
      const index = (lower + upper) >>> 1;
      const entry = members[index]!;
      if (entry.taxonId === taxonId)
        return Object.freeze({
          kind: "taxonomy-target",
          ...entry,
          source,
          implemented: false,
          downloadable: false,
        });
      if (entry.taxonId < taxonId) lower = index + 1;
      else upper = index - 1;
    }
    return null;
  };
  return Object.freeze({
    kind: "target-inventory" as const,
    source,
    count,
    membershipSha256,
    members: Object.freeze(members),
    lookup,
  });
}

export interface ReviewedIdentityBinding {
  readonly slug: string;
  readonly specimenId: string;
}

export interface AuthoredIdentity {
  readonly specimenId: string;
  readonly revision: number;
  readonly taxonomicIdentity: SpecimenTaxonomicIdentity;
}

export type AuthoredLookup =
  | {
      readonly status: "authored";
      readonly via: "canonical" | "historical-alias";
      readonly record: AuthoredSpecimenRecord;
      readonly identity: AuthoredIdentity | null;
    }
  | {
      readonly status: "ambiguous-alias";
      readonly candidates: readonly string[];
    }
  | { readonly status: "unbound-alias"; readonly specimenId: string }
  | { readonly status: "not-found" };

export interface AuthoredCatalogView {
  readonly kind: "authored-catalog";
  readonly sourceRevision: string | null;
  readonly entries: readonly AuthoredSpecimenRecord[];
  readonly lookup: (route: string) => AuthoredLookup;
}

const checkedAuthoredViews = new WeakSet<AuthoredCatalogView>();

/** Identity is separate, opt-in reviewed evidence. Names or candidate IDs never create a binding. */
export function createAuthoredCatalog(
  catalog: readonly AuthoredSpecimenRecord[] = authoredCatalog,
  evidence?: {
    readonly register: unknown;
    readonly previous?: unknown;
    readonly bindings: readonly ReviewedIdentityBinding[];
    readonly sourceRevision?: string;
  },
): AuthoredCatalogView {
  const rows = new Map<string, AuthoredSpecimenRecord>();
  for (const input of catalog) {
    const slug = exactText(input.slug, "authored slug");
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      input.kind !== "authored" ||
      input.entrypoint.kind !== "legacy-v1-module"
    )
      throw new TypeError("invalid authored catalog row");
    if (rows.has(slug)) throw new TypeError(`duplicate authored slug: ${slug}`);
    rows.set(
      slug,
      Object.freeze({
        kind: "authored",
        slug,
        displayName: exactText(input.displayName, "authored display name"),
        authoredScientificLabel: exactText(
          input.authoredScientificLabel,
          "authored scientific label",
        ),
        authoredFamilyLabel: exactText(
          input.authoredFamilyLabel,
          "authored family label",
        ),
        entrypoint: Object.freeze({
          kind: "legacy-v1-module",
          path: exactText(input.entrypoint.path, "opaque authored locator"),
          exportName: exactText(
            input.entrypoint.exportName,
            "authored locator export",
          ),
        }),
      }),
    );
  }
  const bindings = new Map<string, AuthoredIdentity>();
  const routesById = new Map<string, string>();
  let register: IdentityRegister | undefined;
  if (evidence) {
    register =
      evidence.previous === undefined
        ? readIdentityRegister(evidence.register)
        : validateIdentityRegisterTransition(
            evidence.previous,
            evidence.register,
          );
    if (register.aliases.status === "declared") {
      for (const item of register.aliases.rows) {
        if (rows.has(item.alias))
          throw new TypeError(
            `historical alias shadows canonical authored slug: ${item.alias}`,
          );
      }
    }
    for (const { slug, specimenId } of evidence.bindings) {
      if (bindings.has(slug) || routesById.has(specimenId))
        throw new TypeError("duplicate reviewed binding");
      const found = lookupIdentityRoute(register, slug);
      const envelope = register.records.find(
        (row) =>
          row.kind === "authored-specimen" &&
          row.history.specimen.id === specimenId,
      );
      if (
        !rows.has(slug) ||
        found.status !== "canonical" ||
        found.specimenId !== specimenId ||
        envelope?.kind !== "authored-specimen"
      ) {
        throw new TypeError(`no exact canonical reviewed binding for ${slug}`);
      }
      bindings.set(
        slug,
        Object.freeze({
          specimenId,
          revision: envelope.history.revision,
          taxonomicIdentity: envelope.identity,
        }),
      );
      routesById.set(specimenId, slug);
    }
  }

  const lookup = (route: string): AuthoredLookup => {
    const canonical = rows.get(route);
    if (canonical)
      return Object.freeze({
        status: "authored",
        via: "canonical",
        record: canonical,
        identity: bindings.get(route) ?? null,
      });
    if (!register) return Object.freeze({ status: "not-found" });
    const historical = lookupIdentityRoute(register, route);
    if (historical.status === "ambiguous") {
      return Object.freeze({
        status: "ambiguous-alias",
        candidates: historical.candidates,
      });
    }
    if (historical.status !== "resolved")
      return Object.freeze({ status: "not-found" });
    const bound = routesById.get(historical.specimenId);
    if (!bound)
      return Object.freeze({
        status: "unbound-alias",
        specimenId: historical.specimenId,
      });
    return Object.freeze({
      status: "authored",
      via: "historical-alias",
      record: rows.get(bound)!,
      identity: bindings.get(bound)!,
    });
  };
  const sourceRevision: unknown = evidence?.sourceRevision ?? null;
  if (
    sourceRevision !== null &&
    (typeof sourceRevision !== "string" || !gitDigest.test(sourceRevision))
  )
    throw new TypeError(
      "authored sourceRevision must be an exact source digest",
    );
  const output: AuthoredCatalogView = Object.freeze({
    kind: "authored-catalog",
    sourceRevision,
    entries: Object.freeze([...rows.values()]),
    lookup,
  });
  checkedAuthoredViews.add(output);
  return output;
}

const releaseFields = [
  "sourceRevision",
  "compilerVersion",
  "artifactVersion",
  "profile",
  "rightsReceipt",
  "channel",
] as const;
type ReleaseField = (typeof releaseFields)[number];
type ReleaseContext = { readonly [Field in ReleaseField]: string };

export interface ReleaseApproval extends ReleaseContext {
  readonly status: "approved";
  readonly manifestSha256: string;
}

export interface PublishedArtifact extends ReleaseContext {
  readonly kind: "published-artifact";
  readonly slug: string;
  readonly specimenId: string;
  readonly identityRevision: number;
  readonly artifactSha256: string;
  readonly artifactByteLength: number;
  readonly manifestSha256: string;
}

/** Project only a separately trusted approval and byte-matched artifact; this does not publish a file. */
export function resolveApprovedRelease(input: {
  readonly authored: AuthoredCatalogView;
  readonly manifestBytes: Uint8Array;
  readonly artifactBytes: Uint8Array;
  readonly approval?: ReleaseApproval;
  readonly sha256: Sha256;
}): PublishedArtifact {
  const { approval, artifactBytes, authored, manifestBytes, sha256 } = input;
  if (approval?.status !== "approved")
    throw new TypeError("separate release approval is required");
  if (!checkedAuthoredViews.has(authored))
    throw new TypeError("verified authored identity projection is required");
  const manifest = record(
    asciiJson(manifestBytes, 16 * 1024, "artifact manifest"),
    [
      "schema",
      "slug",
      "specimenId",
      "identityRevision",
      "artifactSha256",
      "artifactByteLength",
      ...releaseFields,
    ],
    "artifact manifest",
  );
  if (manifest.schema !== "lc-tax003-artifact-manifest/1")
    throw new TypeError("unsupported artifact manifest schema");
  const manifestSha256 = digest(
    approval.manifestSha256,
    "approved manifest digest",
  );
  if (
    digest(sha256(manifestBytes), "computed manifest digest") !== manifestSha256
  ) {
    throw new TypeError("manifest digest does not match the approved bytes");
  }

  const fields = {} as Record<ReleaseField, string>;
  for (const field of releaseFields) {
    fields[field] = exactText(manifest[field], field);
    if (fields[field] !== approval[field])
      throw new TypeError(
        `artifact manifest ${field} does not match separate approval`,
      );
  }
  if (!gitDigest.test(fields.sourceRevision))
    throw new TypeError("sourceRevision must be an exact source digest");
  const slug = exactText(manifest.slug, "artifact slug");
  const specimenId = exactText(manifest.specimenId, "artifact specimenId");
  const found = authored.lookup(slug);
  if (
    found.status !== "authored" ||
    found.via !== "canonical" ||
    found.identity?.specimenId !== specimenId ||
    found.identity.revision !== manifest.identityRevision
  ) {
    throw new TypeError(
      "artifact requires the exact verified authored identity and revision",
    );
  }
  if (authored.sourceRevision !== fields.sourceRevision) {
    throw new TypeError(
      "artifact sourceRevision does not match the reviewed authored snapshot",
    );
  }
  const artifactSha256 = digest(manifest.artifactSha256, "artifact digest");
  if (
    !(artifactBytes instanceof Uint8Array) ||
    artifactBytes.length < 1 ||
    manifest.artifactByteLength !== artifactBytes.length
  ) {
    throw new TypeError("artifact byte length does not match the manifest");
  }
  if (
    digest(sha256(artifactBytes), "computed artifact digest") !== artifactSha256
  ) {
    throw new TypeError("artifact digest does not match the manifest");
  }
  return Object.freeze({
    kind: "published-artifact",
    ...fields,
    slug,
    specimenId,
    identityRevision: found.identity.revision,
    artifactSha256,
    artifactByteLength: artifactBytes.length,
    manifestSha256,
  });
}

/** The actual LC authored inventory carries no approved release inputs. */
export const publishedArtifacts: readonly PublishedArtifact[] = Object.freeze(
  [],
);
