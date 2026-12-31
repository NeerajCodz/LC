/**
 * Branch-local partial GEO-001 (#75), derived from LC 6c3604f.
 * Authored Rose head-local topology and placements, not a V2 plant evaluator or schema.
 */
import {
  createLegacyRoseShellPreview,
  type LegacyRoseShellBuffers,
  type LegacyRoseShellQuality,
} from "../../geometry/src/rose/legacy-shell-preview/index";

export type LegacyRoseHeadQuality = LegacyRoseShellQuality;
export type Triple = readonly [number, number, number];
/** Quaternion in x,y,z,w order. */
export type Rotation = readonly [number, number, number, number];
export interface LegacyRoseHeadPose {
  readonly translation: Triple;
  /** Ordered local-axis rotations Ry(theta) * Rx(tilt) * Rz(twist). */
  readonly rotation: Rotation;
  readonly scale: Triple;
  /** Column-major T*R*S, binary64; caller-owned. Not a world/plant matrix. */
  readonly matrix: Float64Array;
  readonly openness: number;
  /** Signed ABSOLUTE folded-target weight. May be negative at full bloom. */
  readonly foldedWeight: number;
}
export interface LegacyRoseHeadPlacement {
  readonly organId: PetalId;
  readonly parentOrganId: WhorlId;
  readonly role: "petal";
  /** Local role of the source whorl's petal material, not a canonical material ID. */
  readonly materialRole: "petal-surface";
  /** Ordered frozen source-array locators, separate from organ identity. */
  readonly sourceLayerIndex: number;
  readonly sourcePetalIndex: number;
  readonly shellIndex: number;
  /** Linear RGB instance multiplier, not a pigment or material. */
  readonly color: Triple;
  /** Authored no-motion full-bloom TRS/weight, not a zero-morph bind pose. */
  readonly rest: LegacyRoseHeadPose;
}
export interface LegacyRoseHeadShell {
  readonly sourceLayerIndex: number;
  readonly seed: number;
  readonly quality: LegacyRoseHeadQuality;
  readonly buffers: LegacyRoseShellBuffers;
}
interface LayerParameters {
  readonly radius: number;
  readonly height: number;
  readonly angle: number;
  readonly delay: number;
  readonly offset: number;
  /** Effective legacy variation, including the whorl default where omitted. */
  readonly variation: number;
}
export interface LegacyRoseHeadGraphLayer extends LayerParameters {
  readonly organId: WhorlId;
  readonly parentOrganId: typeof HEAD_ID;
  readonly role: "whorl";
  /** Locates the frozen source layer and its profile in organGraph.sourcePath. */
  readonly sourceLayerIndex: number;
  readonly count: number;
  readonly petalIds: readonly PetalId[];
}
export interface LegacyRoseHeadOrganGraph {
  /** Schema version of this private preview subset only. */
  readonly version: 1;
  readonly sourceRevision: typeof SOURCE_REVISION;
  readonly sourcePath: "components/flowers/rose/roseStructure.ts";
  readonly root: {
    readonly organId: typeof HEAD_ID;
    readonly role: "head";
  };
  readonly layers: readonly LegacyRoseHeadGraphLayer[];
}
export interface LegacyRoseHeadLayoutPreview {
  readonly sourceRevision: typeof SOURCE_REVISION;
  readonly coordinateSpace: "head-local";
  readonly units: "legacy-unmeasured";
  readonly baseSeed: number;
  readonly quality: LegacyRoseHeadQuality;
  /** Shared immutable topology; petalIds resolve to placements[].organId. */
  readonly organGraph: LegacyRoseHeadOrganGraph;
  /** Six reusable buffers, indexed by placement.shellIndex; never 42 meshes. */
  readonly shells: readonly LegacyRoseHeadShell[];
  /** Source-layer major, then source-petal major order: 7,8,7,8,7,5. */
  readonly placements: readonly LegacyRoseHeadPlacement[];
  /** Stateless no-motion sample in the same order; finite bloom in [0,1]. */
  sample(bloom: number): readonly LegacyRoseHeadPose[];
}
const SOURCE_REVISION = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const HEAD_ID = "head";
interface AuthoredLayer extends LayerParameters {
  readonly organId: `${typeof HEAD_ID}/${string}`;
  readonly petalSlots: readonly `h${number}`[];
}
// Frozen source order; hNN is the original unjittered azimuth's nearest
// clock hour (+Z = twelve, toward +X = three). These labels are authored
// correspondences, never rounded or reassigned during evaluation.
const LAYERS = [
  {
    organId: "head/outer-low",
    petalSlots: ["h12", "h02", "h04", "h06", "h07", "h09", "h11"],
    radius: 0.16,
    height: -0.11,
    angle: 1.29,
    delay: -0.05,
    offset: 0.2,
    variation: 0.14,
  },
  {
    organId: "head/outer-high",
    petalSlots: ["h01", "h03", "h04", "h06", "h07", "h09", "h10", "h12"],
    radius: 0.135,
    height: -0.025,
    angle: 1.05,
    delay: 0.02,
    offset: 0.53,
    variation: 0.1,
  },
  {
    organId: "head/middle-low",
    petalSlots: ["h12", "h02", "h04", "h05", "h07", "h09", "h10"],
    radius: 0.11,
    height: 0.065,
    angle: 0.8,
    delay: 0.08,
    offset: 0.1,
    variation: 0.15,
  },
  {
    organId: "head/middle-high",
    petalSlots: ["h01", "h02", "h04", "h05", "h07", "h08", "h10", "h11"],
    radius: 0.09,
    height: 0.1,
    angle: 0.58,
    delay: 0.13,
    offset: 0.42,
    variation: 0.15,
  },
  {
    organId: "head/inner-low",
    petalSlots: ["h12", "h02", "h04", "h05", "h07", "h09", "h10"],
    radius: 0.065,
    height: 0.16,
    angle: 0.34,
    delay: 0.18,
    offset: 0.04,
    variation: 0.15,
  },
  {
    organId: "head/inner-high",
    petalSlots: ["h01", "h03", "h05", "h08", "h10"],
    radius: 0.035,
    height: 0.2,
    angle: 0.1,
    delay: 0.21,
    offset: 0.3,
    variation: 0.15,
  },
] as const satisfies readonly AuthoredLayer[];

