/* Run through the frozen checkout's tsx, with that checkout as cwd. */
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const load = createRequire(path.resolve('package.json'));
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const revision = '6c3604f3b660f96d1cb708fa9261b44c0e8a78d5';
assert.equal(git('rev-parse','HEAD'), revision);
assert.equal(git('status','--porcelain','--','components','lib','hooks','package.json','pnpm-lock.yaml','tsconfig.json'), '');
const F = load('./components/flowers/fuchsia/fuchsiaGeometry.ts');
const {createOrganicTube} = load('./lib/three/organicTube.ts');
const {organTube,joinOrgans} = load('./lib/three/floralOrgans.ts');
const {createFloralSurface} = load('./lib/three/floralSurfaces.ts');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function channel(a) {
  assert.ok(!a.isInterleavedBufferAttribute);
  const xs=a.array;
  assert.ok(xs.length && xs.every(Number.isFinite));
  return {type:xs.constructor.name,size:a.itemSize,count:a.count,normalized:a.normalized,
    sha256:sha(Buffer.from(xs.buffer,xs.byteOffset,xs.byteLength))};
}
function geometry(g) {
  const attrs=Object.fromEntries(Object.keys(g.attributes).sort().map(k=>[k,channel(g.attributes[k])]));
  const morph=Object.fromEntries(Object.keys(g.morphAttributes).sort().map(k=>[k,g.morphAttributes[k].map(a=>{
    assert.equal(a.count,attrs.position.count);return channel(a);
  })]));
  assert.equal(attrs.position.size,3);
  if(g.index) assert.ok(g.index.array.every(i=>Number.isInteger(i)&&i>=0&&i<attrs.position.count));
  g.computeBoundingBox();
  const result={attrs,index:g.index?channel(g.index):null,morph,relative:g.morphTargetsRelative,
    localBounds:[g.boundingBox.min.toArray(),g.boundingBox.max.toArray()]};
  assert.ok(result.localBounds.flat().every(Number.isFinite));g.dispose();return result;
}
const arc=[[0,0,0],[-.3,.6,0],[-.4,.709,0],[.1,.75,0],[.8,.669,0],[1.3,.513,0]];
const bleedMounts=Array.from({length:5},(_,index)=>{
  const x=-.4+index*.39;return {index,pivot:[x,.76-.3*((x-.1)/1.35)**2,0],pouchDelay:index*.035};
});
function capture(q){
  const low=q==='overview'||q==='low';
  const org=(points,radius,color,endRadius=radius*.7,flatten=1)=>createOrganicTube({points,radius,color,endRadius,flatten,tipColor:color,segments:low?14:32,sides:low?8:16,grain:.015});
  const branch=points=>geometry(joinOrgans([organTube(points,.022,'#738b57',q,.01)]));
  const bleeding={
    arc:branch(arc),
    pedicel:geometry(org([[0,0,0],[.01,-.12,0],[0,-.22,0]],.008,'#6f8c55')),
    pouch:geometry(createFloralSurface('pouch',q)),
    whiteTip:geometry(org([[0,-.35,.015],[0,-.49,.045],[0,-.6,.025]],.055,'#f4ecdf',.008,.55)),
  };
  const blades=role=>Array.from({length:4},(_,i)=>geometry(F.createFuchsiaBlade(role,q,i)));
  const fuchsia={sepals:blades('sepal'),petals:blades('petal'),
    hypanthium:geometry(F.createFuchsiaHypanthium(q)),ovary:geometry(F.createFuchsiaOvary(q)),
    pistil:geometry(F.createFuchsiaPistil(q)),
    stamens:geometry(joinOrgans(Array.from({length:8},(_,i)=>F.createFuchsiaStamen(q,i)))),
    branches:geometry(joinOrgans(F.FUCHSIA_BRANCHES.map(points=>createOrganicTube({points,radius:.024,endRadius:.009,color:'#88424e',tipColor:'#953852',segments:low?24:48,sides:low?8:14,grain:.07})))),
    pedicel:geometry(createOrganicTube({points:[[0,0,0],[.025,-.26,.015],[0,-.67,0]],radius:.009,endRadius:.007,color:'#873d59',segments:low?20:40,sides:low?7:12})),
    wood:geometry(F.createFuchsiaWood(q,2.6)),
  };
  const changed=arc.map(p=>[...p]);changed[2][1]+=.1;
  assert.notEqual(branch(changed).attrs.position.sha256,bleeding.arc.attrs.position.sha256);
  assert.notEqual(fuchsia.sepals[1].attrs.position.sha256,fuchsia.petals[1].attrs.position.sha256);
  const altered=F.createFuchsiaBlade('sepal',q,1);altered.morphAttributes={};
  assert.ok(fuchsia.sepals[1].morph.position?.length);
  assert.notDeepEqual(geometry(altered).morph,fuchsia.sepals[1].morph);
  return {bleeding,fuchsia};
}
const placements={bleedingHeart:{pendants:bleedMounts,innerOffset:[0,-.2,0],pouchScale:.58},fuchsia:F.FUCHSIA_FLOWERS};
const sourceFiles=['components/flowers/bleeding-heart/BleedingHeart.tsx','components/flowers/FloralParts.tsx','components/flowers/fuchsia/FuchsiaOrgans.tsx','components/flowers/fuchsia/Fuchsia.tsx','components/flowers/fuchsia/FuchsiaStem.tsx','components/flowers/fuchsia/fuchsiaGeometry.ts','lib/three/floralSurfaces.ts','lib/three/floralOrgans.ts','lib/three/organicTube.ts'];
const sources=Object.fromEntries(sourceFiles.map(p=>[p,git('rev-parse','HEAD:'+p)]));
const {readFileSync}=require('node:fs');
const qualities=Object.fromEntries(['low','high'].map(q=>[q,capture(q)]));
const report={revision,sources,placements,qualities};
if(process.argv[2]==='--write') console.log(JSON.stringify(report,null,2));
else {
  const expected=JSON.parse(readFileSync(path.join(__dirname,'receipt.json'),'utf8'));
  assert.deepEqual(report,expected);
  const missing=structuredClone(report);delete missing.qualities.high.bleeding.whiteTip;
  assert.throws(()=>assert.deepEqual(missing,expected));
  const missingMount=structuredClone(placements);missingMount.bleedingHeart.pendants.pop();
  assert.throws(()=>assert.deepEqual(missingMount,expected.placements));
  console.log('Frozen pendant resource and placement receipts match.');
}
