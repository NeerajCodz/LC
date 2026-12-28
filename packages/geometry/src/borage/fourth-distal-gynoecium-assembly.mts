import { buildBorageFifthDistalIncludedAssembly } from "./fifth-distal-included-assembly.mjs";
import { gyn } from "./fourth-mature-gynoecium/floor.mjs";
import { appendBorageFourthMatureGynoecium } from "./fourth-mature-gynoecium/index.mjs";
import { bloom } from "./fourth-mature-perianth/mount.mjs";

const receptacle = bloom + "receptacle";
const collar = gyn + "/collar";
const bowl = receptacle + "/f/bowl/0/";
const fan = receptacle + "/f/proof-floor/";
const scope = Object.freeze({
  source: "local-authored-static",
  assembled: Object.freeze(["gynoecium"] as const),
  notAssembled: Object.freeze(["androecium", "faucal-scales"] as const),
} as const);

/** Replace the admitted fourth proof floor without reopening the distal
 * carrier, the fifth lining and corolla seams, or the capped sixth tip. */
export function buildBorageFourthDistalGynoeciumAssembly(
  prior = buildBorageFifthDistalIncludedAssembly().mesh,
) {
  const mesh = appendBorageFourthMatureGynoecium(prior);
  const { floorRim: rim, collar: footing } = mesh.fourthGynoecium;
  const { proofFloor } = prior.fourthPerianth;
  const phase = new Map(rim.map((v, k) => [v, k]));
  const retained: number[] = [];
  const replaced: number[] = [];
  // Admission already verified the old fan and the unique opposing bowl
  // triangles. Resolve their actual slots rather than pinning ordinals.
  for (const [f, id] of prior.faceIds.entries()) {
    const i = 3 * f;
    if (id.startsWith(fan)) {
      replaced[phase.get(prior.index[i + 1])!] = f;
    } else if (id.startsWith(bowl)) {
      for (let j = 0; j < 3; j++) {
        const k = phase.get(prior.index[i + ((j + 1) % 3)]);
        if (k !== undefined && prior.index[i + j] === rim[(k + 1) % rim.length])
          retained[k] = f;
      }
    }
  }
  const edgeFaces = rim.map((a, k) => {
    const b = rim[(k + 1) % rim.length];
    const from = retained[k];
    const to = replaced[k];
    const fromFaceId = prior.faceIds[from];
    const toFaceId = collar + "/f/seam/" + k;
    if (
      a !== proofFloor.rim[k] ||
      mesh.vertexIds[a] !== prior.vertexIds[a] ||
      mesh.vertexOwners[a] !== receptacle ||
      fromFaceId === undefined ||
      mesh.faceIds[from] !== fromFaceId ||
      mesh.faceOwners[from] !== receptacle ||
      mesh.faceIds[to] !== toFaceId ||
      mesh.faceOwners[to] !== collar ||
      mesh.index[3 * to] !== a ||
      mesh.index[3 * to + 1] !== b ||
      mesh.index[3 * to + 2] !== footing[0][k]
    )
      throw new Error("Wrong fourth gynoecium floor weld");
    for (let j = 0; j < 3; j++) {
      const point = 3 * a + j;
      const corner = 3 * from + j;
      if (
        !Object.is(
          mesh.referencePosition[point],
          prior.referencePosition[point],
        ) ||
        !Object.is(mesh.position[point], prior.position[point]) ||
        mesh.index[corner] !== prior.index[corner]
      )
        throw new Error("Changed fourth gynoecium floor pin or bowl mate");
    }
    return Object.freeze({
      fromFaceId,
      toFaceId,
      retiredFaceId: prior.faceIds[to],
    });
  });
  return {
    mesh,
    scope,
    floorWeld: Object.freeze({
      kind: "weld" as const,
      fromOwner: receptacle,
      toOwner: collar,
      rimVertexIds: Object.freeze(rim.map((v) => mesh.vertexIds[v])),
      edgeFaces: Object.freeze(edgeFaces),
    }),
    retiredProofFloor: Object.freeze({
      centerVertexId: prior.vertexIds[proofFloor.center],
      faceIds: Object.freeze(edgeFaces.map((edge) => edge.retiredFaceId)),
    }),
  };
}
