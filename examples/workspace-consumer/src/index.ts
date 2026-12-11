import {
  parseInstanceId,
  parseOrganGraph,
  parseOrganId,
  placementKey,
} from "@lc/core/preview";
import type { OrganGraph } from "@lc/core/preview";

export function probeCore() {
  const frame = { translation: [0, 0, 0], rotationXYZW: [0, 0, 0, 1] };
  const graph: OrganGraph = parseOrganGraph({
    schemaVersion: "core-preview-1",
    coordinateFrame: "RH_Y_UP_Z_FRONT",
    origin: "rooted",
    units: { length: "m", angle: "rad", time: "s" },
    calibration: {
      status: "synthetic",
      reference: "Constructed workspace fixture",
    },
    nodes: [
      {
        id: "petal/1",
        role: "petal",
        lineage: "petal/example",
        parent: "axis/1",
        attachment: null,
        frame,
      },
      {
        id: "axis/1",
        role: "axis",
        lineage: "axis/example",
        parent: null,
        attachment: null,
        frame,
      },
    ],
  });
  return {
    order: graph.nodes.map(({ id }) => id),
    key: placementKey(parseInstanceId("fixture/1"), parseOrganId("petal/1")),
    frozen: Object.isFrozen(graph.nodes) && graph.nodes.every(Object.isFrozen),
  };
}
