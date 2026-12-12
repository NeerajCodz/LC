/**
 * Provisional, renderer-independent identity history. This is an append-only
 * record API, not an authority resolver, evidence grader or canonical schema.
 */
export interface SpecimenIdentity {
  readonly id: string;
  readonly slug: string;
}

export interface TaxonSource {
  readonly authority: string;
  readonly version: string;
  readonly identifier: string;
}

/** A source's attributed statement; storing it does not certify its truth. */
export interface TaxonAssertion {
  readonly id: string;
  readonly source: TaxonSource;
  readonly statement: string;
  readonly provenance: string;
}

export interface UnresolvedConflict {
  readonly id: string;
  readonly assertions: readonly string[];
  readonly status: 'unresolved';
  readonly reason: string;
}

/** An opaque prior artifact reference, not proof of an available download. */
export interface AssetReference {
  readonly id: string;
  readonly specimen: string;
  readonly specimenRevision: number;
  readonly revision: string;
}

export interface IdentityAdditions {
  readonly assertions: readonly TaxonAssertion[];
  readonly conflicts: readonly UnresolvedConflict[];
  readonly assets: readonly AssetReference[];
}

export interface IdentitySnapshot extends IdentityAdditions {
  readonly revision: number;
  readonly specimen: SpecimenIdentity;
}

type RecordValue = Record<string, unknown>;

function requireValue(condition: unknown, path: string, reason: string): asserts condition {
  if (!condition) throw new TypeError(`${path}: ${reason}`);
}

/** Exact plain-data fields prevent renderer state or accessors being accepted. */
function record(value: unknown, fields: readonly string[], path: string): RecordValue {
  requireValue(typeof value === 'object' && value !== null && !Array.isArray(value), path, 'expected a data record');
  const prototype: unknown = Object.getPrototypeOf(value);
  requireValue(prototype === Object.prototype || prototype === null, path, 'expected a plain data record');
  const keys = Reflect.ownKeys(value);
  requireValue(keys.length === fields.length && keys.every(key => typeof key === 'string' && fields.includes(key)), path, 'unexpected or missing fields');
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    requireValue(descriptor && 'value' in descriptor && descriptor.enumerable, `${path}.${String(key)}`, 'expected an enumerable data field');
  }
  return value as RecordValue;
}

function text(value: unknown, path: string): string {
  requireValue(typeof value === 'string' && value.trim().length > 0, path, 'expected nonempty text');
  return value;
}

function revision(value: unknown, path: string): number {
  requireValue(typeof value === 'number' && Number.isSafeInteger(value) && value > 0, path, 'expected a positive safe integer');
  return value;
}

function list<T>(value: unknown, parse: (item: unknown, path: string) => T, path: string): readonly T[] {
  requireValue(Array.isArray(value), path, 'expected a list');
  requireValue(Object.getPrototypeOf(value) === Array.prototype, path, 'expected a plain list');
  // Reject sparse arrays, hidden properties and accessors before reading entries.
  requireValue(Reflect.ownKeys(value).length === value.length + 1, path, 'expected a dense data list');
  const output: T[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    requireValue(descriptor && 'value' in descriptor && descriptor.enumerable, `${path}[${index}]`, 'expected a data entry');
    output.push(parse(descriptor.value, `${path}[${index}]`));
  }
  return Object.freeze(output);
}

function specimen(value: unknown, path: string): SpecimenIdentity {
  const item = record(value, ['id', 'slug'], path);
  return Object.freeze({ id: text(item.id, `${path}.id`), slug: text(item.slug, `${path}.slug`) });
}

function source(value: unknown, path: string): TaxonSource {
  const item = record(value, ['authority', 'version', 'identifier'], path);
  return Object.freeze({
    authority: text(item.authority, `${path}.authority`),
    version: text(item.version, `${path}.version`),
    identifier: text(item.identifier, `${path}.identifier`),
  });
}

function assertion(value: unknown, path: string): TaxonAssertion {
  const item = record(value, ['id', 'source', 'statement', 'provenance'], path);
  return Object.freeze({
    id: text(item.id, `${path}.id`),
    source: source(item.source, `${path}.source`),
    statement: text(item.statement, `${path}.statement`),
    provenance: text(item.provenance, `${path}.provenance`),
  });
}

function conflict(value: unknown, path: string): UnresolvedConflict {
  const item = record(value, ['id', 'assertions', 'status', 'reason'], path);
  const assertions = list(item.assertions, text, `${path}.assertions`);
  requireValue(assertions.length >= 2 && new Set(assertions).size === assertions.length, `${path}.assertions`, 'expected at least two distinct assertion IDs');
  requireValue(item.status === 'unresolved', `${path}.status`, 'only unresolved conflicts are supported');
  return Object.freeze({
    id: text(item.id, `${path}.id`), assertions, status: 'unresolved', reason: text(item.reason, `${path}.reason`),
  });
}

function asset(value: unknown, path: string): AssetReference {
  const item = record(value, ['id', 'specimen', 'specimenRevision', 'revision'], path);
  return Object.freeze({
    id: text(item.id, `${path}.id`),
    specimen: text(item.specimen, `${path}.specimen`),
    specimenRevision: revision(item.specimenRevision, `${path}.specimenRevision`),
    revision: text(item.revision, `${path}.revision`),
  });
}

