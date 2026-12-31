import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkRecord, REQUIRED_SCENES, REQUIRED_VIEWS } from './check.mjs';

const blank = () => JSON.parse(readFileSync(new URL('../../../../docs/capture/record-template.json', import.meta.url), 'utf8'));
const checked = (record) => checkRecord(record);
const rejected = (record, label) => assert.ok(!checked(record).valid, label);
const sourceClaim = () => ({
  id: 'trait-1', parameter: 'petal shape', provenance: 'source-backed', evidenceGrade: 'E1',
  applicability: { scope: 'individual', subjectId: 'synthetic-1' }, scientificAssertion: true,
  value: { kind: 'qualitative', data: 'ovate', unit: null },
  evidence: { sourceIds: ['synthetic-citation'], imageIds: [], calibrationIds: [], permissionReceiptIds: [],
    instrumentId: null, sampleIndividualId: null, sampleOrganId: null, protocolId: null,
    uncertainty: null, settingsId: null, repetitions: null }
});
const measuredClaim = () => ({
  ...sourceClaim(), provenance: 'measured', evidenceGrade: 'E3', parameter: 'petal length',
  value: { kind: 'scalar', data: 14, unit: 'mm' },
  evidence: { ...sourceClaim().evidence, sourceIds: ['synthetic-measurement'], calibrationIds: ['synthetic-cal'],
    sampleIndividualId: 'synthetic-1', sampleOrganId: 'petal-1', protocolId: 'synthetic-protocol',
    uncertainty: { value: 0.5, unit: 'mm', method: 'synthetic method' }, settingsId: 'synthetic-settings' }
});

test('blank example is structurally valid but not captured, cleared or releasable', () => {
  const record = blank();
  const result = checked(record);
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
  assert.equal(record.illustrative, true);
  assert.equal(record.captureStatus, 'not-performed');
  assert.equal(result.rightsCleared, false);
  assert.equal(result.releaseAllowed, false);
  assert.equal(result.requiresIndependentReview, true);
});

test('all separate rights gates, scene rows, views and core capture fields are present', () => {
  const r = blank();
  assert.deepEqual(Object.keys(r.permissions).sort(), ['access','attribution','collection','distribution','measurement','photography','retention']);
  assert.deepEqual(r.scenes.map(x => x.id).sort(), [...REQUIRED_SCENES].sort());
  assert.deepEqual(r.board.views.map(x => x.id).sort(), [...REQUIRED_VIEWS].sort());
  for (const path of ['scale','camera','lighting','polarization','colorChart','rawImageIds','processingLineage','macro','stereo','structuredLight','microscopy']) assert.ok(path in r.acquisition, path);
  for (const path of ['sameCamera','sameLighting','sameToneMap','sameScale','rawLinearContactSheetHash','displayContactSheetHash']) assert.ok(path in r.board.comparison, path);
});

test('permission cannot be inferred from a label, missing receipt or another permission', () => {
  const r = blank(); r.permissions.access.state = 'cleared'; rejected(r, 'missing receipt');
  r.permissions.access.receiptId = 'opaque-access'; assert.equal(checked(r).valid, true);
  assert.equal(checked(r).rightsCleared, false);
  r.permissions.photography.state = 'yes'; rejected(r, 'closed vocabulary');
  r.permissions.photography.state = 'unknown'; r.permissions.distribution.receiptId = 'MIT';
  assert.equal(checked(r).rightsCleared, false);
});

test('available scenes require a reproducible device, lighting, environment, color and outputs', () => {
  const r = blank(); r.scenes[0].availability = 'available'; rejected(r, 'missing capture metadata');
  r.scenes[0].availability = 'invalid'; rejected(r, 'closed availability');
  r.scenes[0].availability = 'unavailable'; r.scenes[0].reason = null; rejected(r, 'unavailable reason');
});

test('animation cannot be available without a timebase; wet/dry cannot claim an unmatched comparison', () => {
  const a = blank(); const s = a.scenes.find(x => x.id === 'animation-fixed'); s.availability = 'available';
  rejected(a, 'animation metadata including timebase');
  const b = blank(); b.board.comparison.wetDryMatched = true; rejected(b, 'wet/dry claim without both scenes');
});

test('available board view requires outputs and matched metadata; nonavailable requires reason', () => {
  const r = blank(); r.board.views[0].availability = 'available'; rejected(r, 'missing outputs');
  r.board.views[0].availability = 'not-applicable'; r.board.views[0].reason = null; rejected(r, 'missing reason');
});

