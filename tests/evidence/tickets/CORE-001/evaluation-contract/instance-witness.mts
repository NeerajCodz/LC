/** Bounded CPU witness only: consumes host targets, never computes botanical geometry. */
import { parseInstanceId } from "@lc/core/preview";
import { EvidenceContractError, parseEvaluationInput } from "./contract.mts";
import type {
  EvaluationDefinition,
  EvaluationInput,
  EvaluationOrder,
  InstanceId,
  InstanceSnapshot,
  LegacySeed,
  OrganId,
} from "./contract.mts";
import { hashString, seededRandom } from "./frozen-oracle.mjs";
export interface WitnessFrame {
  readonly frame: number;
  readonly input: EvaluationInput;
  readonly draws: readonly Readonly<{ organId: OrganId; value: number }>[];
}
export interface FixtureInstance {
  readonly definition: EvaluationDefinition;
  readonly seed: LegacySeed;
  readonly order: EvaluationOrder;
  /** Observer is test-only, synchronous, and not part of the serialized input. */
  step(
    input: unknown,
    observe?: (frame: WitnessFrame) => unknown,
  ): WitnessFrame;
  snapshot(): InstanceSnapshot;
  reset(): void;
}
function fail(code: string, message: string): never {
  throw new EvidenceContractError(code, message);
}
function record(
  value: unknown,
  fields: readonly string[],
  code: string,
): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail(code, "plain data required");
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (
      typeof key !== "string" ||
      !fields.includes(key) ||
      !descriptor ||
      !("value" in descriptor) ||
      !descriptor.enumerable
    )
      fail(code, "unexpected or executable field");
  }
  return value as Record<string, unknown>;
}
function parseSeed(value: unknown): LegacySeed {
  const s = record(
    value,
    ["algorithm", "hash", "namespace", "sourceRevision", "input"],
    "seed",
  );
  if (
    s.algorithm !== "frozen-mulberry32" ||
    s.hash !== "fnv1a-utf16-code-units" ||
    s.namespace !== "legacy-raw" ||
    s.sourceRevision !== "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5" ||
    typeof s.input !== "string"
  )
    fail("seed", "only exact frozen raw seed input is supported");
  return Object.freeze({
    algorithm: s.algorithm,
    hash: s.hash,
    namespace: s.namespace,
    sourceRevision: s.sourceRevision,
    input: s.input,
  });
}
function parseOrder(
  definition: EvaluationDefinition,
  value: unknown,
): { order: EvaluationOrder; ids: readonly OrganId[] } {
  const o = record(value, ["kind", "organIds"], "order");
  const ids = definition.graph.nodes.map((n) => n.id);
  if (o.kind === "ordinal-organ-id") {
    if (Object.hasOwn(o, "organIds"))
      fail("order", "ordinal order takes no override");
    ids.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return { order: Object.freeze({ kind: o.kind }), ids: Object.freeze(ids) };
  }
  if (
    o.kind !== "legacy-traversal" ||
    !Array.isArray(o.organIds) ||
    Object.getPrototypeOf(o.organIds) !== Array.prototype ||
    o.organIds.length !== ids.length ||
    Reflect.ownKeys(o.organIds).length !== ids.length + 1
  )
    fail("order", "explicit complete traversal required");
  const ordered: OrganId[] = [],
    seen = new Set<string>();
  for (let i = 0; i < ids.length; i++) {
    const d = Object.getOwnPropertyDescriptor(o.organIds, String(i));
    if (
      !d ||
      !("value" in d) ||
      typeof d.value !== "string" ||
      seen.has(d.value) ||
      !ids.includes(d.value as OrganId)
    )
      fail("order", "unique existing traversal IDs required");
    seen.add(d.value);
    ordered.push(d.value as OrganId);
  }
  const frozen = Object.freeze(ordered);
  return {
    order: Object.freeze({ kind: o.kind, organIds: frozen }),
    ids: frozen,
  };
}
export function createFixtureInstance(
  definition: EvaluationDefinition,
  id: InstanceId | string,
  seedInput: unknown,
  orderInput: unknown,
): FixtureInstance {
  const instanceId = parseInstanceId(id),
    seed = parseSeed(seedInput),
    { order, ids } = parseOrder(definition, orderInput);
  let rngDraws = 0,
    frames = 0,
    elapsedSeconds: number | null = null,
    lastInput: EvaluationInput | null = null,
    busy = false;
  const guard = () => {
    if (busy) fail("reentrancy", "same instance is already evaluating");
  };
  const snapshot = (): InstanceSnapshot =>
    Object.freeze({
      definitionId: definition.definitionId,
      definitionVersion: definition.definitionVersion,
      instanceId,
      elapsedSeconds,
      rngDraws,
      frames,
      lastInput,
    });
  return Object.freeze({
    definition,
    seed,
    order,
    snapshot,
    step(
      value: unknown,
      observe?: (frame: WitnessFrame) => unknown,
    ): WitnessFrame {
      guard();
      busy = true;
      try {
        const input = parseEvaluationInput(definition, instanceId, value);
        if (elapsedSeconds === null) {
          if (input.elapsedSeconds !== 0 || input.deltaSeconds !== 0)
            fail("clock", "epoch must begin at elapsed=delta=0");
        } else {
          const delta = input.elapsedSeconds - elapsedSeconds,
            tolerance =
              1e-12 * Math.max(1, input.elapsedSeconds, elapsedSeconds);
          if (delta < 0 || Math.abs(delta - input.deltaSeconds) > tolerance)
            fail("clock", "host elapsed and delta must agree monotonically");
        }
        // Reconstruct the exact frozen stream transactionally. Bounded test witness,
        // deliberately not an optimized engine or a new RNG implementation.
        const random = seededRandom(hashString(seed.input));
        for (let i = 0; i < rngDraws; i++) random();
        const result = Object.freeze({
          frame: frames,
          input,
          draws: Object.freeze(
            ids.map((organId) => Object.freeze({ organId, value: random() })),
          ),
        });
        const observation = observe?.(result);
        if (
          observation !== null &&
          (typeof observation === "object" ||
            typeof observation === "function") &&
          "then" in observation
        )
          fail("reentrancy", "observer must finish synchronously");
        rngDraws += ids.length;
        frames++;
        elapsedSeconds = input.elapsedSeconds;
        lastInput = input;
        return result;
      } finally {
        busy = false;
      }
    },
    reset(): void {
      guard();
      rngDraws = 0;
      frames = 0;
      elapsedSeconds = null;
      lastInput = null;
    },
  });
}
