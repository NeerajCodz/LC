export const FLOWER_TYPES = [
  "bat-flower",
  "jade-vine",
  "kangaroo-paw",
  "nigella",
  "borage",
  "gloriosa",

  "trillium",
  "datura",
  "allium",
  "grevillea",
  "calceolaria",
  "gazania",
  "salvia",
  "nicotiana",
  "lantana",
  "echinacea",

  "rose",
  "lotus",
  "marigold",
  "sunflower",
  "tulip",
  "lily",
  "jasmine",
  "orchid",
  "hibiscus",
  "dahlia",
  "peony",
  "lavender",
  "chrysanthemum",
  "daisy",
  "cherry-blossom",
  "poppy",
  "daffodil",
  "iris",
  "calla-lily",
  "anthurium",
  "columbine",
  "bleeding-heart",
  "bird-of-paradise",
  "passionflower",
  "morning-glory",
  "fuchsia",
  "carnation",
  "plumeria",
  "foxglove",
  "sweet-pea",
  "bougainvillea",
  "cyclamen",
  "snapdragon",
  "hardy-begonia",
  "hydrangea",
  "king-protea",
  "hellebore",
  "primrose",
  "petunia",
  "lily-of-the-valley",
  "snowdrop",
  "gladiolus",
  "delphinium",
  "alstroemeria",
  "gerbera",
  "zinnia",
  "ranunculus",
  "anemone",
  "crocus",
  "freesia",
  "lisianthus",
  "camellia",
  "magnolia",
  "gardenia",
  "nasturtium",
  "cosmos",
  "pansy",
  "african-violet",
  "bluebell",
  "wisteria",
  "bottlebrush",
  "scabiosa",
  "hyacinth",
  "amaryllis",
  "canna",
  "agapanthus",
  "hoya",
  "impatiens",
  "lupine",
  "hollyhock",
  "fritillaria",
  "tuberose",
  "ixora",
  "pentas",
  "lobelia",
  "torenia",
] as const;

export type FlowerType = (typeof FLOWER_TYPES)[number];
/** Overview is reserved for distant whole-garden geometry; selection restores detail. */
export type Quality = "overview" | "low" | "medium" | "high" | "ultra";
export type Vec3 = [number, number, number];

export interface FlowerProps {
  type: FlowerType;
  color?: string;
  bloom?: number;
  growth?: number;
  scale?: number;
  position?: Vec3;
  /** Interpret position as the fixed planting point instead of the flower head. */
  rooted?: boolean;
  rotation?: Vec3;
  interactive?: boolean;
  animationSpeed?: number;
  animateEntrance?: boolean;
  windStrength?: number;
  cursorStrength?: number;
  hovered?: boolean;
  stem?: boolean;
  leaves?: boolean;
  quality?: Quality;
  /** Contact cages are opt-in for the focused specimen; previews stay ambient. */
  physics?: "ambient" | "detailed";
  reducedMotion?: boolean;
  paused?: boolean;
  pulse?: number;
  /** Explicit accessible pulse/reset action, independent of ordinary specimen clicks. */
  pulseSerial?: number;
  onHover?: (hovered: boolean) => void;
  onClick?: () => void;
}

export interface PetalProfile {
  length: number;
  width: number;
  cup: number;
  curl: number;
  edge: number;
  ripple: number;
  twist: number;
  taper: number;
  thickness: number;
  notch?: number;
  spots?: number;
  roundness?: number;
  wrapAngle?: number;
  crinkle?: number;
  foldWrap?: number;
  basalLobes?: boolean;
  marginTeeth?: number;
  marginDepth?: number;
  lobes?: number;
}

export interface PetalLayer {
  count: number;
  radius: number;
  height: number;
  angle: number;
  offset?: number;
  delay?: number;
  variation?: number;
  color?: string;
  profile: PetalProfile;
}

export interface FlowerStructure {
  layers: PetalLayer[];
  /** Conservative head bounds for non-radial organs. */
  headRadius?: number;
  /** Horizontal foliage clearance for initial planting only; never a head collider. */
  plantingRadius?: number;
  headCenter?: Vec3;
  /** Full-plant bounds relative to its head insertion, for a complete portrait. */
  portraitBounds?: { min: Vec3; max: Vec3 };
  /** Extra camera distance for tall or forward-projecting preview silhouettes. */
  previewScale?: number;
  /** Preferred camera elevation in radians for face-reading presets; side diagnostics stay low. */
  cameraElevation?: number;
  /** Included pollen stays on organs rather than releasing decorative bursts. */
  airbornePollen?: boolean;
  /** GPU-displaced shells use a persistent picking envelope. */
  simulatedSurfaces?: boolean;
  center: "none" | "seeds" | "pod" | "stamens" | "column" | "florets";
  centerRadius: number;
  centerHeight: number;
  stamenCount?: number;
  stamenLength?: number;
  antherColor?: string;
  stemLength: number;
  stemRadius: number;
  /** Fixed support along a climbing stem, measured from root (0) to head (1). */
  supportHeight?: number;
  /** Species with dedicated bracts/calyx supply these through their organ component. */
  calyx?: boolean;
  leafShape: "serrated" | "broad" | "lance" | "round" | "needle";
  leafCount: number;
  headTilt: number;
  roughness: number;
  sheen: number;
  blossoms?: { position: Vec3; rotation: Vec3; scale: number }[];
}