test('source-backed E1 qualitative trait is valid but withheld under unknown rights', () => {
  const r = blank(); r.claims = [sourceClaim()]; const result = checked(r);
  assert.equal(result.valid, true); assert.deepEqual(result.withheldClaims, ['trait-1']);
  assert.equal(result.releaseAllowed, false);
});

test('E0 cannot make a scientific assertion even with qualitative representation', () => {
  const r = blank(); r.claims = [{ ...sourceClaim(), evidenceGrade: 'E0' }]; rejected(r);
});

test('E1 does not support interval or array-valued physical measurements', () => {
  const r = blank(); r.claims = [{ ...sourceClaim(), value: { kind: 'interval', data: [14,20], unit: 'mm' } }]; rejected(r);
});

test('E3 does not accept empty or nonfinite measured values or missing uncertainty', () => {
  const r = blank(); r.claims = [measuredClaim()]; assert.equal(checked(r).valid, true);
  r.claims[0].value = {}; rejected(r, 'empty object');
  r.claims[0].value = {kind:'scalar', data:Infinity, unit:'mm'}; rejected(r, 'Infinity');
  r.claims[0].value = {kind:'scalar', data:14, unit:'mm'};
  r.claims[0].evidence.uncertainty = null; rejected(r, 'uncertainty');
});

test('E4 requires instrument, organ, settings, repeatability and uncertainty', () => {
  const r = blank(); r.claims = [{...measuredClaim(), evidenceGrade:'E4'}]; rejected(r);
  const c = r.claims[0]; c.evidence.instrumentId = 'synthetic-instrument'; c.evidence.repetitions = 3;
  assert.equal(checked(r).valid, true);
});

test('invalid provenance, evidence object and critical failure values fail closed', () => {
  const r = blank(); r.claims = [{ ...sourceClaim(), provenance: 'certified' }]; rejected(r);
  r.claims = [{ ...sourceClaim(), evidence: null }]; rejected(r);
  r.claims = []; r.rubric.axes[0].criticalFailure = 'true'; rejected(r);
});

test('critical anatomy/mesh/optics failures cannot be averaged into pass', () => {
  const r = blank(); r.rubric.axes[0].capabilityLevel = 5; r.rubric.axes[0].criticalFailure = true;
  r.rubric.proposedPass = true; rejected(r);
  r.rubric.proposedPass = false; assert.equal(checked(r).releaseAllowed, false);
});


test('self-declared receipts never become verified rights; placeholder receipt is invalid', () => {
  const r=blank();
  for (const [kind,p] of Object.entries(r.permissions)) { p.state='cleared'; p.receiptId=`opaque-${kind}`; }
  assert.equal(checked(r).valid,true); assert.equal(checked(r).rightsCleared,false);
  assert.equal(checked(r).releaseAllowed,false);
  r.permissions.access.receiptId='unknown'; rejected(r,'placeholder receipt');
});

test('an unsubstantiated performed status and optional asserted value fail closed', () => {
  const r=blank(); r.captureStatus='performed'; rejected(r,'no actual captures');
  r.captureStatus='not-performed'; r.claims=[{...sourceClaim(), provenance:'optional', evidenceGrade:'unassigned', value:null}];
  assert.equal(checked(r).valid,true);
  r.claims[0].value={kind:'qualitative',data:'red',unit:null}; rejected(r,'optional cannot assert value');
});

const fillScene = s => {
  Object.assign(s.camera,{deviceId:'synthetic-camera',lensId:'synthetic-lens',sensorId:'synthetic-sensor',apertureFNumber:8,focalLengthMm:50,focusDistanceMm:400,pose:'synthetic-pose',projection:'perspective'});
  Object.assign(s.lighting,{lightId:'synthetic-light',position:'synthetic-position',intensity:500,intensityUnit:'lux',polarization:'unpolarized'});
  Object.assign(s.environment,{identity:'synthetic-studio',hdrHash:'a'.repeat(64)});
  Object.assign(s,{availability:'available',exposureSeconds:0.01,iso:100,whiteBalance:'D65',colorPipeline:'synthetic-linear-to-display',toneMap:'synthetic-tone',scaleTargetId:'synthetic-target'});
  Object.assign(s.output,{rawLinearHash:'b'.repeat(64),displayHash:'c'.repeat(64),processingLineageId:'synthetic-lineage'});
  return s;
};

test('complete synthetic scene passes structure; each lost metadata control fails on its own', () => {
  for (const mutation of [
    s => {s.environment.hdrHash=null}, s => {s.environment.identity=null},
    s => {s.lighting.polarization='unknown'},
    s => {s.colorPipeline=null}, s => {s.output.rawLinearHash=null},
    s => {s.output.processingLineageId=null}, s => {s.camera.pose='unknown'}
  ]) {
    const r=blank(); const s=fillScene(r.scenes[0]); assert.equal(checked(r).valid,true);
    mutation(s); rejected(r,'scene metadata control');
  }
});