function additions(item: RecordValue, path: string): IdentityAdditions {
  return {
    assertions: list(item.assertions, assertion, `${path}.assertions`),
    conflicts: list(item.conflicts, conflict, `${path}.conflicts`),
    assets: list(item.assets, asset, `${path}.assets`),
  };
}

/**
 * Validate and detach an external snapshot. Returns a deeply frozen copy.
 * No names, identifiers, provenance or source versions are inferred/normalized.
 */
export function readIdentitySnapshot(value: unknown): IdentitySnapshot {
  const item = record(value, ['revision', 'specimen', 'assertions', 'conflicts', 'assets'], 'snapshot');
  const result: IdentitySnapshot = {
    revision: revision(item.revision, 'snapshot.revision'),
    specimen: specimen(item.specimen, 'snapshot.specimen'),
    ...additions(item, 'snapshot'),
  };
  const ids = new Set([result.specimen.id]);
  for (const field of ['assertions', 'conflicts', 'assets'] as const) {
    for (const entry of result[field]) {
      requireValue(!ids.has(entry.id), `snapshot.${field}`, `duplicate record ID: ${entry.id}`);
      ids.add(entry.id);
    }
  }
  const assertionIds = new Set(result.assertions.map(entry => entry.id));
  for (const entry of result.conflicts) {
    requireValue(entry.assertions.every(id => assertionIds.has(id)), 'snapshot.conflicts', 'conflict refers to a missing assertion');
  }
  for (const entry of result.assets) {
    requireValue(entry.specimen === result.specimen.id, 'snapshot.assets', 'asset refers to a different specimen');
    requireValue(entry.specimenRevision <= result.revision, 'snapshot.assets', 'asset source revision is in the future');
  }
  return Object.freeze(result);
}

/** A new authored identity with no asserted taxon, conflict or artifact. */
export function createIdentitySnapshot(value: unknown): IdentitySnapshot {
  return readIdentitySnapshot({ revision: 1, specimen: value, assertions: [], conflicts: [], assets: [] });
}

/**
 * Check two stored snapshots without silently rewriting prior records.
 * Gaps in revision numbers are allowed; this does not certify missing history.
 */
export function validateIdentityTransition(previous: unknown, current: unknown): IdentitySnapshot {
  const before = readIdentitySnapshot(previous);
  const after = readIdentitySnapshot(current);
  requireValue(after.revision > before.revision, 'transition.revision', 'revision must increase');
  requireValue(after.specimen.id === before.specimen.id && after.specimen.slug === before.specimen.slug, 'transition.specimen', 'stable ID and slug must not change');
  for (const field of ['assertions', 'conflicts', 'assets'] as const) {
    const byId = new Map(after[field].map(entry => [entry.id, entry]));
    for (const entry of before[field]) {
      // Parsers emit a fixed field order; equality ignores caller key order but
      // preserves all record values, including historical conflict-link order.
      requireValue(JSON.stringify(byId.get(entry.id)) === JSON.stringify(entry), `transition.${field}`, `historical record was removed or rewritten: ${entry.id}`);
    }
  }
  return after;
}

/** Add records in one atomic revision. Failure never mutates either argument. */
export function appendIdentityRevision(previous: unknown, value: unknown): IdentitySnapshot {
  const before = readIdentitySnapshot(previous);
  requireValue(before.revision < Number.MAX_SAFE_INTEGER, 'transition.revision', 'revision counter exhausted');
  const delta = additions(record(value, ['assertions', 'conflicts', 'assets'], 'additions'), 'additions');
  return readIdentitySnapshot({
    revision: before.revision + 1,
    specimen: before.specimen,
    assertions: [...before.assertions, ...delta.assertions],
    conflicts: [...before.conflicts, ...delta.conflicts],
    assets: [...before.assets, ...delta.assets],
  });
}

/** Query one exact source-local treatment; different releases stay distinct. */
export function findSourceAssertions(snapshot: unknown, value: unknown): readonly TaxonAssertion[] {
  const current = readIdentitySnapshot(snapshot);
  const match = source(value, 'source');
  return Object.freeze(current.assertions.filter(entry =>
    entry.source.authority === match.authority && entry.source.version === match.version && entry.source.identifier === match.identifier,
  ));
}

/** Draft format discriminator, not a package release or schema migration. */
export const IDENTITY_ENVELOPE_SCHEMA = "lc-taxonomy-identity-envelope/1";

/** Dates recorded by a repository must never masquerade as dataset releases. */
export type SourceVersionMeaning =
  "dataset-release" | "repository-documented-review-date" | "synthetic-release";

/** Names are qualified by their enclosing treatment's exact source triple. */
export type SourceSynonyms =
  | { readonly status: "unknown"; readonly reason: string }
  | { readonly status: "known"; readonly names: readonly string[] };

export interface QualifiedNameTreatment {
  readonly source: TaxonSource;
  readonly versionMeaning: SourceVersionMeaning;
  readonly acceptedName: string;
  readonly synonyms: SourceSynonyms;
  readonly provenance: string;
}

