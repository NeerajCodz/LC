"use strict";
// Run with the frozen checkout as cwd so aliases and pinned packages resolve there.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {execFileSync} = require("node:child_process");
const {createRequire} = require("node:module");
const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const git = (...args) => execFileSync("git",args,{encoding:"utf8"}).trim();
assert.equal(git("rev-parse","HEAD"),frozen);
assert.equal(git("diff","--name-only","HEAD"),"");
assert.equal(require("node:os").endianness(),"LE");
const load = createRequire(path.resolve("package.json"));
const version = p => JSON.parse(fs.readFileSync("node_modules/"+p+"/package.json")).version;
assert.equal(version("tsx"),"4.23.13");
assert.equal(version("three"),"0.185.0");
const daff = "components/flowers/daffodil/Daffodil.tsx";
const calla = "components/flowers/calla-lily/CallaLily.tsx";
const paths = [daff,calla,"components/flowers/FloralParts.tsx","components/flowers/FlowerPlant.tsx",
  "components/flowers/PetalWhorl.tsx","lib/flowers/structure.ts","lib/three/geometry.ts",
  "lib/three/noise.ts","lib/three/floralSurfaces.ts","lib/three/floralOrgans.ts","lib/three/spadixGeometry.ts"];
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const sources = Object.fromEntries(paths.map(p=>[p,sha(fs.readFileSync(p))]));
const {daffodilStructure:d} = load("./"+daff);
const {callaLilyStructure:c} = load("./"+calla);
const {createFloralSurface} = load("./lib/three/floralSurfaces.ts");
const {createSpadix} = load("./lib/three/floralOrgans.ts");
const {createPetalGeometry} = load("./lib/three/geometry.ts");
const {hashString} = load("./lib/three/noise.ts");
const quality="high";
function fingerprint(a) {
  assert.ok(a.count>0 && a.array.length===a.count*a.itemSize && a.array.every(Number.isFinite));
  return {count:a.count,itemSize:a.itemSize,type:a.array.constructor.name,
    sha256:sha(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength))};
}
function capture(g,withMorph) {
  try {
    const p=g.getAttribute("position"), n=g.getAttribute("normal"), ix=g.getIndex();
    assert.equal(p.itemSize,3); assert.equal(n.itemSize,3); assert.equal(n.count,p.count);
    assert.ok(ix && ix.itemSize===1 && ix.count%3===0 && ix.array.every(i=>Number.isInteger(i)&&i>=0&&i<p.count));
    const attributes=Object.fromEntries(Object.entries(g.attributes).map(([key,a])=>{
      assert.equal(a.count,p.count); return [key,fingerprint(a)];
    }));
    const morph=Object.fromEntries(Object.entries(g.morphAttributes).map(([k,targets])=>[k,targets.map(a=>{
      assert.equal(a.itemSize,3); assert.equal(a.count,p.count); return fingerprint(a);
    })]));
    if(withMorph) {
      assert.equal(g.morphTargetsRelative,false); assert.equal(morph.position.length,1);
      assert.notEqual(morph.position[0].sha256,attributes.position.sha256);
    } else assert.deepEqual(morph,{});
    return {attributes,index:fingerprint(ix),morph,morphTargetsRelative:g.morphTargetsRelative};
  } finally { g.dispose(); }
}
assert.equal(d.blossoms,undefined);
assert.deepEqual(d.layers.map(l=>l.count),[3,3]); assert.deepEqual(c.layers,[]);
const whorls=d.layers.map((layer,i)=>{
  const seed=hashString("daffodil")+127*i; // default blossom zero; geometry shared within each whorl
  return {layer,seed,geometry:capture(createPetalGeometry(layer.profile,seed,quality),true)};
});
const corona=capture(createFloralSurface("corona",quality),true);
const spathe=capture(createFloralSurface("calla",quality),true);
const spadix=capture(createSpadix(quality,false),false);
for(const surface of [spathe,corona]) assert.equal(surface.morph.normal.length,1);
const parts=[...whorls.map(w=>w.geometry),corona,spathe,spadix];
assert.equal(new Set(parts.map(g=>g.attributes.position.sha256)).size,5);
process.stdout.write(JSON.stringify({frozen,quality,three:version("three"),tsx:version("tsx"),sources,
  daffodil:{whorls,corona},callaLily:{radialLayers:c.layers,spathe,spadix}},null,2)+"\n");
