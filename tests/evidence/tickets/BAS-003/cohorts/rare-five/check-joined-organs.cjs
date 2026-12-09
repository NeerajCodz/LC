// Run from the clean V1 source checkout; checks the actual joined Three mesh.
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const { execFileSync } = require("node:child_process");
const load = createRequire(join(process.cwd(), "package.json"));
const { Mesh } = load("three");
const { specimenOrganParts } = load("./lib/three/specimenModel");
const { joinOrgans } = load("./lib/three/floralOrgans");
assert.equal(
  execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
);
const cases = [
  ["bat-flower", "batFlower", "BAT_FLOWER", 7, false],
  ["jade-vine", "jadeVine", "JADE_VINE", 13, true],
  ["kangaroo-paw", "kangarooPaw", "KANGAROO_PAW", 8, true],
  ["nigella", "nigella", "NIGELLA", 1, false],
  ["gloriosa", "gloriosa", "GLORIOSA", 2, true],
];
for (const [slug, stem, key, count, emptyRoot] of cases) {
  const model = load("./components/flowers/" + slug + "/" + stem + "Geometry")[
    key + "_MODEL"
  ];
  assert.equal(model.clusters.length, count);
  for (let i = 0; i < count; i++) {
    const parts = specimenOrganParts(model, i, "low", true).map(
      (p) => p.geometry,
    );
    if (i === 0 && emptyRoot) {
      assert.equal(parts.length, 0);
      continue;
    }
    assert(parts.length > 0);
    const joined = joinOrgans(parts),
      mesh = new Mesh(joined);
    mesh.updateMorphTargets();
    assert(
      mesh.morphTargetInfluences?.length > 0,
      slug + " cluster " + i + " would use scale fallback",
    );
    joined.dispose();
    mesh.material.dispose();
  }
}
console.log("31 clusters: 3 empty, 28 joined meshes with morph targets");
