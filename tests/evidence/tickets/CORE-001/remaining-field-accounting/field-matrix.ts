/** Evidence-only dispositions. This is not a portable runtime or adopted API. */
import type {
  FlowerProps,
  PetalProfile,
  PetalLayer,
  FlowerStructure,
} from "../../../../../lib/flowers/types";
import type {
  SpecimenOrgan,
  SpecimenCluster,
  SpecimenModel,
  SpecimenInstancePose,
  SpecimenInstanceGroup,
} from "../../../../../lib/three/specimenModel";
import type { PetalPalette } from "../../../../../lib/flowers/palettes";

type FieldDisposition = {
  disposition:
    | "preserve-value"
    | "preserve-structured"
    | "host-control"
    | "adapter-owned"
    | "unsupported-executable-binding";
  owner:
    | "catalog"
    | "geometry"
    | "materials"
    | "motion"
    | "placement"
    | "host"
    | "renderer-adapter";
  units:
    | "not-applicable"
    | "unresolved-source-length"
    | "authored-coefficient"
    | "dimensionless"
    | "radians"
    | "count"
    | "color-input"
    | "source-index-not-id"
    | "authored-bloom-parameter-not-seconds";
  preserve: string;
  evidence: keyof typeof sourceReferences;
};
const r = (
  disposition: FieldDisposition["disposition"],
  owner: FieldDisposition["owner"],
  units: FieldDisposition["units"],
  preserve: string,
  evidence: FieldDisposition["evidence"],
): FieldDisposition => ({ disposition, owner, units, preserve, evidence });
export const sourceReferences = {
  types: {
    path: "lib/flowers/types.ts",
    symbols: ["FlowerProps", "PetalProfile", "PetalLayer", "FlowerStructure"],
  },
  plant: {
    path: "components/flowers/FlowerPlant.tsx",
    symbols: ["FlowerPlant"],
  },
  garden: {
    path: "lib/flowers/garden.ts",
    symbols: ["plantingEnvelope", "arrangePlantings"],
  },
  whorl: { path: "components/flowers/PetalWhorl.tsx", symbols: ["PetalWhorl"] },
  core: {
    path: "components/flowers/FlowerCore.tsx",
    symbols: ["FlowerCore", "StandardCore"],
  },
  geometry: { path: "lib/three/geometry.ts", symbols: ["createPetalGeometry"] },
  model: {
    path: "lib/three/specimenModel.ts",
    symbols: [
      "specimenOrganGeometry",
      "specimenOrganParts",
      "specimenOrganFollowsBloom",
      "specimenSurfaceBatching",
      "specimenClusterPoint",
    ],
  },
  shell: {
    path: "lib/three/parametricShell.ts",
    symbols: ["createParametricShell"],
  },
  tube: { path: "lib/three/organicTube.ts", symbols: ["createOrganicTube"] },
  surfaceBatch: {
    path: "lib/three/surfaceBatch.ts",
    symbols: ["createSurfaceBatch", "bindSurfaceBatch"],
  },
  organBatch: {
    path: "lib/three/organBatch.ts",
    symbols: [
      "createOrganBatch",
      "organBatchGroups",
      "createOrganBatchMaterials",
    ],
  },
  instances: {
    path: "lib/three/floretInstances.ts",
    symbols: ["specimenInstanceGeometry", "updateFloretInstances"],
  },
  assembly: {
    path: "components/flowers/SpecimenAssembly.tsx",
    symbols: ["SpecimenAssembly"],
  },
  wind: {
    path: "lib/flowers/wind.ts",
    symbols: ["freeStemLength", "flowerEnvelope"],
  },
  framing: {
    path: "lib/flowers/framing.ts",
    symbols: [
      "flowerHeadTarget",
      "flowerPortraitPose",
      "flowerCameraElevation",
    ],
  },
  palette: { path: "lib/flowers/palettes.ts", symbols: ["PetalPalette"] },
  materials: {
    path: "lib/three/materials.ts",
    symbols: ["createPetalMaterial"],
  },
  specimenMaterials: {
    path: "lib/three/specimenMaterials.ts",
    symbols: ["createSpecimenMaterial"],
  },
} as const;

