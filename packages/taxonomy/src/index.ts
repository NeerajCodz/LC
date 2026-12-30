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

/** AC3: a separate, synthetic-only claim ledger; the identity formats are unchanged. */
export const TRAIT_EVIDENCE_SCHEMA = "lc-taxonomy-trait-evidence/1";

export type TraitFacet =
  "arrangement" | "visible-shape" | "length" | "lightness" | "tissue-thickness";
export interface TraitSubject {
  readonly specimen: string;
  readonly specimenRevision: number;
  readonly individual: string | null;
  readonly organ: string | null;
}
export interface TraitLabel {
  readonly kind: "qualitative";
  readonly term:
    "alternate" | "opposite" | "whorled" | "rounded" | "tapered" | "flat";
}
export interface TraitQuantity {
  readonly kind: "quantity";
  readonly amount: number;
  readonly unit: "m" | "L*";
}
export interface TraitUncertainty {
  readonly magnitude: number;
  readonly unit: TraitQuantity["unit"];
  readonly meaning: "standard-uncertainty" | "half-width";
}

interface TraitScope {
  readonly id: string;
  readonly subject: TraitSubject;
  readonly facet: TraitFacet;
}
export type TraitClaim = TraitScope & {
  readonly rationale: string;
  readonly support: readonly string[];
  readonly context: readonly string[];
} & (
    | {
        readonly status: "unknown";
        readonly value: null;
        readonly uncertainty: null;
        readonly condition: null;
      }
    | {
        readonly status: "authored";
        readonly value: TraitLabel | TraitQuantity;
        readonly uncertainty: TraitUncertainty | null;
        readonly condition: null;
      }
    | {
        readonly status: "inferred";
        readonly value: TraitLabel;
        readonly uncertainty: null;
        readonly condition: string;
      }
    | {
        readonly status: "source-backed";
        readonly value: TraitLabel;
        readonly uncertainty: null;
        readonly condition: null;
      }
    | {
        readonly status: "measured";
        readonly value: TraitQuantity;
        readonly uncertainty: TraitUncertainty;
        readonly condition: null;
      }
  );

interface TraitObservation {
  readonly observationRef: string;
  readonly conditions: string;
}
type TraitCalibration = TraitObservation & {
  readonly views: readonly string[];
} & (
    | {
        readonly kind: "scale";
        readonly target: {
          readonly kind: "length-standard";
          readonly reference: string;
        };
        readonly method: "multi-view-scale-fit";
        readonly unit: "m";
      }
    | {
        readonly kind: "appearance";
        readonly target: {
          readonly kind: "color-chart";
          readonly reference: string;
        };
        readonly method: "chart-fit";
        readonly colorSpace: "CIELAB-D65-2deg";
      }
  );
interface TraitSampling extends TraitObservation {
  readonly kind: "sampled-thickness";
  readonly instrument: string;
  readonly settings: string;
  readonly sampling: string;
  readonly unit: "m";
  readonly repeatability: {
    readonly count: number;
    readonly spread: number;
    readonly unit: "m";
  };
}
interface SupportingMeasurement {
  readonly use: "support";
  readonly value: TraitQuantity;
  readonly uncertainty: TraitUncertainty;
}
interface QualitativeEvidence {
  readonly use: "support" | "context";
  readonly value: TraitLabel;
  readonly uncertainty: null;
}
export type TraitEvidenceReference = TraitScope & {
  readonly claim: string;
  readonly source: string;
  readonly sourceRevision: string;
  readonly locator: string;
  readonly provenance: string;
  readonly permission: "synthetic-only";
} & (
    | {
        readonly grade: "E0";
        readonly use: "context";
        readonly value: null;
        readonly uncertainty: null;
        readonly protocol: { readonly kind: "inspiration" };
      }
    | (QualitativeEvidence & {
        readonly grade: "E1";
        readonly protocol: {
          readonly kind: "description";
          readonly locus: string;
        };
      })
    | (QualitativeEvidence & {
        readonly grade: "E2";
        readonly protocol: {
          readonly kind: "uncalibrated-multi-view";
          readonly views: readonly string[];
          readonly conditions: string;
        };
      })
    | (SupportingMeasurement & {
        readonly grade: "E3";
        readonly protocol: TraitCalibration;
      })
    | (SupportingMeasurement & {
        readonly grade: "E4";
        readonly protocol: TraitSampling;
      })
  );

export interface TraitEvidenceLedger {
  readonly schema: typeof TRAIT_EVIDENCE_SCHEMA;
  readonly scope: "synthetic-only";
  readonly roles: SpecimenRoleBundle;
  readonly claims: readonly TraitClaim[];
  readonly references: readonly TraitEvidenceReference[];
}

function traitScope(item: RecordValue, path: string): TraitScope {
  const s = record(
    item.subject,
    ["specimen", "specimenRevision", "individual", "organ"],
    path + ".subject",
  );
  const facet = item.facet;
  requireValue(
    facet === "arrangement" ||
      facet === "visible-shape" ||
      facet === "length" ||
      facet === "lightness" ||
      facet === "tissue-thickness",
    path,
    "unsupported trait facet",
  );
  return {
    id: text(item.id, path + ".id"),
    facet,
    subject: Object.freeze({
      specimen: text(s.specimen, path + ".subject.specimen"),
      specimenRevision: revision(
        s.specimenRevision,
        path + ".subject.specimenRevision",
      ),
      individual:
        s.individual === null
          ? null
          : text(s.individual, path + ".subject.individual"),
      organ: s.organ === null ? null : text(s.organ, path + ".subject.organ"),
    }),
  };
}

/** Use a closed qualitative vocabulary: a physical quantity cannot be smuggled into a label. */
function traitValue(
  input: unknown,
  facet: TraitFacet,
  path: string,
): TraitLabel | TraitQuantity {
  if (facet === "arrangement" || facet === "visible-shape") {
    const { kind, term } = record(input, ["kind", "term"], path);
    requireValue(
      kind === "qualitative",
      path,
      "a qualitative term is required",
    );
    if (facet === "arrangement") {
      requireValue(
        term === "alternate" || term === "opposite" || term === "whorled",
        path,
        "unsupported arrangement",
      );
      return Object.freeze({ kind, term });
    }
    requireValue(
      term === "rounded" || term === "tapered" || term === "flat",
      path,
      "unsupported shape cue",
    );
    return Object.freeze({ kind, term });
  }
  const item = record(input, ["kind", "unit", "amount"], path);
  const amount = finiteNumber(item.amount, path + ".amount");
  const unit = facet === "lightness" ? ("L*" as const) : ("m" as const);
  requireValue(
    item.kind === "quantity" && item.unit === unit,
    path,
    "quantity and facet units do not agree",
  );
  requireValue(
    unit === "L*" ? amount >= 0 && amount <= 100 : amount > 0,
    path,
    "quantity outside supported domain",
  );
  return Object.freeze({ kind: "quantity", amount, unit });
}

