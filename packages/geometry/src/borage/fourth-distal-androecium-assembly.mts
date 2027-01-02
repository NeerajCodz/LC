import { buildBorageFourthDistalGynoeciumAssembly } from "./fourth-distal-gynoecium-assembly.mjs";
import { graftFourthMatureAndroecium } from "./fourth-mature-androecium/index.mjs";
import { idPrefix } from "./fourth-mature-androecium/roots.mjs";
import { bloom } from "./fourth-mature-perianth/mount.mjs";

const tube = bloom + "corolla/tube";
const inner = tube + "/f/inner/";
const scope = Object.freeze({
  source: "local-authored-static",
  assembled: Object.freeze(["androecium"] as const),
  notAssembled: Object.freeze(["faucal-scales"] as const),
} as const);
// Band, start slot relative to the aperture's phase, and number of
// candidate triangles. The two vertical sides can use either diagonal.
const opposing = [
  [2, -1, 1],
  [3, -4, 2],
  [4, -2, 1],
  [4, 0, 1],
  [3, 2, 2],
  [2, 1, 1],
] as const;
const innerFace = (row: number, slot: number) =>
  inner + row + "/" + ((slot + 160) % 160);

function hasEdge(index: Uint16Array, f: number, a: number, b: number) {
  for (let j = 0; j < 3; j++)
    if (index[3 * f + j] === a && index[3 * f + ((j + 1) % 3)] === b)
      return true;
  return false;
}

/** Join the five original fourth stamens to the retained tube. The floor
 * belongs to the gynoecium; no stamen or scale opens a second cut in it. */
export function buildBorageFourthDistalAndroeciumAssembly(
  prior = buildBorageFourthDistalGynoeciumAssembly().mesh,
) {
  const mesh = graftFourthMatureAndroecium(prior);
  const wall = new Map<string, number>();
  const filament = new Map<string, number>();
  for (const [f, id] of mesh.faceIds.entries()) {
    const old = prior.faceIds[f];
    if (old?.startsWith(inner)) wall.set(old, f);
    if (id.startsWith(idPrefix) && id.includes("/f/return/0/"))
      filament.set(id, f);
  }

  const welds = mesh.fourthAndroecium.stamens.map(
    ({ rim, filamentOwner }, k) => {
      const phase = 32 * k;
      // Admission has verified all four directed cut triangles; record the
      // stable retired IDs separately from the six surviving boundary edges.
      const retiredFaceIds = Array.from({ length: 4 }, (_, j) =>
        innerFace(3, phase - 2 + j),
      );
      const edgeFaces = rim.map((a, j) => {
        const b = rim[(j + 1) % rim.length];
        const [row, offset, count] = opposing[j];
        let from: number | undefined;
        for (let i = 0; i < count; i++) {
          const f = wall.get(innerFace(row, phase + offset + i));
          if (f !== undefined && hasEdge(prior.index, f, b, a)) {
            from = f;
            break;
          }
        }
        const toFaceId = filamentOwner + "/f/return/0/" + 2 * j;
        const to = filament.get(toFaceId);
        if (
          from === undefined ||
          to === undefined ||
          mesh.faceIds[from] !== prior.faceIds[from] ||
          mesh.faceOwners[from] !== tube ||
          mesh.faceOwners[to] !== filamentOwner ||
          !hasEdge(mesh.index, to, a, b) ||
          mesh.vertexIds[a] !== prior.vertexIds[a] ||
          mesh.vertexOwners[a] !== tube
        )
          throw new Error("Wrong fourth stamen root weld identity");
        for (let i = 0; i < 3; i++) {
          const point = 3 * a + i;
          const corner = 3 * from + i;
          if (
            !Object.is(
              mesh.referencePosition[point],
              prior.referencePosition[point],
            ) ||
            !Object.is(mesh.position[point], prior.position[point]) ||
            mesh.index[corner] !== prior.index[corner]
          )
            throw new Error("Changed fourth stamen root pin or tube mate");
        }
        return Object.freeze({ fromFaceId: prior.faceIds[from], toFaceId });
      });
      return Object.freeze({
        kind: "weld" as const,
        fromOwner: tube,
        toOwner: filamentOwner,
        rimVertexIds: Object.freeze(rim.map((v) => mesh.vertexIds[v])),
        edgeFaces: Object.freeze(edgeFaces),
        retiredFaceIds: Object.freeze(retiredFaceIds),
      });
    },
  );
  return { mesh, scope, welds: Object.freeze(welds) };
}