export const flowerProps = {
  type: r(
    "preserve-value",
    "catalog",
    "not-applicable",
    "Retain the exact catalog slug; it is lookup, not stable organ identity or taxonomy.",
    "types",
  ),
  color: r(
    "preserve-value",
    "materials",
    "color-input",
    "Retain optional authored override and absence; palette/role consumers decide fallback.",
    "plant",
  ),
  bloom: r(
    "preserve-value",
    "motion",
    "authored-coefficient",
    "Explicit target bloom, default1 in FlowerPlant; not biological time or a serialized callback.",
    "plant",
  ),
  growth: r(
    "preserve-value",
    "motion",
    "authored-coefficient",
    "Explicit target growth, default1; retained state/entrance interpolation remains separate.",
    "plant",
  ),
  scale: r(
    "preserve-value",
    "placement",
    "dimensionless",
    "Uniform placement multiplier, default1; never invent source-to-meter calibration.",
    "plant",
  ),
  position: r(
    "preserve-value",
    "placement",
    "unresolved-source-length",
    "Default[0,0,0]; root versus head interpretation depends on rooted, not a changed vector unit.",
    "plant",
  ),
  rooted: r(
    "preserve-value",
    "placement",
    "not-applicable",
    "Defaultfalse; true fixes planting-point interpretation and adds authored stem-length head offset.",
    "plant",
  ),
  rotation: r(
    "preserve-value",
    "placement",
    "radians",
    "Default[0,0,0] Euler placement; preserve order and distinguish from local organ sectionRoll.",
    "plant",
  ),
  interactive: r(
    "host-control",
    "host",
    "not-applicable",
    "Defaultfalse; host pointer interaction policy, not a geometry property.",
    "plant",
  ),
  animationSpeed: r(
    "preserve-value",
    "motion",
    "authored-coefficient",
    "Default1; scales host elapsed evolution/damping, not a measured frequency or force.",
    "plant",
  ),
  animateEntrance: r(
    "host-control",
    "host",
    "not-applicable",
    "Defaulttrue; mount/entrance policy separate from target bloom/growth and instance identity.",
    "plant",
  ),
  windStrength: r(
    "preserve-value",
    "motion",
    "authored-coefficient",
    "Default1; authored wind-response input, not SI wind speed or calibrated material behavior.",
    "plant",
  ),
  cursorStrength: r(
    "host-control",
    "host",
    "authored-coefficient",
    "Default1; pointer coupling strength stays at host interaction boundary.",
    "plant",
  ),
  hovered: r(
    "host-control",
    "host",
    "not-applicable",
    "Defaultfalse; transient host hover state affects target presentation, never definition identity.",
    "plant",
  ),
  stem: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Defaulttrue; authored structural visibility request, not permission to drop anatomy in migration.",
    "plant",
  ),
  leaves: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Defaulttrue; authored foliage visibility request passed into species/organ construction.",
    "plant",
  ),
  quality: r(
    "adapter-owned",
    "renderer-adapter",
    "not-applicable",
    "Defaulthigh; preserve overview/low/medium/high/ultra sampling policy without making LOD identity.",
    "plant",
  ),
  physics: r(
    "host-control",
    "host",
    "not-applicable",
    "Defaultambient; detailed opts into focused contact scheduling and disables ambient batching.",
    "model",
  ),
  reducedMotion: r(
    "host-control",
    "host",
    "not-applicable",
    "Defaultfalse; preserve accessibility input and authored motion suppression; not a new static asset.",
    "plant",
  ),
  paused: r(
    "host-control",
    "host",
    "not-applicable",
    "Defaultfalse; host scheduling input distinct from resetting an instance or shared definitions.",
    "plant",
  ),
  pulse: r(
    "host-control",
    "host",
    "authored-coefficient",
    "Default0; transient interaction signal, not a unit of physical impulse.",
    "plant",
  ),
  pulseSerial: r(
    "host-control",
    "host",
    "count",
    "Default0; explicit accessible pulse/reset action serial, independent of ordinary clicks.",
    "plant",
  ),
  onHover: r(
    "unsupported-executable-binding",
    "host",
    "not-applicable",
    "Host callback(hovered:boolean); retain external binding requirement, never serialize function code.",
    "types",
  ),
  onClick: r(
    "unsupported-executable-binding",
    "host",
    "not-applicable",
    "Host callback(); retain external binding requirement, not a portable core effect or callback body.",
    "types",
  ),
} satisfies Record<keyof FlowerProps, FieldDisposition>;

