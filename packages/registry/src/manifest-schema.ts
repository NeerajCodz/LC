const schema = "lc.registry-records/1";

const approvalStatuses = [
  "target",
  "draft",
  "authored",
  "anatomically-reviewed",
  "master-validated",
  "runtime-validated",
  "calibrated",
  "deprecated",
] as const;
const capabilityFields = [
  "master",
  "glb",
  "usd",
  "react",
  "bloom",
  "wind",
  "contact",
  "wilting",
] as const;
const checkFields = [
  "anatomy",
  "geometry",
  "optics",
  "animation",
  "importer",
  "performance",
  "license",
] as const;
const releaseFields = [
  "specimenId",
  "version",
  "profile",
  "profileRevision",
  "format",
  "variant",
  "masterRevision",
  "sourceCommit",
] as const;

type Check =
  | { readonly status: "pass" }
  | { readonly status: "not-applicable"; readonly reason: string };

export type ApprovalStatus = (typeof approvalStatuses)[number];
export type Capabilities = Readonly<
  Record<(typeof capabilityFields)[number], boolean>
>;
export type Checks = Readonly<Record<(typeof checkFields)[number], Check>>;

export interface TaxonomyTarget {
  readonly authority: string;
  readonly snapshot: string;
  readonly taxonId: string;
  readonly scientificName: string;
  readonly mapping:
    | { readonly status: "unresolved" }
    | { readonly status: "accepted"; readonly acceptedTaxonId: string };
}

export interface AuthoredSpecimen {
  readonly specimenId: string;
  readonly slug: string;
  readonly sourceCommit: string;
  readonly status: ApprovalStatus;
  readonly variants: readonly string[];
  readonly capabilities: Capabilities;
}

type ReleaseIdentity = Readonly<Record<(typeof releaseFields)[number], string>>;

interface ArtifactMetadata {
  readonly path: string;
  readonly sha256: string;
  readonly byteLength: number;
}

interface ReleaseReceipt extends ReleaseIdentity {
  readonly sha256: string;
  readonly byteLength: number;
  readonly checks: Checks;
}

export interface PublishedArtifact extends ReleaseIdentity {
  readonly artifact: ArtifactMetadata;
  readonly rights: { readonly license: string; readonly attribution: string };
  readonly receipt: ReleaseReceipt;
  readonly capabilities: Capabilities;
}

export interface RegistryRecords {
  readonly schema: typeof schema;
  readonly targets: readonly TaxonomyTarget[];
  readonly authored: readonly AuthoredSpecimen[];
  readonly published: readonly PublishedArtifact[];
}

function invalid(field: string, message: string): never {
  throw new TypeError(`${field}: ${message}`);
}

function ownDataValue(
  row: object,
  key: string | number,
  field: string,
): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(row, key);
  if (descriptor !== undefined && Object.hasOwn(descriptor, "value")) {
    return descriptor.value;
  }
  const entry = typeof key === "number";
  const path = entry ? `${field}[${key}]` : `${field}.${key}`;
  if (descriptor === undefined) {
    invalid(path, entry ? "missing entry" : "missing field");
  }
  invalid(path, "expected a data property, not an accessor");
}

function exactFields(
  row: Record<string, unknown>,
  keys: readonly string[],
  field: string,
): void {
  for (const key of keys) {
    ownDataValue(row, key, field);
  }
  const actual = Reflect.ownKeys(row);
  if (actual.length !== keys.length) {
    for (const key of actual) {
      if (typeof key !== "string" || !keys.includes(key)) {
        invalid(field, `unsupported field ${String(key)}`);
      }
    }
  }
}

function record(
  value: unknown,
  field: string,
  keys?: readonly string[],
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid(field, "expected record");
  }
  const row = value as Record<string, unknown>;
  if (keys !== undefined) exactFields(row, keys, field);
  return row;
}

function array<T>(
  value: unknown,
  field: string,
  parseEntry: (entry: unknown, field: string) => T,
): readonly T[] {
  if (!Array.isArray(value)) invalid(field, "expected array");
  const parsed: T[] = [];
  const length = value.length;
  for (let index = 0; index < length; index++) {
    const entry = ownDataValue(value, index, field);
    parsed.push(parseEntry(entry, `${field}[${index}]`));
  }
  if (Reflect.ownKeys(value).length !== length + 1) {
    invalid(field, "unsupported array property");
  }
  return Object.freeze(parsed);
}

function exactText(value: unknown, field: string): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.trim() !== value ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    invalid(field, "expected exact nonempty string");
  }
  return value;
}

