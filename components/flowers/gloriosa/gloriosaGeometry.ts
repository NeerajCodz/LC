import type { Vec3 } from "@/lib/flowers/types";
import { Euler } from "three";
import {
  SINGLE_CLUSTER,
  type SpecimenModel,
  type SpecimenOrgan,
  type SpecimenSurface,
} from "@/lib/three/specimenModel";

const FLOWER_EULER = new Euler(2.12, 0.22, 0, "YXZ").reorder("XYZ");

export const GLORIOSA_FLOWER_POSITION: Vec3 = [0.05, 0.25, 0.26];
export const GLORIOSA_FLOWER_ROTATION: Vec3 = [
  FLOWER_EULER.x,
  FLOWER_EULER.y,
  FLOWER_EULER.z,
];

/** Center of the nodding floral head in cluster-0 head coordinates. */
export const GLORIOSA_HEAD_CENTER: Vec3 = [0.09, 0.16, 0.41];

function tepalAngle(index: number) {
  return (index * Math.PI) / 3 + 0.28 + 0.025 * Math.sin(index * 2.13);
}

function tepalSpine(
  v: number,
  open: number,
  outer: boolean,
  index: number,
): { r: number; y: number; phi: number } {
  const length = (outer ? 0.86 : 0.82) + 0.02 * Math.sin(index * 1.71);
  let r = outer ? 0.036 : 0.042;
  let y = outer ? 0.014 : 0.024;
  const steps = 12;
  const ds = (v * length) / steps;
  const reflexBoost = outer ? 0.06 : -0.05;
  // Ease intermediate bloom outward early so half bloom forms an open star rather than drooping over the stamens.
  const archOpen = Math.sin((open * Math.PI) / 2);
  let phi = 0;

  for (let step = 0; step < steps; step++) {
    const t = ((step + 0.5) / steps) * v;
    const phiBud = 0.46 * Math.cos(Math.PI * t) - 0.015;
    const phiOpen =
      0.78 +
      (1.98 + reflexBoost) * (1 - (1 - t) ** 1.85) +
      0.11 * Math.sin(Math.PI * t);
    phi = phiBud * (1 - archOpen) + phiOpen * archOpen;
    r += Math.sin(phi) * ds;
    y += Math.cos(phi) * ds;
  }

  return { r, y, phi };
}

/** Six free, clawed, strongly reflexed tepals with 3D crisped margins. */
export function gloriosaTepal(index: number): SpecimenSurface["sample"] {
  const outer = index % 2 === 0;
  const angle = tepalAngle(index);
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);

  return (u, v, open) => {
    const across = 2 * u - 1;
    const { r: spineR, y: spineY, phi } = tepalSpine(v, open, outer, index);

    // Narrow channelled basal claw (v < 0.14) expanding into an oblanceolate flame blade.
    const clawMask = Math.min(1, v / 0.14);
    const bladeEnvelope = Math.sin(Math.PI * Math.pow(v, 0.82)) ** 0.78;
    const baseHalfWidth =
      0.017 +
      0.024 * clawMask +
      (outer ? 0.112 : 0.105) *
        bladeEnvelope *
        Math.max(0, (v - 0.05) / 0.95) ** 0.45;
    const halfWidth = baseHalfWidth * (0.56 + 0.44 * open);

    const edgeFactor =
      across *
      across *
      Math.sin(Math.PI * Math.min(1, Math.max(0, (v - 0.1) / 0.9))) ** 0.8;
    const wavePhase = v * Math.PI * 9 + index * 1.85 + across * 0.55;
    const crispW = 0.012 * Math.cos(wavePhase) * edgeFactor * across * open;
    const widthOffset = across * halfWidth + crispW;

    // Abaxial outward normal in the radial (R, Y) plane: (cos(phi), -sin(phi)).
    const budCup =
      -0.032 * across * across * Math.sin(Math.PI * v) * (1 - open);
    const openArch = 0.024 * across * across * Math.sin(Math.PI * v) * open;
    const keel =
      0.013 * Math.exp(-across * across * 14) * Math.sin(Math.PI * v);
    const crispN = 0.052 * Math.sin(wavePhase) * edgeFactor * open;
    const normalOffset = budCup + openArch + keel + crispN;

    const r = spineR + Math.cos(phi) * normalOffset;
    const y = spineY - Math.sin(phi) * normalOffset;

    return [sinA * r + cosA * widthOffset, y, cosA * r - sinA * widthOffset];
  };
}

