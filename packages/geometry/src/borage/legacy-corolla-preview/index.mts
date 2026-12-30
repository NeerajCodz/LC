import { borageFrames, placeSurface } from "./cyme.mjs";
import { lobe, tube } from "./samples.mjs";
import {
  ambientWeights,
  morphShell,
  previewResolution,
  shell,
  type BoragePreviewQuality,
} from "./shell.mjs";

export type { BoragePreviewQuality } from "./shell.mjs";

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
    surfaces: [0, 1, 4, 7, 10, 13].map((sourceSurfaceOrdinal, part) => {
      const periodic = part === 0;
      const columns =
        quality === "overview" ? (periodic ? 5 : 2) : resolution[0];
      const rows = quality === "overview" ? (periodic ? 1 : 2) : resolution[1];
      const thickness = 0.0085;
      const geometry = shell(
        columns,
        rows,
        periodic,
        periodic ? tube : lobe(part - 1),
        thickness,
      );
      const { bloomStart, openWeight } = ambientWeights(
        sourceSurfaceOrdinal,
        bloom,
      );
      return {
        sourceSurfaceOrdinal,
        name: periodic
          ? "short fused borage corolla tube"
          : "pointed borage star corolla lobe",
        role: periodic ? ("tube" as const) : ("petal" as const),
        periodic,
        columns,
        rows,
        thickness,
        bloomStart,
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
