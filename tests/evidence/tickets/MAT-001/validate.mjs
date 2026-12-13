/** MAT-001 data-contract checks only; this module does not construct a material. */
const VERSION = 'lc.tissue/1';
const GROUPS = ['pigment', 'absorption', 'scattering', 'thickness', 'surface', 'roughness', 'cuticle', 'microNormals', 'veins', 'sides', 'hydrationAge', 'pollen', 'trichomes'];
const ROLES = ['petal', 'petaloid-sepal', 'calyx', 'stigma', 'pollen', 'leaf'];
const SIDE_ROLES = new Set(['petal', 'petaloid-sepal', 'calyx', 'leaf']);
const EVIDENCE = ['measured', 'calibrated', 'source-backed', 'inferred', 'authored', 'approximate'];
const STATES = ['known', 'unknown', 'unsupported', 'not-applicable'];
const TIERS = ['cycles', 'realtime', 'gltfCore'];
const EXTERNAL = ['lighting', 'exposure', 'toneMapping', 'camera', 'viewerTheme'];
const PHYSICAL_FIELDS = new Set(['absorption.coefficientRGB', 'scattering.coefficientRGB', 'scattering.anisotropy', 'thickness.meters', 'surface.ior', 'veins.reliefMeters', 'trichomes.density', 'hydrationAge.hydrationFraction', 'hydrationAge.ageFraction']);
// A version is immutable: adding fields or changing their unit needs a new version.
const SIGNATURES = {
  'pigment.baseRGB': ['rgb', '1', 'linear-sRGB-D65'],
  'pigment.variationAmplitude': ['scalar', '1', 'scalar'],
  'pigment.variationFrequency': ['scalar', 'cycles/organ-uv', 'scalar'],
  'absorption.coefficientRGB': ['rgb', '1/m', 'linear-sRGB-D65'],
  'scattering.coefficientRGB': ['rgb', '1/m', 'linear-sRGB-D65'],
  'scattering.anisotropy': ['scalar', '1', 'scalar'],
  'thickness.meters': ['scalar', 'm', 'scalar'],
  'surface.ior': ['scalar', '1', 'scalar'],
  'roughness.perceptual': ['scalar', '1', 'scalar'],
  'cuticle.coverage': ['scalar', '1', 'scalar'],
  'cuticle.roughness': ['scalar', '1', 'scalar'],
  'microNormals.strength': ['scalar', '1', 'scalar'],
  'veins.reliefMeters': ['scalar', 'm', 'scalar'],
  'sides.upperRGB': ['rgb', '1', 'linear-sRGB-D65'],
  'sides.lowerRGB': ['rgb', '1', 'linear-sRGB-D65'],
  'hydrationAge.hydrationFraction': ['scalar', '1', 'scalar'],
  'hydrationAge.ageFraction': ['scalar', '1', 'scalar'],
  'pollen.coverage': ['scalar', '1', 'scalar'],
  'trichomes.density': ['scalar', 'count/m2', 'scalar'],
};


// lc.tissue/1 semantic contract, independent of the caller's schema object.
// A different domain, admissible range, or organ applicability requires lc.tissue/2.
const VERSIONED_SEMANTICS = {
  'pigment.baseRGB': ['organ-uv', 0, 1, 'all'],
  'pigment.variationAmplitude': ['organ-uv', 0, 0.2, 'all'],
  'pigment.variationFrequency': ['organ-uv', 0, 64, 'all'],
  'absorption.coefficientRGB': ['region-constant', 0, 1000000, 'all'],
  'scattering.coefficientRGB': ['region-constant', 0, 1000000, 'all'],
  'scattering.anisotropy': ['region-constant', -0.99, 0.99, 'all'],
  'thickness.meters': ['organ-uv', 0, 0.1, 'all'],
  'surface.ior': ['region-constant', 1, 3, 'all'],
  'roughness.perceptual': ['organ-uv', 0, 1, 'all'],
  'cuticle.coverage': ['organ-uv', 0, 1, 'all'],
  'cuticle.roughness': ['organ-uv', 0, 1, 'all'],
  'microNormals.strength': ['tangent-space', 0, 1, 'all'],
  'veins.reliefMeters': ['organ-uv', 0, 0.01, 'sided'],
  'sides.upperRGB': ['organ-uv', 0, 1, 'sided'],
  'sides.lowerRGB': ['organ-uv', 0, 1, 'sided'],
  'hydrationAge.hydrationFraction': ['region-constant', 0, 1, 'all'],
  'hydrationAge.ageFraction': ['region-constant', 0, 1, 'all'],
  'pollen.coverage': ['organ-uv', 0, 1, 'pollen'],
  'trichomes.density': ['organ-uv', 0, 100000000, 'sided'],
};
const VERSIONED_APPLICABILITY = {
  all: ROLES,
  sided: ['petal', 'petaloid-sepal', 'calyx', 'leaf'],
  pollen: ['stigma', 'petal', 'pollen'],
};