export const petalProfile = {
  length: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Authored petal length drives open/folded geometry and sampling ratio; no meter inference.",
    "geometry",
  ),
  width: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Authored transverse extent and sampling ratio; keep independent from length and taper.",
    "geometry",
  ),
  cup: r(
    "preserve-value",
    "geometry",
    "authored-coefficient",
    "Authored open-profile curvature coefficient multiplied by length, not measured curvature.",
    "geometry",
  ),
  curl: r(
    "preserve-value",
    "geometry",
    "authored-coefficient",
    "Retain branch-specific coefficient use: length-scaled on blade, direct displacement in wrap branch; no universal SI unit.",
    "geometry",
  ),
  edge: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Open edge displacement amplitude, distinct from edge topology and color.",
    "geometry",
  ),
  ripple: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Authored additive ruffle displacement in source coordinates; preserve seeded phase.",
    "geometry",
  ),
  twist: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Additive z displacement coefficient in the blade formula; NOT an Euler/tangent angle.",
    "geometry",
  ),
  taper: r(
    "preserve-value",
    "geometry",
    "authored-coefficient",
    "Envelope exponent controlling shape, not a length or number of organs.",
    "geometry",
  ),
  thickness: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Offset along computed normals for both open and folded surfaces; not opacity.",
    "geometry",
  ),
  notch: r(
    "preserve-value",
    "geometry",
    "authored-coefficient",
    "Optional tip-reduction coefficient inside length-scaled expression; missing0.",
    "geometry",
  ),
  spots: r(
    "preserve-value",
    "materials",
    "authored-coefficient",
    "Optional shader pigmentation strength passed to material, not geometry or integer spot count.",
    "whorl",
  ),
  roundness: r(
    "preserve-value",
    "geometry",
    "authored-coefficient",
    "Optional envelope/ruffle coefficient, missing0; retain interaction with tip shape.",
    "geometry",
  ),
  wrapAngle: r(
    "preserve-value",
    "geometry",
    "radians",
    "Truthy value selects wrapped tepal path with sin/cos(u*wrapAngle); not global rotation.",
    "geometry",
  ),
  crinkle: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Optional additive local displacement amplitude, missing0; preserve seeded phase.",
    "geometry",
  ),
  foldWrap: r(
    "preserve-value",
    "geometry",
    "radians",
    "Folded-surface angular span in sin/cos, missing1.13; separate from open wrapAngle.",
    "geometry",
  ),
  basalLobes: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Optional basal envelope branch; absence false, not an organ identity or lobe count.",
    "geometry",
  ),
  marginTeeth: r(
    "preserve-value",
    "geometry",
    "count",
    "Authored margin repeat count also raises row sampling floor; missing0.",
    "geometry",
  ),
  marginDepth: r(
    "preserve-value",
    "geometry",
    "authored-coefficient",
    "Optional multiplicative tooth depth, missing0; not source length or tessellation count.",
    "geometry",
  ),
  lobes: r(
    "preserve-value",
    "geometry",
    "authored-coefficient",
    "Margin modulation AMPLITUDE at fixed source frequency; not an integer botanical lobe count.",
    "geometry",
  ),
} satisfies Record<keyof PetalProfile, FieldDisposition>;