function traitUncertainty(
  input: unknown,
  value: TraitLabel | TraitQuantity,
  path: string,
): TraitUncertainty | null {
  if (input === null) return null;
  const item = record(input, ["magnitude", "unit", "meaning"], path);
  const magnitude = finiteNumber(item.magnitude, path + ".magnitude");
  requireValue(
    magnitude >= 0 && value.kind === "quantity" && item.unit === value.unit,
    path,
    "uncertainty must be nonnegative with the same units as its quantity",
  );
  requireValue(
    item.meaning === "standard-uncertainty" || item.meaning === "half-width",
    path,
    "unsupported uncertainty interpretation",
  );
  return Object.freeze({ magnitude, unit: value.unit, meaning: item.meaning });
}
function traitClaim(input: unknown, path: string): TraitClaim {
  const item = record(
    input,
    [
      "id",
      "subject",
      "facet",
      "status",
      "value",
      "uncertainty",
      "rationale",
      "condition",
      "support",
      "context",
    ],
    path,
  );
  const base = {
    ...traitScope(item, path),
    rationale: text(item.rationale, path + ".rationale"),
    support: list(item.support, text, path + ".support"),
    context: list(item.context, text, path + ".context"),
  };
  const { status } = item;
  const supporting = status === "source-backed" || status === "measured";
  requireValue(
    supporting
      ? base.support.length > 0 && base.context.length === 0
      : base.support.length === 0,
    path,
    "supported values need exact references, not contextual evidence",
  );
  requireValue(
    status === "inferred" || item.condition === null,
    path,
    "only inferences carry a condition",
  );
  if (status === "unknown") {
    requireValue(
      item.value === null && item.uncertainty === null,
      path,
      "unknowns have neither a value nor uncertainty",
    );
    return Object.freeze({
      ...base,
      status,
      value: null,
      uncertainty: null,
      condition: null,
    });
  }
  const value = traitValue(item.value, base.facet, path + ".value");
  const uncertainty = traitUncertainty(
    item.uncertainty,
    value,
    path + ".uncertainty",
  );
  if (status === "authored")
    return Object.freeze({
      ...base,
      status,
      value,
      uncertainty,
      condition: null,
    });
  if (status === "inferred") {
    requireValue(
      value.kind === "qualitative" && base.context.length > 0,
      path,
      "conditional inference requires a qualitative source",
    );
    return Object.freeze({
      ...base,
      status,
      value,
      uncertainty: null,
      condition: text(item.condition, path + ".condition"),
    });
  }
  if (status === "source-backed") {
    requireValue(
      value.kind === "qualitative",
      path,
      "only qualitative descriptions or visible cues are source-backed",
    );
    return Object.freeze({
      ...base,
      status,
      value,
      uncertainty: null,
      condition: null,
    });
  }
  requireValue(
    status === "measured" && value.kind === "quantity" && uncertainty !== null,
    path,
    "measurements require quantity and uncertainty",
  );
  requireValue(
    base.subject.individual !== null && base.subject.organ !== null,
    path,
    "measurements are scoped to an observed individual and organ",
  );
  return Object.freeze({
    ...base,
    status,
    value,
    uncertainty,
    condition: null,
  });
}

function fixtureLocator(input: unknown, path: string): string {
  const locator = text(input, path);
  requireValue(
    /^fixture:\/\/[^\s/][^\s]*$/u.test(locator),
    path,
    "only a synthetic fixture locator is allowed",
  );
  return locator;
}
function traitViews(input: unknown, path: string): readonly string[] {
  const views = uniqueLinks(input, path);
  requireValue(views.length >= 2, path, "at least two distinct views required");
  return views;
}
function traitObservation(item: RecordValue, path: string): TraitObservation {
  return {
    observationRef: text(item.observationRef, path + ".observationRef"),
    conditions: text(item.conditions, path + ".conditions"),
  };
}
function traitCalibration(
  input: unknown,
  facet: TraitFacet,
  path: string,
): TraitCalibration {
  requireValue(
    facet === "length" || facet === "lightness",
    path,
    "E3 supports only the calibrated modality",
  );
  const p = record(
    input,
    [
      "observationRef",
      "conditions",
      "kind",
      "target",
      "method",
      "views",
      facet === "length" ? "unit" : "colorSpace",
    ],
    path,
  );
  const t = record(p.target, ["kind", "reference"], path + ".target");
  const reference = fixtureLocator(t.reference, path + ".target.reference");
  const observed = {
    ...traitObservation(p, path),
    views: traitViews(p.views, path + ".views"),
  };
  if (facet === "length") {
    requireValue(
      p.kind === "scale" &&
        t.kind === "length-standard" &&
        p.method === "multi-view-scale-fit" &&
        p.unit === "m",
      path,
      "a ruler only calibrates scale",
    );
    return Object.freeze({
      ...observed,
      kind: p.kind,
      target: Object.freeze({ kind: t.kind, reference }),
      method: p.method,
      unit: p.unit,
    });
  }
  requireValue(
    p.kind === "appearance" &&
      t.kind === "color-chart" &&
      p.method === "chart-fit" &&
      p.colorSpace === "CIELAB-D65-2deg",
    path,
    "a color chart only calibrates the declared appearance space",
  );
  return Object.freeze({
    ...observed,
    kind: p.kind,
    target: Object.freeze({ kind: t.kind, reference }),
    method: p.method,
    colorSpace: p.colorSpace,
  });
}
function traitSampling(
  input: unknown,
  facet: TraitFacet,
  path: string,
): TraitSampling {
  const p = record(
    input,
    [
      "observationRef",
      "conditions",
      "kind",
      "instrument",
      "settings",
      "sampling",
      "unit",
      "repeatability",
    ],
    path,
  );
  requireValue(
    facet === "tissue-thickness" &&
      p.kind === "sampled-thickness" &&
      p.unit === "m",
    path,
    "only scoped thickness measurements are supported here",
  );
  const r = record(
    p.repeatability,
    ["count", "spread", "unit"],
    path + ".repeatability",
  );
  const count = revision(r.count, path + ".repeatability.count");
  const spread = finiteNumber(r.spread, path + ".repeatability.spread");
  requireValue(
    count >= 2 && spread >= 0 && r.unit === "m",
    path,
    "repeatability requires multiple samples with dispersion in metres",
  );
  return Object.freeze({
    ...traitObservation(p, path),
    kind: p.kind,
    instrument: text(p.instrument, path + ".instrument"),
    settings: text(p.settings, path + ".settings"),
    sampling: text(p.sampling, path + ".sampling"),
    unit: p.unit,
    repeatability: Object.freeze({ count, spread, unit: r.unit }),
  });
}
function traitReference(input: unknown, path: string): TraitEvidenceReference {
  const item = record(
    input,
    [
      "id",
      "claim",
      "subject",
      "facet",
      "use",
      "source",
      "sourceRevision",
      "locator",
      "provenance",
      "permission",
      "grade",
      "protocol",
      "value",
      "uncertainty",
    ],
    path,
  );
  const { grade, use, permission } = item;
  requireValue(
    permission === "synthetic-only" && (use === "support" || use === "context"),
    path,
    "only scoped synthetic evidence is allowed",
  );
  const base = {
    ...traitScope(item, path),
    claim: text(item.claim, path + ".claim"),
    source: text(item.source, path + ".source"),
    sourceRevision: text(item.sourceRevision, path + ".sourceRevision"),
    locator: fixtureLocator(item.locator, path + ".locator"),
    provenance: text(item.provenance, path + ".provenance"),
    permission: "synthetic-only" as const,
  };
  const pp = path + ".protocol";
  if (grade === "E0") {
    const p = record(item.protocol, ["kind"], pp);
    requireValue(
      use === "context" &&
        p.kind === "inspiration" &&
        item.value === null &&
        item.uncertainty === null,
      path,
      "inspiration cannot support a value",
    );
    return Object.freeze({
      ...base,
      grade,
      use,
      value: null,
      uncertainty: null,
      protocol: Object.freeze({ kind: p.kind }),
    });
  }
  const value = traitValue(item.value, base.facet, path + ".value");
  const uncertainty = traitUncertainty(
    item.uncertainty,
    value,
    path + ".uncertainty",
  );
  if (grade === "E1") {
    const p = record(item.protocol, ["kind", "locus"], pp);
    requireValue(
      base.facet === "arrangement" &&
        value.kind === "qualitative" &&
        p.kind === "description",
      path,
      "E1 must cite a qualitative description",
    );
    return Object.freeze({
      ...base,
      grade,
      use,
      value,
      uncertainty: null,
      protocol: Object.freeze({
        kind: p.kind,
        locus: text(p.locus, pp + ".locus"),
      }),
    });
  }
  if (grade === "E2") {
    const p = record(item.protocol, ["kind", "views", "conditions"], pp);
    requireValue(
      base.facet === "visible-shape" &&
        value.kind === "qualitative" &&
        p.kind === "uncalibrated-multi-view",
      path,
      "E2 supplies visible shape cues, not dimensions or measured color",
    );
    return Object.freeze({
      ...base,
      grade,
      use,
      value,
      uncertainty: null,
      protocol: Object.freeze({
        kind: p.kind,
        views: traitViews(p.views, pp + ".views"),
        conditions: text(p.conditions, pp + ".conditions"),
      }),
    });
  }
  requireValue(
    use === "support" && value.kind === "quantity" && uncertainty !== null,
    path,
    "quantitative evidence requires explicit uncertainty",
  );
  if (grade === "E3")
    return Object.freeze({
      ...base,
      grade,
      use,
      value,
      uncertainty,
      protocol: traitCalibration(item.protocol, base.facet, pp),
    });
  requireValue(grade === "E4", path, "unsupported evidence grade");
  return Object.freeze({
    ...base,
    grade,
    use,
    value,
    uncertainty,
    protocol: traitSampling(item.protocol, base.facet, pp),
  });
}

