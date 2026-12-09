"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { createRequire } = require("node:module");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const git = (...args) => execFileSync("git", args, {encoding:"utf8"}).trim();
const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
assert.equal(git("rev-parse", "HEAD"), frozen);
assert.equal(git("diff", "--name-only", "HEAD"), "");
assert.equal(require("node:os").endianness(), "LE");
const load = createRequire(resolve("package.json"));
const version = p => JSON.parse(readFileSync("node_modules/"+p+"/package.json")).version;
assert.equal(version("three"), "0.185.0");
assert.equal(version("tsx"), "4.23.13");
const path = "components/flowers/passionflower/";
const {PASSION_CORONA, createCoronaFilament, createPassionAxis, createPassionStamen,
  createPassionStyle} = load("./"+path+"passionflowerGeometry.ts");
const sha = b => createHash("sha256").update(b).digest("hex");
function attribute(a, count) {
  assert.equal(a.count,count);
  assert.ok(count>0 && a.array.length === count*a.itemSize && a.array.every(Number.isFinite));
  return {width:a.itemSize, type:a.array.constructor.name,
    sha256:sha(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength))};
}
function capture(g, filament) {
  try {
    const p=g.getAttribute("position"), n=g.getAttribute("normal"), index=g.index;
    assert.equal(p.itemSize,3); assert.equal(n.itemSize,3);
    const attrs=Object.fromEntries(Object.keys(g.attributes).sort().map(k=>[k,attribute(g.attributes[k],p.count)]));
    const count=index ? index.count : p.count;
    assert.ok(count>0 && count%3===0);
    if(index) {
      assert.equal(index.itemSize,1);
      assert.ok(index.array.every(i=>Number.isInteger(i)&&i>=0&&i<p.count));
    }
    const out={vertices:p.count,triangles:count/3,index:index ? attribute(index,count) : null,attrs};
    assert.deepEqual(Object.keys(g.morphAttributes).sort(),filament ? ["normal","position"] : []);
    if(!filament) return out;
    assert.equal(g.morphTargetsRelative,false);
    out.relative=g.morphTargetsRelative; out.closed={};
    for(const k of ["position","normal"]) {
      const list=g.morphAttributes[k]; assert.equal(list.length,1);
      assert.equal(list[0].itemSize,3); out.closed[k]=attribute(list[0],p.count);
    }
    const target=g.morphAttributes.position[0].array;
    out.positionStages=[1,0.5,0].map(closedWeight=>{
      const buf=Buffer.alloc(p.array.length*8);
      for(let i=0;i<p.array.length;i++) {
        const v=p.array[i]*(1-closedWeight)+target[i]*closedWeight;
        assert.ok(Number.isFinite(v)); buf.writeDoubleLE(v,i*8);
      }
      return {closedWeight,sha256:sha(buf)};
    });
    assert.equal(new Set(out.positionStages.map(s=>s.sha256)).size,3);
    return out;
  } finally {g.dispose();}
}
const quality="high";
assert.deepEqual(PASSION_CORONA.map(s=>s.count),[64,56,40,32]);
const corona=PASSION_CORONA.map((spec,i)=>({ring:i,authoredInstances:spec.count,
  ...capture(createCoronaFilament(quality,i),true)}));
for(let s=0;s<3;s++) assert.equal(new Set(corona.map(r=>r.positionStages[s].sha256)).size,4);
const organs={};
for(const [k,fn] of Object.entries({axis:createPassionAxis,stamen:createPassionStamen,style:createPassionStyle}))
  organs[k]=capture(fn(quality),false);
const files=[path+"PassionHeart.tsx",path+"passionflowerGeometry.ts","lib/three/organicTube.ts",
  "lib/three/floralOrgans.ts","lib/three/noise.ts","pnpm-lock.yaml"];
const sources=Object.fromEntries(files.map(f=>[f,sha(readFileSync(f))]));
process.stdout.write(JSON.stringify({frozen,quality,three:version("three"),tsx:version("tsx"),
  sources,corona,organs},null,2)+"\n");
