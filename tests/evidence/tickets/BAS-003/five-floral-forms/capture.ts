import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {FIVE_FLORAL_MODELS} from "../../../../five-floral-forms-models";
import {FLOWERS} from "../../../../../lib/flowers/catalog";
import {petalOpenness} from "../../../../../lib/three/easing";
import {PetalDynamics} from "../../../../../lib/three/petalDynamics";
import {applySpecimenPins, specimenCages, type SpecimenSurface, type SpecimenOrgan} from "../../../../../lib/three/specimenModel";
import {Object3D,Matrix4} from "three";

const revision="6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
assert.equal(execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),revision);
assert.equal(execFileSync("git",["status","--porcelain","--untracked-files=no","--","components","lib","tests/five-floral-forms-models.ts","package.json","pnpm-lock.yaml","tsconfig.json"],{encoding:"utf8"}),"");
const slug=process.argv[2], found=FIVE_FLORAL_MODELS.filter(item=>item.slug===slug);
assert.equal(found.length,1,"missing/duplicate model");
assert.equal(FLOWERS.filter(item=>item.type===slug).length,1,"missing/duplicate catalog entry");
const {model}=found[0],stages=[0,.25,.5,.75,1],uv=[[.2,.08],[.5,.5],[.8,.92]];
function finite(a:ArrayLike<number>){const v=Array.from(a);assert.ok(v.length&&v.every(Number.isFinite));return v;}
const digest=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function surfaceGroup(surfaces:SpecimenSurface[]){
 return surfaces.map((s,i)=>{
  const carrier=s.cageAttachment?surfaces.indexOf(s.cageAttachment.surface):null;
  if(carrier!==null) assert.ok(carrier>=0,"attachment outside of supplied group");
  const attachment=s.cageAttachment?{carrier,uv:uv.map(([u,v])=>finite(s.cageAttachment!.uv(u,v)))}:null;
  return {id:i,name:s.name,role:s.role,cluster:s.cluster,attachment,thickness:s.thickness, stages:stages.map(bloom=>{
   const open=petalOpenness(bloom,s.delay??0,i*.31);
   return {open,xyz:uv.map(([u,v])=>finite(s.sample(u,v,open)))};
  })};
 });
}
function organs(group:SpecimenOrgan[]){return group.map(o=>({...o,points:o.points.map(finite),foldedPoints:o.foldedPoints?.map(finite)}));}
const identity=new Object3D(); identity.position.set(-.38,.27,.19);identity.rotation.set(-.21,.46,.17);identity.scale.setScalar(.88);identity.updateMatrix();
const matrices=model.clusters.map(c=>{const t=new Object3D();t.position.set(...c.position);t.rotation.set(...c.rotation);t.scale.setScalar(c.scale);t.updateMatrix();return new Matrix4().multiplyMatrices(identity.matrix,t.matrix);});
const {indices,patches}=specimenCages(model,true);assert.ok(patches.length);
const sim=new PetalDynamics(patches,true);assert.equal(sim.stepSize,1/60);applySpecimenPins(sim,model,indices);
indices.forEach((i,p)=>{const s=model.surfaces[i];sim.setRest(p,petalOpenness(1,s.delay??0,i*.31),matrices[s.cluster].elements);});
sim.reset();const node=sim.inverseMass.findIndex(x=>x>0),pinned=Array.from(sim.inverseMass).filter(x=>!x).length;assert.ok(node>=0&&pinned);
const anchor=finite(sim.rest.slice(3*node,3*node+3));let frame=0;
function snapshot(label:string){const all=finite(sim.positions);for(let n=0;n<sim.inverseMass.length;n++)if(!sim.inverseMass[n])for(let axis=0;axis<3;axis++)assert.equal(all[3*n+axis],sim.rest[3*n+axis]);return {label,frame,freeNodeXYZ:all.slice(3*node,3*node+3),allPositionsSHA256:digest(all)};}
const controls=[{label:"gust",wind:2.4,pulse:0,proximity:0,steps:12},{label:"contact",wind:0,pulse:0,proximity:1,steps:10},{label:"release",wind:0,pulse:0,proximity:0,steps:24}];
const snapshots=[snapshot("initial")];for(const c of controls){for(let i=0;i<c.steps;i++)sim.step(1/60,{...c,time:frame++/60,x:anchor[0],y:anchor[1],z:anchor[2]});snapshots.push(snapshot(c.label));}
assert.notEqual(snapshots[0].allPositionsSHA256,snapshots[1].allPositionsSHA256);
console.log(JSON.stringify({revision,slug,seed:null,uv,stages,clusters:model.clusters,surfaces:surfaceGroup(model.surfaces),organs:organs(model.organs),instances:(model.instances??[]).map(g=>({name:g.name,cluster:g.cluster,surfaces:surfaceGroup(g.surfaces),organs:organs(g.organs),poses:g.poses})),motion:{plantTransform:identity.matrix.elements,constrained:true,bloom:1,node,pinned,anchor,step:sim.stepSize,controls,snapshots}}));
