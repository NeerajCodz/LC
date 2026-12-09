import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { specimenGeometry, specimenClusterPoint, type SpecimenModel } from "../../../../../../lib/three/specimenModel";
import { petalOpenness } from "../../../../../../lib/three/easing";
import { CARNATION_MODEL } from "../../../../../../components/flowers/carnation/carnationGeometry";
import { PLUMERIA_MODEL } from "../../../../../../components/flowers/plumeria/plumeriaGeometry";
import { FOXGLOVE_MODEL } from "../../../../../../components/flowers/foxglove/foxgloveGeometry";
import { SWEET_PEA_MODEL } from "../../../../../../components/flowers/sweet-pea/sweetPeaGeometry";
import { BOUGAINVILLEA_MODEL } from "../../../../../../components/flowers/bougainvillea/bougainvilleaGeometry";

const source = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
assert.equal(execFileSync("git", ["rev-parse","HEAD"],{encoding:"utf8"}).trim(),source);
execFileSync("git",["diff","--exit-code",source,"--","components","lib","package.json","pnpm-lock.yaml","tsconfig.json"]);
assert.equal(process.version,"v24.22.3");
const stages = [0, .25, .5, .75, 1];
const models: Record<string, SpecimenModel> = { carnation:CARNATION_MODEL, plumeria:PLUMERIA_MODEL, foxglove:FOXGLOVE_MODEL, "sweet-pea":SWEET_PEA_MODEL, bougainvillea:BOUGAINVILLEA_MODEL };
const digest=(x:unknown)=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const round=(n:number)=>{assert(Number.isFinite(n));return +n.toFixed(6)};
function capture(model:SpecimenModel){
  const seen = new Set<string>();
  const all = model.surfaces.map((s,i)=>{
    const g=specimenGeometry(s,"low"), position=g.getAttribute("position"), folded=g.morphAttributes.position![0], uv=g.getAttribute("uv");
    assert.equal(position.count,folded.count);
    const ids=[0,.5,1].map(v=>{
      let best=0, distance=Infinity;
      for(let j=0;j<position.count/2;j++){
        const d=(uv.getX(j)-.5)**2+(uv.getY(j)-v)**2;
        if(d<distance){best=j;distance=d}
      }
      return best;
    });
    const coordinates=stages.map(bloom=>{
      const open=petalOpenness(bloom,s.delay??0,i*.31);
      return ids.map(j=>{
        const xyz=(["getX","getY","getZ"] as const).map(k=>folded[k](j)+(position[k](j)-folded[k](j))*open) as [number,number,number];
        return specimenClusterPoint(model.clusters[s.cluster],xyz).map(round);
      });
    });
    g.dispose();
    const exemplar=!seen.has(s.role); seen.add(s.role);
    return {index:i,name:s.name,role:s.role,cluster:s.cluster,uv:ids.map(j=>[uv.getX(j),uv.getY(j)].map(round)),coordinates,exemplar};
  });
  assert(all.length>0);
  const hashes=stages.map((_,k)=>digest(all.map(r=>[r.index,r.coordinates[k]])));
  assert(new Set(hashes).size>1);
  const branchNames = ["flower stalk","woody cyme branch"];
  const axis=model.organs.find(o=>o.name.includes("shoot axis"));
  const branches=axis?model.organs.filter(o=>branchNames.includes(o.name)).map(o=>{
    const p=o.points[0]; const heights=axis.points.map(q=>q[1]);
    const radialDistance=Math.hypot(p[0],p[2]);
    assert(p[1]>=Math.min(...heights)&&p[1]<=Math.max(...heights)&&radialDistance<=axis.radius);
    return {name:o.name,cluster:o.cluster,insertion:p.map(round),axisRadius:round(axis.radius),radialDistance:round(radialDistance)};
  }):[];
  return {surfaceCount:all.length,surfaceLandmarksPerStage:3*all.length,hashes,
    firstSurfacePerRole:all.filter(r=>r.exemplar).map(({exemplar,...rest})=>rest),
    modelLocalBranchChecks:branches};
}
const specimens=Object.fromEntries(Object.entries(models).map(([slug,model])=>[slug,capture(model)]));
console.log(JSON.stringify({source,quality:"low",stages,specimens},null,2));
