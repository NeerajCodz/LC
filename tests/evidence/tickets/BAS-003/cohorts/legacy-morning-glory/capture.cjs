"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { createRequire } = require("node:module");
const { endianness } = require("node:os");
const { resolve } = require("node:path");
const fs = require("node:fs");

const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
assert.equal(git("rev-parse", "HEAD"), frozen);
assert.equal(git("diff", "--name-only", "HEAD"), "");
assert.equal(process.version, "v24.22.3");
assert.equal(endianness(), "LE");
const load = createRequire(resolve("package.json"));
const version = name => JSON.parse(fs.readFileSync("node_modules/" + name + "/package.json")).version;
assert.equal(version("three"), "0.185.0");
assert.equal(version("tsx"), "4.23.13");
const quality = "high";
const { createMorningCorolla, createMorningReproductiveOrgans } =
  load("./components/flowers/morning-glory/morningGloryGeometry.ts");
const { petalOpenness } = load("./lib/three/easing.ts");
const hash = a => createHash("sha256").update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest("hex");
function describe(attr, size) {
  assert.ok(attr.count > 0 && attr.itemSize === size);
  assert.equal(attr.array.length, attr.count * size);
  assert.ok(attr.array.every(Number.isFinite));
  return { type: attr.array.constructor.name, count: attr.count, itemSize: size, sha256: hash(attr.array) };
}
function geometry(g) {
  const { position, normal } = g.attributes;
  assert.equal(position.count, normal.count);
  assert.ok(g.index.count % 3 === 0 && g.index.array.every(i => Number.isInteger(i) && i >= 0 && i < position.count));
  return { position: describe(position, 3), normal: describe(normal, 3), index: describe(g.index, 1) };
}

const corolla = createMorningCorolla(quality);
const heart = createMorningReproductiveOrgans(quality);
try {
  const info = geometry(corolla);
  const relative = corolla.morphTargetsRelative;
  assert.equal(relative, false); // Frozen Three default; targets are absolute object-space coordinates.
  const targets = {};
  for (const name of ["position", "normal"]) {
    const list = corolla.morphAttributes[name];
    assert.equal(list.length, 1);
    assert.equal(list[0].count, corolla.attributes[name].count);
    targets[name] = describe(list[0], 3);
  }
  const base = corolla.attributes.position.array;
  const target = corolla.morphAttributes.position[0].array;
  const phases = [0, 0.5, 1].map(bloom => {
    const influence = 1 - petalOpenness(bloom, 0.03, 0.7);
    const xyz = base.map((value, i) => (1 - influence) * value + influence * target[i]);
    assert.ok(xyz.every(Number.isFinite));
    let maxRadius = 0;
    for (let i = 0; i < xyz.length; i += 3) maxRadius = Math.max(maxRadius, Math.hypot(xyz[i], xyz[i + 2]));
    return { bloom, influence, maxRadius, sha256: hash(xyz) };
  });
  assert.equal(phases[0].sha256, targets.position.sha256);
  assert.equal(phases[2].sha256, info.position.sha256);
  assert.equal(new Set(phases.map(p => p.sha256)).size, 3);
  assert.ok(phases[0].maxRadius < phases[1].maxRadius && phases[1].maxRadius < phases[2].maxRadius);
  assert.deepEqual(Object.keys(heart.morphAttributes), []);
  console.log(JSON.stringify({ frozen, node: process.version, three: version("three"), tsx: version("tsx"),
    quality, corolla: { ...info, morphTargetsRelative: relative, target0: targets, phases },
    reproductiveOrgans: geometry(heart) }, null, 2));
} finally {
  corolla.dispose();
  heart.dispose();
}
