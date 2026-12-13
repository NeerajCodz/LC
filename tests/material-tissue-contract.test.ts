import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateSchema,
  validateTissueRecord,
  validateFixture,
  validateTierMapping,
  sampleAuthoredPigment,
} from './evidence/tickets/MAT-001/validate.mjs';

const base = new URL('./evidence/tickets/MAT-001/', import.meta.url);
const load = (name: string) => JSON.parse(readFileSync(new URL(`${name}.json`, base), 'utf8'));
const copy = <T>(value: T): T => structuredClone(value);
const schema = load('tissue-schema');
const fixture = load('semantic-region-fixture');
const mapping = load('tier-mapping');
const petal = fixture.records.find((record: { id: string }) => record.id === 'petal-body-upper');

type MutableRecord = { fields: Record<string, Record<string, unknown>>; [key: string]: unknown };
function rejected(mutator: (record: MutableRecord) => void, message?: RegExp) {
  const record = copy(petal);
  mutator(record);
  assert.throws(() => validateTissueRecord(record, schema), message);
}

test('MAT-001 has thirteen semantic groups, nineteen exact fields, and an immutable version', () => {
  assert.equal(validateSchema(schema), schema);
  assert.equal(schema.groups.length, 13);
  assert.equal(Object.keys(schema.fields).length, 19);
  const v = copy(schema); v.schemaVersion = 'lc.tissue/2';
  assert.throws(() => validateSchema(v), /unsupported version/);
  const extra = copy(schema); extra.fields['renderer.exposure'] = extra.fields['pigment.baseRGB'];
  assert.throws(() => validateSchema(extra), /unexpected/);
  const badUnit = copy(schema); badUnit.fields['absorption.coefficientRGB'].unit = '1';
  assert.throws(() => validateSchema(badUnit), /signature/);
});

test('MAT-001 rejects sparse normalized UV and range tuples before sampling', () => {
  const missingU = copy(petal); missingU.sampleUV = [, 0.5];
  assert.throws(() => validateTissueRecord(missingU, schema), /sampleUV/);
  const missingV = copy(petal); missingV.sampleUV = [0.5, ,];
  assert.throws(() => validateTissueRecord(missingV, schema), /sampleUV/);
  assert.throws(() => sampleAuthoredPigment(petal, schema, [, 0.5]), /uv/);
  assert.throws(() => sampleAuthoredPigment(petal, schema, [0.5, ,]), /uv/);
  const noRange = copy(schema); noRange.fields['pigment.baseRGB'].range = Array(2);
  assert.throws(() => validateSchema(noRange), /range/);
  const oneSided = copy(schema); oneSided.fields['pigment.baseRGB'].range = [0, ,];
  assert.throws(() => validateSchema(oneSided), /range/);
});

test('lc.tissue/1 refuses semantic range, coordinate-domain, and applicability changes', () => {
  const broadRange = copy(schema);
  broadRange.fields['pigment.baseRGB'].range = [-100, 100];
  assert.throws(() => validateSchema(broadRange), /versioned|range/);
  const invalidPigment = copy(petal);
  invalidPigment.fields['pigment.baseRGB'].value = [-99, 10, 2];
  assert.throws(() => validateTissueRecord(invalidPigment, broadRange), /versioned|range/);
  const newDomain = copy(schema);
  newDomain.fields['pigment.baseRGB'].coordinateDomain = 'tangent-space';
  assert.throws(() => validateSchema(newDomain), /versioned|coordinateDomain/);
  const stigmaOnly = copy(schema);
  stigmaOnly.fields['pigment.baseRGB'].appliesTo = ['stigma'];
  assert.throws(() => validateSchema(stigmaOnly), /versioned|appliesTo/);
});

test('every lc.tissue/1 field pins its own semantic descriptor', () => {
  for (const id of Object.keys(schema.fields)) {
    const range = copy(schema);
    range.fields[id].range[1] += 1;
    assert.throws(() => validateSchema(range), /versioned field range/, `${id} range`);
    const domain = copy(schema);
    domain.fields[id].coordinateDomain = domain.fields[id].coordinateDomain === 'organ-uv'
      ? 'region-constant' : 'organ-uv';
    assert.throws(() => validateSchema(domain), /versioned field domain/, `${id} domain`);
    const roles = copy(schema);
    roles.fields[id].appliesTo = roles.fields[id].appliesTo.slice(1);
    assert.throws(() => validateSchema(roles), /appliesTo/, `${id} applicability`);
  }
});