type WhorlId = (typeof LAYERS)[number]["organId"];
type PetalId = `${WhorlId}/${(typeof LAYERS)[number]["petalSlots"][number]}`;

const ORGAN_GRAPH = Object.freeze<LegacyRoseHeadOrganGraph>({
  version: 1,
  sourceRevision: SOURCE_REVISION,
  sourcePath: "components/flowers/rose/roseStructure.ts",
  root: Object.freeze({ organId: HEAD_ID, role: "head" }),
  layers: Object.freeze(
    LAYERS.map(
      (
        { organId, petalSlots, ...parameters },
        sourceLayerIndex,
      ): LegacyRoseHeadGraphLayer =>
        Object.freeze({
          ...parameters,
          organId,
          parentOrganId: HEAD_ID,
          role: "whorl",
          sourceLayerIndex,
          count: petalSlots.length,
          petalIds: Object.freeze(
            petalSlots.map((slot): PetalId => `${organId}/${slot}`),
          ),
        }),
    ),
  ),
});

interface Petal {
  layer: LegacyRoseHeadGraphLayer;
  theta: number;
  length: number;
  width: number;
  tilt: number;
  twist: number;
  shade: number;
  phase: number;
}
/**
 * Default seed is frozen FNV-1a("rose") = 272766982. Each source layer adds
 * 127*i modulo 2^32. Shell generation and placement restart independent Mulberry
 * streams from that seed: shell phase/asymmetry consume 2 draws; placement consumes
 * theta,length,width,tilt,twist,shade,phase (7 draws per petal).
 * No time, wind, contact, pointer, pulse, head tilt, rooted offset or growth input.
 */