export const petalLayer = {
  count: r(
    "preserve-value",
    "geometry",
    "count",
    "Retain authored petal multiplicity and source traversal; quality does not redefine identity.",
    "whorl",
  ),
  radius: r(
    "preserve-value",
    "placement",
    "unresolved-source-length",
    "Authored radial insertion offset, independent from petal profile width or scale.",
    "whorl",
  ),
  height: r(
    "preserve-value",
    "placement",
    "unresolved-source-length",
    "Authored local vertical insertion, not a rooted/world coordinate.",
    "whorl",
  ),
  angle: r(
    "preserve-value",
    "placement",
    "radians",
    "Authored petal tilt used in local placement; distinct from azimuth offset.",
    "whorl",
  ),
  offset: r(
    "preserve-value",
    "placement",
    "radians",
    "Optional azimuth offset, missing0; preserve seeded perturbation and ordinal distribution.",
    "whorl",
  ),
  delay: r(
    "preserve-value",
    "motion",
    "authored-bloom-parameter-not-seconds",
    "Optional petalOpenness delay, missing0; retain phase behavior without converting to seconds.",
    "whorl",
  ),
  variation: r(
    "preserve-value",
    "geometry",
    "dimensionless",
    "Seeded length multiplier variation, missing0.15; do not reseed or reorder implicitly.",
    "whorl",
  ),
  color: r(
    "preserve-value",
    "materials",
    "color-input",
    "Optional layer override takes precedence over flower color and disables supplied palette.",
    "whorl",
  ),
  profile: r(
    "preserve-structured",
    "geometry",
    "not-applicable",
    "Retain all19 profile members through the separate exhaustive profile map.",
    "types",
  ),
} satisfies Record<keyof PetalLayer, FieldDisposition>;

export const flowerStructure = {
  layers: r(
    "preserve-structured",
    "geometry",
    "not-applicable",
    "Ordered layer definitions; traversal contributes to legacy seed namespaces.",
    "plant",
  ),
  headRadius: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Conservative head-relative nonradial envelope input, not full-plant or camera radius.",
    "wind",
  ),
  plantingRadius: r(
    "preserve-value",
    "placement",
    "unresolved-source-length",
    "Optional horizontal foliage clearance for initial garden placement. Preserve presence separately from value: missing contributes 0 to max(head envelope, radius), but presence also selects height-independent overlap. Not a runtime head collider; dependent V2 placement ownership remains proposed, not implemented or historically verified.",
    "garden",
  ),
  headCenter: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Head-relative anatomical target; transform through head tilt/stem origin, not rooted coordinates.",
    "framing",
  ),
  portraitBounds: r(
    "preserve-structured",
    "geometry",
    "not-applicable",
    "Full-plant min/max relative to head insertion, not world bounds or raw camera settings.",
    "framing",
  ),
  previewScale: r(
    "host-control",
    "host",
    "dimensionless",
    "Authored extra preview camera distance; not specimen geometry scale or calibration.",
    "types",
  ),
  cameraElevation: r(
    "host-control",
    "host",
    "radians",
    "Preferred camera elevation except low side diagnostics; not an anatomical orientation.",
    "framing",
  ),
  airbornePollen: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Retain authored declaration about included pollen; no inferred executable release system.",
    "types",
  ),
  simulatedSurfaces: r(
    "adapter-owned",
    "renderer-adapter",
    "not-applicable",
    "Host persistent picking-envelope hint for displaced shells; not neutral surface simulation.",
    "plant",
  ),
  center: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Retain exact none/seeds/pod/stamens/column/florets construction variant.",
    "core",
  ),
  centerRadius: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Authored central organ extent with variant-specific interpretation, not measured biology.",
    "core",
  ),
  centerHeight: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Authored central organ height passed to construction, separate from plant/head offset.",
    "core",
  ),
  stamenCount: r(
    "preserve-value",
    "geometry",
    "count",
    "Optional explicit reproductive multiplicity; absent value keeps variant-dependent source fallback.",
    "core",
  ),
  stamenLength: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Optional authored length; StandardCore fallback0.46 is source-local, not meters.",
    "core",
  ),
  antherColor: r(
    "preserve-value",
    "materials",
    "color-input",
    "Optional reproductive pigment input, separate from generic flower/layer palette.",
    "core",
  ),
  stemLength: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Authored stem extent also controls root/head offset and free length; not SI calibrated.",
    "plant",
  ),
  stemRadius: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Authored stem thickness, separate from length and head bounds.",
    "types",
  ),
  supportHeight: r(
    "preserve-value",
    "motion",
    "dimensionless",
    "Optional root0-to-head1 fixed-support fraction, not world height; free length retains source minimum.",
    "wind",
  ),
  calyx: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Optional default calyx selection; false suppresses shared calyx when dedicated organs own it.",
    "plant",
  ),
  leafShape: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Retain serrated/broad/lance/round/needle authored construction class, not taxonomy.",
    "types",
  ),
  leafCount: r(
    "preserve-value",
    "geometry",
    "count",
    "Authored foliage multiplicity; no permission to lower anatomy for a cheaper tier.",
    "types",
  ),
  headTilt: r(
    "preserve-value",
    "placement",
    "radians",
    "Authored head x-axis tilt about insertion; retain fixed rooted shoot and bounds interpretation.",
    "plant",
  ),
  roughness: r(
    "preserve-value",
    "materials",
    "authored-coefficient",
    "Artist material input passed to petal material; not calibrated optical measurement.",
    "whorl",
  ),
  sheen: r(
    "preserve-value",
    "materials",
    "authored-coefficient",
    "Artist input to material conversion, not direct measured scattering or universal engine value.",
    "materials",
  ),
  blossoms: r(
    "preserve-structured",
    "placement",
    "not-applicable",
    "Optional ordered branch/blossom placement; absent single identity blossom; traversal affects seeds.",
    "plant",
  ),
} satisfies Record<keyof FlowerStructure, FieldDisposition>;