function traitRoleIds(roles: SpecimenRoleBundle): Set<string> {
  const { history, treatments } = roles.envelope;
  const ids = new Set([history.specimen.id]);
  for (const rows of [
    history.assertions,
    history.conflicts,
    history.assets,
    treatments,
    roles.references,
    roles.designations,
    roles.variants,
    roles.observedIndividuals,
  ])
    for (const row of rows) ids.add(row.id);
  return ids;
}
/** Pair-level validation. No grades, scope, source reliability, or permissions are inferred from nearby rows. */
function validateTraitLinks(
  roles: SpecimenRoleBundle,
  claims: readonly TraitClaim[],
  references: readonly TraitEvidenceReference[],
): void {
  const history = roles.envelope.history;
  const ids = traitRoleIds(roles);
  for (const rows of [claims, references])
    for (const row of rows) {
      requireValue(
        !ids.has(row.id),
        "traits",
        "claim or evidence ID collision",
      );
      ids.add(row.id);
    }
  const observations = new Map(
    roles.observedIndividuals.map((row) => [row.id, row]),
  );
  const roleRefs = new Map(roles.references.map((r) => [r.id, r]));
  const refs = new Map(references.map((r) => [r.id, r]));
  // One target can be reused for its declared modality, never relabelled for the other.
  const targetKinds = new Map<string, "length-standard" | "color-chart">();
  for (const ref of references)
    if (ref.grade === "E3") {
      const { reference, kind } = ref.protocol.target;
      requireValue(
        !targetKinds.has(reference) || targetKinds.get(reference) === kind,
        "traits.calibration",
        "one target reference cannot calibrate both scale and appearance",
      );
      targetKinds.set(reference, kind);
    }
  const seen = new Set<string>();
  const used = new Set<string>();
  for (const c of claims) {
    const s = c.subject;
    requireValue(
      s.specimen === history.specimen.id &&
        s.specimenRevision <= history.revision,
      "traits.subject",
      "foreign specimen or future revision",
    );
    const individual =
      s.individual === null ? undefined : observations.get(s.individual);
    if (s.individual !== null) {
      requireValue(
        individual &&
          roleRefs.get(individual.observationRef)?.specimenRevision ===
            s.specimenRevision,
        "traits.subject",
        "an individual must have an observation at this revision",
      );
    }
    const key = JSON.stringify([
      s.specimen,
      s.specimenRevision,
      s.individual,
      s.organ,
      c.facet,
    ]);
    requireValue(
      !seen.has(key),
      "traits.claims",
      "only one disposition per scoped trait; keep competing interpretations as unknown with context",
    );
    seen.add(key);
    const sources = new Set<string>();
    for (const use of ["support", "context"] as const)
      for (const id of c[use]) {
        const ref = refs.get(id);
        requireValue(
          ref &&
            !used.has(id) &&
            ref.claim === c.id &&
            ref.use === use &&
            ref.facet === c.facet &&
            sameRoleData(ref.subject, s),
          "traits.references",
          "missing, repeated, or cross-scoped evidence link",
        );
        used.add(id);
        const sourceKey = JSON.stringify([
          ref.source,
          ref.sourceRevision,
          ref.locator,
        ]);
        requireValue(
          !sources.has(sourceKey),
          "traits.references",
          "one source record cannot be counted twice on the same claim",
        );
        sources.add(sourceKey);
        if (use === "context") {
          requireValue(
            ref.grade === "E0"
              ? c.status !== "inferred"
              : c.status === "unknown" || c.status === "inferred",
            "traits.context",
            "context is not direct evidence; inferences require attributed cues",
          );
          continue;
        }
        requireValue(
          sameRoleData(ref.value, c.value) &&
            sameRoleData(ref.uncertainty, c.uncertainty),
          "traits.support",
          "evidence must state the exact reading and uncertainty",
        );
        if (ref.grade === "E3" || ref.grade === "E4") {
          requireValue(
            c.status === "measured" &&
              individual &&
              individual.observationRef === ref.protocol.observationRef &&
              individual.conditions.status === "documented" &&
              individual.conditions.description === ref.protocol.conditions,
            "traits.support",
            "measurement needs the matching observation and capture conditions",
          );
        } else {
          requireValue(
            c.status === "source-backed" &&
              (ref.grade === "E1" || ref.grade === "E2"),
            "traits.support",
            "qualitative claims require scoped qualitative sources",
          );
        }
      }
  }
  requireValue(
    used.size === references.length,
    "traits.references",
    "unbound evidence is not claim support",
  );
}

