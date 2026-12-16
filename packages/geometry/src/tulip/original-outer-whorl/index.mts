import { readCarrier } from "./carrier.mjs";
import { grow } from "./blade.mjs";

// Only the six excised slots in each original disk are re-used. In
// particular, ordinal face identity on the other ten ports is stable.
function fill<T>(rows: T[], offset: number, excised: number[]) {
  const graft = rows.splice(offset, excised.length);
  for (const [i, f] of excised.entries()) rows[f] = graft[i];
}
/** Three free outer tepals, static and uncalibrated. The inner whorl
 * and reproductive structures remain sealed mounting sites, not organs. */
export function buildTulipOriginalOuterWhorl(
  carrier?: Parameters<typeof readCarrier>[0],
) {
  const { r, mesh, sources, face } = readCarrier(carrier);
  const blades = sources.map((p) => {
    const slots = p.faces.map(face),
      first = mesh.triangles.length;
    const b = grow(mesh, r.head.frame, p);
    fill(mesh.triangles, first, slots);
    fill(mesh.faceIds, first, slots);
    fill(mesh.faceOwners, first, slots);
    return b;
  });
  const incidence = mesh.incidence();
  const tepals = blades.map((b, i) => {
    const edges = mesh.joined(
      b.rim,
      incidence,
      (f) => mesh.faceOwners[f] === b.owner,
    );
    if (
      edges.some((e, j) => e.retainedFace !== sources[i].edges[j].retainedFace)
    )
      throw new Error("Tulip carrier lost a rim mate");
    return { ...b, edges };
  });
  return {
    ...r,
    ...mesh.finish(),
    stage: "outer-original-R1" as const,
    head: { ...r.head, ports: r.head.ports.filter((p) => p.role !== "outer") },
    tepals,
  };
}
