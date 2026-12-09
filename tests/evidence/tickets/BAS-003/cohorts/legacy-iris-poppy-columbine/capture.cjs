"use strict";
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createRequire } = require("node:module");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const git = (...args) => execFileSync("git", args, {encoding:"utf8"}).trim();
const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
assert.equal(git("rev-parse","HEAD"), frozen);
assert.equal(git("status","--porcelain","--untracked-files=no"), "");
assert.equal(require("node:os").endianness(), "LE");
const load = createRequire(path.resolve("package.json"));
const version = name => JSON.parse(fs.readFileSync("node_modules/"+name+"/package.json")).version;
assert.equal(version("three"), "0.185.0");
assert.equal(version("tsx"), "4.23.13");
const { createPetalGeometry, PETAL } = load("./lib/three/geometry.ts");
const { hashString } = load("./lib/three/noise.ts");
const { createPoppyHeart, joinOrgans, stamenRing } = load("./lib/three/floralOrgans.ts");
const { createFloralSurface } = load("./lib/three/floralSurfaces.ts");
const quality = "high";
const digest = data => createHash("sha256").update(data).digest("hex");

function attribute(a) {
  const {array, itemSize, count} = a;
  assert.ok(count > 0 && array.length === itemSize * count && array.every(Number.isFinite));
  return {type:array.constructor.name, itemSize, count, sha256:digest(Buffer.from(array.buffer,array.byteOffset,array.byteLength))};
}
function measure(geometry, requireMorph = false) {
  try {
    const p = geometry.getAttribute("position");
    assert.equal(p.itemSize,3);
    const attrs = Object.fromEntries(Object.entries(geometry.attributes).map(([k,a]) => {
      assert.equal(a.count,p.count); return [k,attribute(a)];
    }));
    const index = geometry.getIndex();
    if (index) assert.ok(index.array.every(i => Number.isInteger(i) && i>=0 && i<p.count));
    const corners = index ? index.count : p.count;
    assert.equal(corners%3,0);
    const morphs = Object.fromEntries(Object.entries(geometry.morphAttributes).map(([k,list]) =>
      [k,list.map(a => {assert.equal(a.count,p.count); return attribute(a);})]));
    const out = {triangles:corners/3,index:index && attribute(index),attributes:attrs,morphs};
    if (requireMorph) {
      assert.equal(geometry.morphTargetsRelative,false);
      assert.equal(morphs.position.length,1); assert.equal(morphs.normal.length,1);
      assert.notEqual(morphs.position[0].sha256,attrs.position.sha256);
      const m = geometry.morphAttributes.position[0];
      const uv = geometry.getAttribute("uv");
      let id=0, best=Infinity;
      for (let i=0;i<p.count/2;i++) {
        const distance=(uv.getX(i)-0.5)**2+(uv.getY(i)-1)**2;
        if(distance<best){id=i; best=distance;}
      }
      const xyz = a => [a.getX(id),a.getY(id),a.getZ(id)];
      const open=xyz(p),folded=xyz(m);
      out.tip = {id,uv:[uv.getX(id),uv.getY(id)],open,half:open.map((v,j)=>(v+folded[j])/2),folded};
    }
    return out;
  } finally { geometry.dispose(); }
}
const roles = {iris:["fall","standard"],poppy:["outer petal","inner petal"],columbine:["outer sepal","inner petal"]};
const copies = {iris:3,poppy:2,columbine:5};
const whorls = {};
for (const [slug,names] of Object.entries(roles)) {
  const file = slug[0].toUpperCase()+slug.slice(1);
  const structure = load("./components/flowers/"+slug+"/"+file+".tsx")[slug+"Structure"];
  assert.equal(structure.blossoms,undefined);
  assert.deepEqual(structure.layers.map(l=>l.count),[copies[slug],copies[slug]]);
  whorls[slug] = structure.layers.map((layer,i)=>{
    const seed = hashString(slug)+127*i; // blossom index zero
    return {role:names[i],layerIndex:i,seed,layer,prototype:measure(createPetalGeometry(layer.profile,seed,quality),true)};
  });
  assert.notEqual(whorls[slug][0].prototype.attributes.position.sha256,whorls[slug][1].prototype.attributes.position.sha256);
}
// PoppySepals.tsx shares this factory call across two JSX meshes, not two different geometries.
const sepalProfile = {...PETAL,length:1.32,width:1.5,foldWrap:1.85,cup:0.1,curl:0.12,thickness:0.009};
const organs = {
  poppyHeart:measure(createPoppyHeart(quality)),
  poppySepal:{seed:741,profile:sepalProfile,prototype:measure(createPetalGeometry(sepalProfile,741,quality),true)},
  columbineSpur:measure(createFloralSurface("spur",quality)),
  columbineStamenRing:measure(joinOrgans(stamenRing(34,0.12,0.78,quality,"#f0dca1","#c9a137")))
};
const output={frozen,quality,lockSha256:digest(fs.readFileSync("pnpm-lock.yaml")),three:version("three"),tsx:version("tsx"),whorls,organs};
process.stdout.write(JSON.stringify(output,null,2)+"\n");