const gitDigest = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const sha256Digest = /^[0-9a-f]{64}$/;
const exampleDigest =
  /^(?:([0-9a-f])\1+|(?:0123456789abcdef)+|(?:1234567890abcdef)+|(?:deadbeef)+|(?:cafebabe)+)$/;

function digest(value: unknown, field: string, pattern: RegExp): string {
  const text = exactText(value, field);
  if (!pattern.test(text) || exampleDigest.test(text)) {
    invalid(
      field,
      "expected a lowercase hexadecimal digest, not a placeholder",
    );
  }
  return text;
}

function parseCapabilities(value: unknown, field: string): Capabilities {
  const row = record(value, field, capabilityFields);
  const capabilities = {} as Record<(typeof capabilityFields)[number], boolean>;
  for (const key of capabilityFields) {
    const flag = row[key];
    if (typeof flag !== "boolean")
      invalid(`${field}.${key}`, "expected boolean");
    capabilities[key] = flag;
  }
  return Object.freeze(capabilities);
}

function parseCheck(value: unknown, field: string): Check {
  const row = record(value, field);
  switch (ownDataValue(row, "status", field)) {
    case "pass":
      exactFields(row, ["status"], field);
      return Object.freeze({ status: "pass" });
    case "not-applicable":
      exactFields(row, ["status", "reason"], field);
      return Object.freeze({
        status: "not-applicable",
        reason: exactText(row.reason, `${field}.reason`),
      });
    default:
      invalid(`${field}.status`, "expected pass or not-applicable");
  }
}

function parseChecks(value: unknown, field: string): Checks {
  const row = record(value, field, checkFields);
  const checks = {} as Record<(typeof checkFields)[number], Check>;
  for (const key of checkFields) {
    checks[key] = parseCheck(row[key], `${field}.${key}`);
  }
  return Object.freeze(checks);
}

function parseMapping(
  value: unknown,
  field: string,
): TaxonomyTarget["mapping"] {
  const row = record(value, field);
  switch (ownDataValue(row, "status", field)) {
    case "unresolved":
      exactFields(row, ["status"], field);
      return Object.freeze({ status: "unresolved" });
    case "accepted":
      exactFields(row, ["status", "acceptedTaxonId"], field);
      return Object.freeze({
        status: "accepted",
        acceptedTaxonId: exactText(
          row.acceptedTaxonId,
          `${field}.acceptedTaxonId`,
        ),
      });
    default:
      invalid(`${field}.status`, "expected unresolved or accepted");
  }
}

function parseTarget(value: unknown, field: string): TaxonomyTarget {
  const row = record(value, field, [
    "authority",
    "snapshot",
    "taxonId",
    "scientificName",
    "mapping",
  ]);
  return Object.freeze({
    authority: exactText(row.authority, `${field}.authority`),
    snapshot: exactText(row.snapshot, `${field}.snapshot`),
    taxonId: exactText(row.taxonId, `${field}.taxonId`),
    scientificName: exactText(row.scientificName, `${field}.scientificName`),
    mapping: parseMapping(row.mapping, `${field}.mapping`),
  });
}

function unique(
  keys: Set<string>,
  key: string,
  field: string,
  kind: string,
): void {
  if (keys.has(key)) invalid(field, `duplicate ${kind}`);
  keys.add(key);
}

function parseAuthored(value: unknown, field: string): AuthoredSpecimen {
  const row = record(value, field, [
    "specimenId",
    "slug",
    "sourceCommit",
    "status",
    "variants",
    "capabilities",
  ]);
  const status = approvalStatuses.find((candidate) => candidate === row.status);
  if (status === undefined || status === "target") {
    invalid(`${field}.status`, "expected an authored approval status");
  }
  const variantKeys = new Set<string>();
  const variants = array(row.variants, `${field}.variants`, (value, field) => {
    const variant = exactText(value, field);
    unique(variantKeys, variant, field, "variant");
    return variant;
  });
  return Object.freeze({
    specimenId: exactText(row.specimenId, `${field}.specimenId`),
    slug: exactText(row.slug, `${field}.slug`),
    sourceCommit: digest(row.sourceCommit, `${field}.sourceCommit`, gitDigest),
    status,
    variants,
    capabilities: parseCapabilities(row.capabilities, `${field}.capabilities`),
  });
}

