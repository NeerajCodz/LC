import { readCarrier, type Carrier } from "./carrier.mjs";
import { growStamen } from "./stamen.mjs";

function insert<T>(array: T[], start: number, slots: number[]) {
  const graft = array.splice(start, slots.length);
  for (const [i, f] of slots.entries()) array[f] = graft[i];
}
/** One original above-ground static shell with six real joined stamens.
 * Shapes are not a taxonomic, visual or lifecycle validation. */
export function buildTulipOriginalStamens(carrier?: Carrier) {
  const { r, m, sources, face } = readCarrier(carrier);
  const grown = sources.map((port) => {
    const V = m.vertices.length,
      F = m.triangles.length,
      slots = port.faces.map(face);
    const b = growStamen(m, r.head.frame, port);
    if (m.triangles.length - F !== 2 * (m.vertices.length - V) + 4)
      throw new Error("Tulip stamen graft left its measured disk topology");
    insert(m.triangles, F, slots);
    insert(m.faceIds, F, slots);
    insert(m.faceOwners, F, slots);
    return b;
  });
  const uses = m.incidence();
  const stamens = grown.map((b, i) => {
    const edges = m.joined(b.rim, uses, (a) => m.faceOwners[a] === b.owner);
    if (
      edges.some((a, j) => a.retainedFace !== sources[i].edges[j].retainedFace)
    )
      throw new Error("Tulip carrier lost a stamen roof mate");
    return { ...b, edges };
  });
  return {
    ...r,
    ...m.finish(),
    stage: "stamens-original-R4" as const,
    head: { ...r.head, ports: r.head.ports.filter((p) => p.role !== "stamen") },
    stamens,
  };
}
