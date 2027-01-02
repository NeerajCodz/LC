import { appendBorageFourthMaturePerianth } from "./fourth-mature-perianth/index.mjs";
import { bloom } from "./fourth-mature-perianth/mount.mjs";
import { buildBorageUpperCymeOriginalVariant } from "./upper-cyme-original-variant/index.mjs";

const receptacle = bloom + "receptacle";
const scope = Object.freeze({
  source: "local-authored-static",
  assembled: Object.freeze(["receptacle", "calyx", "corolla"] as const),
  notAssembled: Object.freeze([
    "gynoecium",
    "androecium",
    "faucal-scales",
  ] as const),
} as const);

/** Replace the fourth carrier's proof cap with the authored perianth. The
 * recessed proof floor closes the model, but is not reproductive tissue. */
export function buildBorageFourthDistalAssembly(
  prior = buildBorageUpperCymeOriginalVariant(),
) {
  const mesh = appendBorageFourthMaturePerianth(prior);
  const { mountRim, proofFloor } = mesh.fourthPerianth;
  const oldCap = prior.ports.fourth;
  const carrier = prior.vertexOwners[oldCap.center];
  const width = mesh.vertexIds.length;
  const edgeKey = (a: number, b: number) => a * width + b;
  const directed = new Map<number, number>();
  for (const rim of [mountRim, proofFloor.rim]) {
    for (const [i, a] of rim.entries()) {
      const b = rim[(i + 1) % rim.length];
      directed.set(edgeKey(a, b), -1);
      directed.set(edgeKey(b, a), -1);
    }
  }
  function track(a: number, b: number, face: number) {
    const key = edgeKey(a, b);
    const previous = directed.get(key);
    if (previous === undefined) return;
    if (previous !== -1) throw new Error("Duplicate fourth distal rim side");
    directed.set(key, face);
  }
  for (let f = 0; f < mesh.faceIds.length; f++) {
    const i = 3 * f;
    const a = mesh.index[i],
      b = mesh.index[i + 1],
      c = mesh.index[i + 2];
    track(a, b, f);
    track(b, c, f);
    track(c, a, f);
  }
  function boundary(
    rim: readonly number[],
    fromOwner: string,
    verify: (from: number, to: number, i: number) => void,
  ) {
    const edgeFaces = rim.map((a, i) => {
      const b = rim[(i + 1) % rim.length];
      const from = directed.get(edgeKey(b, a))!;
      const to = directed.get(edgeKey(a, b))!;
      if (
        mesh.faceOwners[from] !== fromOwner ||
        mesh.faceOwners[to] !== receptacle
      )
        throw new Error("Wrong fourth distal rim sides");
      verify(from, to, i);
      return Object.freeze({
        fromFaceId: mesh.faceIds[from],
        toFaceId: mesh.faceIds[to],
      });
    });
    return {
      fromOwner,
      toOwner: receptacle,
      rimVertexIds: Object.freeze(rim.map((v) => mesh.vertexIds[v])),
      edgeFaces: Object.freeze(edgeFaces),
    };
  }
  const distal = Object.freeze({
    kind: "weld" as const,
    ...boundary(mountRim, carrier, (from, to, i) => {
      const v = mountRim[i];
      if (
        v !== oldCap.rim[i] ||
        mesh.vertexIds[v] !== prior.vertexIds[v] ||
        mesh.vertexOwners[v] !== carrier ||
        mesh.faceIds[from] !== carrier + "/f/wall/2/9/" + i + "/b" ||
        mesh.faceIds[from] !== prior.faceIds[from] ||
        mesh.faceIds[to] !== receptacle + "/f/neck/0/" + 2 * i
      )
        throw new Error("Wrong fourth distal mount identity");
      for (let k = 0; k < 3; k++) {
        const j = 3 * v + k;
        const corner = 3 * from + k;
        if (
          !Object.is(mesh.referencePosition[j], prior.referencePosition[j]) ||
          !Object.is(mesh.position[j], prior.position[j]) ||
          mesh.index[corner] !== prior.index[corner]
        )
          throw new Error(
            "Changed fourth distal mount pin or carrier triangle",
          );
      }
    }),
  });
  const retiredFaces: string[] = [];
  const center = proofFloor.center;
  const floor = Object.freeze({
    kind: "proof-cap" as const,
    centerVertexId: mesh.vertexIds[center],
    ...boundary(proofFloor.rim, receptacle, (from, to, i) => {
      const oldFace = prior.faceIds[to];
      if (
        center !== oldCap.center ||
        oldFace !== carrier + "/f/cap/mature/" + i ||
        mesh.faceIds[to] !== receptacle + "/f/proof-floor/" + i ||
        !mesh.faceIds[from].startsWith(receptacle + "/f/bowl/0/") ||
        mesh.index[3 * to] !== center
      )
        throw new Error("Wrong fourth distal proof-floor replacement");
      retiredFaces.push(oldFace);
    }),
  });
  return {
    mesh,
    scope,
    distal,
    proofFloor: floor,
    retiredProofCap: Object.freeze({
      centerVertexId: prior.vertexIds[oldCap.center],
      faceIds: Object.freeze(retiredFaces),
    }),
  };
}
