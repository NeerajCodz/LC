import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseOrganGraph, parseOrganId, parseInstanceId, placementKey, CoreValidationError } from '../src/index.ts';

// The shape and coordinates of these three synthetic nodes come from #581 at
// e65e89348d022281d7c821a9030f7ca08f14e9ef. No real specimen is calibrated here.
function fixture() {
  return {
    schemaVersion: 'core-preview-1',
    coordinateFrame: 'RH_Y_UP_Z_FRONT',
    origin: 'rooted',
    units: { length: 'm', angle: 'rad', time: 's' },
    calibration: { status: 'synthetic', reference: 'Constructed 0.10 m axis; not observed' },
    nodes: [
      { id: 'o-10', role: 'axis', parent: null, attachment: null, lineage: 'axis/prototype', frame: { translation: [0, 0, 0], rotationXYZW: [0, 0, 0, 1] } },
      { id: 'o-21', role: 'petal', name: 'petal', parent: 'o-10', lineage: 'whorl/1', symmetry: { group: 'corolla', member: 1 }, attachment: { kind: 'inserts-on', carrier: 'o-10', axialFraction: 1, azimuthRad: 0 }, frame: { translation: [0, 0.1, 0], rotationXYZW: [0, 0, 0, 1] } },
      { id: 'o-22', role: 'petal', name: 'petal', parent: 'o-10', lineage: 'whorl/2', symmetry: { group: 'corolla', member: 2 }, attachment: { kind: 'inserts-on', carrier: 'o-10', axialFraction: 1, azimuthRad: Math.PI }, frame: { translation: [0, 0.1, 0], rotationXYZW: [0, 1, 0, 0] } },
    ],
  };
}

function rejectsMutation(name, mutate, code, path) {
  test(name, () => {
    const input = fixture();
    mutate(input);
    assert.throws(() => parseOrganGraph(input), (error) => {
      assert.ok(error instanceof CoreValidationError);
      assert.equal(error.code, code);
      if (path) assert.equal(error.path, path);
      return true;
    });
  });
}

test('parses the pinned synthetic graph without equating a shared role/name with identity', () => {
  const graph = parseOrganGraph(fixture());
  assert.deepEqual(graph, fixture());
  assert.notEqual(graph.nodes[1].id, graph.nodes[2].id);
});

test('enumerates by ordinal stable ID, never locale, array position or numeric suffix', () => {
  const input = fixture();
  input.nodes[1].id = 'o-2';
  input.nodes[2].id = 'o-11';
  input.nodes.reverse();
  const graph = parseOrganGraph(input);
  assert.deepEqual(graph.nodes.map(n => n.id), ['o-10', 'o-11', 'o-2']);
  assert.deepEqual(input.nodes.map(n => n.id), ['o-11', 'o-2', 'o-10']);
});

test('returns an independent deeply frozen graph; neither caller mutation nor another parse changes it', () => {
  const input = fixture();
  const graph = parseOrganGraph(input);
  const second = parseOrganGraph(input);
  input.nodes[1].frame.translation[1] = 10;
  input.nodes[1].attachment.carrier = 'missing';
  assert.equal(graph.nodes[1].frame.translation[1], 0.1);
  assert.equal(second.nodes[1].attachment.carrier, 'o-10');
  for (const value of [graph, graph.nodes, graph.units, graph.calibration, graph.nodes[1], graph.nodes[1].frame, graph.nodes[1].frame.translation, graph.nodes[1].frame.rotationXYZW, graph.nodes[1].symmetry, graph.nodes[1].attachment]) assert.ok(Object.isFrozen(value));
  assert.throws(() => { graph.nodes[1].frame.translation[1] = 9; }, TypeError);
});

test('JSON round trip preserves the canonical synthetic graph and stable IDs', () => {
  const graph = parseOrganGraph(fixture());
  assert.deepEqual(parseOrganGraph(JSON.parse(JSON.stringify(graph))), graph);
});

