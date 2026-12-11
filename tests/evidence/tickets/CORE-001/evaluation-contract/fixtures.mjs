import { readFileSync } from "node:fs";
export const REV = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
export const source = Object.freeze({
  revision: REV,
  path: "lib/three/specimenModel.ts",
  sha256: "f2053c219992f2fa2bca95be9f543e61fb263b45a77ebb0ec86cdec681878061",
});
export const prior = JSON.parse(
  readFileSync(new URL("../seed-order-fixtures.json", import.meta.url), "utf8"),
);
export const clone = (x) => structuredClone(x);
export function definition() {
  return {
    contractVersion: "lc-evaluation-1",
    definitionId: "synthetic/axis-two-petals",
    definitionVersion: "1",
    source: null,
    graph: {
      schemaVersion: "core-preview-1",
      coordinateFrame: "RH_Y_UP_Z_FRONT",
      origin: "rooted",
      units: { length: "m", angle: "rad", time: "s" },
      calibration: {
        status: "synthetic",
        reference: "Constructed 0.10 m axis with two petals; not observed",
      },
      nodes: clone(prior.graph),
    },
  };
}
export function legacyDefinition() {
  const d = definition();
  d.source = clone(source);
  d.graph.origin = "legacy-head";
  d.graph.units.length = "source-unit";
  d.graph.calibration = {
    status: "unknown",
    sourceReference: `${REV}:${source.path}`,
    metersPerSourceUnit: null,
    dimensionalReference: null,
    uncertaintyMeters: null,
    legacyToSI: null,
  };
  return d;
}
export function frame() {
  return { translation: [0, 0.1, 0], rotationXYZW: [0, 0, 0, 1] };
}
export function input(overrides = {}) {
  return {
    contractVersion: "lc-evaluation-1",
    definitionId: "synthetic/axis-two-petals",
    definitionVersion: "1",
    instanceId: "plant/A",
    elapsedSeconds: 0,
    deltaSeconds: 0,
    stage: "bud",
    bloom: 0,
    growth: 1,
    poses: [],
    constraints: [],
    ...overrides,
  };
}
