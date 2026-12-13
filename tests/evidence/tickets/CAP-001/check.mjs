// CAP-001 is a structural/epistemic gate, not an authorization or specimen validator.
// It performs no I/O, does not dereference evidence IDs, and never grants release.
export const REQUIRED_SCENES = Object.freeze(['neutral-diffuse','front-directional','side-directional','grazing-raking','backlight','outdoor-sun-sky','overcast','low-key','dry','wet','animation-fixed']);
export const REQUIRED_VIEWS = Object.freeze(['whole-front','whole-side','whole-45','whole-back','whole-overhead','flower-macro','flower-underside','reproductive-organs-macro','leaf-upper','leaf-lower','stem-attachments','bud','bloom-25','bloom-50','bloom-75','bloom-full','wind-state','interaction-state']);
export const REQUIRED_AXES = Object.freeze(['botanical-identity','morphology-landmarks','geometry-tissue-integrity','optics-color','texture-detail','spatial-structure','temporal-stage','mechanics','environment','perceptual-review','interoperability']);
const RIGHTS = ['access','photography','measurement','collection','retention','attribution','distribution'];
const STATES = ['unknown','restricted','denied','cleared'];
const AVAIL = ['available','unavailable','not-applicable'];
const PROVENANCE = ['measured','source-backed','inferred','authored','unknown','optional'];
const GRADES = ['unassigned','E0','E1','E2','E3','E4'];
const HASH = /^[a-f0-9]{64}$/i;
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const text = x => typeof x === 'string' && x.trim().length > 0;
const NON_EVIDENCE = new Set(['unknown','unavailable','not-applicable','none','null','mit']);
const concreteText = x => text(x) && !NON_EVIDENCE.has(x.trim().toLowerCase());
const finite = x => typeof x === 'number' && Number.isFinite(x);
const concreteTexts = x => Array.isArray(x) && x.every(concreteText);
const isHash = x => text(x) && HASH.test(x);
// A matched pair is a claim about controlled conditions, not simply two present images.
// Keep the compared controls in one ordered tuple so future conditions cannot drift
// between separate, partial equality checks. Output hashes are deliberately excluded.
const sceneControls = s => [
  s?.availability,
  ...['deviceId','lensId','sensorId','apertureFNumber','focalLengthMm','focusDistanceMm','pose','projection'].map(k=>s?.camera?.[k]),
  ...['lightId','position','intensity','intensityUnit','polarization'].map(k=>s?.lighting?.[k]),
  ...['identity','hdrHash','calibratedEmitterSettings'].map(k=>s?.environment?.[k]),
  s?.exposureSeconds,s?.iso,s?.whiteBalance,s?.colorPipeline,s?.toneMap,s?.scaleTargetId,
  s?.output?.processingLineageId
];

