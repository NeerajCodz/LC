import { buildBorageFourthDistalAndroeciumAssembly } from "./fourth-distal-androecium-assembly.mjs";
import { graftFourthMatureFaucalScales } from "./fourth-mature-faucal-scales/index.mjs";
import {
  cupPrefix,
  fourthFaucalFaceIds,
} from "./fourth-mature-faucal-scales/transplant.mjs";

const scope = Object.freeze({
  source: "local-authored-static",
  assembled: Object.freeze(["faucal-scales"] as const),
  notAssembled: Object.freeze([] as const),
} as const);

function hasEdge(index: Uint16Array, face: number, a: number, b: number) {
  for (let i = 0; i < 3; i++)
    if (index[3 * face + i] === a && index[3 * face + ((i + 1) % 3)] === b)
      return true;
  return false;
}

/** Weld the five authored fourth throat cups. Only their row-five disk
 * slots change; the earlier fourth joins and the fifth and sixth tips stay. */
export function buildBorageFourthDistalFaucalScalesAssembly(
  prior = buildBorageFourthDistalAndroeciumAssembly().mesh,
) {
  const mesh = graftFourthMatureFaucalScales(prior);
  const { index, faceIds, faceOwners, vertexIds, vertexOwners } = mesh;
  const sites = mesh.fourthFaucalScales.map(({ rim, owner }, k) => ({
    rim,
    owner,
    ...fourthFaucalFaceIds(k),
  }));
  const edge = (a: number, b: number) => a * vertexIds.length + b;
  const oldSlots = new Map<string, number>();
  const newSides = new Map<number, number>();
  for (const { rim, retired, retained } of sites) {
    for (const id of retired) oldSlots.set(id, -1);
    for (const { id } of retained) oldSlots.set(id, -1);
    for (const [i, a] of rim.entries())
      newSides.set(edge(a, rim[(i + 1) % rim.length]), -1);
  }
  for (const [f, id] of faceIds.entries()) {
    const previous = prior.faceIds[f];
    if (oldSlots.has(previous)) oldSlots.set(previous, f);
    if (!id.startsWith(cupPrefix)) continue;
    for (let i = 0; i < 3; i++) {
      const key = edge(index[3 * f + i], index[3 * f + ((i + 1) % 3)]);
      const existing = newSides.get(key);
      if (existing === undefined) continue;
      if (existing !== -1) throw new Error("Duplicate fourth faucal weld side");
      newSides.set(key, f);
    }
  }

  const welds = sites.map(({ rim, owner, retired, retained }) => {
    for (const [i, id] of retired.entries()) {
      const f = oldSlots.get(id)!;
      if (faceIds[f] !== owner + "/f/top/1/" + i || faceOwners[f] !== owner)
        throw new Error("Wrong fourth faucal disk replacement");
    }
    const edgeFaces = rim.map((a, i) => {
      const b = rim[(i + 1) % rim.length];
      const { id: fromFaceId, owner: fromOwner } = retained[i];
      const from = oldSlots.get(fromFaceId)!;
      const to = newSides.get(edge(a, b))!;
      if (
        faceIds[from] !== fromFaceId ||
        faceOwners[from] !== fromOwner ||
        faceOwners[to] !== owner ||
        !hasEdge(index, from, b, a) ||
        vertexIds[a] !== prior.vertexIds[a] ||
        vertexOwners[a] !== prior.vertexOwners[a]
      )
        throw new Error("Wrong fourth faucal tube or petal weld side");
      for (let k = 0; k < 3; k++) {
        const point = 3 * a + k;
        const corner = 3 * from + k;
        if (
          !Object.is(
            mesh.referencePosition[point],
            prior.referencePosition[point],
          ) ||
          !Object.is(mesh.position[point], prior.position[point]) ||
          index[corner] !== prior.index[corner]
        )
          throw new Error("Changed fourth faucal root pin or retained mate");
      }
      return Object.freeze({ fromOwner, fromFaceId, toFaceId: faceIds[to] });
    });
    return Object.freeze({
      kind: "weld" as const,
      toOwner: owner,
      rimVertexIds: Object.freeze(rim.map((v) => vertexIds[v])),
      edgeFaces: Object.freeze(edgeFaces),
      retiredFaceIds: Object.freeze(retired),
    });
  });
  return { mesh, scope, welds: Object.freeze(welds) };
}
