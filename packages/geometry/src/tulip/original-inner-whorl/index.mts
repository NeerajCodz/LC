import { readCarrier, type Carrier } from "./carrier.mjs";
import { growInnerTepal } from "./blade.mjs";

function place<T>(table: T[], begin: number, slots: number[]) {
  const moved = table.splice(begin, slots.length);
  for (const [i, f] of slots.entries()) table[f] = moved[i];
}
/** Static original second whorl. The six stamens and central organ
 * are preserved mounting sites, not yet authored reproductive organs. */
export function buildTulipOriginalInnerWhorl(carrier?: Carrier) {
  const { r, mesh, sources, face } = readCarrier(carrier);
  const grown = sources.map((p) => {
    const offset = mesh.triangles.length,
      slots = p.faces.map(face);
    const before = mesh.vertices.length;
    const part = growInnerTepal(mesh, r.head.frame, p);
    if (
      mesh.triangles.length - offset !==
      slots.length + 2 * (mesh.vertices.length - before)
    )
      throw new Error("Tulip inner graft is not one disk");
    place(mesh.triangles, offset, slots);
    place(mesh.faceIds, offset, slots);
    place(mesh.faceOwners, offset, slots);
    return part;
  });
  const use = mesh.incidence();
  const innerTepals = grown.map((b, i) => {
    const edges = mesh.joined(
      b.rim,
      use,
      (f) => mesh.faceOwners[f] === b.owner,
    );
    if (
      edges.some((e, j) => e.retainedFace !== sources[i].edges[j].retainedFace)
    )
      throw new Error("Tulip carrier lost the exact inner rim mate");
    return { ...b, edges };
  });
  return {
    ...r,
    ...mesh.finish(),
    stage: "inner-original-R2" as const,
    head: { ...r.head, ports: r.head.ports.filter((p) => p.role !== "inner") },
    innerTepals,
  };
}
