import { buildBorageFourthDistalAssembly } from "./fourth-distal-assembly.mjs";
import { graftFifthYoungCalyx } from "./young-fifth-calyx/index.mjs";
import { fifthYoungOwners } from "./young-fifth-calyx/profiles.mjs";

const scope = Object.freeze({
  source: "local-authored-static",
  assembled: Object.freeze([
    "receptacle",
    "calyx",
    "lining",
    "chamber-floor",
  ] as const),
  notAssembled: Object.freeze(["corolla", "androecium"] as const),
} as const);

/** Weld the authored fifth outer calyx onto the capped carrier of the fourth
 * distal assembly. The chamber floor closes its lining, not the axial airway. */
export function buildBorageFifthDistalAssembly(
  prior = buildBorageFourthDistalAssembly().mesh,
) {
  const mesh = graftFifthYoungCalyx(prior);
  const { mount, floor, sourceStalkId: carrier } = mesh.youngBudFifth;
  const { receptacle } = fifthYoungOwners;
  const oldCap = prior.ports.fifth;
  const { index, faceIds, faceOwners, vertexIds } = mesh;
  const width = vertexIds.length;
  const edgeKey = (a: number, b: number) => a * width + b;
  const directed = new Map<number, number>();
  for (const [i, a] of mount.entries()) {
    const b = mount[(i + 1) % mount.length];
    directed.set(edgeKey(a, b), -1);
    directed.set(edgeKey(b, a), -1);
  }
  function track(a: number, b: number, f: number) {
    const key = edgeKey(a, b);
    const side = directed.get(key);
    if (side === undefined) return;
    if (side !== -1) throw new Error("Duplicate fifth distal rim side");
    directed.set(key, f);
  }
  for (let f = 0; f < faceIds.length; f++) {
    const a = index[3 * f],
      b = index[3 * f + 1],
      c = index[3 * f + 2];
    track(a, b, f);
    track(b, c, f);
    track(c, a, f);
  }
  const retiredFaces: string[] = [];
  const edgeFaces = mount.map((a, i) => {
    const b = mount[(i + 1) % mount.length];
    const from = directed.get(edgeKey(b, a))!;
    const to = directed.get(edgeKey(a, b))!;
    const oldFace = prior.faceIds[to];
    if (
      a !== oldCap.rim[i] ||
      vertexIds[a] !== prior.vertexIds[a] ||
      mesh.vertexOwners[a] !== carrier ||
      faceOwners[from] !== carrier ||
      faceIds[from] !== prior.faceIds[from] ||
      faceOwners[to] !== receptacle ||
      faceIds[to] !== receptacle + "/f/neck/" + 2 * i ||
      oldFace !== carrier + "/f/cap/young/" + i
    )
      throw new Error("Wrong fifth distal mount identity");
    for (let k = 0; k < 3; k++) {
      const j = 3 * a + k;
      const corner = 3 * from + k;
      if (
        !Object.is(mesh.referencePosition[j], prior.referencePosition[j]) ||
        !Object.is(mesh.position[j], prior.position[j]) ||
        index[corner] !== prior.index[corner]
      )
        throw new Error("Changed fifth distal mount pin or carrier triangle");
    }
    retiredFaces.push(oldFace);
    return Object.freeze({ fromFaceId: faceIds[from], toFaceId: faceIds[to] });
  });
  return {
    mesh,
    scope,
    distal: Object.freeze({
      kind: "weld" as const,
      fromOwner: carrier,
      toOwner: receptacle,
      rimVertexIds: Object.freeze(mount.map((v) => vertexIds[v])),
      edgeFaces: Object.freeze(edgeFaces),
    }),
    chamberFloor: Object.freeze({
      kind: "chamber-floor" as const,
      centerVertexId: vertexIds[floor.center],
      rimVertexIds: Object.freeze(floor.rim.map((v) => vertexIds[v])),
    }),
    retiredProofCap: Object.freeze({
      centerVertexId: prior.vertexIds[oldCap.center],
      faceIds: Object.freeze(retiredFaces),
    }),
  };
}