/** An attributed source treatment, not a globally accepted specimen identity. */
export interface StructuredTaxonTreatment extends QualifiedNameTreatment {
  readonly id: string;
  readonly assertion: string;
}

export type SpecimenTaxonomicIdentity =
  | { readonly status: "unresolved"; readonly reason: string }
  | { readonly status: "conflicted"; readonly conflicts: readonly string[] }
  | {
      readonly status: "source-qualified";
      readonly treatments: readonly string[];
    };

export interface AuthoredSpecimenEnvelope {
  readonly schema: typeof IDENTITY_ENVELOPE_SCHEMA;
  readonly kind: "authored-specimen";
  readonly history: IdentitySnapshot;
  readonly treatments: readonly StructuredTaxonTreatment[];
  readonly identity: SpecimenTaxonomicIdentity;
}

/** An inventory intention. It cannot carry a specimen, asset or download. */
export interface TaxonomyTargetEnvelope {
  readonly schema: typeof IDENTITY_ENVELOPE_SCHEMA;
  readonly kind: "taxonomy-target";
  readonly id: string;
  readonly treatment: QualifiedNameTreatment;
  readonly implemented: false;
  readonly downloadable: false;
}

export type IdentityEnvelope =
  AuthoredSpecimenEnvelope | TaxonomyTargetEnvelope;

const treatmentFields = [
  "source",
  "versionMeaning",
  "acceptedName",
  "synonyms",
  "provenance",
] as const;

/** Inspect a data discriminator without evaluating a caller's getter. */
function dataTag(value: unknown, key: string, path: string): unknown {
  requireValue(
    typeof value === "object" && value !== null,
    path,
    "expected a data record",
  );
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  requireValue(
    descriptor && "value" in descriptor && descriptor.enumerable,
    path,
    `expected a data ${key}`,
  );
  return descriptor.value;
}

function sameSource(a: TaxonSource, b: TaxonSource): boolean {
  return (
    a.authority === b.authority &&
    a.version === b.version &&
    a.identifier === b.identifier
  );
}

function uniqueLinks(value: unknown, path: string): readonly string[] {
  const values = list(value, text, path);
  requireValue(
    values.length > 0 && new Set(values).size === values.length,
    path,
    "expected distinct nonempty links",
  );
  return values;
}

function versionMeaning(
  value: unknown,
  version: string,
  path: string,
): SourceVersionMeaning {
  requireValue(
    value === "dataset-release" ||
      value === "repository-documented-review-date" ||
      value === "synthetic-release",
    path,
    "unknown source version meaning",
  );
  if (value === "repository-documented-review-date") {
    requireValue(
      /^\d{4}-\d{2}-\d{2}$/.test(version),
      path,
      "expected YYYY-MM-DD review date",
    );
    const [year = 0, month = 0, day = 0] = version.split("-").map(Number);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    requireValue(
      year > 0 && day > 0 && day <= (days[month - 1] ?? 0),
      path,
      "invalid review date",
    );
  }
  return value;
}

function synonyms(
  value: unknown,
  acceptedName: string,
  path: string,
): SourceSynonyms {
  if (dataTag(value, "status", path) === "unknown") {
    const item = record(value, ["status", "reason"], path);
    return Object.freeze({
      status: "unknown",
      reason: text(item.reason, `${path}.reason`),
    });
  }
  const item = record(value, ["status", "names"], path);
  requireValue(item.status === "known", path, "unknown synonym status");
  const names = list(item.names, text, `${path}.names`);
  requireValue(
    new Set(names).size === names.length && !names.includes(acceptedName),
    path,
    "duplicate or self synonym",
  );
  return Object.freeze({ status: "known", names });
}

function nameTreatment(
  item: RecordValue,
  path: string,
): QualifiedNameTreatment {
  const treatmentSource = source(item.source, `${path}.source`);
  const acceptedName = text(item.acceptedName, `${path}.acceptedName`);
  return Object.freeze({
    source: treatmentSource,
    versionMeaning: versionMeaning(
      item.versionMeaning,
      treatmentSource.version,
      `${path}.versionMeaning`,
    ),
    acceptedName,
    synonyms: synonyms(item.synonyms, acceptedName, `${path}.synonyms`),
    provenance: text(item.provenance, `${path}.provenance`),
  });
}

function structuredTreatment(
  value: unknown,
  path: string,
): StructuredTaxonTreatment {
  const item = record(value, ["id", "assertion", ...treatmentFields], path);
  return Object.freeze({
    id: text(item.id, `${path}.id`),
    assertion: text(item.assertion, `${path}.assertion`),
    ...nameTreatment(item, path),
  });
}