export const specimenOrgan = {
  fine: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Fine-organ LOD filter uses original global organ ordinal; do not silently reindex before filtering.",
    "model",
  ),
  overviewSides: r(
    "preserve-value",
    "geometry",
    "count",
    "Explicit distant cross-section sides; default4. Axial sample count remains based on carrier points.",
    "model",
  ),
  bloomMorph: r(
    "preserve-value",
    "motion",
    "not-applicable",
    "Explicit membership overrides name heuristic even when false; not just presence of folded geometry.",
    "model",
  ),
  cluster: r(
    "preserve-value",
    "placement",
    "source-index-not-id",
    "Source cluster membership index must retain binding until mapped to stable identity.",
    "model",
  ),
  name: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Authored label also drives legacy bloom heuristic when unspecified; not stable ID or taxonomy.",
    "model",
  ),
  points: r(
    "preserve-structured",
    "geometry",
    "unresolved-source-length",
    "Ordered open carrier points; preserve transported frame and path, not flattened world transforms.",
    "tube",
  ),
  foldedPoints: r(
    "preserve-structured",
    "geometry",
    "unresolved-source-length",
    "Optional independent folded carrier points produce matched position AND normal targets.",
    "model",
  ),
  foldedRadius: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Optional folded radial extent defaults to open radius; also rescales folded distal radius.",
    "model",
  ),
  radius: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Open carrier radius; retain relation to endRadius and foldedRadius without source calibration.",
    "model",
  ),
  endRadius: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Optional open distal radius defaults0.6*radius; folded distal radius scales by effective folded/open radius.",
    "model",
  ),
  color: r(
    "preserve-value",
    "materials",
    "color-input",
    "Authored proximal pigment converted by Three to vertex color; not a portable shader object.",
    "tube",
  ),
  tipColor: r(
    "preserve-value",
    "materials",
    "color-input",
    "Optional distal pigment defaults to color and interpolates along real transported organ.",
    "tube",
  ),
  flatten: r(
    "preserve-value",
    "geometry",
    "dimensionless",
    "Optional transverse section aspect multiplier defaults1; not global placement scale.",
    "tube",
  ),
  sectionRoll: r(
    "preserve-value",
    "geometry",
    "radians",
    "Optional rotation around transported tangent defaults0; not an XYZ Euler rotation.",
    "tube",
  ),
} satisfies Record<keyof SpecimenOrgan, FieldDisposition>;

export const specimenCluster = {
  position: r(
    "preserve-value",
    "placement",
    "unresolved-source-length",
    "Local cluster translation, composed after uniform scale and Euler rotation; no implicit root conversion.",
    "model",
  ),
  rotation: r(
    "preserve-value",
    "placement",
    "radians",
    "Authored local Euler rotation; anchoredHeadCluster compensates insertion rather than rotating plant.",
    "model",
  ),
  scale: r(
    "preserve-value",
    "placement",
    "dimensionless",
    "Uniform local prototype scale, not source-unit calibration or immutable ID.",
    "model",
  ),
  nod: r(
    "preserve-value",
    "motion",
    "radians",
    "Authored angular nod amplitude used in cluster rotation response; not measured frequency.",
    "assembly",
  ),
} satisfies Record<keyof SpecimenCluster, FieldDisposition>;

