/** Evidence-local CORE-001 contract consumer, not a package export or plant evaluator. */
import { parseOrganGraph, parseInstanceId } from "@lc/core/preview";
import type {
  OrganGraph,
  OrganId,
  InstanceId,
  LocalFrame,
} from "@lc/core/preview";
export type {
  OrganGraph,
  OrganId,
  InstanceId,
  LocalFrame,
  CoordinateSpace,
} from "@lc/core/preview";
declare const definitionIdBrand: unique symbol;
export type DefinitionId = string & { readonly [definitionIdBrand]: true };
export type SourceLocator = Readonly<{
  revision: string;
  path: string;
  sha256: string;
}>;
export interface EvaluationDefinition {
  readonly contractVersion: "lc-evaluation-1";
  readonly definitionId: DefinitionId;
  readonly definitionVersion: string;
  readonly source: SourceLocator | null;
  readonly graph: OrganGraph;
}
export type AuthoredStage = "bud" | "opening" | "open" | "closing";
export interface OrganPose {
  readonly organId: OrganId;
  readonly frame: LocalFrame;
}
export interface PoseConstraint extends OrganPose {
  readonly kind: "lock-local-pose";
}
export interface EvaluationInput {
  readonly contractVersion: "lc-evaluation-1";
  readonly definitionId: DefinitionId;
  readonly definitionVersion: string;
  readonly instanceId: InstanceId;
  readonly elapsedSeconds: number;
  readonly deltaSeconds: number;
  readonly stage: AuthoredStage;
  readonly bloom: number;
  readonly growth: number;
  readonly poses: readonly OrganPose[];
  readonly constraints: readonly PoseConstraint[];
}
/** No canonical namespace derivation is implemented or implied by this version. */
export interface LegacySeed {
  readonly algorithm: "frozen-mulberry32";
  readonly hash: "fnv1a-utf16-code-units";
  readonly namespace: "legacy-raw";
  readonly sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
  readonly input: string;
}
export type EvaluationOrder =
  | Readonly<{ kind: "ordinal-organ-id" }>
  | Readonly<{ kind: "legacy-traversal"; organIds: readonly OrganId[] }>;