function taxonomicIdentity(
  value: unknown,
  history: IdentitySnapshot,
  treatments: readonly StructuredTaxonTreatment[],
): SpecimenTaxonomicIdentity {
  const path = "envelope.identity";
  const status = dataTag(value, "status", path);
  if (status === "conflicted") {
    const item = record(value, ["status", "conflicts"], path);
    const conflicts = uniqueLinks(item.conflicts, `${path}.conflicts`);
    requireValue(
      conflicts.length === history.conflicts.length &&
        conflicts.every((id) => history.conflicts.some((c) => c.id === id)),
      path,
      "all unresolved history conflicts must remain explicit",
    );
    return Object.freeze({ status, conflicts });
  }
  requireValue(
    history.conflicts.length === 0,
    path,
    "unresolved history conflicts require conflicted identity",
  );
  if (status === "source-qualified") {
    const item = record(value, ["status", "treatments"], path);
    const links = uniqueLinks(item.treatments, `${path}.treatments`);
    requireValue(
      links.every((id) => treatments.some((t) => t.id === id)),
      path,
      "missing structured treatment",
    );
    return Object.freeze({ status, treatments: links });
  }
  const item = record(value, ["status", "reason"], path);
  requireValue(
    status === "unresolved",
    path,
    "unsupported specimen identity status",
  );
  return Object.freeze({ status, reason: text(item.reason, `${path}.reason`) });
}

/**
 * Read a versioned envelope without inferring taxonomy, generating IDs, fetching
 * sources or converting a target into an authored specimen. This validates
 * declarations and links, not whether botanical statements or rights are true.
 * Supply plain data such as parsed JSON, not arbitrary live JavaScript objects.
 * Reflective inspection may invoke Proxy traps; this parser is not a sandbox.
 */
export function readIdentityEnvelope(value: unknown): IdentityEnvelope {
  if (dataTag(value, "kind", "envelope") === "taxonomy-target") {
    const item = record(
      value,
      ["schema", "kind", "id", "treatment", "implemented", "downloadable"],
      "envelope",
    );
    requireValue(
      item.schema === IDENTITY_ENVELOPE_SCHEMA,
      "envelope.schema",
      "unsupported envelope version",
    );
    requireValue(
      item.implemented === false && item.downloadable === false,
      "envelope",
      "target is not implemented or downloadable",
    );
    return Object.freeze({
      schema: IDENTITY_ENVELOPE_SCHEMA,
      kind: "taxonomy-target",
      id: text(item.id, "envelope.id"),
      treatment: nameTreatment(
        record(item.treatment, treatmentFields, "envelope.treatment"),
        "envelope.treatment",
      ),
      implemented: false,
      downloadable: false,
    });
  }
  const item = record(
    value,
    ["schema", "kind", "history", "treatments", "identity"],
    "envelope",
  );
  requireValue(
    item.schema === IDENTITY_ENVELOPE_SCHEMA,
    "envelope.schema",
    "unsupported envelope version",
  );
  requireValue(
    item.kind === "authored-specimen",
    "envelope.kind",
    "unsupported envelope kind",
  );
  const history = readIdentitySnapshot(item.history);
  const treatments = list(
    item.treatments,
    structuredTreatment,
    "envelope.treatments",
  );
  const ids = new Set([
    history.specimen.id,
    ...history.assertions.map((a) => a.id),
    ...history.conflicts.map((c) => c.id),
    ...history.assets.map((a) => a.id),
  ]);
  const assertionIds = new Set<string>();
  for (const treatment of treatments) {
    requireValue(
      !ids.has(treatment.id),
      "envelope.treatments",
      "duplicate record ID",
    );
    ids.add(treatment.id);
    const declared = history.assertions.find(
      (a) => a.id === treatment.assertion,
    );
    requireValue(
      declared &&
        sameSource(declared.source, treatment.source) &&
        declared.provenance === treatment.provenance,
      "envelope.treatments",
      "missing or mismatched assertion source/provenance",
    );
    requireValue(
      !assertionIds.has(treatment.assertion),
      "envelope.treatments",
      "assertion already has a structured treatment",
    );
    assertionIds.add(treatment.assertion);
  }
  return Object.freeze({
    schema: IDENTITY_ENVELOPE_SCHEMA,
    kind: "authored-specimen",
    history,
    treatments,
    identity: taxonomicIdentity(item.identity, history, treatments),
  });
}

/** Retain the existing history contract; structured treatments are append-only. */
export function validateIdentityEnvelopeTransition(
  previous: unknown,
  current: unknown,
): AuthoredSpecimenEnvelope {
  const before = readIdentityEnvelope(previous);
  const after = readIdentityEnvelope(current);
  requireValue(
    before.kind === "authored-specimen" && after.kind === "authored-specimen",
    "transition.kind",
    "only authored specimen history has revision transitions",
  );
  validateIdentityTransition(before.history, after.history);
  const byId = new Map(after.treatments.map((t) => [t.id, t]));
  for (const treatment of before.treatments) {
    requireValue(
      JSON.stringify(byId.get(treatment.id)) === JSON.stringify(treatment),
      "transition.treatments",
      `historical treatment was removed or rewritten: ${treatment.id}`,
    );
  }
  if (before.identity.status === "source-qualified") {
    const next = after.identity;
    requireValue(
      next.status === "conflicted" ||
        (next.status === "source-qualified" &&
          before.identity.treatments.every((id) =>
            next.treatments.includes(id),
          )),
      "transition.identity",
      "source-qualified declarations cannot be silently removed",
    );
  }
  return after;
}

