/** Compile-only consumer of the actual private package export, not copied aliases. */
import {
  parseInstanceId,
  parseOrganId,
  parseOrganGraph,
  placementKey,
} from "@lc/core/preview";
import type {
  OrganGraph,
  OrganId,
  InstanceId,
  PlacementKey,
  CoordinateSpace,
} from "@lc/core/preview";
import { defineEvaluation, parseEvaluationInput } from "./contract.mts";
import type {
  EvaluationDefinition,
  DefinitionId,
  EvaluationInput,
  LegacySeed,
  PoseConstraint,
  AuthoredStage,
} from "./contract.mts";
import { createFixtureInstance } from "./instance-witness.mts";

export function consume(raw: unknown, input: unknown, seed: LegacySeed) {
  const definition = defineEvaluation(raw);
  const instanceId = parseInstanceId("synthetic-instance");
  const instance = createFixtureInstance(definition, instanceId, seed, {
    kind: "ordinal-organ-id",
  });
  const validated = parseEvaluationInput(definition, instanceId, input);
  const first = instance.step(validated);
  const graph: OrganGraph = definition.graph;
  const reparsed: OrganGraph = parseOrganGraph(graph);
  const organ = parseOrganId("authored-organ");
  const placement: PlacementKey = placementKey(instanceId, organ);
  return { first, reparsed, placement };
}

export function compileNegativeControls(
  definition: EvaluationDefinition,
  input: EvaluationInput,
  lock: PoseConstraint,
  graph: OrganGraph,
) {
  const organ: OrganId = parseOrganId("organ"),
    instance: InstanceId = parseInstanceId("instance");
  const definitionId: DefinitionId = definition.definitionId;
  // @ts-expect-error IDs are not interchangeable even though their wire values are strings.
  const invalidOrgan: OrganId = instance;
  // @ts-expect-error A definition identity is not an organ identity.
  const invalidDefinition: DefinitionId = organ;
  // @ts-expect-error Raw strings do not carry validated identity brands.
  const invalidInstance: InstanceId = "instance";
  // @ts-expect-error Private package placement requires the right brands/order.
  placementKey(organ, instance);
  // @ts-expect-error Definition schema is versioned, not any string.
  definition.contractVersion = "next";
  // @ts-expect-error No mutable definition version.
  definition.definitionVersion = "2";
  // @ts-expect-error Organ arrays are immutable.
  graph.nodes.push(graph.nodes[0]!);
  // @ts-expect-error Local pose vectors are deeply readonly.
  graph.nodes[0]!.frame.translation[0] = 10;
  // @ts-expect-error Host inputs are immutable values.
  input.elapsedSeconds = 10;
  // @ts-expect-error Host pose arrays cannot be appended.
  input.poses.push({ organId: organ, frame: graph.nodes[0]!.frame });
  // @ts-expect-error Supported constraints are explicit local-pose locks, not a solver API.
  lock.kind = "solve-collision";
  // @ts-expect-error The authored stage vocabulary is closed.
  const stage: AuthoredStage = "biologically-mature";
  const seed: LegacySeed = {
    algorithm: "frozen-mulberry32",
    hash: "fnv1a-utf16-code-units",
    namespace: "legacy-raw",
    sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
    input: "",
  };
  // @ts-expect-error This version cannot silently derive a new canonical seed namespace.
  const newNamespace: LegacySeed = { ...seed, namespace: "lc/core/v2" };
  const calibration: Extract<
    CoordinateSpace,
    { origin: "legacy-head" }
  >["calibration"] = {
    status: "unknown",
    sourceReference: "pinned-source",
    metersPerSourceUnit: null,
    dimensionalReference: null,
    uncertaintyMeters: null,
    legacyToSI: null,
  };
  const madeUpCalibration: typeof calibration = {
    ...calibration,
    // @ts-expect-error Unknown legacy length cannot invent a numeric calibration.
    metersPerSourceUnit: 1,
  };
  const madeUpUnits: Extract<
    CoordinateSpace,
    { origin: "legacy-head" }
  >["units"] = {
    // @ts-expect-error Unknown legacy cannot be relabelled SI meters.
    length: "m",
    angle: "rad",
    time: "s",
  };
  return {
    definitionId,
    invalidOrgan,
    invalidDefinition,
    invalidInstance,
    stage,
    newNamespace,
    madeUpCalibration,
    madeUpUnits,
  };
}
