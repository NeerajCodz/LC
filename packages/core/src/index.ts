/** Provisional, renderer-independent CORE-001 subset. Not a frozen SDK contract. */
declare const organIdBrand: unique symbol;
declare const instanceIdBrand: unique symbol;
declare const placementKeyBrand: unique symbol;
export type OrganId = string & { readonly [organIdBrand]: true };
export type InstanceId = string & { readonly [instanceIdBrand]: true };
export type PlacementKey = string & { readonly [placementKeyBrand]: true };
export type Vector3 = readonly [number, number, number];
export type QuaternionXYZW = readonly [number, number, number, number];
export interface LocalFrame {
  readonly translation: Vector3;
  readonly rotationXYZW: QuaternionXYZW;
}
export interface OrganNode {
  readonly id: OrganId;
  readonly role: string;
  readonly name?: string;
  readonly parent: OrganId | null;
  readonly lineage: string;
  readonly symmetry?: Readonly<{ group: string; member: number }>;
  readonly attachment: Readonly<{
    kind: 'inserts-on';
    carrier: OrganId;
    axialFraction: number;
    azimuthRad: number;
  }> | null;
  readonly frame: LocalFrame;
}
export type CoordinateSpace = Readonly<{
  origin: 'rooted';
  units: Readonly<{ length: 'm'; angle: 'rad'; time: 's' }>;
  calibration: Readonly<{ status: 'synthetic'; reference: string }>;
}> | Readonly<{
  origin: 'legacy-head';
  units: Readonly<{ length: 'source-unit'; angle: 'rad'; time: 's' }>;
  calibration: Readonly<{
    status: 'unknown';
    sourceReference: string;
    metersPerSourceUnit: null;
    dimensionalReference: null;
    uncertaintyMeters: null;
    legacyToSI: null;
  }>;
}>;
export type OrganGraph = CoordinateSpace & Readonly<{
  schemaVersion: 'core-preview-1';
  coordinateFrame: 'RH_Y_UP_Z_FRONT';
  nodes: readonly OrganNode[];
}>;
export type ValidationCode = 'shape' | 'unknown-field' | 'text' | 'number' | 'literal' |
  'range' | 'quaternion' | 'duplicate-id' | 'unresolved-parent' | 'unresolved-carrier' |
  'cycle' | 'root-count' | 'root-origin' | 'units';