/** Exact source-local lookup. Target-only rows are not specimen query results. */
export function findSourceTreatments(
  value: unknown,
  query: unknown,
): readonly StructuredTaxonTreatment[] {
  const envelope = readIdentityEnvelope(value);
  requireValue(
    envelope.kind === "authored-specimen",
    "envelope.kind",
    "target-only row is not an authored specimen",
  );
  const match = source(query, "source");
  return Object.freeze(
    envelope.treatments.filter((t) => sameSource(t.source, match)),
  );
}

/** Separate provisional role format; not an envelope-format migration. */
export const SPECIMEN_ROLE_SCHEMA = "lc-taxonomy-specimen-roles/1";

export type DesignationClaim =
  | { readonly kind: "cultivar"; readonly designation: string }
  | {
      readonly kind: "botanical-variety";
      readonly designation: string;
      readonly rank: "variety";
      readonly treatment: string;
    };

export type ObservationConditions =
  | { readonly status: "unknown"; readonly reason: string }
  | { readonly status: "documented"; readonly description: string };

export interface AuthoredVariantSpecification {
  readonly parameter: "authored-pose-rotation";
  readonly units: "rad";
  readonly bounds: readonly [number, number];
  readonly default: number;
}

interface RoleEvidenceOrigin {
  readonly id: string;
  readonly subject: string;
  readonly specimen: string;
  readonly specimenRevision: number;
  readonly source: string;
  readonly sourceRevision: string;
  readonly provenance: string;
  readonly permission: { readonly status: "unknown"; readonly reason: string };
}

/** Purpose and exact subject/claim matter; an evidence-grade label alone is insufficient. */
export type RoleEvidenceReference = RoleEvidenceOrigin &
  (
    | {
        readonly purpose: "designation-identification";
        readonly evidenceGrade: "E1";
        readonly claim: DesignationClaim;
      }
    | {
        readonly purpose: "authored-variant-specification";
        readonly basis: "authored-specification";
        readonly claim: AuthoredVariantSpecification;
      }
    | {
        readonly purpose: "observation";
        readonly basis: "observation-record";
        readonly claim: {
          readonly conditions: ObservationConditions;
          readonly accession: string | null;
        };
      }
    | {
        readonly purpose: "build-input";
        readonly basis: "declared-build-input";
      }
  );

export type SpecimenDesignation = DesignationClaim & {
  readonly id: string;
  readonly specimen: string;
  readonly identificationRefs: readonly string[];
};

export interface AuthoredSpecimenVariant extends AuthoredVariantSpecification {
  readonly id: string;
  readonly specimen: string;
  readonly specimenRevision: number;
  readonly status: "authored";
  readonly specificationRef: string;
}

/** An observed plant related to the authored study, not a rendered/core instance. */
export interface ObservedSpecimenIndividual {
  readonly id: string;
  readonly specimen: string;
  readonly observationRef: string;
  readonly conditions: ObservationConditions;
  readonly accession: string | null;
}

/** Enrich the SAME historical artifact ID; do not mint a second artifact identity. */
export interface CompiledAssetDetail extends AssetReference {
  readonly buildProfile: {
    readonly id: string;
    readonly revision: string;
    readonly format: string;
  };
  readonly inputs: readonly {
    readonly reference: string;
    readonly sourceRevision: string;
  }[];
  readonly integrity: {
    readonly algorithm: "sha256";
    readonly digest: string;
    readonly bytes: number;
  };
}

export interface SpecimenRoleBundle {
  readonly schema: typeof SPECIMEN_ROLE_SCHEMA;
  readonly envelope: AuthoredSpecimenEnvelope;
  readonly references: readonly RoleEvidenceReference[];
  readonly designations: readonly SpecimenDesignation[];
  readonly variants: readonly AuthoredSpecimenVariant[];
  readonly observedIndividuals: readonly ObservedSpecimenIndividual[];
  readonly assetDetails: readonly CompiledAssetDetail[];
}

const evidenceOriginFields = [
  "id",
  "subject",
  "specimen",
  "specimenRevision",
  "source",
  "sourceRevision",
  "provenance",
  "permission",
] as const;
const variantSpecificationFields = [
  "parameter",
  "units",
  "bounds",
  "default",
] as const;
const roleCollections = [
  "references",
  "designations",
  "variants",
  "observedIndividuals",
  "assetDetails",
] as const;

function designationClaim(item: RecordValue, path: string): DesignationClaim {
  const designation = text(item.designation, `${path}.designation`);
  if (item.kind === "cultivar")
    return Object.freeze({ kind: "cultivar", designation });
  requireValue(
    item.kind === "botanical-variety" && item.rank === "variety",
    path,
    "expected explicit botanical variety rank",
  );
  return Object.freeze({
    kind: "botanical-variety",
    designation,
    rank: "variety",
    treatment: text(item.treatment, `${path}.treatment`),
  });
}

function designationFields(value: unknown, path: string): readonly string[] {
  return dataTag(value, "kind", path) === "cultivar"
    ? ["kind", "designation"]
    : ["kind", "designation", "rank", "treatment"];
}

