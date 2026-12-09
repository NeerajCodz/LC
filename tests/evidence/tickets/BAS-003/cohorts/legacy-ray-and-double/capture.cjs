"use strict";
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const git = (...args) => execFileSync("git", args, { encoding:"utf8" }).trim();
const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
assert.equal(git("rev-parse","HEAD"), frozen);
assert.equal(git("diff","--name-only","HEAD"), "");
assert.equal(require("node:os").endianness(), "LE");
const load = createRequire(resolve("package.json"));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const version = p => JSON.parse(readFileSync("node_modules/"+p+"/package.json")).version;
assert.equal(version("three"),"0.185.0");
assert.equal(version("tsx"),"4.23.13");
const { createPetalGeometry } = load("./lib/three/geometry.ts");
const { hashString } = load("./lib/three/noise.ts");
const quality = "high"; // FlowerPlant default, not a viewport measurement.
const ramp = (n, first) => Array.from({length:n}, (_,i)=>first-i);
const expected = { marigold:ramp(11,26), dahlia:ramp(13,27),
  chrysanthemum:ramp(14,30), daisy:[23,17], sunflower:[24,21,14] };
const files = ["components/flowers/FlowerPlant.tsx","components/flowers/PetalWhorl.tsx",
  "lib/flowers/structure.ts","lib/three/geometry.ts","lib/three/noise.ts","pnpm-lock.yaml"];
function digest(a, n) {
  assert.equal(a.count,n);
  assert.equal(a.array.length,n*a.itemSize);
  assert.ok(n>0 && a.array.every(Number.isFinite));
  return { type:a.array.constructor.name, size:a.itemSize, count:n,
    hash:sha(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength)) };
}
function record(g) {
  const p=g.getAttribute("position"), m=g.morphAttributes.position;
  assert.equal(m.length,1); assert.equal(g.morphTargetsRelative,false);
  assert.equal(p.itemSize,3); assert.equal(m[0].itemSize,3);
  const ix=g.getIndex(); assert.ok(ix && ix.count%3===0);
  for(let i=0;i<ix.count;i+=3) {
    const tri=ix.array.subarray(i,i+3);
    assert.ok(tri.every(x=>Number.isInteger(x)&&x>=0&&x<p.count));
    assert.equal(new Set(tri).size,3);
  }
  const attributes=Object.fromEntries(Object.entries(g.attributes).sort(([a],[b])=>a.localeCompare(b)).map(([k,a])=>[k,digest(a,p.count)]));
  const morph=Object.fromEntries(Object.entries(g.morphAttributes).sort(([a],[b])=>a.localeCompare(b)).map(([k,list])=>[k,list.map(a=>digest(a,p.count))]));
  // Every vertex, not just extrema; LE float64 object-space samples. These
  // weights sample the absolute morph, NOT production animation timestamps.
  const stages=[1,0.5,0].map(weight=>{
    const b=Buffer.allocUnsafe(p.count*3*8);
    for(let j=0;j<p.array.length;j++) {
      const value=p.array[j]*(1-weight)+m[0].array[j]*weight;
      assert.ok(Number.isFinite(value)); b.writeDoubleLE(value,8*j);
    }
    return sha(b);
  });
  return {vertices:p.count,triangles:ix.count/3,index:digest(ix,ix.count).hash,
    attributes:sha(JSON.stringify(attributes)),morph:sha(JSON.stringify(morph)),stages};
}
const specimens={};
for(const [slug,counts] of Object.entries(expected)) {
  const file='components/flowers/'+slug+'/'+slug[0].toUpperCase()+slug.slice(1)+'.tsx';
  files.push(file);
  const s=load('./'+file)[slug+'Structure'];
  assert.equal(s.blossoms,undefined); assert.deepEqual(s.layers.map(l=>l.count),counts);
  if(slug==="sunflower")assert.equal(s.layers[2].color,"#445c26");
  specimens[slug]=s.layers.map((layer,i)=>{
    const seed=hashString(slug)+i*127; // identity blossom, b=0.
    const g=createPetalGeometry(layer.profile,seed,quality);
    try {return {layer:i,instances:counts[i],seed,profile:sha(JSON.stringify(layer.profile)),...record(g)};}
    finally {g.dispose();}
  });
}
const sources=Object.fromEntries(files.sort().map(f=>[f,sha(readFileSync(f))]));
process.stdout.write(JSON.stringify({frozen,quality,three:version("three"),tsx:version("tsx"),sources,specimens},null,2)+"\n");
