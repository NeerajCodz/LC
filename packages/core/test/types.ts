import { parseOrganId, parseInstanceId, placementKey, parseOrganGraph } from '../src/index.js';
import type { OrganId, InstanceId, OrganGraph } from '../src/index.js';

const organ: OrganId = parseOrganId('petal/1');
const instance: InstanceId = parseInstanceId('plant/1');
placementKey(instance, organ);
// @ts-expect-error An organ ID is not an instance ID.
placementKey(organ, organ);
// @ts-expect-error An instance ID is not an organ ID.
placementKey(instance, instance);
// @ts-expect-error A catalog slug or role is not a validated organ ID.
const unparsed: OrganId = 'petal';
void unparsed;
const graph: OrganGraph = parseOrganGraph({});
// @ts-expect-error Parsed graph arrays are immutable.
graph.nodes.push({});
if (graph.nodes[0]) {
  // @ts-expect-error Shared definitions cannot be modified as instance pose state.
  graph.nodes[0].frame.translation[0] = 1;
}
