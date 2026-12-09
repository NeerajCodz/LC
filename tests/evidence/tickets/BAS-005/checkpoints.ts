/** Untimed replay. Run at the frozen source with: node --import tsx <this file>. */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { Matrix4, Quaternion, Euler, Vector3 } from "three";
import { FIVE_FLORAL_MODELS } from "../../../five-floral-forms-models";
import { PetalDynamics } from "../../../../lib/three/petalDynamics";
import { applySpecimenPins, specimenCages } from "../../../../lib/three/specimenModel";
const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const out = "tests/evidence/tickets/BAS-005/equivalence";
const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const fileHash = (p: string) => hash(readFileSync(p));
for (const { slug, model } of FIVE_FLORAL_MODELS) {
  for (const constrained of [false, true]) {
    const budget = constrained ? "constrained" : "desktop";
    const { indices, patches } = specimenCages(model, constrained);
    const sim = new PetalDynamics(patches, constrained);
    for (const [i, index] of indices.entries()) {
      const c = model.clusters[model.surfaces[index].cluster];
      const matrix = new Matrix4().compose(new Vector3(...c.position), new Quaternion().setFromEuler(new Euler(...c.rotation)), new Vector3(c.scale,c.scale,c.scale));
      sim.setRest(i, 1, matrix.elements);
    }
    applySpecimenPins(sim, model, indices);
    sim.reset();
    const nodes = sim.inverseMass.length;
    const state = (a: Float64Array) => {
      const bytes = Buffer.alloc(a.length * 8);
      a.forEach((n, i) => { if (!Number.isFinite(n)) throw Error("nonfinite state"); bytes.writeDoubleLE(n, i*8); });
      return hash(bytes);
    };
    const sample = (completedSteps: number) => {
      const i = sim.inverseMass.findIndex(n => n > 0);
      if (i < 0) throw Error("no mobile node");
      return { completedSteps, positionsSHA256: state(sim.positions), previousSHA256: state(sim.previous), velocitySHA256: state(sim.velocity), probeNode: i, position: Array.from(sim.positions.slice(i*3,i*3+3)), velocity: Array.from(sim.velocity.slice(i*3,i*3+3)) };
    };
    const forces = { wind: 0.7, time: 0, pulse: 0, x: 0, y: 0.4, z: 0.2, proximity: 0.8 };
    const checkpoints = [sample(0)];
    for (let frame = 0; frame < 90; ++frame) {
      forces.time = frame / 60;
      sim.step(1/60, forces);
      if ([0,29,59,89].includes(frame)) checkpoints.push(sample(frame + 1));
    }
    const sources = [`components/flowers/${slug}/${slug}Geometry.ts`, "lib/three/petalDynamics.ts", "lib/three/specimenModel.ts", "tests/five-floral-forms-models.ts", "scripts/benchmark-petal-physics.ts"];
    const sha256 = Object.fromEntries(sources.map(path => {
      const actual = fileHash(path);
      if (actual !== hash(execFileSync("git", ["show", revision+":"+path]))) throw Error("source mismatch: "+path);
      return [path,actual];
    }));
    writeFileSync(resolve(out,slug+"-"+budget+".json"), JSON.stringify({revision,sha256,slug,budget,nodes,stepSeconds:1/60,steps:90, time:"zero-based frame / 60", forces:{...forces,time:"frame/60"},rest:"full bloom, authored cluster transforms and pins", stateEncoding:"all nodes in existing solver order; contiguous Float64 little-endian, SHA-256; probe is first mobile node",checkpoints},null,2)+"\n");
  }
}
