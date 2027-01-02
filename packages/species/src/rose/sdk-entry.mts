import { evaluateRose as evaluateOriginalRose } from "./index.mjs";

export { middleCompoundLeafRachisId } from "./vegetation.mjs";

export type RoseBloom = 0 | 0.5 | 1;
export type RoseOptions = { seed?: 1234; bloom?: RoseBloom };
export type RoseRole =
  "petal" | "sepal" | "collar" | "stem" | "rachis" | "leaflet";

type XYZ = [number, number, number];
type RoseOrgan = { id: string; parent: string | null; role: RoseRole };

export type RoseMaterial = {
  base: XYZ;
  tip: XYZ;
  roughness: number;
  translucency: number;
};

export type RoseMesh = RoseOrgan & {
  material: RoseRole;
  anchor: XYZ;
  parentTranslation: XYZ;
  positions: Float32Array;
  normals: Float32Array;
  uv: Float32Array;
  indices: Uint32Array;
  colors?: Float32Array;
  whorl?: number;
  slot?: number;
  bounds: { min: XYZ; max: XYZ };
};

export type RoseGraphNode = RoseOrgan & {
  frame: { translation: XYZ; rotationXYZW: [0, 0, 0, 1] };
  attachment: {
    kind: "inserts-on";
    carrier: string;
    axialFraction: number;
    azimuthRad: number;
  } | null;
  lineage: string;
  symmetry?: { group: string; member: number };
};

export type RoseGraph = {
  schemaVersion: "core-preview-1";
  coordinateFrame: "RH_Y_UP_Z_FRONT";
  origin: "rooted";
  units: { length: "m"; angle: "rad"; time: "s" };
  calibration: { status: "synthetic"; reference: string };
  nodes: RoseGraphNode[];
};

export type RoseSample = {
  format: "lc-rose-study/1";
  seed: 1234;
  bloom: RoseBloom;
  subject: string;
  frame: RoseGraph["coordinateFrame"];
  units: "m";
  vegetation: true;
  crownBase: XYZ;
  axis: XYZ;
  materials: Record<RoseRole, RoseMaterial>;
  meshes: RoseMesh[];
  graph: RoseGraph;
};

/** Evaluate one authored static pose with independently owned mesh buffers. */
export const evaluateRose = evaluateOriginalRose as (
  options?: RoseOptions,
) => RoseSample;

type Bounds = RoseSample["meshes"][number]["bounds"];
type OriginView = {
  readonly anchorId: RoseGraphNode["id"];
  readonly worldTranslation: Readonly<XYZ>;
  readonly bounds: { readonly [K in keyof Bounds]: Readonly<Bounds[K]> };
};

const components = [0, 1, 2] as const;

function rootedBounds(meshes: readonly RoseMesh[]): Bounds {
  const min: XYZ = [Infinity, Infinity, Infinity];
  const max: XYZ = [-Infinity, -Infinity, -Infinity];
  for (const { bounds } of meshes) {
    for (const i of components) {
      min[i] = Math.min(min[i], bounds.min[i]);
      max[i] = Math.max(max[i], bounds.max[i]);
    }
  }
  return { min, max };
}

function translate(point: Readonly<XYZ>, translation: Readonly<XYZ>): XYZ {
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
 */
export function evaluateRosePlantOrigins(options?: RoseOptions): {
  readonly sample: RoseSample;
  readonly rooted: OriginView;
  readonly headOrigin: OriginView;
} {
  const sample = evaluateRose(options);
  const stem = sample.graph.nodes.find((node) => node.role === "stem");
  const collar = sample.graph.nodes.find((node) => node.role === "collar");
  if (!stem || !collar) throw new Error("Authored Rose lacks an origin anchor");

  const bounds = rootedBounds(sample.meshes);
  const [x, y, z] = sample.crownBase;
  const worldTranslation: XYZ = [0 - x, 0 - y, 0 - z];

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
