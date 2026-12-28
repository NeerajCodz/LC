/**
 * Proposed field dispositions for the frozen V1 surface contract and current-source additions.
 * Evidence-local type imports are not neutral-core runtime dependencies.
 * This is not an implemented portable sampler, identity schema or AC4 completion.
 */
import type { SpecimenSurface } from "../../../../lib/three/specimenModel";
import type { ClosedCohesion } from "../../../../lib/three/petalDynamics";

type Disposition = {
  readonly disposition:
    | "preserve-value"
    | "preserve-structured"
    | "unsupported-executable-binding"
    | "unsupported-reference-binding";
  readonly owner: string;
  readonly preserve: string;
  readonly effectiveDefault?: string | number | boolean;
  readonly units?:
    | "unresolved-source-length"
    | "authored-bloom-parameter-not-seconds"
    | "authored-solver-coefficient-not-SI";
};

export const surfaceFields = {
  tissue: {
    disposition: "preserve-value",
    owner: "species/materials",
    preserve:
      "Optional inner/guide/disc/leaf material-selection metadata including absence; not measured tissue classification.",
  },
  name: {
    disposition: "preserve-value",
    owner: "species",
    preserve:
      "Authored name, including repetition; never promote to a unique stable organ ID.",
  },
  cluster: {
    disposition: "preserve-value",
    owner: "species/placement",
    preserve:
      "Source cluster index plus source binding; not a canonical organ ID.",
  },
  role: {
    disposition: "preserve-value",
    owner: "species/materials/geometry",
    preserve:
      "Exact petal/tube/calyx/bract/banner/wing/keel/receptacle union; materials, batching and carrier selection, not identity.",
  },
  sample: {
    disposition: "unsupported-executable-binding",
    owner: "species/geometry",
    preserve:
      "Immutable source binding and actual (u,v,open)=>Vec3 signature. Portable sampler resolution is unsupported; never serialize callback code or invent replacement geometry.",
  },
  pressureSample: {
    disposition: "unsupported-executable-binding",
    owner: "species/geometry/physics",
    preserve:
      "Optional presence and distinct (u,v,open)=>Vec3 source binding. Separate authored pressure shape, not force/pressure units and not a replacement for the folded target.",
  },
  thickness: {
    disposition: "preserve-value",
    owner: "geometry/physics",
    preserve:
      "Authored length for offset skins and cage mechanics; calibration remains unknown, with no implied meter conversion.",
    units: "unresolved-source-length",
  },
  outerSide: {
    disposition: "preserve-value",
    owner: "geometry/materials",
    preserve:
      "Optional 1/-1 offset-skin tissueSide classification. Does not reverse triangle winding.",
    effectiveDefault: 1,
  },
  periodic: {
    disposition: "preserve-value",
    owner: "geometry/physics",
    preserve:
      "Optional seam topology for shell and cage; normalized nominal UV does not authorize clamping seam-derivative probes.",
    effectiveDefault: false,
  },
  flexible: {
    disposition: "preserve-value",
    owner: "physics",
    preserve:
      "Deformation/cage participation; flexible cages receive first-row pins. Absence is not flexibility.",
    effectiveDefault: false,
  },
  contactObstacle: {
    disposition: "preserve-value",
    owner: "physics",
    preserve:
      "Cage/contact participation including non-flexible obstacles, whose all rows are pinned; not a measured force or mass.",
    effectiveDefault: false,
  },
  delay: {
    disposition: "preserve-value",
    owner: "species/animation",
    preserve:
      "Authored bloom parameter with source surface ordinal phase; retain compatibility ordering rather than silently treating it as time.",
    effectiveDefault: 0,
    units: "authored-bloom-parameter-not-seconds",
  },
  compliance: {
    disposition: "preserve-value",
    owner: "physics",
    preserve:
      "Distinct authored solver coefficient, not a measured SI material constant.",
    effectiveDefault: 0.00008,
    units: "authored-solver-coefficient-not-SI",
  },
  shapeCompliance: {
    disposition: "preserve-value",
    owner: "physics",
    preserve: "Separate shape coefficient; never collapse into compliance.",
    effectiveDefault: "effective compliance * 125",
    units: "authored-solver-coefficient-not-SI",
  },
  pinMidrib: {
    disposition: "preserve-value",
    owner: "physics",
    preserve:
      "Additional center-column pins for every cage row, respecting periodic columns versus nonperiodic columns+1 stride.",
    effectiveDefault: false,
  },
  pinnedBase: {
    disposition: "preserve-value",
    owner: "species/physics",
    preserve:
      "Optional normalized-v support sleeve. For flexible cages pin 1 + floor(rows * clamp(value, 0, 1)) rows; non-flexible contact obstacles pin all rows independently. Dependent V2 physics ownership is proposed, not implemented or covered by the frozen receipt.",
    effectiveDefault: 0,
  },
  overviewColumns: {
    disposition: "preserve-value",
    owner: "geometry/LOD",
    preserve:
      "Overview-only angular override, independent of minimum sampling floor.",
    effectiveDefault: "periodic ? 24 : 6",
  },
  overviewRows: {
    disposition: "preserve-value",
    owner: "geometry/LOD",
    preserve:
      "Overview-only axial override, independent of minimum sampling floor.",
    effectiveDefault: 6,
  },
  minimumColumns: {
    disposition: "preserve-value",
    owner: "geometry/LOD",
    preserve:
      "Angular anatomical sampling floor applied after quality-tier selection; quality is not identity.",
    effectiveDefault: 0,
  },
  minimumRows: {
    disposition: "preserve-value",
    owner: "geometry/LOD",
    preserve:
      "Axial anatomical sampling floor applied after quality-tier selection.",
    effectiveDefault: 0,
  },
  cage: {
    disposition: "preserve-value",
    owner: "physics",
    preserve:
      "Optional [columns,rows] unconstrained solver selection, independent of visible shell tessellation.",
    effectiveDefault: "[3,5] when selected value is absent",
  },
  mobileCage: {
    disposition: "preserve-value",
    owner: "physics",
    preserve:
      "Optional constrained solver selection. Missing mobile value falls directly to [3,5], never to desktop cage. Constrained is not a phone-device validation.",
    effectiveDefault: "[3,5] when selected value is absent",
  },
  closedCohesion: {
    disposition: "preserve-structured",
    owner: "physics",
    preserve:
      "Optional separate authored group/release/persistent record; retain same-cluster flexible tissue and group/grid/pin/release invariants. Not botanical validation.",
  },
  cageAttachment: {
    disposition: "preserve-structured",
    owner: "species/geometry/physics",
    preserve:
      "Optional carrier object reference and UV mapping requirements; portable reference and callback resolution remain explicitly unsupported. Near-root following uses the sampled carrier grid, not simple parent transform inheritance.",
  },
} satisfies Record<keyof SpecimenSurface, Disposition>;

