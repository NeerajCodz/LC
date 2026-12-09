import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { Object3D } from "three";
import { CYMES_MODELS } from "../../../../../cymes-and-spikes-models";
import { specimenCages, applySpecimenPins } from "../../../../../../lib/three/specimenModel";
import { PetalDynamics } from "../../../../../../lib/three/petalDynamics";
import { petalOpenness } from "../../../../../../lib/three/easing";

const source = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
assert.equal(execFileSync("git", ["rev-parse","HEAD"], {encoding:"utf8"}).trim(), source);
execFileSync("git", ["diff","--quiet","HEAD","--","tests/cymes-and-spikes-models.ts","components","lib","package.json","pnpm-lock.yaml"]);
function round(n:number) { assert.ok(Number.isFinite(n)); return Number(n.toFixed(8)); }
function hash(v:unknown) {return createHash("sha256").update(JSON.stringify(v)).digest("hex");}
const uv = [[0.25,0],[0.5,0.5],[0.75,1]];
const stages = [0,0.25,0.5,0.75,1];
const records = CYMES_MODELS.map(({slug,model,stalks,attachment,firstFlowerCluster}) => {
  const groups = model.instances ?? [];
  const anatomy = {clusters:model.clusters, organs:model.organs, stalks, groups:groups.map(g=>({name:g.name,cluster:g.cluster,poses:g.poses,organs:g.organs}))};
  const surfaces = [...model.surfaces,...groups.flatMap(g=>g.surfaces)];
  const stageSamples = stages.map(open=>{
    const points = surfaces.map(s=>({name:s.name,cluster:s.cluster,role:s.role,xyz:uv.map(([u,v])=>s.sample(u,v,open).map(round))}));
    assert.ok(points.length);
    return {open,sha256:hash(points),first:points[0]};
  });
  const {indices,patches} = specimenCages(model,true);
  const sim = new PetalDynamics(patches,true);
  applySpecimenPins(sim,model,indices);
  const transforms = model.clusters.map(c=>{ const o = new Object3D();o.position.set(...c.position);o.rotation.set(...c.rotation);o.scale.setScalar(c.scale);o.updateMatrix();return o.matrix.elements; });
  indices.forEach((s,p)=>{const surface=model.surfaces[s];sim.setRest(p,petalOpenness(1,surface.delay??0,s*0.31),transforms[surface.cluster]);});
  sim.reset();
  const free = sim.inverseMass.findIndex(x=>x>0); assert.ok(free>=0);
  function snapshot(frame:number) {
    const positions=Array.from(sim.positions,round);
    let maxOffset=0;
    for(let i=0;i<sim.inverseMass.length;i++) {
      const k=i*3, offset=Math.hypot(...[0,1,2].map(a=>sim.positions[k+a]-sim.rest[k+a]));
      if(!sim.inverseMass[i]) assert.equal(offset,0); else maxOffset=Math.max(maxOffset,offset);
    }
    return {frame,sha256:hash(positions),freeNode:positions.slice(free*3,free*3+3),maxOffset:round(maxOffset)};
  }
  const motion=[snapshot(0)];
  for(let frame=1;frame<=12;frame++) {
    sim.step(1/60,{time:(frame-1)/60,wind:2.4,pulse:0,proximity:0,x:0,y:0,z:0});
    if(frame===1 || frame===12) motion.push(snapshot(frame));
  }
  assert.notEqual(motion[0].sha256,motion[2].sha256);
  return {slug,attachment,firstFlowerCluster,clusterCount:model.clusters.length,surfaceCount:model.surfaces.length,organCount:model.organs.length,stalkCount:stalks.length,firstStalk:stalks[0]?.points.map(p=>p.map(round)),instances:groups.map(g=>({name:g.name,poses:g.poses.length,surfaces:g.surfaces.length,organs:g.organs.length})),anatomySha256:hash(anatomy),stageSamples,cageNodes:sim.inverseMass.length,firstFreeNode:free,motion};
});
assert.equal(new Set(records.map(r=>r.slug)).size,10);
console.log(JSON.stringify({source,uv,records},null,2));
