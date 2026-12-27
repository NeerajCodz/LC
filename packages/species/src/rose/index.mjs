// Renderer-independent, three-pose cut-stem design study. No scene, I/O or registry.
import { head, headWithFixedBasalRims, crownBase, axis } from "./head.mjs";
import { vegetation } from "./vegetation.mjs";
import { buildGraph } from "./graph.mjs";

// Colour triples are authored linear RGB. Surface parameters are art direction,
// not calibrated measurements, scanned textures or a renderer-specific shader.
function palette() {
  return {
    petal: {
      base: [0.55, 0.012, 0.045],
      tip: [0.76, 0.04, 0.08],
      roughness: 0.54,
      translucency: 0.24,
    },
    sepal: {
      base: [0.058, 0.145, 0.027],
      tip: [0.127, 0.235, 0.04],
      roughness: 0.57,
      translucency: 0.08,
    },
    collar: {
      base: [0.061, 0.127, 0.025],
      tip: [0.109, 0.194, 0.043],
      roughness: 0.51,
      translucency: 0.03,
    },
    stem: {
      base: [0.042, 0.11, 0.023],
      tip: [0.091, 0.18, 0.031],
      roughness: 0.53,
      translucency: 0.02,
    },
    rachis: {
      base: [0.061, 0.145, 0.022],
      tip: [0.1, 0.17, 0.029],
      roughness: 0.5,
      translucency: 0.06,
    },
    leaflet: {
      base: [0.025, 0.091, 0.021],
      tip: [0.051, 0.13, 0.028],
      roughness: 0.44,
      translucency: 0.12,
    },
  };
}

function bound(mesh) {
  const min = [Infinity, Infinity, Infinity],
    max = min.map((x) => -x);
  const p = mesh.positions;
  for (let i = 0; i < p.length; i++) {
    const k = i % 3;
    min[k] = Math.min(min[k], p[i]);
    max[k] = Math.max(max[k], p[i]);
  }
  return { ...mesh, material: mesh.role, bounds: { min, max } };
}

/** @typedef {{bloom?: 0 | 0.5 | 1, seed?: 1234}} RoseOptions */

/** @param {RoseOptions} options @param {typeof head} buildHead */
function evaluate(options, buildHead) {
  if (!options || typeof options !== "object" || Array.isArray(options))
    throw new TypeError("Expected rose study options");
  const { seed = 1234, bloom = 1 } = options;
  if (seed !== 1234 || ![0, 0.5, 1].includes(bloom))
    throw new RangeError("Use seed 1234 and bloom 0, 0.5 or 1");
  const organs = [
    ...vegetation({ seed, bloom }),
    ...buildHead({ seed, bloom }),
  ];
  const anchors = new Map(organs.map((m) => [m.id, m.anchor]));
  const meshes = organs.map((m) => {
    const parent = m.parent === null ? [0, 0, 0] : anchors.get(m.parent);
    if (!parent) throw new Error("Missing organ carrier");
    const parentTranslation = m.anchor.map((v, i) => v - parent[i]);
    return bound({ ...m, parentTranslation });
  });
  const sample = {
    format: "lc-rose-study/1",
    seed,
    bloom,
    subject: "Garden rose study, no cultivar or scientific assertion",
    frame: "RH_Y_UP_Z_FRONT",
    units: "m",
    vegetation: true,
    crownBase: [...crownBase],
    axis: [...axis],
    materials: palette(),
    meshes,
  };
  return { ...sample, graph: buildGraph(sample) };
}

/**
 * Generate one deterministic, independently owned set of arrays per invocation.
 * Subtract each world anchor before using graph frames; the cut-base positions
 * already include the head tilt.
 * @param {RoseOptions} [options]
 */
export function evaluateRose(options = {}) {
  return evaluate(options, head);
}

/** Separate authored correction for static review. @param {RoseOptions} [options] */
export function evaluateRoseFixedBasalRims(options = {}) {
  return evaluate(options, headWithFixedBasalRims);
}
