import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  BufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Vector3,
} from "three";
import { PetalDynamics } from "../../../../../../lib/three/petalDynamics";
import {
  specimenCages,
  specimenGeometry,
  specimenClusterPoint,
  type SpecimenModel,
} from "../../../../../../lib/three/specimenModel";
import {
  specimenInstanceGeometry,
  updateFloretInstances,
} from "../../../../../../lib/three/floretInstances";
import { petalOpenness } from "../../../../../../lib/three/easing";
import { CYCLAMEN_MODEL } from "../../../../../../components/flowers/cyclamen/cyclamenGeometry";
import { SNAPDRAGON_MODEL } from "../../../../../../components/flowers/snapdragon/snapdragonGeometry";
import { BEGONIA_MODEL } from "../../../../../../components/flowers/hardy-begonia/begoniaGeometry";
import { HYDRANGEA_MODEL } from "../../../../../../components/flowers/hydrangea/hydrangeaGeometry";
import { PROTEA_MODEL } from "../../../../../../components/flowers/king-protea/proteaGeometry";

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
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const round = (v: number) => {
  assert(Number.isFinite(v));
  return +v.toFixed(7);
};
function landmarks(
  g: BufferGeometry,
  folded: number,
  cluster: SpecimenModel["clusters"][number],
  transform?: Matrix4,
) {
  const p = g.getAttribute("position"),
    f = g.morphAttributes.position?.[0] ?? p;
  assert(!g.morphTargetsRelative);
  const ids = [0, Math.floor(p.count / 3), Math.floor((2 * p.count) / 3)];
  return ids.map((i) => {
    const v = new Vector3(p.getX(i), p.getY(i), p.getZ(i)).lerp(
      new Vector3(f.getX(i), f.getY(i), f.getZ(i)),
      folded,
    );
    if (transform) v.applyMatrix4(transform);
    return specimenClusterPoint(cluster, [v.x, v.y, v.z]).map(round);
  });
}
function geometry(m: SpecimenModel) {
  const primary = m.surfaces.map((s) => specimenGeometry(s, "low"));
  const groups = (m.instances ?? []).map((g) => ({
    g,
    proto: specimenInstanceGeometry(g, "low"),
  }));
  const mat = new MeshBasicMaterial(),
    scratch = new Object3D(),
    matrix = new Matrix4();
  const frames = stages.map((bloom) => {
    const samples = primary.map((g, i) => {
      const s = m.surfaces[i];
      return landmarks(
        g,
        1 - petalOpenness(bloom, s.delay ?? 0, i * 0.31),
        m.clusters[s.cluster],
      );
    });
    const instances = groups.map(({ g, proto }) => {
      const parts = [...proto.surfaces, ...proto.organs];
      const mesh = new InstancedMesh(parts[0], mat, g.poses.length),
        target = new Mesh(parts[0], mat);
      updateFloretInstances(mesh, target, g.poses, bloom, 0, 0, true, scratch);
      const rows = g.poses.map((_, i) => {
        mesh.getMatrixAt(i, matrix);
        mesh.getMorphAt(i, target);
        return parts.map((p) =>
          landmarks(
            p,
            target.morphTargetInfluences![0],
            m.clusters[g.cluster],
            matrix,
          ),
        );
      });
      mesh.dispose();
      return {
        name: g.name,
        poses: rows.length,
        parts: parts.length,
        first: rows[0][0],
        last: rows.at(-1)!.at(-1),
        sha256: hash(rows),
      };
    });
    return {
      bloom,
      surfaces: samples.length,
      first: samples[0],
      last: samples.at(-1),
      sha256: hash(samples),
      instances,
    };
  });
  assert(new Set(frames.map((x) => x.sha256)).size > 1);
  [
    ...primary,
    ...groups.flatMap(({ proto }) => [...proto.surfaces, ...proto.organs]),
  ].forEach((x) => x.dispose());
  mat.dispose();
  return frames;
}
function motion(m: SpecimenModel, constrained: boolean) {
  const { indices, patches } = specimenCages(m, constrained),
    sim = new PetalDynamics(patches, constrained);
  const matrices = indices.map((i) => {
    const c = m.clusters[m.surfaces[i].cluster],
      d = new Object3D();
    d.position.set(...c.position);
    d.rotation.set(...c.rotation);
    d.scale.setScalar(c.scale);
    d.updateMatrix();
    return d.matrix;
  });
  for (let i = 0; i < indices.length; i++)
    if (m.surfaces[indices[i]].pinMidrib) {
      const p = patches[i],
        stride = p.periodic ? p.columns : p.columns + 1;
      for (let j = 0; j <= p.rows; j++)
        sim.inverseMass[sim.offsets[i] + j * stride + Math.floor(stride / 2)] =
          0;
    }
  const pins = Array.from(sim.inverseMass).filter((mass) => mass === 0).length;
  assert(pins > 0 && pins < sim.inverseMass.length);
  const frames = [1, 0.5, 0, 1].map((open) => {
    indices.forEach((_, i) => sim.setRest(i, open, matrices[i].elements, 0.8));
    sim.reset();
    const samples = [];
    for (let i = 0; i < 18; i++) {
      sim.step(1 / 60, {
        wind: i < 8 ? 3 : 0,
        time: i / 60,
        pulse: i < 8 ? 1 : 0,
        x: 0,
        y: 0.15,
        z: 0.12,
        proximity: 1,
      });
      let max = 0;
      for (let n = 0; n < sim.inverseMass.length; n++) {
        const k = 3 * n,
          d = Math.hypot(
            sim.positions[k] - sim.rest[k],
            sim.positions[k + 1] - sim.rest[k + 1],
            sim.positions[k + 2] - sim.rest[k + 2],
          );
        assert(Number.isFinite(d) && d < 1);
        if (sim.inverseMass[n] === 0) assert.equal(d, 0);
        max = Math.max(max, d);
      }
      if (i === 7 || i === 17)
        samples.push({
          frame: i + 1,
          maxOffset: round(max),
          sha256: hash(Array.from(sim.positions, round)),
        });
    }
    sim.reset();
    assert.deepEqual(sim.positions, sim.rest);
    return { open, samples };
  });
  assert.deepEqual(frames[0], frames[3]);
  return {
    constrained,
    cages: indices.length,
    nodes: sim.inverseMass.length,
    pins,
    frames,
  };
}
const models = {
  cyclamen: CYCLAMEN_MODEL,
  snapdragon: SNAPDRAGON_MODEL,
  "hardy-begonia": BEGONIA_MODEL,
  hydrangea: HYDRANGEA_MODEL,
  "king-protea": PROTEA_MODEL,
};
const specimens = Object.fromEntries(
  Object.entries(models).map(([s, m]) => [
    s,
    { geometry: geometry(m), motion: [true, false].map((c) => motion(m, c)) },
  ]),
);
console.log(JSON.stringify({ source, stages, specimens }, null, 2));