test('fixed animation timebase specifically required after all other metadata is complete', () => {
  const r=blank(); const s=fillScene(r.scenes.find(x=>x.id==='animation-fixed'));
  assert.ok(checked(r).errors.some(e=>e.path.endsWith('timebase')));
  s.timebase='synthetic 30 fps; frame IDs'; assert.equal(checked(r).valid,true);
});

test('wet/dry pair needs identical controlled settings rather than merely both images', () => {
  const r=blank(); const dry=fillScene(r.scenes.find(x=>x.id==='dry'));
  const wet=fillScene(r.scenes.find(x=>x.id==='wet'));
  for (const key of ['sameCamera','sameLighting','sameToneMap','sameScale']) r.board.comparison[key]='yes';
  r.board.comparison.wetDryMatched=true; assert.equal(checked(r).valid,true);
  wet.camera.pose='changed-pose'; rejected(r,'camera changed');
});

test('E1 needs a concrete source and E3 needs individual, organ, protocol and settings', () => {
  const a=blank(); a.claims=[sourceClaim()]; a.claims[0].evidence.sourceIds=[]; rejected(a,'E1 source');
  const b=blank(); b.claims=[measuredClaim()];
  for (const key of ['sampleIndividualId','sampleOrganId','protocolId','settingsId']) {
    const copy=structuredClone(b); copy.claims[0].evidence[key]=null; rejected(copy,`E3 ${key}`);
  }
});

test('a source-backed E1 cannot hide a physical interval behind a qualitative kind', () => {
  const r=blank(); r.claims=[sourceClaim()]; r.claims[0].value={kind:'qualitative',data:[14,20],unit:'mm'}; rejected(r);
  r.claims[0].value={kind:'scalar',data:14,unit:'mm'}; rejected(r);
});

test('null critical flag and invented metric grade do not become passes', () => {
  const r=blank(); r.rubric.axes[0].criticalFailure=null; rejected(r);
  r.rubric.axes[0].criticalFailure=false; r.rubric.axes[0].evidenceGrade='E5'; rejected(r);
});

test('protocol/coverage documents explicitly map all acceptance criteria and blank boundary', () => {
  const protocol=readFileSync(new URL('../../../../docs/capture/protocol.md',import.meta.url),'utf8');
  const coverage=JSON.parse(readFileSync(new URL('./schema-field-coverage.json',import.meta.url),'utf8'));
  for (let i=1;i<=6;i++) { assert.match(protocol,new RegExp(`AC${i}`)); assert.ok(coverage.acceptanceCriteria[`AC${i}`]?.length); }
  for (const term of ['same depth plane','RAW','raw-linear','E0','E1','E2','E3','E4','critical','not a capture']) assert.ok(protocol.toLowerCase().includes(term.toLowerCase()),term);
  assert.equal(blank().release.approved,false);
});

test('available capture alternatives and microscopy require concrete evidence, never placeholders', () => {
  const hdr=blank(); const scene=fillScene(hdr.scenes[0]);
  scene.environment.hdrHash=null;
  scene.environment.calibratedEmitterSettings='unknown';
  rejected(hdr,'unknown is not a calibrated emitter fallback');
  scene.environment.calibratedEmitterSettings='synthetic calibrated emitter run';
  assert.equal(checked(hdr).valid,true);

  const micro=blank(); micro.acquisition.microscopy.status='available';
  micro.acquisition.microscopy.instrumentId='synthetic-microscope';
  micro.acquisition.microscopy.permissionReceiptId='synthetic-microscopy-receipt';
  assert.equal(checked(micro).valid,true);
  for (const key of ['instrumentId','permissionReceiptId']) {
    const changed=structuredClone(micro); changed.acquisition.microscopy[key]='unknown';
    rejected(changed,`microscopy ${key} must be known`);
  }
  const extra=structuredClone(micro); extra.acquisition.microscopy.instrumentId='unknown';
  extra.acquisition.microscopy.calibrationId='synthetic-unrelated-calibration';
  rejected(extra,'an extra calibration field cannot replace the required instrument');
});

