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