function fail(path, message) { throw new TypeError(`${path}: ${message}`); }
function object(value, path) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected object');
}
function keys(value, expected, path) {
  object(value, path);
  const actual = Object.keys(value);
  const absent = expected.filter(key => !Object.hasOwn(value, key));
  const extra = actual.filter(key => !expected.includes(key));
  if (absent.length || extra.length) fail(path, `missing [${absent}] or unexpected [${extra}] keys`);
}
function string(value, path) {
  if (typeof value !== 'string' || !value.trim()) fail(path, 'expected nonempty string');
}
function finite(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'expected finite number');
}
function finiteTuple(values, length, path) {
  if (!Array.isArray(values) || values.length !== length) fail(path, `expected ${length}-value tuple`);
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(values, i)) fail(`${path}[${i}]`, 'missing tuple value');
    finite(values[i], `${path}[${i}]`);
  }
}
function organUV(uv, path) {
  finiteTuple(uv, 2, path);
  for (let i = 0; i < 2; i++) {
    if (uv[i] < 0 || uv[i] > 1) fail(path, 'outside organ UV domain');
  }
}
function uniqueStrings(values, path) {
  if (!Array.isArray(values) || values.some(x => typeof x !== 'string') || new Set(values).size !== values.length) fail(path, 'expected unique strings');
}
function sameMembers(values, expected, path) {
  uniqueStrings(values, path);
  if (values.length !== expected.length || expected.some(x => !values.includes(x))) fail(path, `expected exactly [${expected}]`);
}
function validValue(value, descriptor, path) {
  const values = descriptor.kind === 'rgb' ? value : [value];
  if (descriptor.kind === 'rgb' && (!Array.isArray(value) || value.length !== 3)) fail(path, 'expected RGB triple');
  for (let i = 0; i < values.length; i++) {
    finite(values[i], `${path}[${i}]`);
    if (values[i] < descriptor.range[0] || values[i] > descriptor.range[1]) fail(path, `outside [${descriptor.range}]`);
  }
}

export function validateSchema(schema) {
  keys(schema, ['schemaVersion', 'purpose', 'coordinateFrame', 'roles', 'sides', 'groups', 'evidenceStatuses', 'fieldStates', 'fields'], 'schema');
  if (schema.schemaVersion !== VERSION) fail('schemaVersion', `unsupported version ${schema.schemaVersion}`);
  string(schema.purpose, 'purpose');
  if (schema.coordinateFrame !== 'anatomical-organ-uv') fail('coordinateFrame', 'must use anatomical UV');
  sameMembers(schema.roles, ROLES, 'roles');
  sameMembers(schema.sides, ['upper', 'lower', 'none'], 'sides');
  sameMembers(schema.groups, GROUPS, 'groups');
  sameMembers(schema.evidenceStatuses, EVIDENCE, 'evidenceStatuses');
  sameMembers(schema.fieldStates, STATES, 'fieldStates');
  keys(schema.fields, Object.keys(SIGNATURES), 'fields');
  for (const [id, descriptor] of Object.entries(schema.fields)) {
    const path = `fields.${id}`;
    keys(descriptor, ['group', 'kind', 'unit', 'encoding', 'coordinateDomain', 'range', 'appliesTo', 'definition'], path);
    string(descriptor.definition, `${path}.definition`);
    if (descriptor.group !== id.split('.')[0]) fail(path, 'semantic group mismatch');
    const [kind, unit, encoding] = SIGNATURES[id];
    if (descriptor.kind !== kind || descriptor.unit !== unit || descriptor.encoding !== encoding) fail(path, 'versioned field signature mismatch');
    finiteTuple(descriptor.range, 2, `${path}.range`);
    const [domain, min, max, roleSet] = VERSIONED_SEMANTICS[id];
    if (descriptor.coordinateDomain !== domain) fail(`${path}.coordinateDomain`, 'versioned field domain mismatch');
    if (descriptor.range[0] !== min || descriptor.range[1] !== max) fail(`${path}.range`, 'versioned field range mismatch');
    sameMembers(descriptor.appliesTo, VERSIONED_APPLICABILITY[roleSet], `${path}.appliesTo`);
  }
  return schema;
}

