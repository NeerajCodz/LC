import { buildCarrier, stem } from "./carrier.mjs";
import { growClasp } from "./clasp.mjs";
import { TulipSurface } from "./mesh.mjs";

/** Renderer-neutral, original above-ground Tulip R0 source.
 * The temporary apical seals are physical carrier surface, not organs. */
export function buildTulipOriginalRooted() {
  const mesh = new TulipSurface();
  const c = buildCarrier(mesh);
  const drafted = c.leaves.map((l) => growClasp(mesh, l));
  const directed = mesh.incidence();
  const leaves = drafted.map((l) => {
    const { root, ...own } = l;
    const edges = mesh.joined(
      root.rim,
      directed,
      (i) => mesh.faceOwners[i] === l.owner,
    );
    if (edges.some((e) => !e.retainedFace.startsWith(stem + "/f/wall/")))
      throw new Error("Tulip clasp extends across foreign tissue");
    return { ...own, root: { ...root, edges } };
  });
  const ports = c.crown.patches.map(({ faces, ...l }) => {
    const connection = mesh.patchRim(faces, directed);
    return {
      ...l,
      ...connection,
      kind: "sacrificial-closure" as const,
      faces: faces.map((f) => mesh.faceIds[f]),
    };
  });
  return {
    ...mesh.finish(),
    taxon: { name: "Tulipa gesneriana", wfo: "wfo-0000743525" } as const,
    stage: "rooted-original-R0" as const,
    units: "authored-R" as const,
    root: {
      origin: [0, 0, 0],
      center: c.anchor,
      kind: "above-ground-shoot-datum" as const,
      belowGround: "not-modeled" as const,
    },
    axis: c.axis,
    leaves,
    head: { frame: c.crown.frame, shoulder: c.crown.shoulder, ports },
  };
}