/** Plain, parsed synthetic data only. This checks declarations; it does not authenticate sources or run a calibration. */
export function readTraitEvidenceLedger(input: unknown): TraitEvidenceLedger {
  const item = record(
    input,
    ["schema", "scope", "roles", "claims", "references"],
    "traits",
  );
  requireValue(
    item.schema === TRAIT_EVIDENCE_SCHEMA && item.scope === "synthetic-only",
    "traits",
    "unsupported trait ledger scope or version",
  );
  const roles = readSpecimenRoleBundle(item.roles);
  const claims = list(item.claims, traitClaim, "traits.claims");
  const references = list(item.references, traitReference, "traits.references");
  validateTraitLinks(roles, claims, references);
  return Object.freeze({
    schema: TRAIT_EVIDENCE_SCHEMA,
    scope: "synthetic-only",
    roles,
    claims,
    references,
  });
}

/** Advance the wrapped role history, retaining every claim and reference by exact ID and value. */
export function validateTraitEvidenceTransition(
  previous: unknown,
  current: unknown,
): TraitEvidenceLedger {
  const before = readTraitEvidenceLedger(previous),
    after = readTraitEvidenceLedger(current);
  validateSpecimenRoleTransition(before.roles, after.roles);
  const priorRevision = before.roles.envelope.history.revision;
  for (const field of ["claims", "references"] as const) {
    const next = new Map(after[field].map((row) => [row.id, row]));
    const prior = new Set(before[field].map((row) => row.id));
    for (const row of before[field])
      requireValue(
        sameRoleData(next.get(row.id), row),
        "traits.transition",
        "historical claim or evidence removed or rewritten",
      );
    for (const row of after[field])
      requireValue(
        prior.has(row.id) || row.subject.specimenRevision > priorRevision,
        "traits.transition",
        "new evidence cannot be backdated into retained history",
      );
  }
  return after;
}

/** AC4 structural records only. Source bytes, graph binding and recovery are checked by a separate fixture consumer. */
export const CORRECTION_EVIDENCE_SCHEMA = "lc-taxonomy-correction-evidence/1";
export interface CorrectionSubject {
  readonly specimen: string;
  readonly specimenRevision: number;
  readonly organId: string;
  readonly lineage: string;
  readonly clusterId: string;
}
export interface CorrectionSourceLink {
  readonly id: string;
  readonly revision: string;
  readonly sha256: string;
}
export interface CorrectionSource extends CorrectionSourceLink {
  readonly kind: "organ-definition" | "base-surface" | "authored-correction";
  readonly subject: CorrectionSubject;
  readonly bytes: number;
  readonly locator: string;
  readonly provenance: string;
  readonly conditions: string;
  readonly permission: "not-asserted";
  readonly consent: "not-applicable-synthetic";
}
export interface HealthyCorrectionGains {
  readonly specimen: number;
  readonly cluster: number;
  readonly organ: number;
}
export interface OrganCorrection {
  readonly id: string;
  readonly revision: string;
  readonly subject: CorrectionSubject;
  readonly definition: CorrectionSourceLink;
  readonly base: CorrectionSourceLink;
  readonly instruction: CorrectionSourceLink;
  readonly basis: "authored-sculpt";
  readonly frame: "organ-local";
  readonly unit: "m";
  readonly correspondence: "normalized-uv-fixed-boundary";
  readonly healthy: {
    readonly profile: "coherent-product-16uv/1";
    readonly amplitudeM: number;
    readonly gainBounds: readonly [0, 1];
    readonly defaults: HealthyCorrectionGains;
    readonly damageDefault: false;
    readonly perVertexJitter: false;
  };
}
export interface OrganCorrectionArchive {
  readonly schema: typeof CORRECTION_EVIDENCE_SCHEMA;
  readonly scope: "synthetic-only";
  readonly ledger: TraitEvidenceLedger;
  readonly sources: readonly CorrectionSource[];
  readonly corrections: readonly OrganCorrection[];
}

function correctionSubject(input: unknown, path: string): CorrectionSubject {
  const r = record(
    input,
    ["specimen", "specimenRevision", "organId", "lineage", "clusterId"],
    path,
  );
  return Object.freeze({
    specimen: text(r.specimen, path + ".specimen"),
    specimenRevision: revision(r.specimenRevision, path + ".specimenRevision"),
    organId: text(r.organId, path + ".organId"),
    lineage: text(r.lineage, path + ".lineage"),
    clusterId: text(r.clusterId, path + ".clusterId"),
  });
}
function sourceLinkFields(r: RecordValue, path: string): CorrectionSourceLink {
  const sha256 = text(r.sha256, path + ".sha256");
  requireValue(
    /^[a-f0-9]{64}$/u.test(sha256),
    path,
    "expected a lowercase SHA-256 digest",
  );
  return Object.freeze({
    id: text(r.id, path + ".id"),
    revision: text(r.revision, path + ".revision"),
    sha256,
  });
}
function correctionLink(input: unknown, path: string): CorrectionSourceLink {
  return sourceLinkFields(
    record(input, ["id", "revision", "sha256"], path),
    path,
  );
}
function correctionSource(input: unknown, path: string): CorrectionSource {
  const r = record(
    input,
    [
      "id",
      "revision",
      "kind",
      "subject",
      "sha256",
      "bytes",
      "locator",
      "provenance",
      "conditions",
      "permission",
      "consent",
    ],
    path,
  );
  requireValue(
    r.kind === "organ-definition" ||
      r.kind === "base-surface" ||
      r.kind === "authored-correction",
    path,
    "unsupported source kind",
  );
  requireValue(
    r.permission === "not-asserted" && r.consent === "not-applicable-synthetic",
    path,
    "this fixture cannot attest consent or grant permission",
  );
  return Object.freeze({
    ...sourceLinkFields(r, path),
    kind: r.kind,
    subject: correctionSubject(r.subject, path + ".subject"),
    bytes: revision(r.bytes, path + ".bytes"),
    locator: fixtureLocator(r.locator, path + ".locator"),
    provenance: text(r.provenance, path + ".provenance"),
    conditions: text(r.conditions, path + ".conditions"),
    permission: r.permission,
    consent: r.consent,
  });
}