export function validateTissueRecord(record, schema) {
  validateSchema(schema);
  keys(record, ['id', 'organId', 'role', 'region', 'side', 'seed', 'coordinateFrame', 'sampleUV', 'fields'], 'record');
  for (const name of ['id', 'organId', 'region']) string(record[name], name);
  if (!ROLES.includes(record.role)) fail('role', 'unknown anatomical role');
  if (!schema.sides.includes(record.side)) fail('side', 'unknown side');
  if (SIDE_ROLES.has(record.role) !== (record.side !== 'none')) fail('side', 'role requires upper/lower or none as appropriate');
  if (!Number.isSafeInteger(record.seed) || record.seed < 0) fail('seed', 'expected nonnegative safe integer');
  if (record.coordinateFrame !== schema.coordinateFrame) fail('coordinateFrame', 'camera/world coordinates forbidden');
  organUV(record.sampleUV, 'sampleUV');
  keys(record.fields, Object.keys(schema.fields), 'record.fields');
  for (const [id, descriptor] of Object.entries(schema.fields)) {
    const field = record.fields[id];
    const path = `record.fields.${id}`;
    object(field, path);
    if (!STATES.includes(field.state)) fail(path, 'invalid state');
    const applicable = descriptor.appliesTo.includes(record.role);
    if (!applicable && field.state !== 'not-applicable') fail(path, 'field does not belong to role');
    if (applicable && field.state === 'not-applicable') fail(path, 'applicable field cannot be not-applicable');
    const expected = field.state === 'known'
      ? ['state', 'unit', 'encoding', 'evidence', 'source', 'value', ...(PHYSICAL_FIELDS.has(id) && !['measured', 'calibrated'].includes(field.evidence) ? ['interpretation'] : [])]
      : ['state', 'unit', 'encoding', 'reason'];
    keys(field, expected, path);
    if (field.unit !== descriptor.unit || field.encoding !== descriptor.encoding) fail(path, 'wrong unit or encoding');
    if (field.state === 'known') {
      if (!EVIDENCE.includes(field.evidence)) fail(path, 'invalid evidence status');
      string(field.source, `${path}.source`);
      validValue(field.value, descriptor, `${path}.value`);
      if (PHYSICAL_FIELDS.has(id) && !['measured', 'calibrated'].includes(field.evidence) && field.interpretation !== 'effective-approximation') fail(path, 'authored physical-looking input must be labelled effective-approximation');
    } else string(field.reason, `${path}.reason`);
  }
  const a = record.fields['pigment.variationAmplitude'].state === 'known';
  const f = record.fields['pigment.variationFrequency'].state === 'known';
  if (a !== f) fail('pigment.variation', 'amplitude and frequency must both be known or both unresolved');
  return record;
}

