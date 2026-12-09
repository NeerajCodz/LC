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
const bird="components/flowers/bird-of-paradise/BirdOfParadise.tsx";
const anth="components/flowers/anthurium/Anthurium.tsx";
const paths=[bird,anth,"components/flowers/FloralParts.tsx","lib/three/geometry.ts","lib/three/floralSurfaces.ts","lib/three/floralOrgans.ts","lib/three/spadixGeometry.ts","lib/three/easing.ts","pnpm-lock.yaml"];
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const sources = Object.fromEntries(paths.map(p=>[p,sha(fs.readFileSync(p))]));
const {createFloralSurface} = load("./lib/three/floralSurfaces.ts");
const {createSpadix} = load("./lib/three/floralOrgans.ts");
const {createPetalGeometry} = load("./lib/three/geometry.ts");
const {petalOpenness}=load("./lib/three/easing.ts");
const {PETAL}=load("./lib/three/geometry.ts");
const quality="overview";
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
    const sample=a=>[0,Math.floor(a.count/2),a.count-1].map(i=>[a.getX(i),a.getY(i),a.getZ(i)]);
    if(withMorph) assert.equal(morph.normal.length,1);
    return {sampleBase:sample(p),sampleFolded:withMorph?sample(g.morphAttributes.position[0]):null,attributes,index:fingerprint(ix),morph,morphTargetsRelative:g.morphTargetsRelative};
  } finally { g.dispose(); }
}
// Read the component's private literal profiles rather than maintaining copied parameters.
const ts=load("typescript");
const ast=ts.createSourceFile(bird,fs.readFileSync(bird,"utf8"),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function profile(name){
  const declaration=ast.statements.filter(ts.isVariableStatement).flatMap(s=>s.declarationList.declarations).find(d=>d.name.getText(ast)===name);
  const props=declaration.initializer.properties;
  assert.equal(props[0].getText(ast),"...PETAL");
  return Object.assign({},PETAL,Object.fromEntries(props.slice(1).map(p=>{
    assert.ok(ts.isPropertyAssignment(p)&&ts.isNumericLiteral(p.initializer));
    return [p.name.getText(ast),Number(p.initializer.text)];
  })));
}
const stages=(delay,k)=>[0,0.5,1].map(b=>1-petalOpenness(b,delay,delay*k));
const surfaces=Object.fromEntries(["anthurium","boat"].map(kind=>{
  const geometry=capture(createFloralSurface(kind,quality),true);
  assert.equal(geometry.attributes.position.count,390); assert.equal(geometry.index.count,2328);
  return [kind,{geometry,foldedWeights:stages(0,17)}];
}));
const spadix=capture(createSpadix(quality,true),false);
assert.equal(spadix.attributes.position.count,4658); assert.equal(spadix.index.count,27936);
const blades={},placements=[];
function place(name,delay,position,rotation) {
  const seed=Math.round(delay*1000)+173,id=name+"-"+seed;
  const geometry=capture(createPetalGeometry(profile(name),seed,quality),true);
  if(blades[id]) assert.deepEqual(geometry,blades[id].geometry);
  else blades[id]={seed,profile:profile(name),geometry};
  placements.push({prototype:id,delay,foldedWeights:stages(delay,10),position,rotation});
}
for(const i of [0,1,2]) place("SEPAL",i*0.16,[-0.2+i*0.22,0.05,0],[0.08+i*0.09,0.12,i*0.38-0.32]);
for(const side of [-1,1]) place("BLUE",0.22,[0.3,0.12,side*0.027],[0.16,side*0.12,-1.05]);
assert.equal(Object.keys(blades).length,4);
assert.equal(new Set(Object.values(blades).map(b=>b.geometry.attributes.position.sha256)).size,4);
process.stdout.write(JSON.stringify({frozen,quality,three:version("three"),tsx:version("tsx"),sources,surfaces,spadix,blades,placements},null,2)+"\n");
