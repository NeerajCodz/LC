import { Vector3 } from "three";
import type { Quality, Vec3 } from "@/lib/flowers/types";
import { seededRandom } from "@/lib/three/noise";
import {
  specimenGeometry,
  type SpecimenOrgan,
  type SpecimenSurface,
} from "@/lib/three/specimenModel";

export const BORAGE_LEAF_TILT = 0.94;
export const BORAGE_LEAF_FACE_ROTATION: Vec3 = [0, Math.PI, 0];
export const BORAGE_PETIOLE_LENGTH = 0.15;

/** Ovate, undulate, rugose cauline leaf blade tapering smoothly to its winged base. */
export const BORAGE_LEAF: SpecimenSurface = {
  name: "bristly ovate rugose borage leaf",
  cluster: 0,
  role: "bract",
  tissue: "leaf",
  thickness: 0.012,
  overviewRows: 10,
  sample: (u, v, open): Vec3 => {
    const w = 2 * u - 1;
    // Ovate profile: broad lower-middle shoulder (v ~ 0.35), acute apex, winged basal taper.
    const ovate =
      Math.sin(Math.PI * Math.pow(v, 0.72)) ** 0.78 *
      (1 - 0.18 * Math.max(0, v - 0.45));
    const undulation = 1 - 0.035 * Math.sin(v * Math.PI * 7) ** 2;
    const halfWidth =
      (0.007 + 0.295 * ovate * undulation) * (0.28 + 0.72 * open);
    const x = w * halfWidth;
    const rugose =
      0.0048 *
      Math.sin(v * 34 + 0.4) *
      Math.cos(w * Math.PI * 3) *
      Math.sin(Math.PI * v) *
      (1 - 0.65 * w * w);
    const z =
      0.048 * w * w * Math.sin(Math.PI * v) +
      0.068 * v * v +
      rugose * open +
      Math.abs(x) * 0.36 * (1 - open);
    return [x, BORAGE_PETIOLE_LENGTH + 0.94 * v, z];
  },
};

export const BORAGE_PETIOLE: SpecimenOrgan = {
  name: "hispid winged borage petiole",
  cluster: 0,
  points: [
    [0, 0, 0],
    [0, BORAGE_PETIOLE_LENGTH * 0.5, 0.005],
    [0, BORAGE_PETIOLE_LENGTH, 0],
  ],
  radius: 0.015,
  endRadius: 0.01,
  color: "#6b8b4d",
  tipColor: "#789855",
};

export const BORAGE_FOLIAGE_NODES = [
  { t: 0.22, angle: 0.85, scale: 1.04 },
  { t: 0.38, angle: 3.88, scale: 0.95 },
  { t: 0.54, angle: 2.25, scale: 0.85 },
  { t: 0.7, angle: 5.28, scale: 0.74 },
  { t: 0.85, angle: 3.05, scale: 0.62 },
];

export function createBorageLeaf(quality: Quality) {
  return specimenGeometry(BORAGE_LEAF, quality);
}

/** Stiff spreading trichomes rooted on real leaf vertices in both open and folded poses. */
export function borageLeafHairs(quality: Quality): SpecimenOrgan[] {
  const leaf = createBorageLeaf(quality);
  const random = seededRandom(8431);
  const count = { overview: 4, low: 10, medium: 18, high: 28, ultra: 42 }[
    quality
  ];
  const positions = leaf.getAttribute("position");
  const normals = leaf.getAttribute("normal");
  const folded = leaf.morphAttributes.position![0];
  const foldedNormals = leaf.morphAttributes.normal![0];
  const uv = leaf.getAttribute("uv");
  const half = positions.count / 2;
  const eligible: number[] = [];
  const organs: SpecimenOrgan[] = [];
  const normal = new Vector3();
  const root = new Vector3();
  const tip = new Vector3();

  try {
    for (let i = 0; i < positions.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (u > 0.14 && u < 0.86 && v > 0.12 && v < 0.88) eligible.push(i);
    }

    for (let h = 0; h < count; h++) {
      const index = eligible[Math.floor(random() * eligible.length)];
      const adaxial = index < half;
      const length = (adaxial ? 0.022 : 0.019) + random() * 0.013;
      const tilt = 0.004 + random() * 0.004;

      const pose = (closed: boolean): Vec3[] => {
        normal
          .fromBufferAttribute(closed ? foldedNormals : normals, index)
          .normalize();
        root
          .fromBufferAttribute(closed ? folded : positions, index)
          .addScaledVector(normal, -0.00015);
        tip.copy(root).addScaledVector(normal, length);
        tip.y += tilt;
        return [root.toArray(), tip.toArray()];
      };

      organs.push({
        name: adaxial
          ? "adaxial hispid borage leaf bristle"
          : "abaxial hispid borage leaf bristle",
        cluster: 0,
        points: pose(false),
        foldedPoints: pose(true),
        radius: 0.0014,
        endRadius: 0.00025,
        overviewSides: 3,
        color: "#c5cfb0",
        tipColor: "#eef2df",
      });
    }
    return organs;
  } finally {
    leaf.dispose();
  }
}
