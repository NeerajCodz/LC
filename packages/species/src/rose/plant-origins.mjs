import { evaluateRose } from "./index.mjs";

/** @typedef {import("./sdk-entry.mjs").RoseOptions} RoseOptions */
/** @typedef {import("./sdk-entry.mjs").RoseSample} RoseSample */
/** @typedef {RoseSample["meshes"][number]["bounds"]} Bounds */
/** @typedef {Bounds["min"]} XYZ */
/** @typedef {{ anchorId: string, worldTranslation: XYZ, bounds: Bounds }} OriginView */

const components = /** @type {const} */ ([0, 1, 2]);

/** @param {RoseSample["meshes"]} meshes @returns {Bounds} */
function rootedBounds(meshes) {
  /** @type {XYZ} */
  const min = [Infinity, Infinity, Infinity];
  /** @type {XYZ} */
  const max = [-Infinity, -Infinity, -Infinity];
  for (const { bounds } of meshes) {
    for (const i of components) {
      min[i] = Math.min(min[i], bounds.min[i]);
      max[i] = Math.max(max[i], bounds.max[i]);
    }
  }
  return { min, max };
}

/** @param {XYZ} point @param {XYZ} translation @returns {XYZ} */
function translate(point, translation) {
  return [
    point[0] + translation[0],
    point[1] + translation[1],
    point[2] + translation[2],
  ];
}

/**
 * Two views of one independently authored static Rose, in synthetic design
 * metres, not botanical calibration or legacy frozen geometry. The source
 * positions and mesh bounds are already rooted: add the chosen view's world
 * translation directly. To place positions through the unchanged graph instead,
 * subtract each mesh's anchor before applying its graph frame chain, then add
 * the view translation. The authored crown tilt is baked into the source;
 * neither view rotates the coordinates or copies the organ buffers.
 * @param {RoseOptions} [options]
 * @returns {{ sample: RoseSample, rooted: OriginView, headOrigin: OriginView }}
 */
export function evaluateRosePlantOrigins(options) {
  const sample = /** @type {RoseSample} */ (evaluateRose(options));
  const stem = sample.graph.nodes.find((node) => node.role === "stem");
  const collar = sample.graph.nodes.find((node) => node.role === "collar");
  if (!stem || !collar) throw new Error("Authored Rose lacks an origin anchor");

  const bounds = rootedBounds(sample.meshes);
  const [x, y, z] = sample.crownBase;
  /** @type {XYZ} */
  const worldTranslation = [0 - x, 0 - y, 0 - z];

  return {
    sample,
    rooted: { anchorId: stem.id, worldTranslation: [0, 0, 0], bounds },
    headOrigin: {
      anchorId: collar.id,
      worldTranslation,
      bounds: {
        min: translate(bounds.min, worldTranslation),
        max: translate(bounds.max, worldTranslation),
      },
    },
  };
}
