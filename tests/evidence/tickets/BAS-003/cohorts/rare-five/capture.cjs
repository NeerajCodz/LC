"use strict";
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { createRequire } = require("node:module");
const { join } = require("node:path");
// Resolve all runtime modules against the pinned source, not the evidence checkout.
const source = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
  }).trim();
assert.equal(git("rev-parse", "HEAD"), source);
assert.equal(git("rev-parse", "--show-toplevel"), process.cwd());
assert.equal(
  git(
    "status",
    "--porcelain",
    "--",
    "lib",
    "components",
    "package.json",
    "pnpm-lock.yaml",
    "tsconfig.json",
  ),
  "",
);
assert.equal(process.version, "v24.22.3");
const load = createRequire(join(process.cwd(), "package.json"));
const { Matrix4, Euler, Vector3 } = load("three");
const {
  specimenClusterPoint,
  specimenGeometry,
  specimenOrganGeometry,
  specimenOrganCarrier,
} = load("./lib/three/specimenModel");
const { specimenInstanceGeometry } = load("./lib/three/floretInstances");
const { petalOpenness } = load("./lib/three/easing");
const defs = [
  ["bat-flower", "batFlower", "BAT_FLOWER"],
  ["jade-vine", "jadeVine", "JADE_VINE"],
  ["kangaroo-paw", "kangarooPaw", "KANGAROO_PAW"],
  ["nigella", "nigella", "NIGELLA"],
  ["gloriosa", "gloriosa", "GLORIOSA"],
];
const stages = [0, 0.25, 0.5, 0.75, 1],
  quality = "low";
function matrix(p) {
  return new Matrix4()
    .makeRotationFromEuler(new Euler(...p.rotation))
    .scale(new Vector3(p.scale, p.scale, p.scale))
    .setPosition(...p.position);
}
function capture(slug, stem, id) {
  const mod = load("./components/flowers/" + slug + "/" + stem + "Geometry");
  const model = mod[id + "_MODEL"];
  const surfaces = model.surfaces.map((s) => specimenGeometry(s, quality));
  const organs = model.organs.map((o) => specimenOrganGeometry(o, quality));
  const groups = (model.instances ?? []).map((group) => ({
    group,
    ...specimenInstanceGeometry(group, quality),
  }));
  const frames = stages.map((bloom) => {
    const min = [Infinity, Infinity, Infinity],
      max = min.map(() => -Infinity);
    const hash = createHash("sha256");
    let vertices = 0,
      parts = 0;
    function measure(key, g, transform, open) {
      const base = g.getAttribute("position"),
        bud = g.morphAttributes.position?.[0];
      assert(!g.morphTargetsRelative);
      if (bud) assert.equal(bud.count, base.count);
      const bytes = Buffer.alloc(base.count * 12),
        v = new Vector3(),
        b = new Vector3();
      for (let j = 0; j < base.count; j++) {
        v.fromBufferAttribute(base, j);
        if (bud) v.lerp(b.fromBufferAttribute(bud, j), 1 - open);
        v.applyMatrix4(transform);
        for (let axis = 0; axis < 3; axis++) {
          const q = Math.round(v.getComponent(axis) * 1e6);
          assert(Number.isSafeInteger(q));
          min[axis] = Math.min(min[axis], q);
          max[axis] = Math.max(max[axis], q);
          bytes.writeInt32LE(q, 12 * j + 4 * axis);
        }
      }
      hash.update(JSON.stringify([key, base.count]) + "\n").update(bytes);
      vertices += base.count;
      parts++;
    }
    model.surfaces.forEach((s, i) =>
      measure(
        "s" + i,
        surfaces[i],
        matrix(model.clusters[s.cluster]),
        petalOpenness(bloom, s.delay ?? 0, i * 0.31),
      ),
    );
    model.organs.forEach((o, i) => {
      const c = specimenOrganCarrier(model, o.cluster);
      measure(
        "o" + i,
        organs[i],
        matrix(model.clusters[o.cluster]),
        petalOpenness(bloom, c.delay, c.phase),
      );
    });
    for (const [gi, { group, surfaces: ps, organs: po }] of groups.entries()) {
      group.poses.forEach((pose, pi) => {
        const open = petalOpenness(bloom, pose.delay, pose.phase);
        const position = pose.position.map(
          (p, i) =>
            p * open + (pose.foldedPosition ?? pose.position)[i] * (1 - open),
        );
        const transform = matrix(model.clusters[group.cluster]).multiply(
          matrix({ ...pose, position }),
        );
        [...ps, ...po].forEach((g, j) =>
          measure("g" + gi + "/p" + pi + "/m" + j, g, transform, open),
        );
      });
    }
    assert(vertices > 0);
    return {
      bloom,
      parts,
      vertices,
      bounds: [min, max].map((side) => side.map((x) => x / 1e6)),
      sha256: hash.digest("hex"),
    };
  });
  assert(new Set(frames.map((f) => f.sha256)).size > 1);
  const pedicels =
    slug === "jade-vine"
      ? model.organs.filter((o) => o.name === "raceme flower pedicel")
      : slug === "gloriosa"
        ? mod.GLORIOSA_STALKS.slice(0, 1)
        : mod[id + "_PEDICELS"];
  const junctions = pedicels?.map((p, i) => {
    const end = p.points.at(-1);
    const tip =
      slug === "jade-vine" ? specimenClusterPoint(model.clusters[0], end) : end;
    const target = model.clusters[i + 1].position;
    assert(Math.hypot(...target.map((v, j) => v - tip[j])) < 1e-9);
    return { cluster: i + 1, tip: target.map((x) => +x.toFixed(6)) };
  });
  const bracts = model.organs
    .filter((o) => o.name === "involucral bract axis")
    .map((o) =>
      [o.points, o.foldedPoints].map((points) => {
        const [x, , z] = points[0],
          r = Math.hypot(x, z);
        assert(r >= 0.045 && r <= 0.065);
        return +r.toFixed(6);
      }),
    );
  assert.equal(
    junctions?.length ?? bracts.length,
    {
      "bat-flower": 6,
      "jade-vine": 12,
      "kangaroo-paw": 7,
      nigella: 5,
      gloriosa: 1,
    }[slug],
  );
  for (const g of [
    ...surfaces,
    ...organs,
    ...groups.flatMap((x) => [...x.surfaces, ...x.organs]),
  ])
    g.dispose();
  return {
    slug,
    surfaces: surfaces.length,
    organs: organs.length,
    instances: groups.map((x) => ({
      name: x.group.name,
      poses: x.group.poses.length,
      prototypeSurfaces: x.surfaces.length,
      prototypeOrgans: x.organs.length,
    })),
    junctions,
    bractRootRadiusOpenFolded: bracts.length ? bracts : undefined,
    frames,
  };
}
console.log(
  JSON.stringify(
    { source, quality, specimens: defs.map(([s, p, i]) => capture(s, p, i)) },
    null,
    2,
  ),
);
