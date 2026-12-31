export type CandidateQualityScope = "runtime" | "production";

type QualityIdByScope = {
  runtime: "overview" | "low" | "medium" | "high" | "ultra";
  production: "cinematic" | "master";
};

export type CandidateQualityId<Scope extends CandidateQualityScope> =
  QualityIdByScope[Scope];

type QualityDimensions = {
  geometry:
    | "sealed-major-organs"
    | "adaptive-anatomical-floors"
    | "per-organ-detail"
    | "fine-visible-anatomy"
    | "macro-geometry-and-displacement"
    | "full-evaluated-detail"
    | "editable-high-precision";
  textures:
    | "shared-filtered-fields"
    | "filtered-organ-maps"
    | "per-organ-texel-density"
    | "view-relevant-detail"
    | "selective-tiles-or-streaming"
    | "offline-detail-maps"
    | "editable-high-precision-fields";
  physics:
    | "ambient-bounded-shared-contact"
    | "limited-focused-contact"
    | "selective-contact"
    | "detailed-focused-contact"
    | "higher-resolution-cages-when-verified"
    | "offline-simulation"
    | "editable-evidence-justified-solver";
  rendering:
    | "realtime-distant-tissue"
    | "realtime-mobile-tissue"
    | "realtime-portable-pbr"
    | "realtime-advanced-tissue"
    | "realtime-macro-tissue"
    | "offline-macro-shading"
    | "offline-reference-shading";
  animation:
    | "rooted-ambient"
    | "simple-bloom"
    | "standard-lifecycle"
    | "interactive-lifecycle"
    | "rig-and-baked-caches"
    | "editable-lifecycle";
  distribution:
    | "shared-runtime-resources"
    | "constrained-runtime-delivery"
    | "portable-runtime-derivative"
    | "focused-runtime-derivative"
    | "selective-streaming-derivative"
    | "offline-production-derivative"
    | "immutable-master-revision";
};

type ValidationRequirements = Readonly<{
  status: "unvalidated";
  source: "immutable-reviewed-revision";
  master: "immutable-reviewed-revision" | "independent-review-before-lock";
  anatomy: "required-organs-and-landmarks";
  comparison:
    | "master-in-declared-views-and-poses"
    | "source-evidence-in-reference-views-and-poses";
}>;

type ScopedPolicy<
  Scope extends CandidateQualityScope,
  Id extends CandidateQualityId<Scope> = CandidateQualityId<Scope>,
> = Readonly<
  QualityDimensions & {
    id: Id;
    scope: Scope;
    revision: 1;
    validation: ValidationRequirements;
  }
>;

export type CandidateQualityPolicy =
  ScopedPolicy<"runtime"> | ScopedPolicy<"production">;

type PolicySet<Scope extends CandidateQualityScope> = {
  readonly [Id in CandidateQualityId<Scope>]: ScopedPolicy<Scope, Id>;
};

const DERIVATIVE_VALIDATION = Object.freeze({
  status: "unvalidated",
  source: "immutable-reviewed-revision",
  master: "immutable-reviewed-revision",
  anatomy: "required-organs-and-landmarks",
  comparison: "master-in-declared-views-and-poses",
} satisfies ValidationRequirements);

const MASTER_VALIDATION = Object.freeze({
  status: "unvalidated",
  source: "immutable-reviewed-revision",
  master: "independent-review-before-lock",
  anatomy: "required-organs-and-landmarks",
  comparison: "source-evidence-in-reference-views-and-poses",
} satisfies ValidationRequirements);

function definePolicy<
  Scope extends CandidateQualityScope,
  Id extends CandidateQualityId<Scope>,
>(
  id: Id,
  scope: Scope,
  dimensions: QualityDimensions,
  validation: ValidationRequirements,
): ScopedPolicy<Scope, Id> {
  return Object.freeze({ ...dimensions, id, scope, revision: 1, validation });
}