test('keeps unknown legacy visual scale explicitly unknown without SI conversion', () => {
  const input = fixture();
  input.units.length = 'source-unit';
  input.origin = 'legacy-head';
  input.calibration = { status: 'unknown', sourceReference: 'frozen authored head anchor', metersPerSourceUnit: null, dimensionalReference: null, uncertaintyMeters: null, legacyToSI: null };
  input.nodes[0].frame.translation = [0, 5, 0];
  const graph = parseOrganGraph(input);
  assert.equal(graph.units.length, 'source-unit');
  assert.equal(graph.calibration.metersPerSourceUnit, null);
  assert.deepEqual(graph.nodes[0].frame.translation, [0, 5, 0]);
});

test('carrier and containment references remain separate relationships', () => {
  const input = fixture();
  input.nodes[2].attachment.carrier = 'o-21';
  const graph = parseOrganGraph(input);
  assert.equal(graph.nodes[2].parent, 'o-10');
  assert.equal(graph.nodes[2].attachment.carrier, 'o-21');
});

rejectsMutation('rejects duplicate stable IDs', x => { x.nodes[2].id = 'o-21'; }, 'duplicate-id');
rejectsMutation('rejects unresolved parent', x => { x.nodes[1].parent = 'absent'; }, 'unresolved-parent');
rejectsMutation('rejects unresolved carrier', x => { x.nodes[1].attachment.carrier = 'absent'; }, 'unresolved-carrier');
rejectsMutation('rejects cyclic containment', x => { x.nodes[1].parent = 'o-22'; x.nodes[2].parent = 'o-21'; }, 'cycle');
rejectsMutation('rejects cyclic attachments', x => { x.nodes[1].attachment.carrier = 'o-22'; x.nodes[2].attachment.carrier = 'o-21'; }, 'cycle');
rejectsMutation('rejects mixed containment/attachment cycles', x => { x.nodes[1].parent = 'o-22'; x.nodes[2].attachment.carrier = 'o-21'; }, 'cycle');
rejectsMutation('rejects self attachments', x => { x.nodes[1].attachment.carrier = 'o-21'; }, 'cycle');
rejectsMutation('requires exactly one hierarchy root in this preview', x => { x.nodes[1].parent = null; }, 'root-count');
rejectsMutation('requires a rooted origin at zero', x => { x.nodes[0].frame.translation[0] = 1; }, 'root-origin');
rejectsMutation('rejects empty graph', x => { x.nodes = []; }, 'root-count');
rejectsMutation('rejects sparse node arrays', x => { delete x.nodes[1]; }, 'shape', '$.nodes[1]');
rejectsMutation('rejects sparse vectors', x => { delete x.nodes[1].frame.translation[1]; }, 'shape');
rejectsMutation('rejects non-finite translation', x => { x.nodes[1].frame.translation[0] = NaN; }, 'number');
rejectsMutation('rejects non-unit quaternion without silently normalizing', x => { x.nodes[1].frame.rotationXYZW[3] = 2; }, 'quaternion');
rejectsMutation('rejects zero quaternion', x => { x.nodes[1].frame.rotationXYZW = [0, 0, 0, 0]; }, 'quaternion');
rejectsMutation('rejects wrong vector arity', x => { x.nodes[1].frame.translation.push(0); }, 'shape');
rejectsMutation('rejects axial fraction outside unit interval', x => { x.nodes[1].attachment.axialFraction = 1.01; }, 'range');
rejectsMutation('rejects non-finite azimuth', x => { x.nodes[1].attachment.azimuthRad = Infinity; }, 'number');
rejectsMutation('rejects non-integral symmetry member', x => { x.nodes[1].symmetry.member = 0.5; }, 'range');
rejectsMutation('rejects different coordinate convention', x => { x.coordinateFrame = 'Z_UP'; }, 'literal');
rejectsMutation('rejects unknown schema version', x => { x.schemaVersion = 'v2'; }, 'literal');
rejectsMutation('rejects degrees mislabeled as canonical angles', x => { x.units.angle = 'deg'; }, 'literal');
rejectsMutation('rejects missing explicit units', x => { delete x.units; }, 'shape');
rejectsMutation('rejects synthetic source units', x => { x.units.length = 'source-unit'; }, 'units');
rejectsMutation('rejects unsubstantiated measured calibration status', x => { x.calibration.status = 'measured'; }, 'literal');
rejectsMutation('rejects host callbacks rather than silently dropping them', x => { x.nodes[1].onFrame = () => {}; }, 'unknown-field');
rejectsMutation('rejects renderer objects as a frame', x => { x.nodes[1].frame = new (class Frame { translation = [0, 0, 0]; rotationXYZW = [0, 0, 0, 1]; })(); }, 'shape');
rejectsMutation('rejects getters without executing them', x => { Object.defineProperty(x.nodes[1], 'name', { get() { throw Error('must not run'); }, enumerable: true }); }, 'shape');
rejectsMutation('rejects unknown nested optical input instead of silently stripping semantics', x => { x.nodes[1].frame.opacity = 1; }, 'unknown-field');