/** Three coherent gains only. No per-vertex coordinates, seeds or callbacks. */
export function readHealthyCorrectionGains(
  input: unknown,
): HealthyCorrectionGains {
  const r = record(input, ["specimen", "cluster", "organ"], "gains");
  function gain(key: string): number {
    const n = finiteNumber(r[key], "gains." + key);
    // Do not turn an edited declaration into the old value before history checks.
    requireValue(
      !Object.is(n, -0) && n >= 0 && n <= 1,
      "gains." + key,
      "expected a gain in [0,1] with canonical positive zero",
    );
    return n;
  }
  return Object.freeze({
    specimen: gain("specimen"),
    cluster: gain("cluster"),
    organ: gain("organ"),
  });
}
function healthyCorrection(
  input: unknown,
  path: string,
): OrganCorrection["healthy"] {
  const r = record(
    input,
    [
      "profile",
      "amplitudeM",
      "gainBounds",
      "defaults",
      "damageDefault",
      "perVertexJitter",
    ],
    path,
  );
  const bounds = list(r.gainBounds, finiteNumber, path + ".gainBounds");
  requireValue(
    bounds.length === 2 && Object.is(bounds[0], 0) && bounds[1] === 1,
    path,
    "expected fixed gain bounds",
  );
  const amplitudeM = finiteNumber(r.amplitudeM, path + ".amplitudeM");
  requireValue(
    !Object.is(amplitudeM, -0) && amplitudeM >= 0 && amplitudeM <= 0.002,
    path,
    "synthetic amplitude must be in [0,0.002] metres",
  );
  const defaults = readHealthyCorrectionGains(r.defaults);
  requireValue(
    defaults.specimen === 0 && defaults.cluster === 0 && defaults.organ === 0,
    path,
    "expected neutral default gains",
  );
  requireValue(
    r.damageDefault === false &&
      r.perVertexJitter === false &&
      r.profile === "coherent-product-16uv/1",
    path,
    "only the undamaged coherent profile is supported",
  );
  return Object.freeze({
    profile: r.profile,
    amplitudeM,
    gainBounds: Object.freeze([0, 1] as const),
    defaults,
    damageDefault: false,
    perVertexJitter: false,
  });
}
function organCorrection(input: unknown, path: string): OrganCorrection {
  const r = record(
    input,
    [
      "id",
      "revision",
      "subject",
      "definition",
      "base",
      "instruction",
      "basis",
      "frame",
      "unit",
      "correspondence",
      "healthy",
    ],
    path,
  );
  requireValue(
    r.basis === "authored-sculpt" &&
      r.frame === "organ-local" &&
      r.unit === "m" &&
      r.correspondence === "normalized-uv-fixed-boundary",
    path,
    "expected authored, organ-local UV correspondence in synthetic metres",
  );
  return Object.freeze({
    id: text(r.id, path + ".id"),
    revision: text(r.revision, path + ".revision"),
    subject: correctionSubject(r.subject, path + ".subject"),
    definition: correctionLink(r.definition, path + ".definition"),
    base: correctionLink(r.base, path + ".base"),
    instruction: correctionLink(r.instruction, path + ".instruction"),
    basis: r.basis,
    frame: r.frame,
    unit: r.unit,
    correspondence: r.correspondence,
    healthy: healthyCorrection(r.healthy, path + ".healthy"),
  });
}

/** Validate immutable declarations, not files or a graph. Resolve bytes and the exact organ before using a layer. */
export function readOrganCorrectionArchive(
  input: unknown,
): OrganCorrectionArchive {
  const r = record(
    input,
    ["schema", "scope", "ledger", "sources", "corrections"],
    "corrections",
  );
  requireValue(
    r.schema === CORRECTION_EVIDENCE_SCHEMA && r.scope === "synthetic-only",
    "corrections",
    "unexpected archive scope or version",
  );
  const ledger = readTraitEvidenceLedger(r.ledger);
  const sources = list(r.sources, correctionSource, "corrections.sources");
  const corrections = list(
    r.corrections,
    organCorrection,
    "corrections.layers",
  );
  const { history } = ledger.roles.envelope;
  const ids = traitRoleIds(ledger.roles);
  for (const row of ledger.claims) ids.add(row.id);
  for (const row of ledger.references) ids.add(row.id);
  for (const group of [sources, corrections])
    for (const row of group) {
      requireValue(!ids.has(row.id), "corrections", "duplicate record ID");
      ids.add(row.id);
      requireValue(
        row.subject.specimen === history.specimen.id &&
          row.subject.specimenRevision <= history.revision,
        "corrections",
        "foreign or future specimen",
      );
    }
  const byId = new Map(sources.map((s) => [s.id, s]));
  const used = new Set<string>(),
    organs = new Set<string>();
  for (const c of corrections) {
    const key = JSON.stringify([c.subject.specimenRevision, c.subject.organId]);
    requireValue(
      !organs.has(key),
      "corrections",
      "one bounded layer per organ and study revision; stacking is unsupported",
    );
    organs.add(key);
    const links = [
      [c.definition, "organ-definition"],
      [c.base, "base-surface"],
      [c.instruction, "authored-correction"],
    ] as const;
    const digests = new Set<string>(),
      locators = new Set<string>();
    for (const [link, kind] of links) {
      const s = byId.get(link.id);
      requireValue(
        s &&
          s.kind === kind &&
          sameRoleData(s.subject, c.subject) &&
          s.revision === link.revision &&
          s.sha256 === link.sha256,
        "corrections",
        "wrong source purpose, subject, revision or digest",
      );
      requireValue(
        !digests.has(s.sha256) && !locators.has(s.locator),
        "corrections",
        "definition, base and correction must be separate inputs",
      );
      digests.add(s.sha256);
      locators.add(s.locator);
      used.add(s.id);
    }
  }
  requireValue(
    used.size === sources.length,
    "corrections",
    "unbound source record",
  );
  return Object.freeze({
    schema: CORRECTION_EVIDENCE_SCHEMA,
    scope: "synthetic-only",
    ledger,
    sources,
    corrections,
  });
}

