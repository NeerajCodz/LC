import { evaluateBorageCalyxPreview } from "./calyx.mjs";
import { borageFrames, placeSurface } from "./cyme.mjs";
import { evaluateBorageClusterCorollaPreview } from "./index.mjs";
import { evaluateBorageReproductivePreview } from "./reproductive.mjs";
import type { BoragePreviewQuality } from "./shell.mjs";

type Frames = ReturnType<typeof borageFrames>;
type Corolla = ReturnType<typeof evaluateBorageClusterCorollaPreview>;
type Calyx = ReturnType<typeof evaluateBorageCalyxPreview>;
type LocalSurface = (Corolla | Calyx)["surfaces"][number];
type PlacedSurface<S> = S extends LocalSurface
  ? Omit<S, "periodic"> & { id: string; ownerId: string; periodic: boolean }
  : never;

type StalkKind = "axis" | "pedicel" | "bract";
type Stalk<T, K extends StalkKind> = T & {
  kind: K;
  cluster: 0;
  sourceOrganOrdinal: number;
  color: string;
  tipColor: string;
};
type Axis = Stalk<Frames["axis"], "axis">;
type Pedicel = Stalk<Frames["pedicels"][number], "pedicel">;
type Bract = Stalk<Frames["bracts"][number], "bract">;
type Reproductive = ReturnType<
  typeof evaluateBorageReproductivePreview
>["organs"][number] & { kind: "reproductive" };
type Bristle = Calyx["bristles"][number] & { kind: "bristle"; ownerId: string };

type BorageDedicatedCymeSnapshot = {
  coordinateSpace: "borage-head-local";
  localCoordinateSpace: "owner-cluster-local";
  units: "legacy-authored-units-unresolved";
  quality: BoragePreviewQuality;
  bloom: number;
  clusters: Frames["clusters"];
  axis: Axis;
  pedicels: Pedicel[];
  bracts: Bract[];
  /** Indexed by original source surface ordinal; no merged or reindexed shells. */
  surfaces: PlacedSurface<LocalSurface>[];
  /** Indexed by original source organ ordinal; includes the stalks and bristles. */
  organs: (Axis | Pedicel | Bract | Reproductive | Bristle)[];
};

function stalkSource<T extends { sourceStalkOrdinal: number }, K extends StalkKind>(
  stalk: T,
  kind: K,
  color: string,
  tipColor: string,
): Stalk<T, K> {
  return Object.assign(stalk, {
    kind,
    cluster: 0 as const,
    sourceOrganOrdinal: stalk.sourceStalkOrdinal,
    color,
    tipColor,
  });
}

/**
 * Static, renderer-free snapshot of the frozen Borage cyme, not the whole plant.
 * `cluster` indexes `clusters`; `ownerId` names that same frame. The frame's
 * scaled XYZ basis columns and translation map owner-local points to head space.
 * Only shell `evaluatedPosition` and `evaluatedNormal` have already been placed.
 * Shell `position`/`normal`, `closedPosition`/`closedNormal`, analytic `sample`,
 * and thickness stay owner-local, as do organ control points and radii. Cluster
 * zero is the identity, so its stalk points are already head-local.
 *
 * Shell evaluation uses only the ambient endpoint blend at `bloom`. Nod and
 * cage settings are metadata; reproductive organs, bristles, and stalks are
 * authored descriptors, not evaluated morphs or tube meshes. Coordinates are
 * not world space or resolved physical units. Results are fresh per call; the
 * named stalk groups refer to the same descriptors as their `organs` entries.
 */
export function evaluateBorageDedicatedCymePreview(
  quality: BoragePreviewQuality,
  bloom: number,
): BorageDedicatedCymeSnapshot {
  const frames = borageFrames();
  const { clusters } = frames;
  // Frozen source pigments for the three stalk categories; these are not shell attributes.
  const axis = stalkSource(frames.axis, "axis", "#6b8b4d", "#85a264");
  const pedicels = frames.pedicels.map((pedicel) =>
    stalkSource(pedicel, "pedicel", "#729154", "#839f63"),
  );
  const bracts = frames.bracts.map((bract) =>
    stalkSource(bract, "bract", "#557c42", "#6d9452"),
  );
  const organs: BorageDedicatedCymeSnapshot["organs"] = [axis, ...pedicels, ...bracts];
  const surfaces: BorageDedicatedCymeSnapshot["surfaces"] = [];

  function addSurface(surface: LocalSurface, frame: Frames["clusters"][number]) {
    const ordinal = surface.sourceSurfaceOrdinal;
    // Only the fresh evaluated buffers are placed; the endpoint bytes are preserved.
    placeSurface(frame, surface.evaluatedPosition, surface.evaluatedNormal);
    surfaces[ordinal] = Object.assign(surface, {
      id: "id" in surface ? surface.id : "borage-preview/surface/" + ordinal,
      ownerId: frame.id,
      periodic: surface.role === "tube",
    });
  }

  for (const frame of clusters) {
    const ordinal = frame.sourceClusterOrdinal;
    if (ordinal === 0) continue;
    const corolla = evaluateBorageClusterCorollaPreview(quality, bloom, ordinal);
    const calyx = evaluateBorageCalyxPreview(quality, bloom, ordinal);
    for (const surface of corolla.surfaces) addSurface(surface, frame);
    for (const surface of calyx.surfaces) addSurface(surface, frame);
    const reproductive = evaluateBorageReproductivePreview(ordinal);
    for (const organ of reproductive.organs) {
      organs[organ.sourceOrganOrdinal] = Object.assign(organ, {
        kind: "reproductive" as const,
      });
    }
    for (const bristle of calyx.bristles) {
      organs[bristle.sourceOrganOrdinal] = Object.assign(bristle, {
        kind: "bristle" as const,
        ownerId: frame.id,
      });
    }
  }

  return {
    coordinateSpace: "borage-head-local",
    localCoordinateSpace: "owner-cluster-local",
    units: "legacy-authored-units-unresolved",
    quality,
    bloom,
    clusters,
    axis,
    pedicels,
    bracts,
    surfaces,
    organs,
  };
}
