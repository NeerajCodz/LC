"use strict";
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// Run from the clean, dependency-installed V1 checkout. Resolve ALL production
// modules (including aliases) from that checkout, not the migration branch.
const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
assert.equal(git("rev-parse", "HEAD"), frozen);
assert.equal(git("diff", "--name-only", "HEAD"), "");
assert.equal(os.endianness(), "LE");
const load = createRequire(path.resolve("package.json"));
const version = (p) => JSON.parse(fs.readFileSync("node_modules/" + p + "/package.json")).version;
assert.equal(version("three"), "0.185.0");
assert.equal(version("tsx"), "4.23.13");
const { createPetalGeometry } = load("./lib/three/geometry.ts");
const { hashString } = load("./lib/three/noise.ts");
const quality = "high"; // FlowerPlant's default; no viewport or renderer mounted
function fingerprint(a) {
  const { array, itemSize, count } = a;
  assert.equal(array.length, count * itemSize);
  assert.ok(count > 0 && array.every(Number.isFinite));
  return { type: array.constructor.name, itemSize, count,
    sha256: createHash("sha256").update(Buffer.from(array.buffer, array.byteOffset, array.byteLength)).digest("hex") };
}
function shell(g) {
  const ix = g.getIndex();
  assert.ok(ix && ix.count > 0 && ix.count % 3 === 0);
  const n = g.getAttribute("position").count;
  const edges = new Map();
  for (let i = 0; i < ix.count; i += 3) {
    const tri = [...ix.array.subarray(i, i + 3)];
    assert.equal(new Set(tri).size, 3);
    for (let j = 0; j < 3; j++) {
      const a = tri[j], b = tri[(j + 1) % 3];
      assert.ok(Number.isInteger(a) && a >= 0 && a < n);
      const key = Math.min(a,b) * n + Math.max(a,b);
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  for (const v of edges.values()) assert.equal(v, 2);
  return { index: fingerprint(ix), twoFaceEdges: edges.size };
}
function specimen(slug, expected) {
  const name = slug[0].toUpperCase() + slug.slice(1);
  const s = load("./components/flowers/" + slug + "/" + name + ".tsx")[slug + "Structure"];
  assert.equal(s.blossoms, undefined); // FlowerPlant's one identity blossom: b=0
  assert.deepEqual(s.layers.map(l => l.count), expected);
  return s.layers.map((layer, i) => {
    const seed = hashString(slug) + i * 127 + 0 * 721;
    const inputs = JSON.stringify(layer);
    const g = createPetalGeometry(layer.profile, seed, quality);
    try {
      assert.equal(JSON.stringify(layer), inputs);
      assert.equal(g.morphTargetsRelative, false);
      const attrs = Object.entries(g.attributes).map(([k,a]) => [k,fingerprint(a)]);
      const morph = Object.entries(g.morphAttributes).map(([k,list]) => [k,list.map(fingerprint)]);
      const p = g.getAttribute("position"), m = g.morphAttributes.position[0];
      assert.equal(p.count,m.count);
      const uv = g.getAttribute("uv");
      // Front surface only: choose real vertices nearest these UV landmarks.
      const samples = [[0.5,0],[0.25,0.5],[0.5,1]].map(([u,v]) => {
        let id = 0, best = Infinity;
        for (let j=0; j<p.count/2; j++) {
          const dist=(uv.getX(j)-u)**2+(uv.getY(j)-v)**2;
          if(dist<best) { id=j; best=dist; }
        }
        const xyz = a => [a.getX(id),a.getY(id),a.getZ(id)];
        const opened=xyz(p), folded=xyz(m);
        // Absolute position target: object-space linear blend only, not animation time.
        return {id, uv:[uv.getX(id),uv.getY(id)], folded,
          half:opened.map((x,k)=>(x+folded[k])/2), opened};
      });
      return { layer:i, blossom:0, effectiveSeed:seed, inputs:JSON.parse(inputs),
        ...shell(g), attributes:Object.fromEntries(attrs), morphAttributes:Object.fromEntries(morph), samples };
    } finally { g.dispose(); }
  });
}
const output = { frozen, quality, three:version("three"), tsx:version("tsx"),
  lotus:specimen("lotus",[9,8,7]), tulip:specimen("tulip",[3,3]) };
process.stdout.write(JSON.stringify(output,null,2)+"\n");
