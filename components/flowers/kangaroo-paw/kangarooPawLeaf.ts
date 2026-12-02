import type { Quality, Vec3 } from "@/lib/flowers/types";
import {
  specimenGeometry,
  type SpecimenSurface,
} from "@/lib/three/specimenModel";

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const KANGAROO_PAW_LEAF_TILT = 0;

/** Glabrous sword-like strap blade with a clasping equitant V-channel base. */
export const KANGAROO_PAW_LEAF: SpecimenSurface = {
  name: "equitant sword-like kangaroo paw strap blade",
  cluster: 0,
  role: "bract",
  tissue: "leaf",
  thickness: 0.014,
  sample: (u, v, open): Vec3 => {
    const w = 2 * u - 1;
    const bladeProfile =
      Math.sin(Math.PI * Math.pow(v, 0.58)) ** 0.48 * (1 - 0.16 * v * v);
    const halfWidth = (0.016 + 0.048 * bladeProfile) * (0.34 + 0.66 * open);
    const x = w * halfWidth;
    const sheathFold = (1 - smooth(0, 0.36, v)) * 0.02 * Math.abs(w);
    const midribKeel = 0.009 * Math.exp(-w * w * 12) * Math.sin(Math.PI * v);
    const arch = 0.21 * v * v * (0.35 + 0.65 * open);
    const z = sheathFold + midribKeel + arch + Math.abs(x) * 0.28 * (1 - open);
    return [x, 1.18 * v, z];
  },
};

/** Two-ranked distichous basal fan: blades clasp edgewise and fan outward in one plane. */
export const KANGAROO_PAW_LEAF_POSES = Array.from({ length: 8 }, (_, i) => {
  const rank = Math.floor(i / 2);
  const side = i % 2 === 0 ? 1 : -1;
  const fanAngle = 0.13 + rank * 0.145;
  const scale = 0.98 - rank * 0.085;
  return {
    position: [side * (0.01 + rank * 0.009), 0, (rank - 1.5) * 0.004] as Vec3,
    rotation: [
      fanAngle,
      side * (Math.PI / 2) + side * 0.04 * (rank - 1.5),
      0,
    ] as Vec3,
    scale,
  };
});

export function createKangarooPawLeaf(quality: Quality) {
  const geometry = specimenGeometry(KANGAROO_PAW_LEAF, quality);
  const side = geometry.getAttribute("tissueSide");
  for (let i = 0; i < side.count; i++) side.setX(i, -side.getX(i));
  return geometry;
}