/** Host-owned isolated state. RNG cursor is a witness count, not biological time. */
export interface InstanceSnapshot {
  readonly definitionId: DefinitionId;
  readonly definitionVersion: string;
  readonly instanceId: InstanceId;
  readonly elapsedSeconds: number | null;
  readonly rngDraws: number;
  readonly frames: number;
  readonly lastInput: EvaluationInput | null;
}
export class EvidenceContractError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "EvidenceContractError";
    this.code = code;
  }
}
function fail(code: string, message: string): never {
  throw new EvidenceContractError(code, message);
}
function object(
  x: unknown,
  fields: readonly string[],
  code: string,
): Record<string, unknown> {
  if (
    x === null ||
    typeof x !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(x))
  )
    fail(code, "plain data object required");
  for (const key of Reflect.ownKeys(x)) {
    const d = Object.getOwnPropertyDescriptor(x, key);
    if (
      typeof key !== "string" ||
      !fields.includes(key) ||
      !d ||
      !("value" in d) ||
      !d.enumerable
    )
      fail(code, "unexpected or executable field");
  }
  return x as Record<string, unknown>;
}
function array(x: unknown, code: string): unknown[] {
  if (!Array.isArray(x) || Object.getPrototypeOf(x) !== Array.prototype)
    fail(code, "plain dense array required");
  for (let i = 0; i < x.length; i++) {
    const d = Object.getOwnPropertyDescriptor(x, String(i));
    if (!d || !("value" in d)) fail(code, "own array data required");
  }
  if (Reflect.ownKeys(x).length !== x.length + 1)
    fail(code, "unexpected array field");
  return x;
}
function nonempty(x: unknown, code: string): string {
  if (
    typeof x !== "string" ||
    !x ||
    x.trim() !== x ||
    /[\u0000-\u001f\u007f]/u.test(x)
  )
    fail(code, "nonempty identity required");
  return x;
}
function finite(x: unknown, code: string): number {
  if (typeof x !== "number" || !Number.isFinite(x))
    fail(code, "finite number required");
  return x;
}
function localFrame(x: unknown, code: string): LocalFrame {
  const v = object(x, ["translation", "rotationXYZW"], code);
  const t = array(v.translation, code).map((n) => finite(n, code)),
    q = array(v.rotationXYZW, code).map((n) => finite(n, code));
  if (
    t.length !== 3 ||
    q.length !== 4 ||
    Math.abs(Math.hypot(...q) - 1) > 1e-10
  )
    fail(code, "three-vector and unit XYZW quaternion required");
  return Object.freeze({
    translation: Object.freeze(t) as unknown as LocalFrame["translation"],
    rotationXYZW: Object.freeze(q) as unknown as LocalFrame["rotationXYZW"],
  });
}
export function defineEvaluation(input: unknown): EvaluationDefinition {
  const v = object(
    input,
    ["contractVersion", "definitionId", "definitionVersion", "source", "graph"],
    "definition",
  );
  if (v.contractVersion !== "lc-evaluation-1")
    fail("definition", "unsupported contract version");
  const definitionId = nonempty(v.definitionId, "definition") as DefinitionId,
    definitionVersion = nonempty(v.definitionVersion, "definition");
  const graph = parseOrganGraph(v.graph);
  let source: SourceLocator | null = null;
  if (graph.calibration.status === "unknown") {
    const r = object(v.source, ["revision", "path", "sha256"], "provenance");
    if (
      typeof r.revision !== "string" ||
      !/^[a-f0-9]{40}$/.test(r.revision) ||
      typeof r.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(r.sha256) ||
      typeof r.path !== "string" ||
      !/^[A-Za-z0-9_./-]+$/.test(r.path) ||
      r.path.startsWith("/") ||
      r.path.split("/").some((p) => p === ".." || p === "." || !p) ||
      graph.calibration.sourceReference !== `${r.revision}:${r.path}`
    )
      fail("provenance", "exact source-bound legacy locator required");
    source = Object.freeze({
      revision: r.revision,
      path: r.path,
      sha256: r.sha256,
    });
  } else if (v.source !== null)
    fail("provenance", "synthetic coordinates are not source calibration");
  return Object.freeze({
    contractVersion: "lc-evaluation-1",
    definitionId,
    definitionVersion,
    source,
    graph,
  });
}
export function parseEvaluationInput(
  definition: EvaluationDefinition,
  instance: InstanceId | string,
  input: unknown,
): EvaluationInput {
  const v = object(
    input,
    [
      "contractVersion",
      "definitionId",
      "definitionVersion",
      "instanceId",
      "elapsedSeconds",
      "deltaSeconds",
      "stage",
      "bloom",
      "growth",
      "poses",
      "constraints",
    ],
    "input",
  );
  const instanceId = parseInstanceId(instance);
  if (
    v.contractVersion !== "lc-evaluation-1" ||
    v.definitionId !== definition.definitionId ||
    v.definitionVersion !== definition.definitionVersion ||
    v.instanceId !== instanceId
  )
    fail("input", "definition/version/instance mismatch");
  const elapsedSeconds = finite(v.elapsedSeconds, "input"),
    deltaSeconds = finite(v.deltaSeconds, "input"),
    bloom = finite(v.bloom, "input"),
    growth = finite(v.growth, "input");
  if (
    elapsedSeconds < 0 ||
    deltaSeconds < 0 ||
    bloom < 0 ||
    bloom > 1 ||
    growth < 0 ||
    growth > 1 ||
    !["bud", "opening", "open", "closing"].includes(v.stage as string)
  )
    fail("input", "unsupported host target range/stage");
  const nodes = new Map(definition.graph.nodes.map((n) => [n.id, n]));
  const parseRows = (
    value: unknown,
    locked: boolean,
  ): (OrganPose | PoseConstraint)[] => {
    const code = locked ? "constraint" : "pose",
      seen = new Set<string>();
    return array(value, code)
      .map((row) => {
        const r = object(
          row,
          locked ? ["kind", "organId", "frame"] : ["organId", "frame"],
          code,
        );
        if (
          typeof r.organId !== "string" ||
          !nodes.has(r.organId as OrganId) ||
          seen.has(r.organId) ||
          (locked && r.kind !== "lock-local-pose")
        )
          fail(code, "unique existing organ and supported lock required");
        seen.add(r.organId);
        const organId = r.organId as OrganId,
          frame = localFrame(r.frame, code);
        if (
          definition.graph.origin === "rooted" &&
          nodes.get(organId)!.parent === null &&
          frame.translation.some((n) => n !== 0)
        )
          fail(code, "rooted planting origin cannot shift");
        return Object.freeze(
          locked
            ? { kind: "lock-local-pose" as const, organId, frame }
            : { organId, frame },
        );
      })
      .sort((a, b) =>
        a.organId < b.organId ? -1 : a.organId > b.organId ? 1 : 0,
      );
  };
  const poses = parseRows(v.poses, false) as OrganPose[],
    constraints = parseRows(v.constraints, true) as PoseConstraint[];
  for (const lock of constraints) {
    const pose = poses.find((p) => p.organId === lock.organId);
    if (pose && JSON.stringify(pose.frame) !== JSON.stringify(lock.frame))
      fail(
        "constraint",
        "pose conflicts with explicit lock; no solver inferred",
      );
  }
  return Object.freeze({
    contractVersion: "lc-evaluation-1",
    definitionId: definition.definitionId,
    definitionVersion: definition.definitionVersion,
    instanceId,
    elapsedSeconds,
    deltaSeconds,
    stage: v.stage as AuthoredStage,
    bloom,
    growth,
    poses: Object.freeze(poses),
    constraints: Object.freeze(constraints),
  });
}