test('E3 and E4 evidence identifiers and methods must be known, not placeholder-shaped strings', () => {
  const e3=blank(); e3.claims=[measuredClaim()]; assert.equal(checked(e3).valid,true);
  for (const key of ['sourceIds','calibrationIds']) {
    const changed=structuredClone(e3); changed.claims[0].evidence[key]=['unknown'];
    rejected(changed,`E3 ${key} unknown`);
  }
  for (const key of ['sampleIndividualId','sampleOrganId','protocolId','settingsId']) {
    const changed=structuredClone(e3); changed.claims[0].evidence[key]='unknown';
    rejected(changed,`E3 ${key} unknown`);
  }
  const unknownMethod=structuredClone(e3);
  unknownMethod.claims[0].evidence.uncertainty.method='unknown';
  rejected(unknownMethod,'E3 uncertainty method unknown');

  const e4=blank(); e4.claims=[{...measuredClaim(), evidenceGrade:'E4'}];
  e4.claims[0].evidence.instrumentId='synthetic-instrument';
  e4.claims[0].evidence.repetitions=3;
  assert.equal(checked(e4).valid,true);
  e4.claims[0].evidence.instrumentId='unknown';
  rejected(e4,'E4 instrument unknown');
});

test('wet/dry matched control tuple covers environment, camera, light, exposure, color and scale', () => {
  const r=blank(); fillScene(r.scenes.find(x=>x.id==='dry'));
  fillScene(r.scenes.find(x=>x.id==='wet'));
  for (const key of ['sameCamera','sameLighting','sameToneMap','sameScale']) r.board.comparison[key]='yes';
  r.board.comparison.wetDryMatched=true;
  assert.equal(checked(r).valid,true);
  const changes={
    'HDR hash':s=>{s.environment.hdrHash='d'.repeat(64)},
    'environment identity':s=>{s.environment.identity='second-studio'},
    'calibrated emitters':s=>{s.environment.calibratedEmitterSettings='changed-emitter-settings'},
    'white balance':s=>{s.whiteBalance='D50'},
    'exposure':s=>{s.exposureSeconds=0.02},
    'ISO':s=>{s.iso=200},
    'color pipeline':s=>{s.colorPipeline='second-pipeline'},
    'processing lineage':s=>{s.output.processingLineageId='second-lineage'},
    'light polarization':s=>{s.lighting.polarization='cross-polarized'},
    'scale':s=>{s.scaleTargetId='second-target'}
  };
  for (const [label,mutate] of Object.entries(changes)) {
    const changed=structuredClone(r); mutate(changed.scenes.find(x=>x.id==='wet'));
    rejected(changed,`wet/dry must reject changed ${label}`);
  }
  const unavailable=structuredClone(r); unavailable.scenes.find(x=>x.id==='wet').availability='unavailable';
  rejected(unavailable,'wet/dry requires both scenes available');
});

test('source-backed qualitative value must not be unknown', () => {
  const r=blank(); r.claims=[sourceClaim()];
  r.claims[0].value.data='unknown'; rejected(r,'unknown is not a qualitative observation');
});

test('measured physical unit must not be unknown', () => {
  const r=blank(); r.claims=[measuredClaim()];
  r.claims[0].value.unit='unknown';
  r.claims[0].evidence.uncertainty.unit='unknown';
  rejected(r,'unknown is not a measurement unit');
});

test('performed capture reference must not be unknown', () => {
  const r=blank(); r.captureStatus='performed';
  fillScene(r.scenes[0]); r.acquisition.rawImageIds=['unknown'];
  rejected(r,'unknown is not a RAW image reference');
});

test('processing lineage array cannot use unknown as an entry', () => {
  const r=blank(); r.acquisition.processingLineage=['unknown'];
  rejected(r,'unknown is not a processing record');
});

test('malformed scene inventory members cannot throw during wet/dry comparison', () => {
  const r=blank(); r.scenes[0]=null; r.board.comparison.wetDryMatched=true;
  const result=checked(r);
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(e=>e.path==='scenes' && e.code==='inventory-mismatch'));
  assert.ok(result.errors.some(e=>e.path==='scenes[]' && e.code==='object-required'));
  assert.ok(result.errors.some(e=>e.path==='board.comparison.wetDryMatched' && e.code==='unmatched-wet-dry'));
});

test('malformed scene inventory members cannot throw during available-view lookup', () => {
  const r=blank(); r.scenes[0]=null; r.board.views[0].availability='available';
  const result=checked(r);
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(e=>e.path==='scenes[]' && e.code==='object-required'));
  assert.ok(result.errors.some(e=>e.path==='board.views.whole-front.sceneId' && e.code==='available-scene-required'));
});

test('malformed rubric inventory members cannot throw during proposed-pass check', () => {
  const r=blank(); r.rubric.axes[0]=null; r.rubric.proposedPass=true;
  const result=checked(r);
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(e=>e.path==='rubric.axes' && e.code==='inventory-mismatch'));
  assert.ok(result.errors.some(e=>e.path==='rubric.axes[]' && e.code==='object-required'));
});
