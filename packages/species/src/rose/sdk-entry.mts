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
