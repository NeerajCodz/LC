// Run with a separate frozen LC checkout as argv[2]. Writes JSON only to stdout.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2]);
const source = require('node:module').createRequire(path.join(root, 'package.json'));
const git = (...args) => execFileSync('git', ['-C', root, ...args], {encoding:'utf8'}).trim();
const revision = '6c3604f3b660f96d1cb708fa9261b44c0e8a78d5';
assert.equal(git('rev-parse','HEAD'), revision);
assert.equal(git('status','--porcelain','--untracked-files=no'), '');
assert.equal(process.version, 'v24.22.3');
const sha = data => createHash('sha256').update(data).digest('hex');
const lock = sha(readFileSync(path.join(root,'pnpm-lock.yaml')));
assert.equal(lock,'27f5dd836f001d486749d7fde9a3c8ca1f63f73eb7748ed52f0bf942066eb83b');
assert.equal(require('node:os').endianness(),'LE');
process.chdir(root);
process.env.TSX_TSCONFIG_PATH = path.join(root,'tsconfig.json');
source('tsx/cjs');
const T = source('three');
assert.equal(T.REVISION, '185');
const {specimenGeometry, specimenOrganGeometry, specimenCages, applySpecimenPins} = source('./lib/three/specimenModel.ts');
const {specimenInstanceGeometry, updateFloretInstances} = source('./lib/three/floretInstances.ts');
const {petalOpenness} = source('./lib/three/easing.ts');
const {PetalDynamics} = source('./lib/three/petalDynamics.ts');
const {seededRandom} = source('./lib/three/noise.ts');
const slugs = ['pansy','african-violet','bluebell','hyacinth','amaryllis','canna','agapanthus','wisteria','bottlebrush','scabiosa'];
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
function digest(a) {
  for (const x of a) assert.ok(Number.isFinite(x), 'nonfinite numeric evidence');
  return sha(bytes(a));
}
function geometry(model) {
  const hash = createHash('sha256');
  let meshes = 0, vertices = 0, triangles = 0;
  function visit(label, g) {
    const pos = g.getAttribute('position');
    assert.ok(pos.count > 0);
    meshes++; vertices += pos.count;
    triangles += (g.index?.count ?? pos.count) / 3;
    function record(name, a) {
      hash.update(JSON.stringify([label,name,a.itemSize,a.array.constructor.name,a.count,digest(a.array)]));
    }
    for (const key of Object.keys(g.attributes).sort()) record(key,g.attributes[key]);
    if (g.index) record('index',g.index);
    for (const key of Object.keys(g.morphAttributes).sort())
      g.morphAttributes[key].forEach((a,i)=>record('morph:'+key+':'+i,a));
    g.dispose();
  }
  model.surfaces.forEach((s,i)=>visit('surface:'+i,specimenGeometry(s,'low')));
  model.organs.forEach((o,i)=>visit('organ:'+i,specimenOrganGeometry(o,'low')));
  for (const [i,group] of (model.instances??[]).entries()) {
    const g = specimenInstanceGeometry(group,'low');
    for (const [kind,parts] of Object.entries(g)) parts.forEach((p,j)=>visit('instance:'+i+':'+kind+':'+j,p));
  }
  return {meshes,vertices,triangles,bufferSha256:hash.digest('hex')};
}
function motion(model, seed) {
  const {indices,patches} = specimenCages(model,true);
  const sim = new PetalDynamics(patches,true);
  applySpecimenPins(sim,model,indices);
  const matrices = model.clusters.map(c=>{
    const o = new T.Object3D(); o.position.set(...c.position); o.rotation.set(...c.rotation); o.scale.setScalar(c.scale); o.updateMatrix(); return o.matrix;
  });
  const rand = seededRandom(seed);
  const checkpoints = [];
  let frame = 0;
  for (const bloom of [0,0.5,1,0.5,0]) {
    indices.forEach((i,j)=>{
      const s=model.surfaces[i];
      sim.setRest(j,petalOpenness(bloom,s.delay??0,i*0.31),matrices[s.cluster].elements);
    });
    if (!frame) sim.reset();
    const free = sim.inverseMass.findIndex(m=>m>0);
    assert.ok(free>=0);
    let contacts = 0;
    for(let i=0;i<6;i++,frame++) {
      sim.step(1/60,{time:frame/60,wind:1+rand(),pulse:rand(),proximity:0,x:0,y:0,z:0});
      contacts += sim.contactCount;
    }
    let pinned=0,maxFreeOffset=0;
    sim.inverseMass.forEach((mass,j)=>{
      const d=Math.hypot(...[0,1,2].map(k=>sim.positions[j*3+k]-sim.rest[j*3+k]));
      if (!mass) {pinned++;assert.equal(d,0);} else maxFreeOffset=Math.max(maxFreeOffset,d);
    });
    assert.ok(pinned>0 && maxFreeOffset>0);
    checkpoints.push({bloom,frame,contacts,pinned,maxFreeOffset,rest:digest(sim.rest),positions:digest(sim.positions),normals:digest(sim.normals),velocity:digest(sim.velocity)});
  }
  return {seed,patches:indices.length,nodes:sim.inverseMass.length,checkpoints};
}
function instances(model) {
  return (model.instances??[]).map(group=>{
    const g=specimenInstanceGeometry(group,'low'), proto=g.organs[0]??g.surfaces[0];
    const material=new T.MeshStandardMaterial(), target=new T.Mesh(proto,material);
    const mesh=new T.InstancedMesh(proto,material,group.poses.length), scratch=new T.Object3D();
    const stages=[0,0.5,1].map(bloom=>{
      updateFloretInstances(mesh,target,group.poses,bloom,5,1,true,scratch);
      return {bloom,matrices:digest(mesh.instanceMatrix.array),morphWeights:digest(mesh.morphTexture.image.data)};
    });
    mesh.dispose(); material.dispose(); [...g.organs,...g.surfaces].forEach(p=>p.dispose());
    return {name:group.name,cluster:group.cluster,instances:group.poses.length,stages};
  });
}
const specimens=slugs.map((slug,i)=>{
  const basename=slug.replace(/-([a-z])/g,(_,x)=>x.toUpperCase());
  const model=source('./components/flowers/'+slug+'/'+basename+'Geometry.ts')[slug.toUpperCase().replaceAll('-','_')+'_MODEL'];
  return {slug,geometry:geometry(model),motion:motion(model,917+i),instanceGroups:instances(model)};
});
process.stdout.write(JSON.stringify({revision,lock,node:process.version,three:T.REVISION,specimens},null,2)+'\n');
