import { readCarrier, owner, type Carrier } from "./carrier.mjs";
import { growPistil } from "./pistil.mjs";

function recycle<T>(table: T[], start: number, slots: number[]) {
  const moved = table.splice(start, slots.length);
  for (const [j, i] of slots.entries()) table[i] = moved[j];
}
/** Static original exterior geometry. Six retained stamen mounts
 * are still seals rather than authored male structures. */
export function buildTulipOriginalPistil(carrier?: Carrier) {
  const {
    r,
    mesh,
    rim,
    retiredInteriorVertexIds,
    retiredFaceIds,
    vertexSlots,
    faceSlots,
    port,
  } = readCarrier(carrier);
  const V = mesh.vertices.length,
    F = mesh.triangles.length;
  const g = growPistil(mesh, r.head.frame, rim),
    k = mesh.vertices.length - V;
  if (
    k < vertexSlots.length ||
    mesh.triangles.length - F !== 2 * k + rim.length - 2
  )
    throw new Error("incomplete rooted Tulip pistil disk");
  const translate = (v: number) => {
    if (v < V) return v;
    const j = v - V;
    return j < vertexSlots.length ? vertexSlots[j] : v - vertexSlots.length;
  };
  for (let i = F; i < mesh.triangles.length; i++) {
    const [a, b, c] = mesh.triangles[i];
    mesh.triangles[i] = [translate(a), translate(b), translate(c)];
  }
  recycle(mesh.vertices, V, vertexSlots);
  recycle(mesh.vertexIds, V, vertexSlots);
  recycle(mesh.vertexOwners, V, vertexSlots);
  recycle(mesh.triangles, F, faceSlots);
  recycle(mesh.faceIds, F, faceSlots);
  recycle(mesh.faceOwners, F, faceSlots);
  const edges = mesh.joined(
    rim,
    mesh.incidence(),
    (i) => mesh.faceOwners[i] === owner,
  );
  if (edges.some((edge, i) => edge.retainedFace !== port.edges[i].retainedFace))
    throw new Error("Tulip carrier lost a central roof mate");
  const ring = (x: number[]) => x.map(translate),
    rings = (x: number[][]) => x.map(ring);
  return {
    ...r,
    ...mesh.finish(),
    stage: "pistil-original-R3" as const,
    head: { ...r.head, ports: r.head.ports.filter((p) => p.role === "stamen") },
    pistil: {
      owner,
      retiredFaceIds,
      retiredInteriorVertexIds,
      rim,
      edges,
      collar: ring(g.collar),
      ovary: { rows: rings(g.ovaryRows) },
      style: { rows: rings(g.styleRows) },
      stigma: {
        shoulderRows: rings(g.shoulderRows),
        rim: ring(g.capRim),
        capRows: rings(g.capRows),
        center: translate(g.center),
      },
    },
  };
}
