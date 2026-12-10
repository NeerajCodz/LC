/** Private mature Rose support-body assembly; explicitly revisioned, data-only. */
import {
  createLegacyRoseHeadLayoutPreview,
  type LegacyRoseHeadQuality,
  type Triple,
} from "../rose-head-layout-preview/index";
import { createLegacyRoseStemPreview } from "../rose-stem-preview/index";
import { createLegacyRoseCalyxPreview } from "../rose-calyx-preview/index";
import {
  createLegacyRoseSupportShellPreview,
  type LegacyRoseSupportShellKind,
} from "../../geometry/src/rose/legacy-shell-preview/index";

export interface LegacyRoseOriginOptions {
  readonly rooted?: boolean;
  readonly stem?: boolean;
  readonly leaves?: boolean;
  readonly coordinateSpace?: "world" | "head-local";
  readonly position?: Triple;
  /** Frozen FlowerPlant's outer XYZ Euler rotation, radians. */
  readonly rotation?: Triple;
  /** Positive uniform authored scale, not a unit conversion. */
  readonly scale?: number;
  readonly quality?: LegacyRoseHeadQuality;
}
export interface AvailableGeometry {
  readonly supportKind?: LegacyRoseSupportShellKind;
  readonly sourceSeed?: 32 | 73;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint16Array;
  readonly uvs?: Float32Array;
  readonly colors?: Float32Array;
  /** Absolute folded target, not a delta. Present on petal and support shells. */
  readonly closedPositions?: Float32Array;
  readonly closedNormals?: Float32Array;
}
export type MeshSource =
  | {
      readonly kind: "petal";
      readonly sourceLayerIndex: number;
      readonly sourcePetalIndex: number;
    }
  | { readonly kind: "stem" }
  | { readonly kind: "collar" }
  | { readonly kind: "rachis"; readonly sourceSprigIndex: number }
  | { readonly kind: "sepal"; readonly sourceSepalIndex: number }
  | {
      readonly kind: "leaflet";
      readonly sourceSprigIndex: number;
      readonly sourceLeafletIndex: number;
    };
