import type { Quality, Vec3 } from "@/lib/flowers/types";
import {
  specimenGeometry,
  type SpecimenOrgan,
  type SpecimenSurface,
} from "@/lib/three/specimenModel";

export const GLORIOSA_LEAF_TILT = 1.06;

/** Climbing stem axis curving close to the anchored support rod before arching to the head. */
export function gloriosaStemPoint(t: number, stemLength = 1.85): Vec3 {
  const reach = Math.sin(Math.min(1, t / 0.82) * Math.PI);
  const x = -0.095 * reach + 0.012 * Math.sin(t * Math.PI * 3);
  const z = 0.016 * reach;
  return [x, -stemLength + stemLength * t, z];
}

/** Sessile lance-ovate leaf blade tapering into a caudate tendril base. */
export const GLORIOSA_LEAF: SpecimenSurface = {
  name: "caudate tendril-tipped gloriosa blade",
  cluster: 0,
  role: "bract",
  tissue: "leaf",
  thickness: 0.011,
  overviewRows: 20,
  minimumRows: 18,
  sample: (u, v, open): Vec3 => {
    const w = 2 * u - 1;
    const acumen = 1 - Math.max(0, (v - 0.62) / 0.38) ** 1.35 * 0.92;
    const envelope = Math.sin(Math.PI * Math.pow(v, 0.72)) ** 0.76 * acumen;
    const width = (0.005 + 0.142 * envelope) * (0.28 + 0.72 * open);
    const x = w * width;
    // Slight central furrow and natural downward-arching leaf silhouette.
    const z =
      0.032 * Math.abs(w) * Math.sin(Math.PI * v) +
      0.045 * v * v -
      0.004 * Math.exp(-w * w * 18) * Math.sin(Math.PI * v) +
      Math.abs(x) * 0.35 * (1 - open);
    return [x, 0.82 * v, z];
  },
};

const LEAF_APEX = GLORIOSA_LEAF.sample(0.5, 1, 1);

/** Helical apical tendril emerging directly from the caudate leaf apex. */
export const GLORIOSA_TENDRIL: SpecimenOrgan = {
  name: "coiled gloriosa leaf-tip tendril",
  cluster: 0,
  points: Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    const coil = Math.max(0, (t - 0.12) / 0.88);
    const theta = coil * Math.PI * 4.4;
    const radius = 0.046 * Math.sin(Math.PI * Math.min(1, coil * 1.06));
    return [
      LEAF_APEX[0] + Math.sin(theta) * radius,
      LEAF_APEX[1] - 0.015 + 0.21 * t + 0.014 * Math.sin(t * Math.PI),
      LEAF_APEX[2] + (Math.cos(theta) - 1) * radius * 0.82 + 0.05 * t,
    ] as Vec3;
  }),
  radius: 0.0085,
  endRadius: 0.004,
  color: "#52843e",
  tipColor: "#7ea853",
};

/** Clasping leaf base collar joining the sessile blade to the climbing stem. */
export const GLORIOSA_LEAF_COLLAR: SpecimenOrgan = {
  name: "gloriosa leaf clasping base",
  cluster: 0,
  points: [
    [0, -0.025, -0.006],
    [0, 0.0, 0],
    [0, 0.024, 0.002],
  ],
  radius: 0.016,
  endRadius: 0.011,
  color: "#4a773c",
};

// Angles avoid edge-on alignment with the Front (0) and Side (pi/2, 3pi/2) cameras.
const NODE_SPECS = [
  { t: 0.2, angle: 0.72, scale: 1.04 },
  { t: 0.36, angle: 3.92, scale: 1.0 },
  { t: 0.52, angle: 2.38, scale: 0.94 },
  { t: 0.68, angle: 5.42, scale: 0.88 },
  { t: 0.83, angle: 2.15, scale: 0.78 },
];

export const GLORIOSA_FOLIAGE_NODES = NODE_SPECS.map(({ t, angle, scale }) => {
  const stemPoint = gloriosaStemPoint(t);
  // Cancel BotanicalStem's default 0.025*sin(t*pi) bow so leaves seat directly on the climbing axis.
  const offset: Vec3 = [
    stemPoint[0] - 0.025 * Math.sin(t * Math.PI),
    0,
    stemPoint[2],
  ];
  return { t, angle, scale, offset };
});

export function createGloriosaLeaf(quality: Quality) {
  return specimenGeometry(GLORIOSA_LEAF, quality);
}
