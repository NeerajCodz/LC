import { buildBorageFifthDistalAssembly } from "./fifth-distal-assembly.mjs";
import { graftFifthYoungIncludedCorolla } from "./fifth-young-included-corolla/index.mjs";
import { own } from "./fifth-young-included-corolla/port.mjs";
import { fifthYoungOwners } from "./young-fifth-calyx/profiles.mjs";

const scope = Object.freeze({
  source: "local-authored-static",
  assembled: Object.freeze(["corolla"] as const),
  notAssembled: Object.freeze(["androecium"] as const),
} as const);
const { lining, floor } = fifthYoungOwners;
const annulus = lining + "/f/inner/21/";
const shoulder = lining + "/f/inner/20/";
const fan = floor + "/f/fan/";

/** Replace only the fifth lining's lowest annulus. The retained floor is
 * the inner seam's carrier, not a new plug, and the sixth tip stays capped. */
export function buildBorageFifthDistalIncludedAssembly(
  prior = buildBorageFifthDistalAssembly().mesh,
) {
  const mesh = graftFifthYoungIncludedCorolla(prior);
  const { mount } = mesh.fifthIncludedCorolla;
  const { faceIds, faceOwners, index, vertexIds } = mesh;
  // The graft has already admitted these exact source IDs, ordered triangles
  // and protected pins. Read their actual slots; other stages shift ordinals.
  const slots = new Map<string, number>();
  for (const [f, id] of prior.faceIds.entries())
    if (id.startsWith(annulus) || id.startsWith(shoulder) || id.startsWith(fan))
      slots.set(id, f);

  function hasEdge(f: number, a: number, b: number) {
    const i = 3 * f;
    for (let k = 0; k < 3; k++)
      if (index[i + k] === a && index[i + ((k + 1) % 3)] === b) return true;
    return false;
  }
  // Both rims follow their authored phase. The retained floor traverses
  // that order; the retained outer lining traverses it in reverse.
  function weld(side: "outer" | "inner") {
    const rim = mount[side];
    const outer = side === "outer";
    const fromOwner = outer ? lining : floor;
    const toOwner = own + (outer ? "/outer" : "/return");
    const edgeFaces = rim.map((a, k) => {
      const b = rim[(k + 1) % rim.length];
      const fromFaceId = outer ? shoulder + (2 * k + 1) : fan + k;
      const oldFaceId = annulus + (2 * k + (outer ? 0 : 1));
      const toFaceId = outer
        ? toOwner + "/f/band/0/" + 2 * k
        : toOwner + "/f/seat/" + (2 * k + 1);
      const from = slots.get(fromFaceId)!;
      const to = slots.get(oldFaceId)!;
      if (
        a !== prior.youngBudFifth.inner[outer ? 20 : 21][k] ||
        vertexIds[a] !== prior.vertexIds[a] ||
        mesh.vertexOwners[a] !== lining ||
        faceIds[from] !== fromFaceId ||
        faceOwners[from] !== fromOwner ||
        faceIds[to] !== toFaceId ||
        faceOwners[to] !== toOwner ||
        !hasEdge(from, outer ? b : a, outer ? a : b) ||
        !hasEdge(to, outer ? a : b, outer ? b : a)
      )
        throw new Error("Wrong fifth included " + side + " seam identity");
      for (let j = 0; j < 3; j++) {
        const point = 3 * a + j;
        const corner = 3 * from + j;
        if (
          !Object.is(
            mesh.referencePosition[point],
            prior.referencePosition[point],
          ) ||
          !Object.is(mesh.position[point], prior.position[point]) ||
          index[corner] !== prior.index[corner]
        )
          throw new Error("Changed fifth included " + side + " carrier");
      }
      return Object.freeze({ fromFaceId, toFaceId, retiredFaceId: oldFaceId });
    });
    return Object.freeze({
      kind: "weld" as const,
      fromOwner,
      toOwner,
      rimVertexIds: Object.freeze(rim.map((v) => vertexIds[v])),
      edgeFaces: Object.freeze(edgeFaces),
    });
  }
  return {
    mesh,
    scope,
    seams: Object.freeze({ outer: weld("outer"), inner: weld("inner") }),
  };
}
