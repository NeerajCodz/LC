import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {Object3D} from "three";
import {FLOWER_TYPES} from "../../../../lib/flowers/types";
import {FLOWERS} from "../../../../lib/flowers/catalog";
import {roseStructure} from "../../../../components/flowers/rose/roseStructure";
import {BORAGE_MODEL as model} from "../../../../components/flowers/borage/borageGeometry";
import {createPetalGeometry} from "../../../../lib/three/geometry";
import {specimenCages,applySpecimenPins} from "../../../../lib/three/specimenModel";
import {PetalDynamics} from "../../../../lib/three/petalDynamics";
import {petalOpenness} from "../../../../lib/three/easing";

const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
assert.equal(execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),revision);
assert.equal(execFileSync("git",["status","--porcelain","--untracked-files=no","--","lib","components","package.json","pnpm-lock.yaml","tsconfig.json"],{encoding:"utf8"}),"");
function reconcile(types: readonly string[],catalog: string[]) {
  for (const list of [types,catalog]) assert.equal(new Set(list).size,list.length,"duplicate slug");
  assert.deepEqual([...types].sort(),[...catalog].sort(),"catalog mismatch");
}
function nums(xs:ArrayLike<number>) {
  const values=Array.from(xs);
  assert.ok(values.length && values.every(Number.isFinite),"invalid numeric sample");
  return values;
}
const hash=(xs:ArrayLike<number>)=>createHash("sha256").update(JSON.stringify(nums(xs))).digest("hex");
assert.throws(()=>reconcile(["a","a"],["a"]),/duplicate/);
assert.throws(()=>reconcile(["a","b"],["a"]),/mismatch/);
assert.throws(()=>nums([NaN]),/invalid/);
reconcile(FLOWER_TYPES,FLOWERS.map(f=>f.type));
const seed=1607, stages=[0,.25,.5,.75,1], uv=[[.17,.13],[.5,.5],[.84,.92]];
const rose=roseStructure.layers.map((layer,i)=>{
 const geometry=createPetalGeometry(layer.profile,seed+i,"low");
 const positions=geometry.getAttribute("position"), normals=geometry.getAttribute("normal");
 const sample=(a:typeof positions)=>[0,Math.floor(a.count/3),a.count-1].map(j=>nums([a.getX(j),a.getY(j),a.getZ(j)]));
 const row={layer:i,authored:layer,seed:seed+i,vertexCount:positions.count,positionsSHA256:hash(positions.array),normalsSHA256:hash(normals.array),positions:sample(positions),normals:sample(normals)};
 geometry.dispose();return row;
});
const surfaces=model.surfaces.map((s,i)=>({id:i,name:s.name,cluster:s.cluster,role:s.role,attachment:s.cageAttachment?model.surfaces.indexOf(s.cageAttachment.surface):null,
 stages:stages.map(bloom=>{const open=petalOpenness(bloom,s.delay??0,i*.31);return {bloom,open,xyz:uv.map(([u,v])=>nums(s.sample(u,v,open)))};})}));
const {indices,patches}=specimenCages(model,true),sim=new PetalDynamics(patches,true);
applySpecimenPins(sim,model,indices);
indices.forEach((si,p)=>{const s=model.surfaces[si],c=model.clusters[s.cluster],o=new Object3D();
 o.position.set(...c.position);o.rotation.set(...c.rotation);o.scale.setScalar(c.scale);o.updateMatrix();
 sim.setRest(p,petalOpenness(1,s.delay??0,si*.31),o.matrix.elements);});
sim.reset();const node=sim.inverseMass.findIndex(x=>x>0);assert.ok(node>=0);
const anchor=nums(sim.rest.slice(node*3,node*3+3));
let frame=0;
function snapshot(label:string){
 const xyz=nums(sim.positions.slice(node*3,node*3+3));
 for(let n=0;n<sim.inverseMass.length;n++)if(!sim.inverseMass[n])assert.deepEqual(sim.positions.slice(n*3,n*3+3),sim.rest.slice(n*3,n*3+3));
 return {label,frame,elapsed:frame/60,xyz,allPositionsSHA256:hash(sim.positions)};
}
const controls=[{label:"gust",frames:12,wind:2.4,proximity:0,pulse:0},{label:"contact",frames:10,wind:0,proximity:1,pulse:0},{label:"release",frames:24,wind:0,proximity:0,pulse:0}];
const snapshots=[snapshot("initial")];
for(const control of controls){for(let i=0;i<control.frames;i++){sim.step(1/60,{time:frame++/60,x:anchor[0],y:anchor[1],z:anchor[2],wind:control.wind,pulse:control.pulse,proximity:control.proximity});}snapshots.push(snapshot(control.label));}
assert.notEqual(snapshots[0].allPositionsSHA256,snapshots[1].allPositionsSHA256);
const coverage=FLOWER_TYPES.map(slug=>({slug,geometry:slug==="rose"?"radial-shell":slug==="borage"?"dedicated-surfaces-and-organs":"omitted: outside two-fixture pilot",motion:slug==="borage"?"full-bloom constrained cage":"omitted: no motion capture in this pilot",visual:"omitted: no graphics lane"}));
console.log(JSON.stringify({revision,seed,coverage,rose,borage:{uv,stages,clusters:model.clusters,surfaces,organs:model.organs.map(o=>({name:o.name,cluster:o.cluster,points:o.points.map(nums),foldedPoints:o.foldedPoints?.map(nums),radius:o.radius})),motion:{seed:null,stage:1,fixture:"identity plant + authored cluster transforms; constrained PetalDynamics; full-bloom rest then reset",node,anchor,dt:1/60,stepSize:sim.stepSize,controls,snapshots}}}));
