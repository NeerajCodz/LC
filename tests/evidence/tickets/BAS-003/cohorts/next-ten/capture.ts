import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  specimenGeometry,
  specimenClusterPoint,
  type SpecimenModel,
} from "../../../../../../lib/three/specimenModel";
import { petalOpenness } from "../../../../../../lib/three/easing";
import { RANUNCULUS_MODEL } from "../../../../../../components/flowers/ranunculus/ranunculusGeometry";
import { ANEMONE_MODEL } from "../../../../../../components/flowers/anemone/anemoneGeometry";
import { CROCUS_MODEL } from "../../../../../../components/flowers/crocus/crocusGeometry";
import { FREESIA_MODEL } from "../../../../../../components/flowers/freesia/freesiaGeometry";
import { LISIANTHUS_MODEL } from "../../../../../../components/flowers/lisianthus/lisianthusGeometry";
import { CAMELLIA_MODEL } from "../../../../../../components/flowers/camellia/camelliaGeometry";
import { MAGNOLIA_MODEL } from "../../../../../../components/flowers/magnolia/magnoliaGeometry";
import { GARDENIA_MODEL } from "../../../../../../components/flowers/gardenia/gardeniaGeometry";
import { NASTURTIUM_MODEL } from "../../../../../../components/flowers/nasturtium/nasturtiumGeometry";
import { COSMOS_MODEL } from "../../../../../../components/flowers/cosmos/cosmosGeometry";
import { Object3D } from "three";
import { PetalDynamics } from "../../../../../../lib/three/petalDynamics";
import { specimenCages } from "../../../../../../lib/three/specimenModel";
const source = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
assert.equal(
  execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  source,
);
execFileSync("git", [
  "diff",
  "--exit-code",
  source,
  "--",
  "components",
  "lib",
  "package.json",
  "pnpm-lock.yaml",
  "tsconfig.json",
]);
assert.equal(process.version, "v24.22.3");
const stages = [0, 0.25, 0.5, 0.75, 1];
const models: Record<string, SpecimenModel> = {
  ranunculus: RANUNCULUS_MODEL,
  anemone: ANEMONE_MODEL,
  crocus: CROCUS_MODEL,
  freesia: FREESIA_MODEL,
  lisianthus: LISIANTHUS_MODEL,
  camellia: CAMELLIA_MODEL,
  magnolia: MAGNOLIA_MODEL,
  gardenia: GARDENIA_MODEL,
  nasturtium: NASTURTIUM_MODEL,
  cosmos: COSMOS_MODEL,
};
const digest = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
const round = (n: number) => {
  assert(Number.isFinite(n));
  return +n.toFixed(6);
};
function capture(model: SpecimenModel) {
  const seen = new Set<string>();
  const all = model.surfaces.map((s, i) => {
    const g = specimenGeometry(s, "low"),
      position = g.getAttribute("position"),
      folded = g.morphAttributes.position![0],
      uv = g.getAttribute("uv");
    assert.equal(position.count, folded.count);
    const ids = [0, 0.5, 1].map((v) => {
      let best = 0,
        distance = Infinity;
      for (let j = 0; j < position.count / 2; j++) {
        const d = (uv.getX(j) - 0.5) ** 2 + (uv.getY(j) - v) ** 2;
        if (d < distance) {
          best = j;
          distance = d;
        }
      }
      return best;
    });
    const coordinates = stages.map((bloom) => {
      const open = petalOpenness(bloom, s.delay ?? 0, i * 0.31);
      return ids.map((j) => {
        const xyz = (["getX", "getY", "getZ"] as const).map(
          (k) => folded[k](j) + (position[k](j) - folded[k](j)) * open,
        ) as [number, number, number];
        return specimenClusterPoint(model.clusters[s.cluster], xyz).map(round);
      });
    });
    g.dispose();
    const exemplar = !seen.has(s.role);
    seen.add(s.role);
    return {
      index: i,
      name: s.name,
      role: s.role,
      cluster: s.cluster,
      uv: ids.map((j) => [uv.getX(j), uv.getY(j)].map(round)),
      coordinates,
      exemplar,
    };
  });
  assert(all.length > 0);
  const hashes = stages.map((_, k) =>
    digest(all.map((r) => [r.index, r.coordinates[k]])),
  );
  assert(new Set(hashes).size > 1);
  const countNames = (items: ReadonlyArray<{ name: string }>) =>
    Object.fromEntries(
      [...new Set(items.map((r) => r.name))]
        .sort()
        .map((n) => [n, items.filter((r) => r.name === n).length]),
    );
  return {
    dynamics: [true, false].map((constrained) =>
      runDynamics(model, constrained),
    ),
    surfaceCount: all.length,
    surfaceLandmarksPerStage: 3 * all.length,
    hashes,
    firstSurfacePerRole: all
      .filter((r) => r.exemplar)
      .map(({ exemplar, ...rest }) => rest),
    anatomy: {
      clusters: model.clusters.length,
      surfaces: countNames(model.surfaces),
      organs: countNames(model.organs),
      instanceGroups: (model.instances ?? []).map((g) => ({
        name: g.name,
        poses: g.poses.length,
        prototypeSurfaces: countNames(g.surfaces),
        prototypeOrgans: countNames(g.organs),
      })),
    },
  };
}
function runDynamics(model: SpecimenModel, constrained: boolean) {
  const { indices, patches } = specimenCages(model, constrained);
  const sim = new PetalDynamics(patches, constrained);
  const matrices = indices.map((i) => {
    const cluster = model.clusters[model.surfaces[i].cluster];
    const transform = new Object3D();
    transform.position.set(...cluster.position);
    transform.rotation.set(...cluster.rotation);
    transform.scale.setScalar(cluster.scale);
    transform.updateMatrix();
    return transform.matrix;
  });
  for (const [i, index] of indices.entries()) {
    if (!model.surfaces[index].pinMidrib) continue;
    const p = patches[i],
      stride = p.periodic ? p.columns : p.columns + 1;
    for (let j = 0; j <= p.rows; j++)
      sim.inverseMass[sim.offsets[i] + j * stride + Math.floor(stride / 2)] = 0;
  }
  const snapshot = () => {
    let maxDistance = 0,
      sumSq = 0,
      pinCount = 0;
    for (let n = 0; n < sim.inverseMass.length; n++) {
      const k = 3 * n;
      const distance = Math.hypot(
        ...[0, 1, 2].map((j) => sim.positions[k + j] - sim.rest[k + j]),
      );
      assert(Number.isFinite(distance) && distance < 1);
      if (sim.inverseMass[n] === 0) {
        pinCount++;
        assert.equal(distance, 0);
      }
      maxDistance = Math.max(maxDistance, distance);
      sumSq += distance * distance;
    }
    assert(pinCount > 0 && pinCount < sim.inverseMass.length);
    return {
      pinCount,
      maxDistance: round(maxDistance),
      rmsDistance: round(Math.sqrt(sumSq / sim.inverseMass.length)),
      stateSha256: digest(Array.from(sim.positions)),
    };
  };
  return {
    constrained,
    patchCount: patches.length,
    nodes: sim.inverseMass.length,
    stages: [1, 0.5, 0, 1].map((open) => {
      indices.forEach((_, i) =>
        sim.setRest(i, open, matrices[i].elements, 0.8),
      );
      sim.reset();
      assert.deepEqual(sim.positions, sim.rest);
      const checkpoints = [{ frame: 0, ...snapshot() }];
      for (let frame = 0; frame < 18; frame++) {
        sim.step(1 / 60, {
          time: frame / 60,
          wind: frame < 8 ? 3 : 0,
          pulse: frame < 8 ? 1 : 0,
          x: 0,
          y: 0.15,
          z: 0.12,
          proximity: 1,
        });
        if (frame === 7 || frame === 17)
          checkpoints.push({ frame: frame + 1, ...snapshot() });
      }
      sim.reset();
      assert.deepEqual(sim.positions, sim.rest);
      return { open, checkpoints, resetMatchesRest: true };
    }),
  };
}
const specimens = Object.fromEntries(
  Object.entries(models).map(([slug, model]) => [slug, capture(model)]),
);
console.log(
  JSON.stringify({ source, quality: "low", stages, specimens }, null, 2),
);