test('rejects an unknown-scale graph mislabeled as meters', () => {
  const input = fixture();
  input.calibration = { status: 'unknown', sourceReference: 'legacy', metersPerSourceUnit: null, dimensionalReference: null, uncertaintyMeters: null, legacyToSI: null };
  assert.throws(() => parseOrganGraph(input), { code: 'units' });
});

test('retains negative unit quaternion sign and all author-supplied local values', () => {
  const input = fixture();
  input.nodes[1].frame.rotationXYZW = [0, 0, 0, -1];
  assert.deepEqual(parseOrganGraph(input).nodes[1].frame.rotationXYZW, [0, 0, 0, -1]);
});

test('stable IDs preserve opaque Unicode and reject whitespace/control characters', () => {
  assert.equal(parseOrganId('petal/🌱:2'), 'petal/🌱:2');
  assert.equal(parseInstanceId('plant:1'), 'plant:1');
  for (const value of ['', ' ', ' o-1', 'o-1\n', 7, null]) assert.throws(() => parseOrganId(value), CoreValidationError);
});

test('placement keys include both identities and cannot collide on separator characters', () => {
  const key = placementKey(parseInstanceId('plant'), parseOrganId('organ'));
  assert.equal(key, placementKey(parseInstanceId('plant'), parseOrganId('organ')));
  assert.notEqual(key, placementKey(parseInstanceId('plant-2'), parseOrganId('organ')));
  assert.notEqual(placementKey(parseInstanceId('a:b'), parseOrganId('c')), placementKey(parseInstanceId('a'), parseOrganId('b:c')));
});

test('validates a deep hierarchy iteratively and preserves forward references', () => {
  const input = fixture();
  input.nodes = Array.from({ length: 4000 }, (_, i) => ({
    id: `o-${i}`, role: 'axis', lineage: `branch/${i}`, parent: i === 0 ? null : `o-${i - 1}`, attachment: null,
    frame: { translation: [0, 0, 0], rotationXYZW: [0, 0, 0, 1] },
  })).reverse();
  assert.equal(parseOrganGraph(input).nodes.length, 4000);
});

test('IDs resembling object property names do not corrupt graph indexes', () => {
  const input = fixture();
  input.nodes[0].id = '__proto__';
  for (const node of input.nodes.slice(1)) { node.parent = '__proto__'; node.attachment.carrier = '__proto__'; }
  assert.equal(parseOrganGraph(input).nodes[0].id, '__proto__');
});

rejectsMutation('rejects an unknown-scale calibration given a numeric conversion', x => {
  x.units.length = 'source-unit'; x.origin = 'legacy-head';
  x.calibration = { status: 'unknown', sourceReference: 'legacy', metersPerSourceUnit: 0.01, dimensionalReference: null, uncertaintyMeters: null, legacyToSI: null };
}, 'literal');
rejectsMutation('rejects custom properties on coordinate arrays', x => { x.nodes[1].frame.translation.units = 'cm'; }, 'shape');
rejectsMutation('rejects symbol fields on records', x => { x.nodes[1][Symbol('renderer')] = {}; }, 'unknown-field');

rejectsMutation('rejects executable Array subclasses before overridden methods can run', x => {
  class Nodes extends Array { map() { throw new Error('must not execute'); } }
  x.nodes = new Nodes(...x.nodes);
}, 'shape');