export class CoreValidationError extends Error {
  readonly code: ValidationCode;
  readonly path: string;
  constructor(code: ValidationCode, path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = 'CoreValidationError';
    this.code = code;
    this.path = path;
  }
}
function fail(code: ValidationCode, path: string, message: string): never {
  throw new CoreValidationError(code, path, message);
}
function record(value: unknown, path: string, fields: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    fail('shape', path, 'expected a plain data object');
  }
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !fields.includes(key)) fail('unknown-field', path, 'unsupported field');
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) fail('shape', `${path}.${key}`, 'expected an enumerable data field');
  }
  return value as Record<string, unknown>;
}
function text(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.trim() !== value || /[\u0000-\u001f\u007f]/u.test(value)) {
    fail('text', path, 'expected nonempty text without surrounding whitespace or control characters');
  }
  return value;
}
function literal<T extends string | null>(value: unknown, expected: T, path: string): T {
  if (value !== expected) fail('literal', path, `expected ${String(expected)}`);
  return expected;
}
function finite(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail('number', path, 'expected a finite number');
  return value;
}
function denseArray(value: unknown, path: string, length?: number): unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype ||
      (length !== undefined && value.length !== length)) fail('shape', path, 'expected a plain dense array of the required length');
  for (let i = 0; i < value.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    if (!descriptor || !('value' in descriptor)) fail('shape', `${path}[${i}]`, 'expected an own data element');
  }
  for (const key of Reflect.ownKeys(value)) {
    if (key !== 'length' && (typeof key !== 'string' || !/^(0|[1-9]\d*)$/u.test(key) || Number(key) >= value.length)) {
      fail('shape', path, 'unexpected array property');
    }
  }
  return value;
}
function frame(value: unknown, path: string): LocalFrame {
  const input = record(value, path, ['translation', 'rotationXYZW']);
  const translation = denseArray(input.translation, `${path}.translation`, 3).map((n, i) => finite(n, `${path}.translation[${i}]`));
  const rotation = denseArray(input.rotationXYZW, `${path}.rotationXYZW`, 4).map((n, i) => finite(n, `${path}.rotationXYZW[${i}]`));
  // Reject, do not normalize: changing an authored pose is not validation.
  if (Math.abs(Math.hypot(...rotation) - 1) > 1e-10) fail('quaternion', `${path}.rotationXYZW`, 'expected a unit XYZW quaternion (tolerance 1e-10)');
  return Object.freeze({
    translation: Object.freeze(translation) as unknown as Vector3,
    rotationXYZW: Object.freeze(rotation) as unknown as QuaternionXYZW,
  });
}
/** IDs are opaque authored keys, never derived from a role, catalog slug or index. */
export function parseOrganId(value: unknown): OrganId {
  return text(value, '$organId') as OrganId;
}
export function parseInstanceId(value: unknown): InstanceId {
  return text(value, '$instanceId') as InstanceId;
}
/** Tuple encoding avoids delimiter collisions; it is not a taxonomy/registry ID. */
export function placementKey(instance: InstanceId, organ: OrganId): PlacementKey {
  return JSON.stringify([parseInstanceId(instance), parseOrganId(organ)]) as PlacementKey;
}
function organNode(value: unknown, path: string): OrganNode {
  const input = record(value, path, ['id', 'role', 'name', 'parent', 'lineage', 'symmetry', 'attachment', 'frame']);
  let attachment: OrganNode['attachment'] = null;
  if (input.attachment !== null) {
    const item = record(input.attachment, `${path}.attachment`, ['kind', 'carrier', 'axialFraction', 'azimuthRad']);
    const axialFraction = finite(item.axialFraction, `${path}.attachment.axialFraction`);
    if (axialFraction < 0 || axialFraction > 1) fail('range', `${path}.attachment.axialFraction`, 'expected a fraction in [0, 1]');
    attachment = Object.freeze({
      kind: literal(item.kind, 'inserts-on', `${path}.attachment.kind`),
      carrier: text(item.carrier, `${path}.attachment.carrier`) as OrganId,
      axialFraction,
      azimuthRad: finite(item.azimuthRad, `${path}.attachment.azimuthRad`),
    });
  }
  let symmetry: OrganNode['symmetry'];
  if (Object.hasOwn(input, 'symmetry')) {
    const item = record(input.symmetry, `${path}.symmetry`, ['group', 'member']);
    const member = finite(item.member, `${path}.symmetry.member`);
    if (!Number.isSafeInteger(member) || member < 0) fail('range', `${path}.symmetry.member`, 'expected a nonnegative safe integer');
    symmetry = Object.freeze({ group: text(item.group, `${path}.symmetry.group`), member });
  }
  return Object.freeze({
    id: text(input.id, `${path}.id`) as OrganId,
    role: text(input.role, `${path}.role`),
    ...(Object.hasOwn(input, 'name') ? { name: text(input.name, `${path}.name`) } : {}),
    parent: input.parent === null ? null : text(input.parent, `${path}.parent`) as OrganId,
    lineage: text(input.lineage, `${path}.lineage`),
    ...(symmetry ? { symmetry } : {}),
    attachment,
    frame: frame(input.frame, `${path}.frame`),
  });
}
function coordinateSpace(input: Record<string, unknown>): CoordinateSpace {
  const units = record(input.units, '$.units', ['length', 'angle', 'time']);
  literal(units.angle, 'rad', '$.units.angle');
  literal(units.time, 's', '$.units.time');
  const calibration = record(input.calibration, '$.calibration', ['status', 'reference', 'sourceReference', 'metersPerSourceUnit', 'dimensionalReference', 'uncertaintyMeters', 'legacyToSI']);
  if (calibration.status === 'synthetic') {
    record(calibration, '$.calibration', ['status', 'reference']);
    if (units.length !== 'm') fail('units', '$.units.length', 'synthetic SI coordinates require meters');
    return Object.freeze({
      origin: literal(input.origin, 'rooted', '$.origin'),
      units: Object.freeze({ length: 'm', angle: 'rad', time: 's' }),
      calibration: Object.freeze({ status: 'synthetic', reference: text(calibration.reference, '$.calibration.reference') }),
    });
  }
  literal(calibration.status, 'unknown', '$.calibration.status');
  record(calibration, '$.calibration', ['status', 'sourceReference', 'metersPerSourceUnit', 'dimensionalReference', 'uncertaintyMeters', 'legacyToSI']);
  if (units.length !== 'source-unit') fail('units', '$.units.length', 'unknown legacy scale must remain in source units');
  return Object.freeze({
    origin: literal(input.origin, 'legacy-head', '$.origin'),
    units: Object.freeze({ length: 'source-unit', angle: 'rad', time: 's' }),
    calibration: Object.freeze({
      status: 'unknown',
      sourceReference: text(calibration.sourceReference, '$.calibration.sourceReference'),
      metersPerSourceUnit: literal(calibration.metersPerSourceUnit, null, '$.calibration.metersPerSourceUnit'),
      dimensionalReference: literal(calibration.dimensionalReference, null, '$.calibration.dimensionalReference'),
      uncertaintyMeters: literal(calibration.uncertaintyMeters, null, '$.calibration.uncertaintyMeters'),
      legacyToSI: literal(calibration.legacyToSI, null, '$.calibration.legacyToSI'),
    }),
  });
}
function validateTopology(nodes: readonly OrganNode[], origin: CoordinateSpace['origin']): void {
  const byId = new Map<OrganId, OrganNode>();
  const index = new Map<OrganId, number>();
  nodes.forEach((node, i) => {
    if (byId.has(node.id)) fail('duplicate-id', `$.nodes[${i}].id`, 'duplicate stable organ ID');
    byId.set(node.id, node);
    index.set(node.id, i);
  });
  const dependents = new Map<OrganId, OrganId[]>();
  const degree = new Map<OrganId, number>();
  for (const node of nodes) {
    const path = `$.nodes[${index.get(node.id)}]`;
    if (node.parent !== null && !byId.has(node.parent)) fail('unresolved-parent', `${path}.parent`, 'unresolved parent ID');
    if (node.attachment !== null && !byId.has(node.attachment.carrier)) fail('unresolved-carrier', `${path}.attachment.carrier`, 'unresolved carrier ID');
    const dependencies = new Set<OrganId>();
    if (node.parent !== null) dependencies.add(node.parent);
    if (node.attachment !== null) dependencies.add(node.attachment.carrier);
    degree.set(node.id, dependencies.size);
    for (const dependency of dependencies) {
      const children = dependents.get(dependency) ?? [];
      children.push(node.id);
      dependents.set(dependency, children);
    }
  }
  // Iterative traversal handles deep authored graphs without call-stack recursion.
  const ready = nodes.filter(node => degree.get(node.id) === 0).map(node => node.id);
  for (let i = 0; i < ready.length; i++) {
    for (const child of dependents.get(ready[i]!) ?? []) {
      const remaining = degree.get(child)! - 1;
      degree.set(child, remaining);
      if (remaining === 0) ready.push(child);
    }
  }
  if (ready.length !== nodes.length) fail('cycle', '$.nodes', 'containment and attachment dependencies must be acyclic');
  const roots = nodes.filter(node => node.parent === null);
  if (roots.length !== 1) fail('root-count', '$.nodes', 'preview supports exactly one containment root');
  const root = roots[0]!;
  if (origin === 'rooted' && root.frame.translation.some(value => value !== 0)) {
    fail('root-origin', `$.nodes[${index.get(root.id)}].frame.translation`, 'rooted coordinates require a root at the origin');
  }
}
/**
 * Validate plain data, resolve IDs and return a deeply frozen independent graph.
 * Strict fields deliberately reject unsupported semantics instead of dropping them.
 * Only synthetic SI and explicitly unknown legacy coordinates are supported here.
 */
export function parseOrganGraph(value: unknown): OrganGraph {
  const input = record(value, '$', ['schemaVersion', 'coordinateFrame', 'origin', 'units', 'calibration', 'nodes']);
  const schemaVersion = literal(input.schemaVersion, 'core-preview-1', '$.schemaVersion');
  const coordinateFrame = literal(input.coordinateFrame, 'RH_Y_UP_Z_FRONT', '$.coordinateFrame');
  const space = coordinateSpace(input);
  const nodes = denseArray(input.nodes, '$.nodes').map((node, i) => organNode(node, `$.nodes[${i}]`));
  validateTopology(nodes, space.origin);
  // Code-unit ordinal comparison is stable; localeCompare and traversal order are not identity.
  nodes.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return Object.freeze({ schemaVersion, coordinateFrame, ...space, nodes: Object.freeze(nodes) });
}
