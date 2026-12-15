import { borageFrames, placeSurface } from "./cyme.mjs";
import { lobe, tube } from "./samples.mjs";
import { shell } from "./shell.mjs";

export type BoragePreviewQuality =
  "overview" | "low" | "medium" | "high" | "ultra";
const grids = {
  overview: [6, 6],
  low: [12, 16],
  medium: [20, 24],
  high: [32, 32],
  ultra: [48, 44],
} as const;

/** Isolated preview only. Authored local units are unresolved; no assembly/ID contract. */
export function evaluateBorageCorollaPreview(
  quality: BoragePreviewQuality,
  bloom: number,
) {
  if (typeof quality !== "string" || !Object.hasOwn(grids, quality)) {
    throw new RangeError("Unsupported Borage preview quality");
  }
  if (
    typeof bloom !== "number" ||
    !Number.isFinite(bloom) ||
    bloom < 0 ||
    bloom > 1
  ) {
    throw new RangeError(
      "Borage preview bloom must be a finite number in [0, 1]",
    );
  }
  const resolution = grids[quality];
  return {
    coordinateSpace: "first-mature-flower-local" as const,
    units: "legacy-authored-units-unresolved" as const,
    quality,
    bloom,
    surfaces: [0, 1, 4, 7, 10, 13].map((sourceSurfaceOrdinal, part) => {
      const periodic = part === 0;
      const columns =
        quality === "overview" ? (periodic ? 5 : 2) : resolution[0];
      const rows = quality === "overview" ? (periodic ? 1 : 2) : resolution[1];
      const geometry = shell(
        columns,
        rows,
        periodic,
        periodic ? tube : lobe(part - 1),
      );
      // The ambient renderer stores this threshold in a Float32 attribute.
      // Keep the global frozen surface ordinal; do not renumber the six-part subset.
      const bloomStart = Math.fround(sourceSurfaceOrdinal * 0.31 * 0.004);
      const t = Math.max(
        0,
        Math.min(1, (bloom - bloomStart) / (1 - bloomStart)),
      );
      const open = t * t * (3 - 2 * t);
      const evaluatedPosition = new Float32Array(geometry.position.length);
      const evaluatedNormal = new Float32Array(geometry.normal.length);
      for (let i = 0; i < evaluatedPosition.length; i++) {
        const p = geometry.position[i];
        evaluatedPosition[i] =
          p + (geometry.closedPosition[i] - p) * (1 - open);
      }
      for (let i = 0; i < evaluatedNormal.length; i += 3) {
        const x =
          geometry.normal[i] +
          (geometry.closedNormal[i] - geometry.normal[i]) * (1 - open);
        const y =
          geometry.normal[i + 1] +
          (geometry.closedNormal[i + 1] - geometry.normal[i + 1]) * (1 - open);
        const z =
          geometry.normal[i + 2] +
          (geometry.closedNormal[i + 2] - geometry.normal[i + 2]) * (1 - open);
        const inverseLength = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
        evaluatedNormal[i] = x * inverseLength;
        evaluatedNormal[i + 1] = y * inverseLength;
        evaluatedNormal[i + 2] = z * inverseLength;
      }
      return {
        sourceSurfaceOrdinal,
        name: periodic
          ? "short fused borage corolla tube"
          : "pointed borage star corolla lobe",
        role: periodic ? ("tube" as const) : ("petal" as const),
        periodic,
        columns,
        rows,
        thickness: 0.0085,
        bloomStart,
        ...geometry,
        evaluatedPosition,
        evaluatedNormal,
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
