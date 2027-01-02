import { borageFrames, placeSurface } from "./cyme.mjs";
import { corollaSample, lobe, tube } from "./samples.mjs";
import {
  ambientWeights,
  morphShell,
  previewResolution,
  shell,
  type BoragePreviewQuality,
} from "./shell.mjs";

export type { BoragePreviewQuality } from "./shell.mjs";

// Frozen V1 cyme order (6c3604f3b660f96d1cb708fa9261b44c0e8a78d5),
// without constructing placement frames for local shells.
const floralSlots = [
  { delay: 0, young: false },
  { delay: 0.03, young: false },
  { delay: 0.06, young: false },
  { delay: 0.09, young: false },
  { delay: 0.12, young: true },
  { delay: 0.14, young: true },
] as const;

function corollaDescriptor(
  part: number,
  cluster: number,
  { delay, young }: (typeof floralSlots)[number],
  includeDynamics = false,
) {
  // One tube followed by five corolla lobe / faucal scale / calyx lobe triples.
  const firstSurfaceOrdinal = (cluster - 1) * 16;
  const common = { cluster, delay, thickness: 0.0085 };
  if (part === 0) {
    return {
      ...common,
      sourceSurfaceOrdinal: firstSurfaceOrdinal,
      name: "short fused borage corolla tube",
      role: "tube" as const,
      periodic: true as const,
      overviewColumns: 5,
      overviewRows: 1,
      sample: corollaSample(tube, young),
    };
  }
  const lobeIndex = part - 1;
  return {
    ...common,
    sourceSurfaceOrdinal: firstSurfaceOrdinal + 1 + lobeIndex * 3,
    name: "pointed borage star corolla lobe",
    role: "petal" as const,
    overviewColumns: young ? 1 : 2,
    overviewRows: young ? 1 : 2,
    sample: corollaSample(lobe(lobeIndex), young),
    ...(includeDynamics && {
      flexible: true as const,
      cage: young ? ([2, 3] as const) : ([3, 5] as const),
      mobileCage: [2, 3] as const,
      compliance: 0.000042,
      shapeCompliance: 0.00045,
    }),
  };
}

function evaluateCorollaShell(
  source: ReturnType<typeof corollaDescriptor>,
  quality: BoragePreviewQuality,
  resolution: readonly [number, number],
  bloom: number,
) {
  const overview = quality === "overview";
  const columns = overview ? source.overviewColumns : resolution[0];
  const rows = overview ? source.overviewRows : resolution[1];
  const geometry = shell(
    columns,
    rows,
    source.role === "tube",
    source.sample,
    source.thickness,
  );
  return {
    columns,
    rows,
    geometry,
    ...ambientWeights(source.sourceSurfaceOrdinal, bloom, source.delay),
  };
}

/** Isolated preview only. Authored local units are unresolved; no assembly/ID contract. */
export function evaluateBorageCorollaPreview(
  quality: BoragePreviewQuality,
  bloom: number,
) {
  const resolution = previewResolution(quality, bloom);
  return {
    coordinateSpace: "first-mature-flower-local" as const,
    units: "legacy-authored-units-unresolved" as const,
    quality,
    bloom,
    surfaces: Array.from({ length: 6 }, (_, part) => {
      const source = corollaDescriptor(part, 1, floralSlots[0]);
      const { columns, rows, geometry, bloomStart, openWeight } =
        evaluateCorollaShell(source, quality, resolution, bloom);
      return {
        sourceSurfaceOrdinal: source.sourceSurfaceOrdinal,
        name: source.name,
        role: source.role,
        periodic: source.role === "tube",
        columns,
        rows,
        thickness: source.thickness,
        bloomStart,
        ...geometry,
        ...morphShell(geometry, openWeight),
      };
    }),
  };
}

/** Opt-in local shells and authored cage metadata; only the ambient morph is evaluated. */
export function evaluateBorageClusterCorollaPreview(
  quality: BoragePreviewQuality,
  bloom: number,
  sourceClusterOrdinal: number,
) {
  const resolution = previewResolution(quality, bloom);
  if (
    !Number.isInteger(sourceClusterOrdinal) ||
    sourceClusterOrdinal < 1 ||
    sourceClusterOrdinal > floralSlots.length
  ) {
    throw new RangeError("Unsupported Borage preview cluster ordinal");
  }
  const slot = floralSlots[sourceClusterOrdinal - 1];
  return {
    coordinateSpace:
      sourceClusterOrdinal === 1
        ? ("first-mature-flower-local" as const)
        : ("borage-flower-local" as const),
    units: "legacy-authored-units-unresolved" as const,
    quality,
    bloom,
    sourceClusterOrdinal,
    ...slot,
    surfaces: Array.from({ length: 6 }, (_, part) => {
      const source = corollaDescriptor(part, sourceClusterOrdinal, slot, true);
      const { columns, rows, geometry, bloomStart, openWeight } =
        evaluateCorollaShell(source, quality, resolution, bloom);
      return {
        ...source,
        columns,
        rows,
        bloomStart,
        openWeight,
        ...geometry,
        ...morphShell(geometry, openWeight),
      };
    }),
  };
}

/** Static, head-local preview. Only cluster 1 owns evaluated corolla surfaces. */
export function evaluateBorageCymePreview(
  quality: BoragePreviewQuality,
  bloom: number,
) {
  const local = evaluateBorageCorollaPreview(quality, bloom);
  const frames = borageFrames();
  const owner = frames.clusters[1];
  const surfaces = local.surfaces.map(
    ({
      sourceSurfaceOrdinal,
      name,
      role,
      index,
      uv,
      color,
      tissueSide,
      evaluatedPosition: position,
      evaluatedNormal: normal,
    }) => {
      placeSurface(owner, position, normal);
      return {
        id: "borage-preview/surface/" + sourceSurfaceOrdinal,
        sourceSurfaceOrdinal,
        name,
        role,
        index,
        uv,
        color,
        tissueSide,
        position,
        normal,
      };
    },
  );
  return {
    coordinateSpace: "borage-head-local" as const,
    units: local.units,
    quality,
    bloom,
    ...frames,
    firstCorolla: { clusterId: owner.id, surfaces },
  };
}