const RUNTIME_POLICIES = {
  overview: definePolicy(
    "overview",
    "runtime",
    {
      geometry: "sealed-major-organs",
      textures: "shared-filtered-fields",
      physics: "ambient-bounded-shared-contact",
      rendering: "realtime-distant-tissue",
      animation: "rooted-ambient",
      distribution: "shared-runtime-resources",
    },
    DERIVATIVE_VALIDATION,
  ),
  low: definePolicy(
    "low",
    "runtime",
    {
      geometry: "adaptive-anatomical-floors",
      textures: "filtered-organ-maps",
      physics: "limited-focused-contact",
      rendering: "realtime-mobile-tissue",
      animation: "simple-bloom",
      distribution: "constrained-runtime-delivery",
    },
    DERIVATIVE_VALIDATION,
  ),
  medium: definePolicy(
    "medium",
    "runtime",
    {
      geometry: "per-organ-detail",
      textures: "per-organ-texel-density",
      physics: "selective-contact",
      rendering: "realtime-portable-pbr",
      animation: "standard-lifecycle",
      distribution: "portable-runtime-derivative",
    },
    DERIVATIVE_VALIDATION,
  ),
  high: definePolicy(
    "high",
    "runtime",
    {
      geometry: "fine-visible-anatomy",
      textures: "view-relevant-detail",
      physics: "detailed-focused-contact",
      rendering: "realtime-advanced-tissue",
      animation: "interactive-lifecycle",
      distribution: "focused-runtime-derivative",
    },
    DERIVATIVE_VALIDATION,
  ),
  ultra: definePolicy(
    "ultra",
    "runtime",
    {
      geometry: "macro-geometry-and-displacement",
      textures: "selective-tiles-or-streaming",
      physics: "higher-resolution-cages-when-verified",
      rendering: "realtime-macro-tissue",
      animation: "interactive-lifecycle",
      distribution: "selective-streaming-derivative",
    },
    DERIVATIVE_VALIDATION,
  ),
} satisfies PolicySet<"runtime">;

const PRODUCTION_POLICIES = {
  cinematic: definePolicy(
    "cinematic",
    "production",
    {
      geometry: "full-evaluated-detail",
      textures: "offline-detail-maps",
      physics: "offline-simulation",
      rendering: "offline-macro-shading",
      animation: "rig-and-baked-caches",
      distribution: "offline-production-derivative",
    },
    DERIVATIVE_VALIDATION,
  ),
  master: definePolicy(
    "master",
    "production",
    {
      geometry: "editable-high-precision",
      textures: "editable-high-precision-fields",
      physics: "editable-evidence-justified-solver",
      rendering: "offline-reference-shading",
      animation: "editable-lifecycle",
      distribution: "immutable-master-revision",
    },
    MASTER_VALIDATION,
  ),
} satisfies PolicySet<"production">;

function hasTier<Policies extends object>(
  policies: Policies,
  id: string,
): id is keyof Policies & string {
  return Object.hasOwn(policies, id);
}

/** Select an exact candidate policy, not a measured budget or a fidelity fallback. */
export function getCandidateQualityPolicy<
  Id extends CandidateQualityId<"runtime">,
>(id: Id, scope: "runtime"): ScopedPolicy<"runtime", Id>;
export function getCandidateQualityPolicy<
  Id extends CandidateQualityId<"production">,
>(id: Id, scope: "production"): ScopedPolicy<"production", Id>;
export function getCandidateQualityPolicy(
  id: unknown,
  scope: unknown,
): CandidateQualityPolicy {
  if (scope !== "runtime" && scope !== "production") {
    throw new RangeError(
      'Candidate quality scope must be "runtime" or "production"',
    );
  }
  if (typeof id !== "string") {
    throw new TypeError("Candidate quality tier must be a string");
  }

  if (scope === "runtime" && hasTier(RUNTIME_POLICIES, id)) {
    return RUNTIME_POLICIES[id];
  }
  if (scope === "production" && hasTier(PRODUCTION_POLICIES, id)) {
    return PRODUCTION_POLICIES[id];
  }
  throw new RangeError(`Unknown ${scope} candidate quality tier: ${id}`);
}