test('all thirteen semantic fixture records are synthetic and explicitly unresolved where unmeasured', () => {
  assert.equal(validateFixture(fixture, schema), fixture);
  assert.equal(fixture.records.length, 13);
  const roles = new Set(fixture.records.map((record: { role: string }) => record.role));
  assert.deepEqual([...roles].sort(), [...schema.roles].sort());
  for (const record of fixture.records) {
    for (const field of Object.values(record.fields) as Array<{ state: string; evidence?: string; source?: string }>) {
      if (field.state !== 'known') continue;
      assert.equal(field.evidence, 'authored');
      assert.equal(field.source, 'synthetic-fixture:MAT-001');
    }
    for (const id of ['absorption.coefficientRGB', 'scattering.coefficientRGB', 'thickness.meters', 'surface.ior'])
      assert.equal(record.fields[id].state, 'unknown');
  }
});

test('malformed, ambiguous, ownerless, wrong-unit, and nonfinite values fail closed', () => {
  rejected(r => { delete r.fields['pigment.baseRGB']; }, /missing/);
  rejected(r => { r.fields['extra.gain'] = {}; }, /unexpected/);
  rejected(r => { delete r.fields['pigment.baseRGB'].state; }, /invalid state/);
  rejected(r => { r.fields['pigment.baseRGB'].state = 'unknown'; }, /unexpected/);
  rejected(r => { r.fields['pigment.baseRGB'].unit = 'nm'; }, /wrong unit/);
  rejected(r => { r.fields['pigment.baseRGB'].encoding = 'sRGB-display'; }, /wrong unit or encoding/);
  rejected(r => { r.fields['pigment.baseRGB'].source = ''; }, /nonempty/);
  rejected(r => { r.fields['pigment.baseRGB'].evidence = 'measured-ish'; }, /evidence/);
  rejected(r => { r.fields['pigment.baseRGB'].value = [0, 0.5]; }, /triple/);
  rejected(r => { r.fields['pigment.baseRGB'].value = [0, Infinity, 0]; }, /finite/);
  rejected(r => { r.fields['pigment.baseRGB'].value = [0, -0.001, 0]; }, /outside/);
  rejected(r => { r.fields['absorption.coefficientRGB'].value = 0; }, /unexpected/);
  rejected(r => { r.fields['sides.lowerRGB'].state = 'not-applicable'; }, /applicable/);
  rejected(r => { r.organId = ''; }, /nonempty/);
  rejected(r => { r.role = 'renderer'; }, /role/);
  rejected(r => { r.coordinateFrame = 'camera-space'; }, /camera\/world/);
  rejected(r => { r.sampleUV = [0.5, Number.NaN]; }, /finite/);
  rejected(r => { r.side = 'none'; }, /role requires/);
  rejected(r => { r.fields['pigment.variationFrequency'].state = 'unknown'; delete r.fields['pigment.variationFrequency'].evidence; delete r.fields['pigment.variationFrequency'].source; delete r.fields['pigment.variationFrequency'].value; r.fields['pigment.variationFrequency'].reason = 'unresolved'; }, /both/);
  const stigma = copy(fixture.records.find((record: { role: string }) => record.role === 'stigma'));
  stigma.fields['sides.upperRGB'] = { ...stigma.fields['sides.upperRGB'], state: 'unknown' };
  assert.throws(() => validateTissueRecord(stigma, schema), /does not belong/);
});

test('physical-looking authored values require exact units and an approximation label', () => {
  const record = copy(petal);
  record.fields['absorption.coefficientRGB'] = {
    state: 'known', unit: '1/m', encoding: 'linear-sRGB-D65',
    evidence: 'authored', source: 'synthetic-fixture:MAT-001', value: [10, 12, 15],
  };
  assert.throws(() => validateTissueRecord(record, schema), /interpretation|missing/);
  record.fields['absorption.coefficientRGB'].interpretation = 'measured';
  assert.throws(() => validateTissueRecord(record, schema), /effective-approximation/);
  record.fields['absorption.coefficientRGB'].interpretation = 'effective-approximation';
  assert.equal(validateTissueRecord(record, schema), record);
  record.fields['absorption.coefficientRGB'].unit = '1';
  assert.throws(() => validateTissueRecord(record, schema), /wrong unit/);
});

test('synthetic fixture cannot silently gain measured or calibrated status', () => {
  const changed = copy(fixture);
  changed.records[0].fields['pigment.baseRGB'].evidence = 'measured';
  assert.throws(() => validateFixture(changed, schema), /synthetic fixture/);
});