export const cohesionFields = {
  group: {
    disposition: "preserve-value",
    owner: "physics",
    preserve:
      "Authored nonnegative safe-integer group key, not an organ or taxon ID.",
  },
  release: {
    disposition: "preserve-value",
    owner: "physics",
    preserve:
      "Finite openness threshold in (0,1]; not elapsed time or measured anthesis.",
  },
  persistent: {
    disposition: "preserve-value",
    owner: "physics",
    preserve:
      "Optional boolean, including absence; true prevents openness-driven release.",
    effectiveDefault: false,
  },
} satisfies Record<keyof ClosedCohesion, Disposition>;

export const attachmentFields = {
  surface: {
    disposition: "unsupported-reference-binding",
    owner: "species/geometry/physics",
    preserve:
      "Source object-identity reference to actual same-model/same-cluster flexible carrier. Future explicit identity mapping required; source ordinal/name is not automatically a stable ID.",
  },
  uv: {
    disposition: "unsupported-executable-binding",
    owner: "species/geometry",
    preserve:
      "Source (u,v)=>[u,v] mapping binding; portable resolution unsupported, callback never serialized.",
  },
} satisfies Record<
  keyof NonNullable<SpecimenSurface["cageAttachment"]>,
  Disposition
>;

export const cageSelection = {
  rule: "(constrained ? mobileCage : cage) ?? [3,5]",
  default: [3, 5],
  missingMobileUsesDesktop: false,
} as const;
export const samplingPolicy = {
  domain: "nominal-normalized-UV",
  periodicDerivativeProbe: 0.0001,
  clampPeriodicU: false,
  note: "Frozen shell probes u minus/plus 0.0001; periodic sampling must accommodate the seam probe. This does not promise arbitrary unbounded UV support.",
} as const;
export const evidenceScope = {
  frozenRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
  covered:
    "Historical frozen receipt: SpecimenSurface23 + ClosedCohesion3 + cageAttachment2 field accounting and bounded CPU metadata controls. Current-source pinnedBase is accounted for separately; the frozen receipt has not been rerun for it.",
  unresolved: [
    "portable sampler/reference binding",
    "SpecimenOrgan fields",
    "mesh attributes",
    "material schema",
    "motion/instance data",
    "bounds/anchors/provenance schema",
    "calibration",
    "cross-adapter parity",
    "rights and release review",
  ],
  claims: {
    portableAPI: false,
    cleanCoreRuntime: false,
    completeAC4: false,
    completeCORE001: false,
    gpuOrBrowser: false,
  },
} as const;