/** Existing source declarations and corrections can be retained, never silently replaced by later revisions. */
export function validateOrganCorrectionTransition(
  previous: unknown,
  current: unknown,
): OrganCorrectionArchive {
  const before = readOrganCorrectionArchive(previous),
    after = readOrganCorrectionArchive(current);
  validateTraitEvidenceTransition(before.ledger, after.ledger);
  const revision = before.ledger.roles.envelope.history.revision;
  for (const field of ["sources", "corrections"] as const) {
    const next = new Map(after[field].map((row) => [row.id, row]));
    const prior = new Set(before[field].map((row) => row.id));
    for (const row of before[field])
      requireValue(
        sameRoleData(next.get(row.id), row),
        "corrections.transition",
        "source or layer removed or rewritten",
      );
    for (const row of after[field])
      requireValue(
        prior.has(row.id) || row.subject.specimenRevision > revision,
        "corrections.transition",
        "backdated layer or source",
      );
  }
  return after;
}

/** Private persistence bridge. V1 envelopes and all typed evidence retain their own versions. */
export const IDENTITY_REGISTER_SCHEMA = "lc-taxonomy-identity-register/2";

type FormalRank =
  "family" | "genus" | "species" | "subspecies" | "variety" | "form";
interface RankCitation {
  readonly literal: string;
  readonly source: TaxonSource;
  readonly provenance: string;
  readonly locus: string;
}
export type RegisterRank =
  | { readonly status: "unknown"; readonly reason: string }
  | (RankCitation & { readonly status: "known"; readonly value: FormalRank })
  | (RankCitation & { readonly status: "unmapped" });

type EditionKind = "dataset-release" | "reviewed-as-of" | "synthetic-release";
type BackboneRole =
  "pinned-inventory" | "separately-cited" | "synthetic-fixture";
export interface TreatmentDeclaration {
  readonly id: string;
  readonly source: TaxonSource;
  readonly provenance: string;
  readonly backbone: BackboneRole;
  readonly edition: { readonly kind: EditionKind; readonly value: string };
  readonly rank: RegisterRank;
}
interface LegacyTreatment {
  readonly backbone: "legacy-unclassified";
  readonly edition: "not-recorded";
  readonly rank: "not-recorded";
}
const unclassified: LegacyTreatment = Object.freeze({
  backbone: "legacy-unclassified",
  edition: "not-recorded",
  rank: "not-recorded",
} as const);
export interface RegisterTreatmentLink {
  readonly ownerId: string;
  readonly treatmentId: string | null;
  readonly assertionId: string | null;
  readonly source: TaxonSource;
  readonly provenance: string;
  readonly baseline: LegacyTreatment;
  readonly declarations: readonly TreatmentDeclaration[];
}

interface RouteDecision {
  readonly id: string;
  readonly alias: string;
  readonly provenance: string;
}
export type RegisterRouteAlias = RouteDecision &
  (
    | { readonly status: "resolved"; readonly specimenId: string }
    | { readonly status: "ambiguous"; readonly candidates: readonly string[] }
  );
export type IdentityRouteResult =
  | { readonly status: "canonical" | "resolved"; readonly specimenId: string }
  | { readonly status: "ambiguous"; readonly candidates: readonly string[] }
  | { readonly status: "not-found" };

type RegisterAliases =
  | { readonly status: "not-recorded" }
  | {
      readonly status: "declared";
      readonly rows: readonly RegisterRouteAlias[];
    };
type RegisterAttachment =
  SpecimenRoleBundle | TraitEvidenceLedger | OrganCorrectionArchive;
export interface IdentityRegister {
  readonly schema: typeof IDENTITY_REGISTER_SCHEMA;
  readonly records: readonly IdentityEnvelope[];
  readonly treatmentLinks: readonly RegisterTreatmentLink[];
  readonly aliases: RegisterAliases;
  readonly attachments: readonly RegisterAttachment[];
}

function ownerId(e: IdentityEnvelope): string {
  return e.kind === "authored-specimen" ? e.history.specimen.id : e.id;
}

/** No spelling match, authority election, or rank inference. Null links are target-only. */
function legacyTreatments(records: readonly IdentityEnvelope[]) {
  const rows: { link: RegisterTreatmentLink; meaning: SourceVersionMeaning }[] =
    [];
  for (const e of records) {
    const append = (
      t: QualifiedNameTreatment,
      treatmentId: string | null,
      assertionId: string | null,
    ) => {
      rows.push({
        link: {
          ownerId: ownerId(e),
          treatmentId,
          assertionId,
          source: t.source,
          provenance: t.provenance,
          baseline: unclassified,
          declarations: [],
        },
        meaning: t.versionMeaning,
      });
    };
    if (e.kind === "taxonomy-target") append(e.treatment, null, null);
    else for (const t of e.treatments) append(t, t.id, t.assertion);
  }
  return rows;
}

function formalRank(literal: string): literal is FormalRank {
  return [
    "family",
    "genus",
    "species",
    "subspecies",
    "variety",
    "form",
  ].includes(literal);
}

function declaredRank(
  input: unknown,
  link: RegisterTreatmentLink,
  path: string,
): RegisterRank {
  const status = dataTag(input, "status", path);
  if (status === "unknown") {
    const r = record(input, ["status", "reason"], path);
    return Object.freeze({ status, reason: text(r.reason, path) });
  }
  requireValue(
    status === "known" || status === "unmapped",
    path,
    "unknown rank disposition",
  );
  const fields = ["status", "literal", "source", "provenance", "locus"];
  if (status === "known") fields.push("value");
  const r = record(input, fields, path);
  const literal = text(r.literal, path);
  requireValue(
    sameSource(source(r.source, path), link.source) &&
      r.provenance === link.provenance,
    path,
    "rank citation does not match the source treatment",
  );
  const cited = {
    literal,
    source: link.source,
    provenance: link.provenance,
    locus: text(r.locus, path),
  };
  if (status === "unmapped") {
    requireValue(
      !formalRank(literal),
      path,
      "recognized rank cannot be unmapped",
    );
    return Object.freeze({ ...cited, status });
  }
  requireValue(
    formalRank(literal) && r.value === literal,
    path,
    "expected an explicit matching formal rank",
  );
  return Object.freeze({ ...cited, status, value: literal });
}

/** Restricted roles for this bridge, not a universal mapping from release dates to backbones. */
const editionRoles: Readonly<
  Record<SourceVersionMeaning, readonly [EditionKind, BackboneRole]>