function parseArtifact(value: unknown, field: string): ArtifactMetadata {
  const row = record(value, field, ["path", "sha256", "byteLength"]);
  const pathField = `${field}.path`;
  const path = exactText(row.path, pathField);
  if (/[\\:<>"|?*#%]/.test(path)) {
    invalid(pathField, "expected a portable relative artifact path");
  }
  for (const segment of path.split("/")) {
    if (
      segment.length === 0 ||
      /[. ]$/.test(segment) ||
      /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(segment)
    ) {
      invalid(pathField, "expected a portable relative artifact path");
    }
  }
  const byteLength = row.byteLength;
  if (
    typeof byteLength !== "number" ||
    !Number.isSafeInteger(byteLength) ||
    byteLength < 1
  ) {
    invalid(`${field}.byteLength`, "expected a positive safe integer");
  }
  return Object.freeze({
    path,
    sha256: digest(row.sha256, `${field}.sha256`, sha256Digest),
    byteLength,
  });
}

function parseReceipt(
  value: unknown,
  field: string,
  release: ReleaseIdentity,
  artifact: ArtifactMetadata,
): ReleaseReceipt {
  const row = record(value, field, [
    ...releaseFields,
    "sha256",
    "byteLength",
    "checks",
  ]);
  for (const key of releaseFields) {
    if (row[key] !== release[key])
      invalid(`${field}.${key}`, "does not match release");
  }
  for (const key of ["sha256", "byteLength"] as const) {
    if (row[key] !== artifact[key])
      invalid(`${field}.${key}`, "does not match artifact");
  }
  return Object.freeze({
    ...release,
    sha256: artifact.sha256,
    byteLength: artifact.byteLength,
    checks: parseChecks(row.checks, `${field}.checks`),
  });
}

function parsePublished(value: unknown, field: string): PublishedArtifact {
  const row = record(value, field, [
    ...releaseFields,
    "artifact",
    "rights",
    "receipt",
    "capabilities",
  ]);
  const release = {} as Record<(typeof releaseFields)[number], string>;
  for (const key of releaseFields) {
    const keyField = `${field}.${key}`;
    if (key === "sourceCommit") {
      release[key] = digest(row[key], keyField, gitDigest);
    } else if (key === "masterRevision") {
      release[key] = digest(row[key], keyField, sha256Digest);
    } else {
      release[key] = exactText(row[key], keyField);
    }
  }
  const artifact = parseArtifact(row.artifact, `${field}.artifact`);
  const rightsField = `${field}.rights`;
  const rights = record(row.rights, rightsField, ["license", "attribution"]);
  return Object.freeze({
    ...release,
    artifact,
    rights: Object.freeze({
      license: exactText(rights.license, `${rightsField}.license`),
      attribution: exactText(rights.attribution, `${rightsField}.attribution`),
    }),
    receipt: parseReceipt(row.receipt, `${field}.receipt`, release, artifact),
    capabilities: parseCapabilities(row.capabilities, `${field}.capabilities`),
  });
}

/**
 * Checks record structure and internal bindings, then returns an immutable snapshot.
 * Does not verify files, approve rights or releases, or validate R2 bounds, tools, or dates.
 */
export function parseRegistryRecords(input: unknown): RegistryRecords {
  const row = record(input, "registry", [
    "schema",
    "targets",
    "authored",
    "published",
  ]);
  if (row.schema !== schema) invalid("registry.schema", "unsupported schema");

  const targetKeys = new Set<string>();
  const targets = array(row.targets, "registry.targets", (value, field) => {
    const target = parseTarget(value, field);
    const { authority, snapshot, taxonId } = target;
    unique(
      targetKeys,
      `${authority}\0${snapshot}\0${taxonId}`,
      field,
      "taxonomy target",
    );
    return target;
  });

  const authoredById = new Map<string, AuthoredSpecimen>();
  const slugKeys = new Set<string>();
  const authored = array(row.authored, "registry.authored", (value, field) => {
    const specimen = parseAuthored(value, field);
    if (authoredById.has(specimen.specimenId)) {
      invalid(`${field}.specimenId`, "duplicate specimen ID");
    }
    authoredById.set(specimen.specimenId, specimen);
    unique(slugKeys, specimen.slug, `${field}.slug`, "authored slug");
    return specimen;
  });

  const releaseKeys = new Set<string>();
  const published = array(
    row.published,
    "registry.published",
    (value, field) => {
      const release = parsePublished(value, field);
      const { specimenId, version, profile, profileRevision, format, variant } =
        release;
      const specimen = authoredById.get(specimenId);
      if (specimen === undefined)
        invalid(`${field}.specimenId`, "unknown authored specimen ID");
      // A historical release pins its own source commit, not the current authored commit.
      if (!specimen.variants.includes(variant)) {
        invalid(
          `${field}.variant`,
          "variant not declared by authored specimen",
        );
      }
      unique(
        releaseKeys,
        `${specimenId}\0${version}\0${profile}\0${profileRevision}\0${format}\0${variant}`,
        field,
        "release selector",
      );
      return release;
    },
  );

  return Object.freeze({ schema, targets, authored, published });
}