export const specimenModel = {
  ambientSurfaceBatching: r(
    "adapter-owned",
    "renderer-adapter",
    "not-applicable",
    "Optional ambient exact-quality batching; overview enables it, detailed physics disables it.",
    "model",
  ),
  clusters: r(
    "preserve-structured",
    "placement",
    "not-applicable",
    "Ordered local cluster definitions and memberships; mutable runtime poses remain per instance.",
    "model",
  ),
  surfaces: r(
    "preserve-structured",
    "geometry",
    "not-applicable",
    "Keep reviewed23+3+2 surface map unchanged; callbacks/reference bindings remain unsupported.",
    "model",
  ),
  organs: r(
    "preserve-structured",
    "geometry",
    "not-applicable",
    "Ordered organ definitions; fine LOD and carrier rules depend on source order.",
    "model",
  ),
  instances: r(
    "preserve-structured",
    "placement",
    "not-applicable",
    "Optional instance groups with shared immutable definitions and independent poses, not shared simulation nodes.",
    "instances",
  ),
} satisfies Record<keyof SpecimenModel, FieldDisposition>;

export const instancePose = {
  position: r(
    "preserve-value",
    "placement",
    "unresolved-source-length",
    "Open local instance insertion, interpolated from foldedPosition if present.",
    "instances",
  ),
  foldedPosition: r(
    "preserve-value",
    "placement",
    "unresolved-source-length",
    "Optional folded local insertion; absence uses open position, not zero or half-scale.",
    "instances",
  ),
  rotation: r(
    "preserve-value",
    "placement",
    "radians",
    "Local Euler pose with separate time/wind/reduced-motion perturbation in adapter.",
    "instances",
  ),
  scale: r(
    "preserve-value",
    "placement",
    "dimensionless",
    "Uniform local pose scale retained across bloom and tessellation tiers.",
    "instances",
  ),
  delay: r(
    "preserve-value",
    "motion",
    "authored-bloom-parameter-not-seconds",
    "Authored openness onset input; preserve exact value and absence is not allowed by type.",
    "instances",
  ),
  phase: r(
    "preserve-value",
    "motion",
    "authored-bloom-parameter-not-seconds",
    "Source phase used for openness and sinusoidal wind; not elapsed seconds or a canonical identity.",
    "instances",
  ),
} satisfies Record<keyof SpecimenInstancePose, FieldDisposition>;

export const instanceGroup = {
  name: r(
    "preserve-value",
    "geometry",
    "not-applicable",
    "Authored prototype-group label, not stable identity or measured taxonomic class.",
    "model",
  ),
  cluster: r(
    "preserve-value",
    "placement",
    "source-index-not-id",
    "Source parent cluster binding must remain resolvable; never substitute array ordinal as permanent ID.",
    "model",
  ),
  surfaces: r(
    "preserve-structured",
    "geometry",
    "not-applicable",
    "Immutable shared prototype shells; frozen instance path consumes a bounded subset of surface controls.",
    "instances",
  ),
  organs: r(
    "preserve-structured",
    "geometry",
    "not-applicable",
    "Immutable prototype tube definitions; identity folded targets filled where absent for morph-compatible instancing.",
    "instances",
  ),
  poses: r(
    "preserve-structured",
    "placement",
    "not-applicable",
    "Retain every authored pose at low quality; shared draw resources do not share simulation state.",
    "instances",
  ),
} satisfies Record<keyof SpecimenInstanceGroup, FieldDisposition>;

export const portraitBounds = {
  min: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Head-insertion-relative full-plant lower corner; no centering, root rebasing or meter inference.",
    "framing",
  ),
  max: r(
    "preserve-value",
    "geometry",
    "unresolved-source-length",
    "Head-insertion-relative full-plant upper corner; retain distinct authored extent through adapter fitting.",
    "framing",
  ),
} satisfies Record<
  keyof NonNullable<FlowerStructure["portraitBounds"]>,
  FieldDisposition