function observationConditions(
  value: unknown,
  path: string,
): ObservationConditions {
  if (dataTag(value, "status", path) === "unknown") {
    const item = record(value, ["status", "reason"], path);
    return Object.freeze({
      status: "unknown",
      reason: text(item.reason, `${path}.reason`),
    });
  }
  const item = record(value, ["status", "description"], path);
  requireValue(
    item.status === "documented",
    path,
    "unsupported conditions status",
  );
  return Object.freeze({
    status: "documented",
    description: text(item.description, `${path}.description`),
  });
}

function optionalAccession(value: unknown, path: string): string | null {
  return value === null ? null : text(value, path);
}

function finiteNumber(value: unknown, path: string): number {
  requireValue(
    typeof value === "number" && Number.isFinite(value),
    path,
    "expected a finite number",
  );
  return value;
}

function variantSpecification(
  item: RecordValue,
  path: string,
): AuthoredVariantSpecification {
  requireValue(
    item.parameter === "authored-pose-rotation" && item.units === "rad",
    path,
    "only authored pose rotation in radians is supported",
  );
  const bounds = list(item.bounds, finiteNumber, `${path}.bounds`);
  const [lower, upper] = bounds;
  requireValue(
    bounds.length === 2 &&
      lower !== undefined &&
      upper !== undefined &&
      lower <= upper,
    path,
    "expected ordered finite bounds",
  );
  const value = finiteNumber(item.default, `${path}.default`);
  requireValue(
    value >= lower && value <= upper,
    path,
    "default outside authored bounds",
  );
  return Object.freeze({
    parameter: "authored-pose-rotation",
    units: "rad",
    bounds: Object.freeze([lower, upper] as const),
    default: value,
  });
}

function evidenceOrigin(item: RecordValue, path: string): RoleEvidenceOrigin {
  const permission = record(
    item.permission,
    ["status", "reason"],
    `${path}.permission`,
  );
  requireValue(
    permission.status === "unknown",
    path,
    "this slice cannot certify or grant source permissions",
  );
  return Object.freeze({
    id: text(item.id, `${path}.id`),
    subject: text(item.subject, `${path}.subject`),
    specimen: text(item.specimen, `${path}.specimen`),
    specimenRevision: revision(
      item.specimenRevision,
      `${path}.specimenRevision`,
    ),
    source: text(item.source, `${path}.source`),
    sourceRevision: text(item.sourceRevision, `${path}.sourceRevision`),
    provenance: text(item.provenance, `${path}.provenance`),
    permission: Object.freeze({
      status: "unknown",
      reason: text(permission.reason, `${path}.permission.reason`),
    }),
  });
}

function roleReference(value: unknown, path: string): RoleEvidenceReference {
  const purpose = dataTag(value, "purpose", path);
  if (purpose === "designation-identification") {
    const item = record(
      value,
      [...evidenceOriginFields, "purpose", "evidenceGrade", "claim"],
      path,
    );
    requireValue(
      item.evidenceGrade === "E1",
      path,
      "naming needs an explicit qualitative identification claim, not inspiration, imagery or calibration alone",
    );
    const claim = record(
      item.claim,
      designationFields(item.claim, `${path}.claim`),
      `${path}.claim`,
    );
    return Object.freeze({
      ...evidenceOrigin(item, path),
      purpose,
      evidenceGrade: "E1",
      claim: designationClaim(claim, `${path}.claim`),
    });
  }
  if (purpose === "authored-variant-specification") {
    const item = record(
      value,
      [...evidenceOriginFields, "purpose", "basis", "claim"],
      path,
    );
    requireValue(
      item.basis === "authored-specification",
      path,
      "variant requires an authored specification",
    );
    const claim = record(
      item.claim,
      variantSpecificationFields,
      `${path}.claim`,
    );
    return Object.freeze({
      ...evidenceOrigin(item, path),
      purpose,
      basis: "authored-specification",
      claim: variantSpecification(claim, `${path}.claim`),
    });
  }
  if (purpose === "observation") {
    const item = record(
      value,
      [...evidenceOriginFields, "purpose", "basis", "claim"],
      path,
    );
    requireValue(
      item.basis === "observation-record",
      path,
      "individual requires an explicit observation, not a seed or runtime instance",
    );
    const claim = record(
      item.claim,
      ["conditions", "accession"],
      `${path}.claim`,
    );
    return Object.freeze({
      ...evidenceOrigin(item, path),
      purpose,
      basis: "observation-record",
      claim: Object.freeze({
        conditions: observationConditions(
          claim.conditions,
          `${path}.claim.conditions`,
        ),
        accession: optionalAccession(
          claim.accession,
          `${path}.claim.accession`,
        ),
      }),
    });
  }
  const item = record(
    value,
    [...evidenceOriginFields, "purpose", "basis"],
    path,
  );
  requireValue(
    purpose === "build-input" && item.basis === "declared-build-input",
    path,
    "unsupported reference purpose/basis",
  );
  return Object.freeze({
    ...evidenceOrigin(item, path),
    purpose,
    basis: "declared-build-input",
  });
}