export function createLegacyRoseHeadLayoutPreview(
  baseSeed: number = 272766982,
  quality: LegacyRoseHeadQuality = "high",
): LegacyRoseHeadLayoutPreview {
  if (!Number.isInteger(baseSeed) || baseSeed < 0 || baseSeed > 0xffffffff) {
    throw new RangeError("baseSeed must be a uint32 integer");
  }
  if (!["overview", "low", "medium", "high", "ultra"].includes(quality)) {
    throw new RangeError(
      "quality must be overview, low, medium, high or ultra",
    );
  }
  const petals: Petal[] = [];
  const shells: LegacyRoseHeadShell[] = [];
  const placements: LegacyRoseHeadPlacement[] = [];
  for (const layer of ORGAN_GRAPH.layers) {
    const { sourceLayerIndex } = layer;
    const seed = (baseSeed + sourceLayerIndex * 127) >>> 0;
    shells.push({
      sourceLayerIndex,
      seed,
      quality,
      buffers: createLegacyRoseShellPreview(sourceLayerIndex, seed, quality),
    });
    // Intentionally independent of the two draws inside shell generation.
    const random = seededRandom(seed);
    for (
      let sourcePetalIndex = 0;
      sourcePetalIndex < layer.count;
      sourcePetalIndex++
    ) {
      const petal: Petal = {
        layer,
        theta:
          (sourcePetalIndex / layer.count) * Math.PI * 2 +
          layer.offset +
          (random() - 0.5) * 0.12,
        length: 1 + (random() - 0.5) * layer.variation,
        width: 0.94 + random() * 0.12,
        tilt: (random() - 0.5) * 0.12,
        twist: (random() - 0.5) * 0.17,
        shade: 0.88 + random() * 0.19,
        phase: random() * 6.28,
      };
      petals.push(petal);
      placements.push({
        organId: layer.petalIds[sourcePetalIndex],
        parentOrganId: layer.organId,
        role: "petal",
        materialRole: "petal-surface",
        sourceLayerIndex,
        sourcePetalIndex,
        shellIndex: sourceLayerIndex,
        color: [petal.shade, petal.shade, petal.shade],
        rest: samplePetal(petal, 1),
      });
    }
  }
  return {
    sourceRevision: SOURCE_REVISION,
    coordinateSpace: "head-local",
    units: "legacy-unmeasured",
    baseSeed,
    quality,
    organGraph: ORGAN_GRAPH,
    shells,
    placements,
    sample(bloom) {
      if (!Number.isFinite(bloom) || bloom < 0 || bloom > 1)
        throw new RangeError("bloom must be finite and in [0,1]");
      return petals.map((petal) => samplePetal(petal, bloom));
    },
  };
}
function seededRandom(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
function multiply(a: Rotation, b: Rotation): Rotation {
  const [ax, ay, az, aw] = a,
    [bx, by, bz, bw] = b;
  return [
    ax * bw + aw * bx + ay * bz - az * by,
    ay * bw + aw * by + az * bx - ax * bz,
    az * bw + aw * bz + ax * by - ay * bx,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
function samplePetal(p: Petal, bloom: number): LegacyRoseHeadPose {
  const start = Math.min(0.8, Math.max(0, p.layer.delay + p.phase * 0.004));
  const t = Math.min(1, Math.max(0, (bloom - start) / (1 - start)));
  const open = t * t * (3 - 2 * t);
  const translation: Triple = [
    Math.sin(p.theta) * p.layer.radius * (0.3 + 0.7 * open),
    p.layer.height * (0.55 + 0.45 * open),
    Math.cos(p.theta) * p.layer.radius * (0.3 + 0.7 * open),
  ];
  const x = -0.12 + (p.layer.angle + 0.12 + p.tilt) * open;
  const z = p.twist * (0.2 + 0.8 * open);
  const rotation = multiply(
    multiply(
      [0, Math.sin(p.theta / 2), 0, Math.cos(p.theta / 2)],
      [Math.sin(x / 2), 0, 0, Math.cos(x / 2)],
    ),
    [0, 0, Math.sin(z / 2), Math.cos(z / 2)],
  );
  const scale: Triple = [
    p.width * (0.6 + 0.4 * open),
    p.length * (0.9 + 0.1 * open),
    0.65 + 0.35 * open,
  ];
  return {
    translation,
    rotation,
    scale,
    matrix: compose(translation, rotation, scale),
    openness: open,
    foldedWeight: 1 - open + open * p.tilt * 0.12,
  };
}
function compose(
  position: Triple,
  rotation: Rotation,
  scale: Triple,
): Float64Array {
  const [x, y, z, w] = rotation,
    [sx, sy, sz] = scale;
  const x2 = x + x,
    y2 = y + y,
    z2 = z + z;
  const xx = x * x2,
    xy = x * y2,
    xz = x * z2;
  const yy = y * y2,
    yz = y * z2,
    zz = z * z2;
  const wx = w * x2,
    wy = w * y2,
    wz = w * z2;
  return new Float64Array([
    (1 - (yy + zz)) * sx,
    (xy + wz) * sx,
    (xz - wy) * sx,
    0,
    (xy - wz) * sy,
    (1 - (xx + zz)) * sy,
    (yz + wx) * sy,
    0,
    (xz + wy) * sz,
    (yz - wx) * sz,
    (1 - (xx + yy)) * sz,
    0,
    position[0],
    position[1],
    position[2],
    1,
  ]);
}