>;
export const blossom = {
  position: r(
    "preserve-value",
    "placement",
    "unresolved-source-length",
    "Local branch endpoint and blossom insertion, not fixed planting origin or camera hint.",
    "plant",
  ),
  rotation: r(
    "preserve-value",
    "placement",
    "radians",
    "Local blossom Euler orientation retained separately from plant and head transforms.",
    "plant",
  ),
  scale: r(
    "preserve-value",
    "placement",
    "dimensionless",
    "Local uniform blossom multiplier; array order remains part of legacy seed consumption.",
    "plant",
  ),
} satisfies Record<
  keyof NonNullable<FlowerStructure["blossoms"]>[number],
  FieldDisposition
>;
export const petalPalette = {
  root: r(
    "preserve-value",
    "materials",
    "color-input",
    "Authored root pigment input converted by material adapter, not a texture or Three Color in neutral data.",
    "palette",
  ),
  body: r(
    "preserve-value",
    "materials",
    "color-input",
    "Authored body pigment kept distinct from root/tip/vein zones and explicit color overrides.",
    "palette",
  ),
  tip: r(
    "preserve-value",
    "materials",
    "color-input",
    "Authored distal pigment; retain spatial blend rather than collapse to one flat color.",
    "palette",
  ),
  vein: r(
    "preserve-value",
    "materials",
    "color-input",
    "Authored vein pigment; this value is not measured vascular tissue color.",
    "palette",
  ),
  rootFalloff: r(
    "preserve-value",
    "materials",
    "authored-coefficient",
    "Authored root/body blend parameter; material defaults and palette constructor defaults differ.",
    "materials",
  ),
  tipStart: r(
    "preserve-value",
    "materials",
    "authored-coefficient",
    "Authored distal blend threshold, not physical distance along a calibrated specimen.",
    "materials",
  ),
  veinStrength: r(
    "preserve-value",
    "materials",
    "authored-coefficient",
    "Authored vein pigment mix strength, not a geometric vein depth or measured optical property.",
    "materials",
  ),
} satisfies Record<keyof PetalPalette, FieldDisposition>;

export const compatibility = {
  prototypeSharing: "immutable-definition-only",
  sharedSimulationNodes: false,
  unknownSourceLengthToMeters: null,
  genericPortableSamplerImplemented: false,
  genericPortableMaterialImplemented: false,
  fullAC4Acceptance: false,
  organ: {
    foldedRadiusFallback: ["foldedRadius", "radius"],
    endRadiusFallbackScale: 0.6,
    foldedEndRadiusRule:
      "(endRadius ?? radius * 0.6) * foldedRadiusEffective / radius",
    missingFoldedWithinMorphPartition: "identity-position-and-normal",
    includedBatchWithoutAnyFoldedGeometry:
      "half-scale-position-original-normal",
    staticBatch: "identity-position-and-normal",
    fineRetention: "high/ultra all; otherwise source index % 3 === 0",
    bloomMembership:
      "explicit boolean ?? /stamen|anther|style|pistil|stigma|hair/.test(name)",
    overviewSegments: "max(2, points.length - 1)",
    overviewSides: "overviewSides ?? 4",
    lowSegments: 10,
    lowSides: 7,
    otherSegments: 24,
    otherSides: 12,
  },
  instances: {
    missingFoldedPosition: "position",
    allPosesRetainedAtLowQuality: true,
    surfacePressureAttachmentAndMinimums:
      "not-universally-consumed-by-frozen-instance-path",
  },
  provenance: {
    sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
    sourceLocator: "source-lock.json paths + SHA256 + Git blob",
    calibrationReference: null,
    calibrationUncertainty: null,
    rightsClearance: false,
    authoredIsMeasured: false,
  },
} as const;