export function validateFixture(fixture, schema) {
  validateSchema(schema);
  keys(fixture, ['schemaVersion', 'purpose', 'records'], 'fixture');
  if (fixture.schemaVersion !== schema.schemaVersion) fail('fixture.schemaVersion', 'version mismatch');
  string(fixture.purpose, 'fixture.purpose');
  if (!Array.isArray(fixture.records) || !fixture.records.length) fail('fixture.records', 'expected records');
  const ids = new Set();
  const ownership = new Set();
  for (const record of fixture.records) {
    validateTissueRecord(record, schema);
    for (const [id, field] of Object.entries(record.fields)) {
      if (field.state === 'known' && (field.evidence !== 'authored' || field.source !== 'synthetic-fixture:MAT-001'))
        fail(`fixture.records.${record.id}.${id}`, 'synthetic fixture cannot claim non-authored or external evidence');
    }
    if (ids.has(record.id)) fail('fixture.records', 'duplicate ID');
    ids.add(record.id);
    const owner = [record.organId, record.role, record.region, record.side].join('/');
    if (ownership.has(owner)) fail('fixture.records', 'duplicate semantic owner');
    ownership.add(owner);
  }
  return fixture;
}

export function validateTierMapping(mapping, schema) {
  validateSchema(schema);
  keys(mapping, ['schemaVersion', 'implementationState', 'tiers', 'externalToTissue', 'fieldMappings'], 'mapping');
  if (mapping.schemaVersion !== schema.schemaVersion) fail('mapping.schemaVersion', 'version mismatch');
  string(mapping.implementationState, 'implementationState');
  keys(mapping.tiers, TIERS, 'tiers');
  TIERS.forEach(tier => string(mapping.tiers[tier], `tiers.${tier}`));
  sameMembers(mapping.externalToTissue, EXTERNAL, 'externalToTissue');
  keys(mapping.fieldMappings, Object.keys(schema.fields), 'fieldMappings');
  for (const [id, tiers] of Object.entries(mapping.fieldMappings)) {
    keys(tiers, TIERS, `fieldMappings.${id}`);
    for (const tier of TIERS) {
      const entry = tiers[tier], path = `fieldMappings.${id}.${tier}`;
      keys(entry, ['capability', 'representation', 'requires', 'limitation', 'fallback'], path);
      if (!['representable', 'approximate', 'unsupported'].includes(entry.capability)) fail(path, 'invalid capability');
      string(entry.representation, `${path}.representation`);
      uniqueStrings(entry.requires, `${path}.requires`);
      for (const key of ['limitation', 'fallback']) if (typeof entry[key] !== 'string') fail(path, `${key} must be a string`);
      if (entry.capability === 'unsupported' && (!entry.limitation.trim() || !entry.fallback.trim())) fail(path, 'unsupported mapping requires limitation and fallback');
      if (entry.capability === 'approximate' && !entry.limitation.trim()) fail(path, 'approximation requires limitation');
    }
  }
  return mapping;
}

function hash32(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
function smooth(x) { return x * x * (3 - 2 * x); }
function mix(a, b, t) { return a + (b - a) * t; }
function organNoise(record, u, v, frequency) {
  const x = u * frequency, y = v * frequency;
  const i = Math.floor(x), j = Math.floor(y), fu = smooth(x - i), fv = smooth(y - j);
  const key = `${record.seed}/${record.organId}/${record.role}/${record.side}`;
  const n = (a, b) => hash32(`${key}/${a}/${b}`) / 0xffffffff;
  return 2 * mix(mix(n(i, j), n(i + 1, j), fu), mix(n(i, j + 1), n(i + 1, j + 1), fu), fv) - 1;
}

/** Only an authored RGB-proxy fixture sample; never a measured/spectral material. */
export function sampleAuthoredPigment(record, schema, uv = record.sampleUV) {
  validateTissueRecord(record, schema);
  organUV(uv, 'uv');
  const sided = record.side === 'none' ? null : record.fields[`sides.${record.side}RGB`];
  const pigment = sided?.state === 'known' ? sided : record.fields['pigment.baseRGB'];
  if (pigment.state !== 'known') return null;
  const amplitude = record.fields['pigment.variationAmplitude'];
  const frequency = record.fields['pigment.variationFrequency'];
  const delta = amplitude.state === 'known' ? amplitude.value * organNoise(record, uv[0], uv[1], frequency.value) : 0;
  return pigment.value.map(channel => Math.min(1, Math.max(0, channel * (1 + delta))));
}
