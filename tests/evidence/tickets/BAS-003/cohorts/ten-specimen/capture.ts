import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  specimenGeometry,
  specimenClusterPoint,
  type SpecimenModel,
} from "../../../../../../lib/three/specimenModel";
import { petalOpenness } from "../../../../../../lib/three/easing";
import { HELLEBORE_MODEL } from "../../../../../../components/flowers/hellebore/helleboreGeometry";
import { PRIMROSE_MODEL } from "../../../../../../components/flowers/primrose/primroseGeometry";
import { PETUNIA_MODEL } from "../../../../../../components/flowers/petunia/petuniaGeometry";
import { LILY_OF_THE_VALLEY_MODEL } from "../../../../../../components/flowers/lily-of-the-valley/lilyOfTheValleyGeometry";
import { SNOWDROP_MODEL } from "../../../../../../components/flowers/snowdrop/snowdropGeometry";
import { GLADIOLUS_MODEL } from "../../../../../../components/flowers/gladiolus/gladiolusGeometry";
import { DELPHINIUM_MODEL } from "../../../../../../components/flowers/delphinium/delphiniumGeometry";
import { ALSTROEMERIA_MODEL } from "../../../../../../components/flowers/alstroemeria/alstroemeriaGeometry";
import { GERBERA_MODEL } from "../../../../../../components/flowers/gerbera/gerberaGeometry";
import { ZINNIA_MODEL } from "../../../../../../components/flowers/zinnia/zinniaGeometry";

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
  hellebore: HELLEBORE_MODEL,
  primrose: PRIMROSE_MODEL,
  petunia: PETUNIA_MODEL,
  "lily-of-the-valley": LILY_OF_THE_VALLEY_MODEL,
  snowdrop: SNOWDROP_MODEL,
  gladiolus: GLADIOLUS_MODEL,
  delphinium: DELPHINIUM_MODEL,
  alstroemeria: ALSTROEMERIA_MODEL,
  gerbera: GERBERA_MODEL,
  zinnia: ZINNIA_MODEL,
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
const specimens = Object.fromEntries(
  Object.entries(models).map(([slug, model]) => [slug, capture(model)]),
);
console.log(
  JSON.stringify({ source, quality: "low", stages, specimens }, null, 2),
);
