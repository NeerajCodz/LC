import {
  parseInstanceId,
  parseOrganGraph,
  parseOrganId,
  placementKey,
} from "@lc/core/preview";
import { migrateScene, readScene } from "@lc/core/preview/authored-scene";

/**
 * Migrate the pinned synthetic authored scene, then read a mesh in local coordinates.
 * @param {string} descriptorJson
 * @param {Uint8Array} input
 */
export async function probe(descriptorJson, input) {
  const migrated = await migrateScene(descriptorJson, input, 2);
  if (migrated.descriptor === null)
    throw new Error("The pinned fan migration must be supported");
  const { descriptor, bytes } = migrated;
  const scene = await readScene(JSON.stringify(descriptor), bytes);
  const graph = parseOrganGraph(scene.descriptor.graph);
  const mesh = scene.meshes.find((entry) => entry.id === "blade");
  if (!mesh) throw new Error("The pinned fan must have a blade mesh");
  const vertex = mesh.getVertex(1);
  return {
    descriptor,
    bytes,
    graphOrder: graph.nodes.map((entry) => entry.id),
    placement: placementKey(
      parseInstanceId("left"),
      parseOrganId(mesh.organId),
    ),
    position: vertex.position,
    normal: vertex.normal,
    triangle: mesh.getTriangle(0),
    vertexCount: scene.summary.vertexCount,
    indexCount: scene.summary.indexCount,
  };
}