function specimenDesignation(
  value: unknown,
  path: string,
): SpecimenDesignation {
  const item = record(
    value,
    ["id", "specimen", ...designationFields(value, path), "identificationRefs"],
    path,
  );
  return Object.freeze({
    id: text(item.id, `${path}.id`),
    specimen: text(item.specimen, `${path}.specimen`),
    ...designationClaim(item, path),
    identificationRefs: uniqueLinks(
      item.identificationRefs,
      `${path}.identificationRefs`,
    ),
  });
}

function specimenVariant(
  value: unknown,
  path: string,
): AuthoredSpecimenVariant {
  const item = record(
    value,
    [
      "id",
      "specimen",
      "specimenRevision",
      "status",
      ...variantSpecificationFields,
      "specificationRef",
    ],
    path,
  );
  requireValue(
    item.status === "authored",
    path,
    "variant is an authored parameter bound, not measured biology",
  );
  return Object.freeze({
    id: text(item.id, `${path}.id`),
    specimen: text(item.specimen, `${path}.specimen`),
    specimenRevision: revision(
      item.specimenRevision,
      `${path}.specimenRevision`,
    ),
    status: "authored",
    ...variantSpecification(item, path),
    specificationRef: text(item.specificationRef, `${path}.specificationRef`),
  });
}

function observedIndividual(
  value: unknown,
  path: string,
): ObservedSpecimenIndividual {
  const item = record(
    value,
    ["id", "specimen", "observationRef", "conditions", "accession"],
    path,
  );
  return Object.freeze({
    id: text(item.id, `${path}.id`),
    specimen: text(item.specimen, `${path}.specimen`),
    observationRef: text(item.observationRef, `${path}.observationRef`),
    conditions: observationConditions(item.conditions, `${path}.conditions`),
    accession: optionalAccession(item.accession, `${path}.accession`),
  });
}

function compiledAssetDetail(
  value: unknown,
  path: string,
): CompiledAssetDetail {
  const item = record(
    value,
    [
      "id",
      "specimen",
      "specimenRevision",
      "revision",
      "buildProfile",
      "inputs",
      "integrity",
    ],
    path,
  );
  const profile = record(
    item.buildProfile,
    ["id", "revision", "format"],
    `${path}.buildProfile`,
  );
  const integrity = record(
    item.integrity,
    ["algorithm", "digest", "bytes"],
    `${path}.integrity`,
  );
  requireValue(
    integrity.algorithm === "sha256" &&
      typeof integrity.digest === "string" &&
      /^[0-9a-f]{64}$/.test(integrity.digest),
    path,
    "expected a SHA-256 declaration",
  );
  requireValue(
    typeof integrity.bytes === "number" &&
      Number.isSafeInteger(integrity.bytes) &&
      integrity.bytes >= 0,
    path,
    "expected a nonnegative safe byte count",
  );
  const inputs = list(
    item.inputs,
    (value, path) => {
      const input = record(value, ["reference", "sourceRevision"], path);
      return Object.freeze({
        reference: text(input.reference, `${path}.reference`),
        sourceRevision: text(input.sourceRevision, `${path}.sourceRevision`),
      });
    },
    `${path}.inputs`,
  );
  requireValue(
    inputs.length > 0 &&
      new Set(inputs.map((x) => x.reference)).size === inputs.length,
    path,
    "expected nonempty distinct versioned build inputs",
  );
  return Object.freeze({
    id: text(item.id, `${path}.id`),
    specimen: text(item.specimen, `${path}.specimen`),
    specimenRevision: revision(
      item.specimenRevision,
      `${path}.specimenRevision`,
    ),
    revision: text(item.revision, `${path}.revision`),
    buildProfile: Object.freeze({
      id: text(profile.id, `${path}.buildProfile.id`),
      revision: text(profile.revision, `${path}.buildProfile.revision`),
      format: text(profile.format, `${path}.buildProfile.format`),
    }),
    inputs,
    integrity: Object.freeze({
      algorithm: "sha256",
      digest: integrity.digest,
      bytes: integrity.bytes,
    }),
  });
}

/** Compare normalized plain-data values exactly, including the sign of zero. */
function sameRoleData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== "object" ||
    a === null ||
    typeof b !== "object" ||
    b === null
  )
    return false;
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value, index) => sameRoleData(value, b[index]))
    );
  const left = a as RecordValue,
    right = b as RecordValue;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) => Object.hasOwn(right, key) && sameRoleData(left[key], right[key]),
    )
  );
}

/**
 * Validate purpose/subject-linked role declarations around the existing envelope.
 * Pass plain data, such as parsed JSON; this is not a sandbox for live objects.
 * It neither authenticates source claims nor grants rights, downloads or biology.
 */
