import type { Quality, Vec3 } from "@/lib/flowers/types";
import {
  specimenGeometry,
  type SpecimenOrgan,
  type SpecimenSurface,
} from "@/lib/three/specimenModel";
import type { BladePose } from "../BotanicalBlade";
import {
  JADE_VINE_STEM_LENGTH,
  JADE_VINE_SUPPORT_HEIGHT,
} from "./jadeVineGeometry";

export const JADE_VINE_LEAF_TILT = 1.04;

/** Counter-clockwise twining woody shoot wrapping the fixed support below the free arch. */
export const JADE_VINE_SHOOT_POINTS: Vec3[] = Array.from(
  { length: 85 },
  (_, i) => {
    const t = i / 84;
    const angle = -Math.PI * 2 * 2.8 * t;
    const tighten = Math.sin(Math.min(1, t / 0.26) * (Math.PI / 2));
    const coilRadius = 0.12 - 0.052 * tighten;
    const gather = Math.max(0, (t - 0.82) / 0.18);
    const smoothGather = gather * gather * (3 - 2 * gather);
    const x = (-0.12 + coilRadius * Math.cos(angle)) * (1 - smoothGather);
    const z =
      (0.015 + coilRadius * Math.sin(angle)) * (1 - smoothGather) -
      0.015 * (1 - t);
    return [x, -JADE_VINE_STEM_LENGTH + JADE_VINE_STEM_LENGTH * t, z];
  },
);

/** Entire oblong-ovate acuminate leaflet of Strongylodon macrobotrys. */
export const JADE_VINE_LEAFLET: SpecimenSurface = {
  name: "acuminate jade-vine leaflet",
  cluster: 0,
  role: "bract",
  tissue: "leaf",
  thickness: 0.011,
  overviewRows: 12,
  minimumRows: 12,
  sample: (u, v, open): Vec3 => {
    const w = 2 * u - 1;
    const acumen = 1 - Math.max(0, (v - 0.64) / 0.36) ** 1.4 * 0.85;
    const envelope = Math.sin(Math.PI * Math.pow(v, 0.72)) ** 0.76 * acumen;
    const width = (0.005 + 0.145 * envelope) * (0.28 + 0.72 * open);
    const x = w * width;
    // Concave adaxial trough (-Z faces upward after BotanicalStem leaf tilt) and drooping tip.
    const z =
      -0.028 * Math.abs(w) * Math.sin(Math.PI * v) +
      0.01 * Math.exp(-w * w * 18) * Math.sin(Math.PI * v) +
      0.042 * v * v -
      Math.abs(x) * 0.32 * (1 - open);
    return [x, 0.54 * v, z];
  },
};

export function createJadeVineLeaflet(quality: Quality) {
  const geometry = specimenGeometry(JADE_VINE_LEAFLET, quality);
  const side = geometry.getAttribute("tissueSide");
  // Shoot tilt (+1.04 around +X) turns local -Z upward toward +Y; map upper adaxial pigment there.
  for (let i = 0; i < side.count; i++) side.setX(i, -side.getX(i));
  return geometry;
}

/** Curved compound-leaf petiole and three petiolules seating each leaflet cleanly. */
export const JADE_VINE_PETIOLE: SpecimenOrgan = {
  name: "curved jade-vine petiole",
  cluster: 0,
  points: [
    [0, 0, 0],
    [0, 0.08, -0.024],
    [0, 0.18, -0.036],
    [0, 0.27, -0.014],
  ],
  radius: 0.011,
  endRadius: 0.0075,
  color: "#577b43",
  tipColor: "#658c4d",
};

export const JADE_VINE_TERMINAL_PETIOLULE: SpecimenOrgan = {
  name: "terminal jade-vine petiolule",
  cluster: 0,
  points: [
    [0, 0.27, -0.014],
    [0, 0.325, -0.006],
    [0, 0.38, 0.004],
  ],
  radius: 0.007,
  endRadius: 0.0048,
  color: "#5c8246",
  tipColor: "#699150",
};

export const JADE_VINE_LATERAL_PETIOLULES: SpecimenOrgan[] = (
  [-1, 1] as const
).map((sign) => ({
  name: "lateral jade-vine petiolule",
  cluster: 0,
  points: [
    [0, 0.27, -0.014],
    [sign * 0.032, 0.28, -0.008],
    [sign * 0.064, 0.286, 0.002],
  ],
  radius: 0.0065,
  endRadius: 0.0045,
  color: "#5c8246",
  tipColor: "#699150",
}));

/** Trifoliate compound leaf: two lateral leaflets and one larger terminal leaflet. */
export const JADE_VINE_LEAF_POSES: BladePose[] = [
  {
    position: [-0.064, 0.286, 0.002],
    rotation: [0.05, -0.14, 0.94],
    scale: 0.85,
  },
  {
    position: [0.064, 0.286, 0.002],
    rotation: [0.05, 0.14, -0.94],
    scale: 0.85,
  },
  {
    position: [0, 0.38, 0.004],
    rotation: [0.04, 0, 0],
    scale: 1,
  },
];

const NODE_SPECS = [
  { t: 0.26, angle: 0.85, scale: 0.88 },
  { t: 0.44, angle: 3.85, scale: 0.94 },
  { t: 0.62, angle: 2.05, scale: 0.92 },
  { t: 0.79, angle: 4.95, scale: 0.84 },
];

export const JADE_VINE_FOLIAGE_NODES = NODE_SPECS.map(({ t, angle, scale }) => {
  const point = JADE_VINE_SHOOT_POINTS[Math.round(t * 84)];
  return {
    t,
    angle,
    scale,
    // Cancel BotanicalStem's default bow so curved petioles attach directly to the shoot.
    offset: [point[0] - 0.025 * Math.sin(t * Math.PI), 0, point[2]] as Vec3,
  };
});

export { JADE_VINE_SUPPORT_HEIGHT };