function ovaryLobePoints(lobeIndex: number, open: number): Vec3[] {
  const a = (lobeIndex * Math.PI * 2) / 3 + 0.35;
  const spread = open ? 0.03 : 0.02;
  const height = open ? 0.195 : 0.155;
  return [
    [Math.sin(a) * (spread * 0.65), 0.015, Math.cos(a) * (spread * 0.65)],
    [Math.sin(a) * spread, height * 0.48, Math.cos(a) * spread],
    [Math.sin(a) * (spread * 0.55), height, Math.cos(a) * (spread * 0.55)],
  ];
}

function stylePoints(open: number): Vec3[] {
  if (!open) {
    return [
      [0, 0.16, 0],
      [0.012, 0.25, 0.008],
      [0.028, 0.35, 0.018],
      [0.042, 0.43, 0.026],
    ];
  }
  // Characteristic abrupt ~90-degree deflection out past the stamen ring.
  return [
    [0, 0.185, 0],
    [0.02, 0.242, 0.01],
    [0.18, 0.272, 0.08],
    [0.37, 0.282, 0.172],
    [0.49, 0.268, 0.228],
  ];
}

function stigmaBranchPoints(branchIndex: number, open: number): Vec3[] {
  if (!open) {
    const a = (branchIndex * Math.PI * 2) / 3;
    return [
      [0.042, 0.43, 0.026],
      [0.042 + Math.cos(a) * 0.012, 0.465, 0.026 + Math.sin(a) * 0.012],
      [0.042 + Math.cos(a) * 0.018, 0.495, 0.026 + Math.sin(a) * 0.018],
    ];
  }
  const base: Vec3 = [0.49, 0.268, 0.228];
  const spread: Vec3[] = [
    [0.095, 0.024, 0.035],
    [0.072, -0.032, 0.074],
    [0.078, 0.02, -0.04],
  ];
  const d = spread[branchIndex];
  return [
    base,
    [base[0] + d[0] * 0.52, base[1] + d[1] * 0.45, base[2] + d[2] * 0.52],
    [base[0] + d[0], base[1] + d[1], base[2] + d[2]],
  ];
}

function filamentPoints(index: number, open: number): Vec3[] {
  const a = (index * Math.PI) / 3 + 0.28;
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  if (!open) {
    return [
      [sinA * 0.036, 0.022, cosA * 0.036],
      [sinA * 0.064, 0.21, cosA * 0.064],
      [sinA * 0.056, 0.39, cosA * 0.056],
    ];
  }
  return [
    [sinA * 0.044, 0.026, cosA * 0.044],
    [sinA * 0.24, 0.122, cosA * 0.24],
    [sinA * 0.45, 0.145, cosA * 0.45],
  ];
}

function antherThecaPoints(index: number, side: -1 | 1, open: number): Vec3[] {
  const a = (index * Math.PI) / 3 + 0.28;
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  if (!open) {
    const cx = sinA * (0.058 + side * 0.008);
    const cz = cosA * (0.058 + side * 0.008);
    return [
      [cx, 0.34, cz],
      [cx, 0.39, cz],
      [cx, 0.44, cz],
    ];
  }
  const cx = sinA * (0.455 + side * 0.012);
  const cy = 0.145;
  const cz = cosA * (0.455 + side * 0.012);
  const tx = cosA;
  const tz = -sinA;
  const halfLen = 0.062;
  return [
    [cx - tx * halfLen, cy - 0.009, cz - tz * halfLen],
    [cx, cy + 0.008, cz],
    [cx + tx * halfLen, cy - 0.009, cz + tz * halfLen],
  ];
}

function antherConnectivePoints(index: number, open: number): Vec3[] {
  const a = (index * Math.PI) / 3 + 0.28;
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  if (!open) {
    return [
      [sinA * 0.058, 0.37, cosA * 0.058],
      [sinA * 0.058, 0.39, cosA * 0.058],
      [sinA * 0.058, 0.41, cosA * 0.058],
    ];
  }
  return [
    [sinA * 0.435, 0.142, cosA * 0.435],
    [sinA * 0.455, 0.15, cosA * 0.455],
    [sinA * 0.472, 0.148, cosA * 0.472],
  ];
}