export function checkRecord(record) {
  const errors = [];
  const fail = (path, code) => errors.push({path,code});
  const req = (o, key, p) => { if (!object(o) || !Object.hasOwn(o,key)) fail(`${p}.${key}`,'missing'); return o?.[key]; };
  const enumOf = (x, options, p) => { if (!options.includes(x)) fail(p,'invalid-enum'); };
  const requiredText = (x,p) => { if (!concreteText(x)) fail(p,'concrete-text-required'); };
  const requiredNumber = (x,p) => { if (!finite(x)) fail(p,'finite-number-required'); };
  const requiredHash = (x,p) => { if (!isHash(x)) fail(p,'sha256-required'); };
  const inventory = (items, ids, p) => {
    if (!Array.isArray(items)) { fail(p,'array-required'); return []; }
    const observed = items.map(x => x?.id);
    if (observed.length !== ids.length || new Set(observed).size !== ids.length || ids.some(id => !observed.includes(id))) fail(p,'inventory-mismatch');
    return items;
  };
  if (!object(record)) return {valid:false,errors:[{path:'$',code:'object-required'}],withheldClaims:[],rightsCleared:false,releaseAllowed:false,requiresIndependentReview:true};
  if (record.schemaVersion !== 'CAP-001/v1') fail('schemaVersion','schema-version');
  if (record.illustrative !== true) fail('illustrative','template-must-be-illustrative');
  enumOf(record.captureStatus,['not-performed','partial','performed'],'captureStatus');
  const specimen = req(record,'specimen','$');
  for (const key of ['taxonId','individualId','age','stage','orientation','environment','handling']) req(specimen,key,'specimen');
  const permissions = req(record,'permissions','$');
  for (const kind of RIGHTS) {
    const p = req(permissions,kind,'permissions');
    if (!object(p)) { fail(`permissions.${kind}`,'object-required'); continue; }
    enumOf(req(p,'state',`permissions.${kind}`),STATES,`permissions.${kind}.state`);
    if (!Object.hasOwn(p,'receiptId')) fail(`permissions.${kind}.receiptId`,'missing');
    if (!Array.isArray(p.limitations) || !p.limitations.every(text)) fail(`permissions.${kind}.limitations`,'text-array-required');
    if (!Object.hasOwn(p,'sourceId')) fail(`permissions.${kind}.sourceId`,'missing');
    if (p.state === 'cleared' && (!concreteText(p.receiptId))) fail(`permissions.${kind}.receiptId`,'opaque-permission-receipt-required');
  }
  // Self-declared receipts are not independently verified permissions.
  const rightsCleared = false;
  const acquisition = req(record,'acquisition','$');
  for (const key of ['scale','camera','lighting','polarization','colorChart','rawImageIds','processingLineage','macro','stereo','structuredLight','microscopy']) req(acquisition,key,'acquisition');
  for (const [name,fields] of Object.entries({scale:['status','targetId','sameDepthPlane','unit','calibrationId'],camera:['deviceId','lensId','sensorId','apertureFNumber','focalLengthMm','focusDistanceMm','pose','projection','exposureSeconds','iso','whiteBalance'],lighting:['lightId','position','intensity','intensityUnit'],colorChart:['chartId','calibrationId'],macro:['rail','focusStack'],stereo:['status','calibrationId'],structuredLight:['status','calibrationId'],microscopy:['status','permissionReceiptId','instrumentId']})) {
    const node = acquisition?.[name];
    if (!object(node)) { fail(`acquisition.${name}`,'object-required'); continue; }
    for (const key of fields) req(node,key,`acquisition.${name}`);
  }
  if (!concreteTexts(acquisition?.rawImageIds)) fail('acquisition.rawImageIds','concrete-text-array-required');
  if (!concreteTexts(acquisition?.processingLineage)) fail('acquisition.processingLineage','concrete-text-array-required');
  if (acquisition?.scale?.status === 'calibrated' && (acquisition.scale.sameDepthPlane !== 'yes' || !concreteText(acquisition.scale.targetId) || !concreteText(acquisition.scale.unit) || !concreteText(acquisition.scale.calibrationId))) fail('acquisition.scale','same-depth-calibration-required');
  if (!['unknown','calibrated','unavailable'].includes(acquisition?.scale?.status)) fail('acquisition.scale.status','invalid-enum');
  if (!['unknown','yes','no'].includes(acquisition?.scale?.sameDepthPlane)) fail('acquisition.scale.sameDepthPlane','invalid-enum');
  for (const method of ['stereo','structuredLight']) {
    enumOf(acquisition?.[method]?.status,AVAIL,`acquisition.${method}.status`);
    if (acquisition?.[method]?.status === 'available' && !concreteText(acquisition[method].calibrationId))
      fail(`acquisition.${method}.calibrationId`,'calibration-required');
  }
  enumOf(acquisition?.microscopy?.status,AVAIL,'acquisition.microscopy.status');
  if (acquisition?.microscopy?.status === 'available') {
    if (!concreteText(acquisition.microscopy.instrumentId)) fail('acquisition.microscopy.instrumentId','instrument-required');
    if (!concreteText(acquisition.microscopy.permissionReceiptId)) fail('acquisition.microscopy.permissionReceiptId','explicit-permission-required');
  }
  const scenes = inventory(req(record,'scenes','$'), REQUIRED_SCENES, 'scenes');
  for (const s of scenes) {
    if (!object(s)) { fail('scenes[]','object-required'); continue; }
    const p = `scenes.${s.id}`;
    enumOf(s.availability,AVAIL,`${p}.availability`);
    for (const key of ['reason','camera','lighting','environment','exposureSeconds','iso','whiteBalance','colorPipeline','toneMap','output','scaleTargetId','timebase','pairedSceneId']) req(s,key,p);
    for (const [sub,keys] of Object.entries({camera:['deviceId','lensId','sensorId','apertureFNumber','focalLengthMm','focusDistanceMm','pose','projection'],lighting:['lightId','position','intensity','intensityUnit','polarization'],environment:['identity','hdrHash','calibratedEmitterSettings'],output:['rawLinearHash','displayHash','processingLineageId']})) {
      if (!object(s[sub])) { fail(`${p}.${sub}`,'object-required'); continue; }
      for (const key of keys) req(s[sub],key,`${p}.${sub}`);
    }
    if (s.availability !== 'available') { if (!concreteText(s.reason)) fail(`${p}.reason`,'unavailable-reason-required'); continue; }
    for (const key of ['deviceId','lensId','sensorId','pose','projection']) requiredText(s.camera?.[key],`${p}.camera.${key}`);
    for (const key of ['apertureFNumber','focalLengthMm','focusDistanceMm']) requiredNumber(s.camera?.[key],`${p}.camera.${key}`);
    for (const key of ['lightId','position','intensityUnit','polarization']) requiredText(s.lighting?.[key],`${p}.lighting.${key}`);
    requiredNumber(s.lighting?.intensity,`${p}.lighting.intensity`);
    requiredText(s.environment?.identity,`${p}.environment.identity`);
    if (!isHash(s.environment?.hdrHash) && !concreteText(s.environment?.calibratedEmitterSettings)) fail(`${p}.environment`,'hdr-or-calibrated-emitter-required');
    requiredNumber(s.exposureSeconds,`${p}.exposureSeconds`); requiredNumber(s.iso,`${p}.iso`);
    for (const key of ['whiteBalance','colorPipeline','toneMap','scaleTargetId']) requiredText(s[key],`${p}.${key}`);
    requiredHash(s.output?.rawLinearHash,`${p}.output.rawLinearHash`); requiredHash(s.output?.displayHash,`${p}.output.displayHash`);
    requiredText(s.output?.processingLineageId,`${p}.output.processingLineageId`);
    if (s.id === 'animation-fixed') requiredText(s.timebase,`${p}.timebase`);
  }
  const board = req(record,'board','$');
  const comparison = req(board,'comparison','board');
  for (const key of ['sameCamera','sameLighting','sameToneMap','sameScale','wetDryMatched','rawLinearContactSheetHash','displayContactSheetHash','metadataId']) req(comparison,key,'board.comparison');
  if (typeof comparison?.wetDryMatched !== 'boolean') fail('board.comparison.wetDryMatched','boolean-required');
  if (comparison?.wetDryMatched === true) {
    const dry = scenes.find(s=>object(s) && s.id==='dry'), wet = scenes.find(s=>object(s) && s.id==='wet');
    if (dry?.availability !== 'available' || wet?.availability !== 'available' ||
      !['sameCamera','sameLighting','sameToneMap','sameScale'].every(k=>comparison[k] === 'yes') ||
      JSON.stringify(sceneControls(dry)) !== JSON.stringify(sceneControls(wet)))
      fail('board.comparison.wetDryMatched','unmatched-wet-dry');
  }
  const views = inventory(req(board,'views','board'), REQUIRED_VIEWS, 'board.views');
  for (const v of views) {
    if (!object(v)) { fail('board.views[]','object-required'); continue; }
    const p=`board.views.${v.id}`;
    enumOf(v.availability,AVAIL,`${p}.availability`);
    for (const key of ['reason','sceneId','scaleTargetId','rawLinearHash','displayHash','metadataId','comparisonGroupId']) req(v,key,p);
    if (v.availability !== 'available') { if (!concreteText(v.reason)) fail(`${p}.reason`,'unavailable-reason-required'); continue; }
    for (const key of ['sceneId','scaleTargetId','metadataId','comparisonGroupId']) requiredText(v[key],`${p}.${key}`);
    for (const key of ['rawLinearHash','displayHash']) requiredHash(v[key],`${p}.${key}`);
    if (!scenes.some(s=>object(s) && s.id===v.sceneId && s.availability==='available')) fail(`${p}.sceneId`,'available-scene-required');
  }
  if (record.captureStatus === 'performed' && (!acquisition?.rawImageIds?.length || !scenes.some(s => s?.availability === 'available'))) fail('captureStatus','performed-needs-capture-evidence');
  if (!Array.isArray(record.claims)) fail('claims','array-required');
  const claimIds = new Set();
  for (const c of Array.isArray(record.claims) ? record.claims : []) {
    if (!object(c)) { fail('claims[]','object-required'); continue; }
    const p = `claims.${c.id ?? '?'}`;
    requiredText(c.id,`${p}.id`); if (claimIds.has(c.id)) fail(`${p}.id`,'duplicate'); claimIds.add(c.id);
    requiredText(c.parameter,`${p}.parameter`);
    enumOf(c.provenance,PROVENANCE,`${p}.provenance`); enumOf(c.evidenceGrade,GRADES,`${p}.evidenceGrade`);
    if (typeof c.scientificAssertion !== 'boolean') fail(`${p}.scientificAssertion`,'boolean-required');
    if (!object(c.applicability)) fail(`${p}.applicability`,'object-required');
    else { enumOf(c.applicability.scope,['illustrative','individual','organ','taxon','authored'],`${p}.applicability.scope`); requiredText(c.applicability.subjectId,`${p}.applicability.subjectId`); }
    const v=c.value;
    if (['unknown','optional'].includes(c.provenance)) { if (v !== null || c.evidenceGrade !== 'unassigned') fail(`${p}.value`,'unset-must-be-unassigned'); }
    else if (!object(v)) fail(`${p}.value`,'closed-value-required');
    else {
      enumOf(v.kind,['qualitative','scalar','interval'],`${p}.value.kind`);
      if (v.kind === 'qualitative' && (!concreteText(v.data) || v.unit !== null)) fail(`${p}.value`,'qualitative-string-required');
      if (v.kind === 'scalar' && (!finite(v.data) || !concreteText(v.unit))) fail(`${p}.value`,'finite-scalar-with-unit-required');
      if (v.kind === 'interval' && (!Array.isArray(v.data) || v.data.length!==2 || !v.data.every(finite) || v.data[0]>v.data[1] || !concreteText(v.unit))) fail(`${p}.value`,'finite-interval-with-unit-required');
      if (['E0','E1','E2'].includes(c.evidenceGrade) && v.kind!=='qualitative') fail(`${p}.value`,'grade-does-not-support-metric');
    }
    const e=c.evidence;
    if (!object(e)) fail(`${p}.evidence`,'object-required');
    else {
      for (const key of ['sourceIds','imageIds','calibrationIds','permissionReceiptIds']) if (!concreteTexts(e[key])) fail(`${p}.evidence.${key}`,'concrete-text-array-required');
      for (const key of ['instrumentId','sampleIndividualId','sampleOrganId','protocolId','uncertainty','settingsId','repetitions']) if (!Object.hasOwn(e,key)) fail(`${p}.evidence.${key}`,'missing');
    }
    if (c.evidenceGrade==='E0' && (c.scientificAssertion || c.applicability?.scope!=='illustrative')) fail(p,'E0-inspiration-only');
    if (c.evidenceGrade==='E1' && (c.provenance!=='source-backed' || !e?.sourceIds?.length)) fail(p,'E1-qualitative-source-only');
    if (c.evidenceGrade==='E2' && (c.provenance!=='source-backed' || !e?.sourceIds?.length || !e?.imageIds?.length || !e?.permissionReceiptIds?.length)) fail(p,'E2-licensed-images-required');
    if (['E3','E4'].includes(c.evidenceGrade)) {
      if (c.provenance!=='measured' || !['scalar','interval'].includes(v?.kind) || !e?.sourceIds?.length || !e?.calibrationIds?.length || !concreteText(e?.sampleIndividualId) || !concreteText(e?.sampleOrganId) || !concreteText(e?.protocolId) || !concreteText(e?.settingsId) || !object(e?.uncertainty) || !finite(e.uncertainty.value) || e.uncertainty.value<0 || e.uncertainty.unit!==v?.unit || !concreteText(e.uncertainty.method)) fail(p,'E3-calibrated-measurement-required');
      if (c.evidenceGrade==='E4' && (!concreteText(e?.instrumentId) || !Number.isInteger(e?.repetitions) || e.repetitions<2)) fail(p,'E4-instrument-repeatability-required');
    }
    if (c.provenance==='measured' && !['E3','E4'].includes(c.evidenceGrade)) fail(p,'measured-needs-E3-or-E4');
    if (c.provenance==='source-backed' && !['E1','E2'].includes(c.evidenceGrade)) fail(p,'source-needs-E1-or-E2');
  }
  const rubric=req(record,'rubric','$');
  const axes=inventory(req(rubric,'axes','rubric'),REQUIRED_AXES,'rubric.axes');
  for (const a of axes) {
    if (!object(a)) { fail('rubric.axes[]','object-required'); continue; }
    const p=`rubric.axes.${a.id}`;
    if (a.capabilityLevel!==null && (!Number.isInteger(a.capabilityLevel)||a.capabilityLevel<0||a.capabilityLevel>5)) fail(`${p}.capabilityLevel`,'ordinal-0-5-or-unreviewed');
    enumOf(a.evidenceGrade,GRADES,`${p}.evidenceGrade`);
    if (typeof a.criticalFailure!=='boolean') fail(`${p}.criticalFailure`,'boolean-required');
    for (const key of ['reviewerId','scope']) if (!Object.hasOwn(a,key)) fail(`${p}.${key}`,'missing');
  }
  if (typeof rubric?.proposedPass!=='boolean') fail('rubric.proposedPass','boolean-required');
  if (rubric?.proposedPass && (axes.some(a=>object(a) && a.criticalFailure===true) || axes.some(a=>object(a) && a.capabilityLevel===null))) fail('rubric.proposedPass','critical-or-unreviewed-cannot-pass');
  const release=req(record,'release','$');
  for (const key of ['requested','approved','reviewerId','approvalReceiptId']) req(release,key,'release');
  if (release?.requested!==false || release?.approved!==false) fail('release','release-is-external-review-only');
  const withheldClaims=Array.isArray(record.claims) ? record.claims.filter(c=>object(c) && text(c.id)).map(c=>c.id) : [];
  return {valid:errors.length===0,errors,withheldClaims,rightsCleared,releaseAllowed:false,requiresIndependentReview:true};
}
