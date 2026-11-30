import type { Quality, Vec3 } from "@/lib/flowers/types";
import {
  specimenGeometry,
  type SpecimenOrgan,
  type SpecimenSurface,
} from "@/lib/three/specimenModel";

export const BAT_FLOWER_LEAF_TILT = 0.92;

/** Curved basal petiole rising from the subterranean rhizome crown to the leaf blade base. */
export const BAT_FLOWER_PETIOLE: SpecimenOrgan = {
  name: "curved bat flower petiole",
  cluster: 0,
  points: [
    [0, -0.02, 0],
    [0, 0.21, 0.045],
    [0, 0.42, 0.02],
  ],
  radius: 0.017,
  endRadius: 0.011,
  color: "#2b522e",
  tipColor: "#3e6b3c",
};

/** Large glossy elliptic-oblong basal leaf blade with deeply corrugated plicate veins. */
export const BAT_FLOWER_LEAF: SpecimenSurface = {
  name: "glossy plicate bat flower leaf blade",
  cluster: 0,
  role: "bract",
  tissue: "leaf",
  thickness: 0.013,
  overviewRows: 12,
  minimumRows: 14,
  sample: (u, v, open): Vec3 => {
    const w = 2 * u - 1;
    const acumen = 1 - Math.max(0, (v - 0.66) / 0.34) ** 1.45 * 0.93;
    const envelope = Math.sin(Math.PI * Math.pow(v, 0.68)) ** 0.72 * acumen;
    const halfWidth = (0.006 + 0.31 * envelope) * (0.28 + 0.72 * open);
    const x = w * halfWidth;

    const arc = v - Math.abs(w) * 0.28;
    const pleats =
      0.014 *
      Math.sin(arc * Math.PI * 16) *
      (1 - Math.exp(-w * w * 18)) *
      Math.sin(Math.PI * v);
    const midribFurrow = -0.014 * Math.exp(-w * w * 28) * Math.sin(Math.PI * v);
    const cup = 0.055 * w * w * Math.sin(Math.PI * v);
    const archDrop = -0.18 * v * v;
    const z =
      0.02 +
      archDrop +
      cup +
      midribFurrow +
      pleats * (0.35 + 0.65 * open) +
      Math.abs(x) * 0.38 * (1 - open);

    return [x, 0.42 + 1.06 * v, z];
  },
};

export const BAT_FLOWER_LEAF_NODES = [
  { t: 0.015, angle: 0.68, scale: 1.02 },
  { t: 0.015, angle: 1.94, scale: 0.96 },
  { t: 0.015, angle: 3.22, scale: 0.92 },
  { t: 0.015, angle: 4.46, scale: 0.98 },
  { t: 0.015, angle: 5.65, scale: 1.04 },
].map(({ t, angle, scale }) => ({
  t,
  angle,
  scale,
  // Cancel BotanicalStem's default bow offset so every basal petiole meets the rhizome crown.
  offset: [-0.025 * Math.sin(t * Math.PI), 0, 0] as Vec3,
}));

export function createBatFlowerLeaf(quality: Quality) {
  return specimenGeometry(BAT_FLOWER_LEAF, quality);
}