// Nodding floral pedicel arrives collinear with FLOWER_EULER's local +Y axis (0.1862, -0.5220, 0.8324).
export const GLORIOSA_STALKS: SpecimenOrgan[] = [
  {
    name: "nodding gloriosa floral pedicel",
    cluster: 0,
    points: [
      [0, -0.025, 0],
      [0.015, 0.22, 0.075],
      [0.028, 0.355, 0.155],
      [0.0351, 0.2918, 0.1934],
      GLORIOSA_FLOWER_POSITION,
    ],
    radius: 0.018,
    endRadius: 0.016,
    color: "#5f8541",
    tipColor: "#75994c",
  },
];

export const GLORIOSA_MODEL: SpecimenModel = {
  ambientSurfaceBatching: true,
  clusters: [
    SINGLE_CLUSTER,
    {
      position: GLORIOSA_FLOWER_POSITION,
      rotation: GLORIOSA_FLOWER_ROTATION,
      scale: 1,
      nod: 0.018,
    },
  ],
  surfaces: Array.from({ length: 6 }, (_, i) => ({
    name: `reflexed crisped gloriosa tepal ${i + 1}`,
    cluster: 1,
    role: "petal" as const,
    sample: gloriosaTepal(i),
    thickness: 0.011,
    flexible: true,
    delay: (i % 2) * 0.03,
    cage: [5, 9] as [number, number],
    mobileCage: [3, 5] as [number, number],
    overviewColumns: 8,
    overviewRows: 16,
    minimumColumns: 9,
    minimumRows: 24,
    compliance: 0.000038,
    shapeCompliance: 0.0042,
  })),
  organs: [
    ...GLORIOSA_STALKS,
    {
      name: "gloriosa floral receptacle",
      cluster: 1,
      points: [
        [0, -0.032, 0],
        [0, 0, 0],
        [0, 0.028, 0],
      ],
      radius: 0.036,
      endRadius: 0.056,
      color: "#658742",
      tipColor: "#7c9e4e",
    },
    ...[0, 1, 2].map((lobe): SpecimenOrgan => ({
      name: "three-lobed superior ovary",
      cluster: 1,
      bloomMorph: true,
      points: ovaryLobePoints(lobe, 1),
      foldedPoints: ovaryLobePoints(lobe, 0),
      radius: 0.042,
      foldedRadius: 0.028,
      endRadius: 0.022,
      color: "#4f8134",
      tipColor: "#7eb145",
    })),
    {
      name: "abruptly bent gloriosa style",
      cluster: 1,
      bloomMorph: true,
      points: stylePoints(1),
      foldedPoints: stylePoints(0),
      radius: 0.015,
      foldedRadius: 0.011,
      endRadius: 0.0085,
      color: "#76a244",
      tipColor: "#b8c75e",
    },
    ...[0, 1, 2].map((branch): SpecimenOrgan => ({
      name: "trifid stigma branch",
      cluster: 1,
      bloomMorph: true,
      points: stigmaBranchPoints(branch, 1),
      foldedPoints: stigmaBranchPoints(branch, 0),
      radius: 0.008,
      foldedRadius: 0.0055,
      endRadius: 0.0032,
      color: "#b8c75e",
      tipColor: "#ece78f",
    })),
    ...Array.from({ length: 6 }, (_, i): SpecimenOrgan => ({
      name: "spreading gloriosa filament",
      cluster: 1,
      bloomMorph: true,
      points: filamentPoints(i, 1),
      foldedPoints: filamentPoints(i, 0),
      radius: 0.011,
      foldedRadius: 0.008,
      endRadius: 0.0065,
      color: "#7ea13f",
      tipColor: "#eac53f",
    })),
    ...Array.from({ length: 6 }, (_, i) =>
      ([-1, 1] as const).map((side): SpecimenOrgan => ({
        name: "versatile anther theca",
        cluster: 1,
        bloomMorph: true,
        points: antherThecaPoints(i, side, 1),
        foldedPoints: antherThecaPoints(i, side, 0),
        radius: 0.016,
        foldedRadius: 0.01,
        endRadius: 0.011,
        flatten: 0.85,
        color: "#d99d1e",
        tipColor: "#b45e16",
      })),
    ).flat(),
    ...Array.from({ length: 6 }, (_, i): SpecimenOrgan => ({
      name: "dorsifixed anther connective",
      cluster: 1,
      bloomMorph: true,
      overviewSides: 3,
      points: antherConnectivePoints(i, 1),
      foldedPoints: antherConnectivePoints(i, 0),
      radius: 0.011,
      foldedRadius: 0.007,
      endRadius: 0.009,
      color: "#733516",
      tipColor: "#8c441c",
    })),
  ],
};