> = {
  "dataset-release": ["dataset-release", "pinned-inventory"],
  "repository-documented-review-date": ["reviewed-as-of", "separately-cited"],
  "synthetic-release": ["synthetic-release", "synthetic-fixture"],
};
function declarationRow(
  input: unknown,
  link: RegisterTreatmentLink,
  meaning: SourceVersionMeaning,
  path: string,
): TreatmentDeclaration {
  const r = record(
    input,
    ["id", "source", "provenance", "backbone", "edition", "rank"],
    path,
  );
  const edition = record(r.edition, ["kind", "value"], path);
  const [kind, backbone] = editionRoles[meaning];
  requireValue(
    sameSource(source(r.source, path), link.source) &&
      r.provenance === link.provenance,
    path,
    "declaration source mismatch",
  );
  requireValue(
    r.backbone === backbone &&
      edition.kind === kind &&
      edition.value === link.source.version,
    path,
    "edition meaning, value or backbone role mismatch",
  );
  return Object.freeze({
    id: text(r.id, path),
    source: link.source,
    provenance: link.provenance,
    backbone,
    edition: Object.freeze({ kind, value: link.source.version }),
    rank: declaredRank(r.rank, link, path),
  });
}

function linkKey(owner: string, treatment: string | null): string {
  return JSON.stringify([owner, treatment]);
}
function registerLinks(
  records: readonly IdentityEnvelope[],
  input: unknown,
): readonly RegisterTreatmentLink[] {
  const pending = new Map(
    legacyTreatments(records).map((row) => [
      linkKey(row.link.ownerId, row.link.treatmentId),
      row,
    ]),
  );
  const links = list(
    input,
    (item, path) => {
      const r = record(
        item,
        [
          "ownerId",
          "treatmentId",
          "assertionId",
          "source",
          "provenance",
          "baseline",
          "declarations",
        ],
        path,
      );
      const key = linkKey(
        text(r.ownerId, path),
        r.treatmentId === null ? null : text(r.treatmentId, path),
      );
      const expected = pending.get(key);
      requireValue(expected, path, "unknown or repeated treatment link");
      pending.delete(key);
      const { link, meaning } = expected;
      requireValue(
        r.assertionId === link.assertionId &&
          sameSource(source(r.source, path), link.source) &&
          r.provenance === link.provenance,
        path,
        "source, provenance or assertion does not match original",
      );
      const baseline = record(
        r.baseline,
        ["backbone", "edition", "rank"],
        path,
      );
      requireValue(
        sameRoleData(baseline, unclassified),
        path,
        "legacy baseline cannot be reclassified",
      );
      const declarations = list(
        r.declarations,
        (v, p) => declarationRow(v, link, meaning, p),
        path + ".declarations",
      );
      requireValue(
        declarations.length <= 1,
        path,
        "competing declarations require a new treatment",
      );
      return Object.freeze({ ...link, declarations });
    },
    "register.treatmentLinks",
  );
  requireValue(
    pending.size === 0,
    "register.treatmentLinks",
    "missing treatment link",
  );
  return links;
}