test('known zero, unknown, and unsupported remain distinct states', () => {
  const record = copy(petal);
  record.fields['cuticle.coverage'] = {
    state: 'known', unit: '1', encoding: 'scalar', evidence: 'authored',
    source: 'synthetic-fixture:MAT-001', value: 0,
  };
  assert.equal(validateTissueRecord(record, schema), record);
  record.fields['cuticle.coverage'] = {
    state: 'unsupported', unit: '1', encoding: 'scalar', reason: 'This source does not characterize wax.',
  };
  assert.equal(validateTissueRecord(record, schema), record);
  record.fields['cuticle.coverage'].value = 0;
  assert.throws(() => validateTissueRecord(record, schema), /unexpected/);
});

test('tier mapping covers every field and every tier with explicit losses', () => {
  assert.equal(validateTierMapping(mapping, schema), mapping);
  assert.deepEqual(Object.keys(mapping.fieldMappings).sort(), Object.keys(schema.fields).sort());
  assert.deepEqual(Object.keys(mapping.tiers).sort(), ['cycles', 'realtime', 'gltfCore'].sort());
  assert.equal(mapping.fieldMappings['absorption.coefficientRGB'].gltfCore.capability, 'unsupported');
  assert.equal(mapping.fieldMappings['sides.lowerRGB'].gltfCore.capability, 'unsupported');
  assert.match(mapping.fieldMappings['sides.lowerRGB'].gltfCore.limitation, /doubleSided/);
  assert.ok(mapping.externalToTissue.includes('lighting'));
  assert.ok(mapping.externalToTissue.includes('viewerTheme'));
  const missing = copy(mapping); delete missing.fieldMappings['pollen.coverage'].cycles;
  assert.throws(() => validateTierMapping(missing, schema), /missing/);
  const disguised = copy(mapping); disguised.fieldMappings['absorption.coefficientRGB'].gltfCore.fallback = '';
  assert.throws(() => validateTierMapping(disguised, schema), /fallback/);
});

test('authored pigment is role/side-local and deterministic in anatomical UV, independent of fixture order', () => {
  const byId = (id: string) => fixture.records.find((record: { id: string }) => record.id === id);
  const upper = byId('petal-body-upper');
  const lower = byId('petal-body-lower');
  const calyx = byId('calyx-upper');
  const pollen = byId('pollen-none');
  const leafUpper = byId('leaf-upper');
  const leafLower = byId('leaf-lower');
  const a = sampleAuthoredPigment(upper, schema, [0.31, 0.54]);
  assert.deepEqual(a, sampleAuthoredPigment(upper, schema, [0.31, 0.54]));
  assert.notDeepEqual(a, sampleAuthoredPigment(upper, schema, [0.35, 0.54]));
  assert.notDeepEqual(a, sampleAuthoredPigment(lower, schema, [0.31, 0.54]));
  assert.notDeepEqual(a, sampleAuthoredPigment(calyx, schema, [0.31, 0.54]));
  assert.notDeepEqual(sampleAuthoredPigment(pollen, schema), sampleAuthoredPigment(leafUpper, schema));
  assert.notDeepEqual(sampleAuthoredPigment(leafUpper, schema), sampleAuthoredPigment(leafLower, schema));
  const reversed = copy(fixture.records).reverse().find((record: { id: string }) => record.id === upper.id);
  assert.deepEqual(a, sampleAuthoredPigment(reversed, schema, [0.31, 0.54]));
  const root = byId('petal-root-upper');
  const rootSample = sampleAuthoredPigment(root, schema, [0.31, 0.54]);
  assert.ok(Math.abs(a[0] / upper.fields['sides.upperRGB'].value[0] -
    rootSample[0] / root.fields['sides.upperRGB'].value[0]) < 1e-12);
  const otherRole = copy(calyx);
  otherRole.fields['pigment.baseRGB'].value = [1, 1, 1];
  otherRole.fields['sides.upperRGB'].value = [1, 1, 1];
  assert.deepEqual(a, sampleAuthoredPigment(upper, schema, [0.31, 0.54]));
  const unresolved = copy(upper);
  for (const id of ['pigment.baseRGB', 'sides.upperRGB']) {
    unresolved.fields[id] = { state: 'unknown', unit: '1', encoding: 'linear-sRGB-D65', reason: 'unresolved' };
  }
  assert.equal(sampleAuthoredPigment(unresolved, schema), null);
  assert.throws(() => sampleAuthoredPigment(upper, schema, [Infinity, 0.54]), /finite/);
});
