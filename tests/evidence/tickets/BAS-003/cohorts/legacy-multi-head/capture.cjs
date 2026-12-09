// Run from the dependency-installed frozen checkout, not the migration checkout.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const load = require("node:module").createRequire(path.resolve("package.json"));
const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
assert.equal(git("rev-parse", "HEAD"), frozen);
assert.equal(git("diff", "--name-only", "HEAD"), "");
assert.equal(require("node:os").endianness(), "LE");
const version = (p) => JSON.parse(fs.readFileSync("node_modules/" + p + "/package.json")).version;
assert.equal(version("three"), "0.185.0");
assert.equal(version("tsx"), "4.23.13");
const { createPetalGeometry } = load("./lib/three/geometry.ts");
const { hashString } = load("./lib/three/noise.ts");
const sha = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
function describe(a) {
  assert.ok(a.count > 0 && a.array.length === a.count * a.itemSize);
  assert.ok(a.array.every(Number.isFinite));
  return [a.array.constructor.name, a.count, a.itemSize,
    sha(Buffer.from(a.array.buffer, a.array.byteOffset, a.array.byteLength))];
}
function capture(profile, seed) {
  const mesh = createPetalGeometry(profile, seed, "high");
  try {
    const { position, normal, uv } = mesh.attributes;
    assert.ok(position.count === normal.count && position.count === uv.count);
    assert.ok(mesh.index.count % 3 === 0 && mesh.index.array.every(i =>
      Number.isInteger(i) && i >= 0 && i < position.count));
    assert.ok(mesh.morphAttributes.position.length > 0);
    const attributes = Object.fromEntries(Object.entries(mesh.attributes).sort().map(([k,a]) => [k,describe(a)]));
    const morphs = Object.fromEntries(Object.entries(mesh.morphAttributes).sort().map(([k,arr]) =>
      [k,arr.map(a => { assert.equal(a.count, position.count); return describe(a); })]));
    const meshHash = sha(JSON.stringify({attributes, morphs, relative:mesh.morphTargetsRelative, index:describe(mesh.index)}));
    return {meshHash, positionsHash:attributes.position[3], vertices:position.count, triangles:mesh.index.count / 3};
  } finally { mesh.dispose(); }
}
const species = [
  ["jasmine","Jasmine","jasmineStructure",5,1,5],
  ["cherry-blossom","CherryBlossom","cherryBlossomStructure",3,1,5],
  ["lavender","Lavender","lavenderStructure",4,12,7],
];
function validate(record, s, spec) {
  const [slug,,,heads,layers,instances] = spec;
  assert.equal(record.heads.length,heads,"missing blossom");
  assert.deepEqual(Object.keys(record).sort(),["heads","slug"],"unsupported rendered count or field");
  for (const [b,head] of record.heads.entries()) {
    assert.deepEqual(head.transform,s.blossoms[b]);
    assert.equal(head.whorls.length,layers);
    head.whorls.forEach((w,i) => {
      assert.equal(w.seed,hashString(slug)+127*i+721*b);
      assert.equal(w.authoredInstances,instances);
      if (b) assert.notEqual(w.positionsHash,record.heads[0].whorls[i].positionsHash,"head-zero mesh reused");
    });
  }
}
const records = species.map(spec => {
  const [slug,moduleName,exportName] = spec;
  const s = load("./components/flowers/"+slug+"/"+moduleName+".tsx")[exportName];
  const record = {slug, heads:s.blossoms.map((transform,b) => ({transform,whorls:s.layers.map((layer,i) => {
    const seed = hashString(slug)+127*i+721*b;
    return { seed, authoredInstances:layer.count, ...capture(layer.profile,seed) };
  })}))};
  validate(record,s,spec);
  const copied = structuredClone(record);
  Object.assign(copied.heads[1].whorls[0], {positionsHash:record.heads[0].whorls[0].positionsHash});
  assert.throws(() => validate(copied,s,spec), /head-zero mesh reused/);
  assert.throws(() => validate({...record,heads:record.heads.slice(0,1)},s,spec), /missing blossom/);
  assert.throws(() => validate({...record,renderedPetals:record.heads.length},s,spec), /unsupported rendered count/);
  return record;
});
const result = JSON.stringify({frozen,quality:"high",three:version("three"),tsx:version("tsx"),records},null,2)+"\n";
if (process.argv.includes("--check")) {
  assert.equal(result, fs.readFileSync(path.join(__dirname,"receipt.json"), "utf8"));
} else process.stdout.write(result);