function routeSpelling(value: unknown, path: string): string {
  const s = text(value, path);
  requireValue(
    s !== "." &&
      s !== ".." &&
      !/[\s\\/%?#]/u.test(s) &&
      !Array.from(s).some(
        (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
      ),
    path,
    "expected a literal single route segment",
  );
  return s;
}
function routeDecisions(
  input: unknown,
  owners: ReadonlyMap<string, IdentityEnvelope>,
): RegisterAliases {
  const path = "register.aliases";
  const status = dataTag(input, "status", path);
  if (status === "not-recorded") {
    record(input, ["status"], path);
    return Object.freeze({ status });
  }
  requireValue(status === "declared", path, "unsupported alias state");
  const obj = record(input, ["status", "rows"], path);
  const rows = list(
    obj.rows,
    (item, p): RegisterRouteAlias => {
      const state = dataTag(item, "status", p);
      requireValue(
        state === "resolved" || state === "ambiguous",
        p,
        "unsupported alias decision",
      );
      const r = record(
        item,
        [
          "id",
          "alias",
          "provenance",
          "status",
          state === "resolved" ? "specimenId" : "candidates",
        ],
        p,
      );
      const common = {
        id: text(r.id, p),
        alias: routeSpelling(r.alias, p),
        provenance: text(r.provenance, p),
      };
      const authored = (id: string) =>
        owners.get(id)?.kind === "authored-specimen";
      if (state === "resolved") {
        const specimenId = text(r.specimenId, p);
        requireValue(
          authored(specimenId),
          p,
          "unknown or target-only specimen",
        );
        return Object.freeze({ ...common, status: state, specimenId });
      }
      const candidates = uniqueLinks(r.candidates, p);
      requireValue(
        candidates.length >= 2 && candidates.every(authored),
        p,
        "expected distinct authored candidates",
      );
      return Object.freeze({ ...common, status: state, candidates });
    },
    path + ".rows",
  );
  requireValue(rows.length > 0, path, "empty alias declaration");
  return Object.freeze({ status, rows });
}

function registerAttachment(value: unknown, path: string): RegisterAttachment {
  switch (dataTag(value, "schema", path)) {
    case SPECIMEN_ROLE_SCHEMA:
      return readSpecimenRoleBundle(value);
    case TRAIT_EVIDENCE_SCHEMA:
      return readTraitEvidenceLedger(value);
    case CORRECTION_EVIDENCE_SCHEMA:
      return readOrganCorrectionArchive(value);
    default:
      throw new TypeError(path + ": unsupported attachment format");
  }
}
function attachmentRoles(item: RegisterAttachment): SpecimenRoleBundle {
  if (item.schema === SPECIMEN_ROLE_SCHEMA) return item;
  return item.schema === TRAIT_EVIDENCE_SCHEMA ? item.roles : item.ledger.roles;
}
function aliasRows(a: RegisterAliases): readonly RegisterRouteAlias[] {
  return a.status === "declared" ? a.rows : [];
}

/** Check all namespaces together, independent of order. Source-local identifiers stay scoped. */
function registerNamespaces(
  register: IdentityRegister,
  owners: ReadonlyMap<string, IdentityEnvelope>,
) {
  const seen = new Set<string>();
  function reserve(key: string) {
    requireValue(
      !seen.has(key),
      "register",
      "duplicate ID, canonical slug or route alias: " + key,
    );
    seen.add(key);
  }
  function reserveRows(rows: readonly { readonly id: string }[]) {
    for (const r of rows) reserve(r.id);
  }
  for (const e of register.records) {
    reserve(ownerId(e));
    if (e.kind === "authored-specimen") {
      reserve(routeSpelling(e.history.specimen.slug, "register.slug"));
      for (const rows of [
        e.history.assertions,
        e.history.conflicts,
        e.history.assets,
        e.treatments,
      ])
        reserveRows(rows);
    }
  }
  const formalRanks = new Map<string, FormalRank>();
  for (const link of register.treatmentLinks) {
    reserveRows(link.declarations);
    const rank = link.declarations[0]?.rank;
    if (rank?.status === "known")
      formalRanks.set(linkKey(link.ownerId, link.treatmentId), rank.value);
  }
  for (const row of aliasRows(register.aliases)) {
    reserve(row.id);
    reserve(row.alias);
  }
  const attached = new Set<string>();
  for (const item of register.attachments) {
    const roles = attachmentRoles(item),
      id = ownerId(roles.envelope);
    requireValue(
      !attached.has(id) && sameRoleData(owners.get(id), roles.envelope),
      "register.attachments",
      "unknown, changed or multiply attached envelope",
    );
    attached.add(id);
    // A botanical designation is not authority to populate a missing rank.
    // Compare explicit assertions only for the same owner and treatment.
    for (const designation of roles.designations) {
      if (designation.kind !== "botanical-variety") continue;
      const rank = formalRanks.get(linkKey(id, designation.treatment));
      requireValue(
        rank === undefined || rank === designation.rank,
        "register.attachments",
        "botanical variety contradicts its declared treatment rank",
      );
    }
    // assetDetails references the same historical IDs; it does not mint new ones.
    for (const rows of [
      roles.references,
      roles.designations,
      roles.variants,
      roles.observedIndividuals,
    ])
      reserveRows(rows);
    if (item.schema !== SPECIMEN_ROLE_SCHEMA) {
      const ledger = item.schema === TRAIT_EVIDENCE_SCHEMA ? item : item.ledger;
      reserveRows(ledger.claims);
      reserveRows(ledger.references);
    }
    if (item.schema === CORRECTION_EVIDENCE_SCHEMA) {
      reserveRows(item.sources);
      reserveRows(item.corrections);
    }
  }
}

/** Read this exact aggregate version only. Evidence remains a detached, typed sidecar. */
export function readIdentityRegister(input: unknown): IdentityRegister {
  const r = record(
    input,
    ["schema", "records", "treatmentLinks", "aliases", "attachments"],
    "register",
  );
  requireValue(
    r.schema === IDENTITY_REGISTER_SCHEMA,
    "register.schema",
    "unsupported register version",
  );
  const records = list(r.records, readIdentityEnvelope, "register.records");
  requireValue(
    records.length > 0,
    "register.records",
    "at least one v1 envelope required",
  );
  const owners = new Map(records.map((e) => [ownerId(e), e]));
  requireValue(
    owners.size === records.length,
    "register.records",
    "duplicate owner ID",
  );
  const register: IdentityRegister = Object.freeze({
    schema: IDENTITY_REGISTER_SCHEMA,
    records,
    treatmentLinks: registerLinks(records, r.treatmentLinks),
    aliases: routeDecisions(r.aliases, owners),
    attachments: list(
      r.attachments,
      registerAttachment,
      "register.attachments",
    ),
  });
  registerNamespaces(register, owners);
  return register;
}

/** Explicit N-1 bridge for one persisted envelope or a dense batch; never an unversioned snapshot. */
export function migrateIdentityEnvelopeV1(input: unknown): IdentityRegister {
  const records = Array.isArray(input)
    ? list(input, readIdentityEnvelope, "migration.records")
    : [readIdentityEnvelope(input)];
  return readIdentityRegister({
    schema: IDENTITY_REGISTER_SCHEMA,
    records,
    treatmentLinks: legacyTreatments(records).map((row) => row.link),
    aliases: { status: "not-recorded" },
    attachments: [],
  });
}

/** Exact local slug/alias lookup. No normalization, redirects, synonym expansion or tie-breaking. */
export function lookupIdentityRoute(
  input: unknown,
  route: unknown,
): IdentityRouteResult {
  const r = readIdentityRegister(input);
  const name = text(route, "route");
  for (const e of r.records)
    if (e.kind === "authored-specimen" && e.history.specimen.slug === name)
      return Object.freeze({
        status: "canonical",
        specimenId: e.history.specimen.id,
      });
  const alias = aliasRows(r.aliases).find((a) => a.alias === name);
  if (!alias) return Object.freeze({ status: "not-found" });
  return alias.status === "ambiguous"
    ? Object.freeze({ status: "ambiguous", candidates: alias.candidates })
    : Object.freeze({ status: "resolved", specimenId: alias.specimenId });
}

/** A valid current snapshot alone does not prove that a previous one was retained. */
export function validateIdentityRegisterTransition(
  previous: unknown,
  current: unknown,
): IdentityRegister {
  const before = readIdentityRegister(previous),
    after = readIdentityRegister(current);
  const owners = new Map(after.records.map((e) => [ownerId(e), e]));
  for (const e of before.records) {
    const next = owners.get(ownerId(e));
    requireValue(
      next && next.kind === e.kind,
      "register.transition",
      "missing or retyped identity",
    );
    if (sameRoleData(e, next)) continue;
    requireValue(
      e.kind === "authored-specimen",
      "register.transition",
      "target was rewritten",
    );
    validateIdentityEnvelopeTransition(e, next);
  }
  const links = new Map(
    after.treatmentLinks.map((l) => [linkKey(l.ownerId, l.treatmentId), l]),
  );
  for (const l of before.treatmentLinks) {
    const next = links.get(linkKey(l.ownerId, l.treatmentId));
    // The envelope validators retain the linked source and assertion. The legacy baseline is fixed.
    requireValue(
      next &&
        (!l.declarations.length ||
          sameRoleData(l.declarations, next.declarations)),
      "register.transition",
      "historical classification removed or changed",
    );
  }
  const routes = new Map(aliasRows(after.aliases).map((row) => [row.id, row]));
  for (const row of aliasRows(before.aliases))
    requireValue(
      sameRoleData(row, routes.get(row.id)),
      "register.transition",
      "historical route decision removed or changed",
    );
  const children = new Map(
    after.attachments.map((item) => [
      ownerId(attachmentRoles(item).envelope),
      item,
    ]),
  );
  for (const item of before.attachments) {
    const next = children.get(ownerId(attachmentRoles(item).envelope));
    requireValue(
      next && next.schema === item.schema,
      "register.transition",
      "attachment lost or changed format",
    );
    if (sameRoleData(item, next)) continue;
    switch (item.schema) {
      case SPECIMEN_ROLE_SCHEMA:
        validateSpecimenRoleTransition(item, next);
        break;
      case TRAIT_EVIDENCE_SCHEMA:
        validateTraitEvidenceTransition(item, next);
        break;
      case CORRECTION_EVIDENCE_SCHEMA:
        validateOrganCorrectionTransition(item, next);
        break;
    }
  }
  return after;
}

// JSON.stringify alone changes a valid legacy role value of -0 to +0. Only walk validated plain data.
function persistedValue(value: unknown): string {
  if (Object.is(value, -0)) return "-0";
  if (Array.isArray(value))
    return "[" + value.map(persistedValue).join(",") + "]";
  if (value !== null && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .map(([k, v]) => JSON.stringify(k) + ":" + persistedValue(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}

/** Stable JSON text in reader field order, preserving declared row order and signed zeros. */
export function serializeIdentityRegister(input: unknown): string {
  return persistedValue(readIdentityRegister(input));
}