export function readSpecimenRoleBundle(value: unknown): SpecimenRoleBundle {
  const item = record(
    value,
    ["schema", "envelope", ...roleCollections],
    "roles",
  );
  requireValue(
    item.schema === SPECIMEN_ROLE_SCHEMA,
    "roles.schema",
    "unsupported role format",
  );
  const envelope = readIdentityEnvelope(item.envelope);
  requireValue(
    envelope.kind === "authored-specimen",
    "roles.envelope",
    "target-only rows have no authored roles",
  );
  const references = list(item.references, roleReference, "roles.references");
  const designations = list(
    item.designations,
    specimenDesignation,
    "roles.designations",
  );
  const variants = list(item.variants, specimenVariant, "roles.variants");
  const observedIndividuals = list(
    item.observedIndividuals,
    observedIndividual,
    "roles.observedIndividuals",
  );
  const assetDetails = list(
    item.assetDetails,
    compiledAssetDetail,
    "roles.assetDetails",
  );
  const history = envelope.history;
  const ids = new Set([
    history.specimen.id,
    ...history.assertions.map((x) => x.id),
    ...history.conflicts.map((x) => x.id),
    ...history.assets.map((x) => x.id),
    ...envelope.treatments.map((x) => x.id),
  ]);
  for (const rows of [references, designations, variants, observedIndividuals])
    for (const row of rows) {
      requireValue(
        !ids.has(row.id),
        "roles",
        `duplicate role/reference ID: ${row.id}`,
      );
      ids.add(row.id);
      requireValue(
        row.specimen === history.specimen.id,
        "roles",
        "foreign specimen relation",
      );
      if ("specimenRevision" in row)
        requireValue(
          row.specimenRevision <= history.revision,
          "roles",
          "future specimen revision",
        );
    }
  const byRef = new Map(references.map((x) => [x.id, x]));
  const used = new Set<string>();
  function support(
    id: string,
    subject: string,
    atRevision?: number,
  ): RoleEvidenceReference {
    const ref = byRef.get(id);
    requireValue(
      ref &&
        ref.subject === subject &&
        (atRevision === undefined || ref.specimenRevision === atRevision),
      "roles.references",
      "missing or mismatched subject/revision reference",
    );
    used.add(id);
    return ref;
  }
  for (const row of designations) {
    if (row.kind === "botanical-variety") {
      const treatment = envelope.treatments.find((x) => x.id === row.treatment);
      requireValue(
        treatment && treatment.acceptedName === row.designation,
        "roles.designations",
        "variety needs an explicit matching source treatment",
      );
    }
    const claim: DesignationClaim =
      row.kind === "cultivar"
        ? { kind: row.kind, designation: row.designation }
        : {
            kind: row.kind,
            designation: row.designation,
            rank: row.rank,
            treatment: row.treatment,
          };
    for (const id of row.identificationRefs) {
      const ref = support(id, row.id);
      requireValue(
        ref.purpose === "designation-identification" &&
          sameRoleData(ref.claim, claim),
        "roles.designations",
        "reference must identify this exact designation kind/name/rank/treatment",
      );
    }
  }
  for (const row of variants) {
    const ref = support(row.specificationRef, row.id, row.specimenRevision);
    requireValue(
      ref.purpose === "authored-variant-specification" &&
        sameRoleData(ref.claim, {
          parameter: row.parameter,
          units: row.units,
          bounds: row.bounds,
          default: row.default,
        }),
      "roles.variants",
      "authored specification must match the exact variant",
    );
  }
  for (const row of observedIndividuals) {
    const ref = support(row.observationRef, row.id);
    requireValue(
      ref.purpose === "observation" &&
        sameRoleData(ref.claim, {
          conditions: row.conditions,
          accession: row.accession,
        }),
      "roles.observedIndividuals",
      "conditions/accession require the exact individual observation",
    );
  }
  const artifactIds = new Set<string>();
  for (const row of assetDetails) {
    const original = history.assets.find((x) => x.id === row.id);
    requireValue(
      original &&
        original.specimen === row.specimen &&
        original.specimenRevision === row.specimenRevision &&
        original.revision === row.revision,
      "roles.assetDetails",
      "artifact enrichment must match the existing history origin exactly",
    );
    requireValue(
      !artifactIds.has(row.id),
      "roles.assetDetails",
      "duplicate artifact enrichment",
    );
    artifactIds.add(row.id);
    for (const input of row.inputs) {
      const ref = support(input.reference, row.id, row.specimenRevision);
      requireValue(
        ref.purpose === "build-input" &&
          ref.sourceRevision === input.sourceRevision,
        "roles.assetDetails",
        "build input needs its exact source revision and artifact subject",
      );
    }
  }
  requireValue(
    used.size === references.length,
    "roles.references",
    "unbound references are not role evidence",
  );
  return Object.freeze({
    schema: SPECIMEN_ROLE_SCHEMA,
    envelope,
    references,
    designations,
    variants,
    observedIndividuals,
    assetDetails,
  });
}

/** Append new role/reference declarations without rewriting any historical role. */
export function validateSpecimenRoleTransition(
  previous: unknown,
  current: unknown,
): SpecimenRoleBundle {
  const before = readSpecimenRoleBundle(previous),
    after = readSpecimenRoleBundle(current);
  validateIdentityEnvelopeTransition(before.envelope, after.envelope);
  for (const field of roleCollections) {
    const byId = new Map(after[field].map((row) => [row.id, row]));
    for (const row of before[field])
      requireValue(
        sameRoleData(byId.get(row.id), row),
        `roles.transition.${field}`,
        `historical record removed or rewritten: ${row.id}`,
      );
  }
  return after;
}