export const meshAttributes = {
  shell: {
    base: ["position", "normal", "uv", "color"],
    index: "ordered-sealed-triangles",
    morphTargets: ["closed-position+normal"],
    units: "unresolved-source-length",
  },
  tube: {
    base: ["position", "normal", "color"],
    uv: "absent-not-synthesized",
    index: "ordered-sealed-triangles",
    morphTargets: "only when foldedPoints supplied by specimenOrganGeometry",
  },
  surface: {
    base: ["position", "normal", "uv", "color", "tissueSide"],
    morphTargets: [
      "closed-position+normal",
      "optional-pressed-position+normal",
    ],
    tissueSide: "offset-skin-sign-times-outerSide-not-winding",
  },
  surfaceBatch: {
    extra: [
      "lcBloomStart",
      "lcClusterIndex",
      "lcClosedPosition",
      "lcClosedNormal",
    ],
    optional: ["lcPressedPosition", "lcPressedNormal"],
    morphAttributes: "cleared-after-named-attribute-transfer",
    positionSpace: "cluster-local-not-baked",
    boundsSpace: "cluster-transformed-with-source-0.025-padding",
    cachedLocalBounds: "userData.lcBatchBounds keyed by source cluster index",
  },
  organBatch: {
    base: ["position", "normal", "color"],
    extra: [
      "lcBloomStart",
      "lcClusterIndex",
      "lcClosedPosition",
      "lcClosedNormal",
    ],
    uv: "absent-not-synthesized",
    morphAttributes: "cleared-after-named-attribute-transfer",
  },
  adapterOwnership:
    "BufferGeometry/BufferAttribute/index storage, disposal, boundingBox/boundingSphere and mutable userData remain renderer-adapter objects; neutral future arrays must preserve semantics explicitly",
} as const;

export const materialBoundary = {
  inputs: {
    createPetalMaterial: {
      source: "lib/three/materials.ts",
      fields: {
        color: {
          owner: "materials",
          preserve:
            "Authored pigment input; palette.body overrides color when a palette is supplied.",
        },
        roughness: {
          owner: "materials",
          preserve:
            "Artist coefficient passed to physical material, not measured optical roughness.",
        },
        sheen: {
          owner: "materials",
          preserve:
            "Artist input mapped to sheen times0.45; do not assume direct cross-engine equality.",
        },
        spots: {
          owner: "materials",
          preserve:
            "Optional shader pigment strength default0; not geometry or counted spots.",
        },
        palette: {
          owner: "materials",
          preserve:
            "Optional seven-field pigment/blend map; retain absence and distinct fallback values.",
        },
        layerDepth: {
          owner: "materials",
          preserve:
            "Optional authored depth tint input default0; not source physical depth.",
        },
        surface: {
          owner: "materials",
          preserve:
            "Optional type/reliefScale input; atlas/GLSL relief remains adapter-specific.",
        },
      },
    },
    createSpecimenMaterial: {
      source: "lib/three/specimenMaterials.ts",
      fields: {
        type: {
          owner: "materials",
          preserve:
            "Catalog lookup for authored tissue response, palette and shader specialization.",
        },
        role: {
          owner: "materials",
          preserve:
            "Surface role determines material composition and calyx/receptacle policy.",
        },
        color: {
          owner: "materials",
          preserve:
            "Optional authored override; green/cream/tissue rules preserve actual precedence.",
        },
        tissue: {
          owner: "materials",
          preserve:
            "Optional tissue region separate from role and arbitrary organ name.",
        },
      },
    },
  },
  rendererState: {
    materialObjects: {
      disposition: "adapter-owned",
      preserve:
        "Three material classes, side/shadow modes, color conversion and lifecycle are not neutral data.",
    },
    shaderPrograms: {
      disposition: "adapter-owned",
      preserve:
        "GLSL source composition, defines, cache keys and callbacks stay in renderer adapter.",
    },
    uniforms: {
      disposition: "adapter-owned",
      preserve:
        "Uniform references, bloom/pressure/pose state and shader parameters are instance/adapter owned.",
    },
    textures: {
      disposition: "adapter-owned",
      preserve:
        "Tissue atlas, procedural fallback, normal/pose textures and readiness are renderer resources.",
    },
    shadowPasses: {
      disposition: "adapter-owned",
      preserve:
        "Visible/depth/distance deformation bindings need separate parity; not validated by field enumeration.",
    },
  },
  callbacks: "unsupported-executable-binding",
  shaderAndTextureParity: "not-executed-not-certified",
  nestedReliefInput: {
    type: "catalog lookup, not identity",
    reliefScale: "optional authored multiplier default1",
  },
} as const;