export interface AvailableInstance {
  /** Authored source array locators only. NOT stable/approved organ IDs. */
  readonly source: MeshSource;
  readonly geometryIndex: number;
  /** Binary64, column-major local-to-selected-space. */
  readonly matrix: Float64Array;
  /** Signed mature absolute-target weight; never clamp petals. Support bodies use zero. */
  readonly foldedWeight?: number;
  readonly linearRgbMultiplier?: Triple;
}
export interface LegacyRoseOriginPreview {
  readonly assemblyRevision: "mature-support-bodies-v1";
  readonly supersedesAssemblyRevision: "mature-transform-only-preview";
  readonly sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
  readonly state: "mature-quiescent";
  readonly units: "legacy-unmeasured";
  readonly coordinateSpace: "world" | "head-local";
  readonly quality: LegacyRoseHeadQuality;
  readonly rooted: boolean;
  readonly frames: {
    readonly worldFromStem: Float64Array;
    readonly worldFromHead: Float64Array;
    readonly spaceFromWorld: Float64Array;
    readonly stem: Float64Array;
    readonly head: Float64Array;
    /** Physical stem-axis base even when stem hidden; not root geometry. */
    readonly axisBase: Triple;
  };
  readonly geometries: readonly AvailableGeometry[];
  readonly instances: readonly AvailableInstance[];
  readonly bounds: {
    readonly scope: "available-mesh-only";
    readonly min: Triple;
    readonly max: Triple;
    readonly vertexCount: number;
  };
}
function identity() {
  return new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
function multiply(a: Float64Array, b: Float64Array) {
  const out = new Float64Array(16);
  for (let c = 0; c < 16; c += 4)
    for (let r = 0; r < 4; r++)
      out[c + r] =
        a[r] * b[c] +
        a[4 + r] * b[c + 1] +
        a[8 + r] * b[c + 2] +
        a[12 + r] * b[c + 3];
  return out;
}
function translation(p: Triple) {
  const m = identity();
  m.set(p, 12);
  return m;
}
function rotation(axis: number, angle: number) {
  const m = identity(),
    c = Math.cos(angle),
    s = Math.sin(angle),
    i = (axis + 1) % 3,
    j = (axis + 2) % 3;
  m[i * 4 + i] = c;
  m[j * 4 + j] = c;
  m[i * 4 + j] = s;
  m[j * 4 + i] = -s;
  return m;
}
function scale(value: number) {
  const m = identity();
  m[0] = m[5] = m[10] = value;
  return m;
}
function point(m: Float64Array, p: Triple): Triple {
  const [x, y, z] = p;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}
function validate(options: LegacyRoseOriginOptions) {
  if (!options || typeof options !== "object" || Array.isArray(options))
    throw new RangeError("options must be an object");
  const keys = [
    "rooted",
    "stem",
    "leaves",
    "coordinateSpace",
    "position",
    "rotation",
    "scale",
    "quality",
  ];
  for (const key of Object.keys(options))
    if (!keys.includes(key))
      throw new RangeError(
        `unsupported option ${key}: only mature quiescence is available`,
      );
  for (const key of ["rooted", "stem", "leaves"] as const)
    if (options[key] !== undefined && typeof options[key] !== "boolean")
      throw new RangeError(`${key} must be boolean`);
  for (const key of ["position", "rotation"] as const) {
    const v = options[key];
    if (
      v !== undefined &&
      (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite))
    )
      throw new RangeError(`${key} must be three finite numbers`);
  }
  if (
    options.scale !== undefined &&
    (!Number.isFinite(options.scale) ||
      !Number.isFinite(1 / options.scale) ||
      options.scale <= 0)
  )
    throw new RangeError("scale must be finite and positive");
  if (
    options.coordinateSpace !== undefined &&
    !["world", "head-local"].includes(options.coordinateSpace)
  )
    throw new RangeError("coordinateSpace must be world or head-local");
}
/** Existing neutral bodies only: no new kernel, roots, motion, renderer or material. */
export function createLegacyRoseOriginPreview(
  options: LegacyRoseOriginOptions = {},
): LegacyRoseOriginPreview {
  validate(options);
  const {
    rooted = false,
    stem = true,
    leaves = true,
    coordinateSpace = "world",
    position = [0, 0, 0],
    rotation: angles = [0, 0, 0],
    scale: size = 1,
    quality = "high",
  } = options;
  const [x, y, z] = angles;
  const p = multiply(
    multiply(
      multiply(multiply(translation(position), rotation(0, x)), rotation(1, y)),
      rotation(2, z),
    ),
    scale(size),
  );
  const a = translation([0, rooted ? 2.15 : 0, 0]);
  const worldFromStem = multiply(p, a),
    worldFromHead = multiply(worldFromStem, rotation(0, 0.65));
  // Invert the evaluated hierarchy H^-1 A^-1 S^-1 Rz^-1 Ry^-1 Rx^-1 T^-1.
  let inverse = multiply(
    rotation(0, -0.65),
    translation([0, rooted ? -2.15 : 0, 0]),
  );
  inverse = multiply(inverse, scale(1 / size));
  inverse = multiply(
    multiply(multiply(inverse, rotation(2, -z)), rotation(1, -y)),
    rotation(0, -x),
  );
  inverse = multiply(
    inverse,
    translation([-position[0], -position[1], -position[2]]),
  );
  const spaceFromWorld =
    coordinateSpace === "head-local" ? inverse : identity();
  const stemFrame = multiply(spaceFromWorld, worldFromStem),
    headFrame = multiply(spaceFromWorld, worldFromHead);
  const axisBase = point(stemFrame, [0, -2.15, 0]);
  if (
    ![
      worldFromStem,
      worldFromHead,
      spaceFromWorld,
      stemFrame,
      headFrame,
      axisBase,
    ].every((m) => m.every(Number.isFinite))
  ) {
    throw new RangeError("pose overflows binary64 frame arithmetic");
  }
  const head = createLegacyRoseHeadLayoutPreview(undefined, quality),
    calyx = createLegacyRoseCalyxPreview(quality);
  const geometries: AvailableGeometry[] = head.shells.map((s) => s.buffers);
  const instances: AvailableInstance[] = head.placements.map((p) => ({
    source: {
      kind: "petal",
      sourceLayerIndex: p.sourceLayerIndex,
      sourcePetalIndex: p.sourcePetalIndex,
    },
    geometryIndex: p.shellIndex,
    matrix: multiply(headFrame, p.rest.matrix),
    foldedWeight: p.rest.foldedWeight,
    linearRgbMultiplier: p.color,
  }));
  const collarIndex =
    geometries.push({
      positions: calyx.collar.position,
      normals: calyx.collar.normal,
      colors: calyx.collar.linearRgb,
      indices: calyx.collar.indices,
    }) - 1;
  instances.push({
    source: { kind: "collar" },
    geometryIndex: collarIndex,
    matrix: multiply(headFrame, calyx.collar.headFromLocal),
  });
  const support = stem ? createLegacyRoseStemPreview() : undefined;
  if (support) {
    instances.push({
      source: { kind: "stem" },
      geometryIndex: geometries.push(support.stem) - 1,
      matrix: stemFrame.slice(),
    });
    if (leaves) {
      const rachisIndex = geometries.push(support.rachis) - 1;
      support.sprigs.forEach((sprig, sourceSprigIndex) => {
        instances.push({
          source: { kind: "rachis", sourceSprigIndex },
          geometryIndex: rachisIndex,
          matrix: multiply(stemFrame, sprig.toStem),
        });
      });
    }
  }
  // Append bodies after the exact previous instance/geometry prefixes.
  const sepalIndex =
    geometries.push(createLegacyRoseSupportShellPreview("sepal", quality)) - 1;
  for (const sepal of calyx.sepals)
    instances.push({
      source: { kind: "sepal", sourceSepalIndex: sepal.sourceSepalIndex },
      geometryIndex: sepalIndex,
      matrix: multiply(headFrame, sepal.headFromLocal),
      foldedWeight: 0,
    });
  if (support && leaves) {
    const leafIndex =
      geometries.push(
        createLegacyRoseSupportShellPreview("leaf-blade", quality),
      ) - 1;
    support.sprigs.forEach((sprig, sourceSprigIndex) =>
      sprig.leaflets.forEach((leaf, sourceLeafletIndex) =>
        instances.push({
          source: { kind: "leaflet", sourceSprigIndex, sourceLeafletIndex },
          geometryIndex: leafIndex,
          matrix: multiply(stemFrame, leaf.toStem),
          foldedWeight: 0,
        }),
      ),
    );
  }
  if (!instances.every((instance) => instance.matrix.every(Number.isFinite))) {
    throw new RangeError("pose overflows binary64 placement arithmetic");
  }
  const min: [number, number, number] = [Infinity, Infinity, Infinity],
    max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let vertexCount = 0;
  for (const instance of instances) {
    const g = geometries[instance.geometryIndex];
    for (let i = 0; i < g.positions.length; i += 3) {
      const local: [number, number, number] = [
        g.positions[i],
        g.positions[i + 1],
        g.positions[i + 2],
      ];
      if (g.closedPositions)
        for (let c = 0; c < 3; c++)
          local[c] +=
            (g.closedPositions[i + c] - local[c]) * instance.foldedWeight!;
      const v = point(instance.matrix, local);
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], v[c]);
        max[c] = Math.max(max[c], v[c]);
      }
      vertexCount++;
    }
  }
  if (![...min, ...max].every(Number.isFinite))
    throw new RangeError("pose overflows binary64 evaluated bounds");
  return {
    assemblyRevision: "mature-support-bodies-v1",
    supersedesAssemblyRevision: "mature-transform-only-preview",
    sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
    state: "mature-quiescent",
    units: "legacy-unmeasured",
    coordinateSpace,
    quality,
    rooted,
    frames: {
      worldFromStem,
      worldFromHead,
      spaceFromWorld,
      stem: stemFrame,
      head: headFrame,
      axisBase,
    },
    geometries,
    instances,
    bounds: { scope: "available-mesh-only", min, max, vertexCount },
  };
}
