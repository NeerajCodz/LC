import type { Vec3 } from "@/lib/flowers/types";
import {
  anchoredHeadCluster,
  specimenClusterPoint,
  type SpecimenModel,
  type SpecimenOrgan,
  type SpecimenSurface,
} from "@/lib/three/specimenModel";
import { GOLDEN_ANGLE } from "@/lib/three/noise";

export const NIGELLA_SEPAL_COUNT = 5;
export const NIGELLA_NECTARY_COUNT = 8;
export const NIGELLA_STAMEN_COUNT = 30;
export const NIGELLA_CARPEL_COUNT = 5;
export const NIGELLA_BRACT_COUNT = 5;

function sepalAngle(index: number) {
  return (
    Math.PI +
    (index * Math.PI * 2) / NIGELLA_SEPAL_COUNT +
    0.032 * Math.sin(index * 2.17)
  );
}

function sepalSpine(
  v: number,
  open: number,
  index: number,
): { r: number; y: number; phi: number } {
  const length = 0.84 + 0.015 * Math.sin(index * 1.71);
  let r = 0.085;
  let y = 0.018;
  const steps = 12;
  const ds = (v * length) / steps;
  const archOpen = Math.sin((open * Math.PI) / 2);
  let phi = 0;

  for (let step = 0; step < steps; step++) {
    const t = ((step + 0.5) / steps) * v;
    const phiBud = 0.72 * Math.cos(Math.PI * t) - 0.13;
    const phiOpen =
      0.92 +
      0.68 * (1 - (1 - t) ** 1.6) +
      0.12 * Math.sin(Math.PI * t) +
      0.03 * Math.sin(index * 1.9);
    phi = phiBud * (1 - archOpen) + phiOpen * archOpen;
    r += Math.sin(phi) * ds;
    y += Math.cos(phi) * ds;
  }

  return { r, y, phi };
}

/** Five clawed, ovate-acuminate starry petaloid sepals. */
export function nigellaSepal(index: number): SpecimenSurface["sample"] {
  const angle = sepalAngle(index);
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);

  return (u, v, open) => {
    const across = 2 * u - 1;
    const { r: spineR, y: spineY, phi } = sepalSpine(v, open, index);

    // Narrow basal claw (v < 0.18) expanding into a broad ovate-acuminate starry limb.
    const tipTaper = 1 - Math.pow(v, 3.2);
    const claw =
      0.015 * tipTaper +
      0.022 *
        Math.pow(Math.max(0, Math.sin(Math.PI * v)), 0.4) *
        (1 - v * 0.65);
    const blade =
      0.245 *
      Math.pow(
        Math.max(0, Math.sin(Math.PI * Math.pow(Math.max(0, v), 0.84))),
        0.72,
      ) *
      Math.pow(Math.max(0, (v - 0.14) / 0.86), 0.55);
    const halfWidth = (0.004 + claw + blade) * (0.48 + 0.52 * open);
    const widthOffset = across * halfWidth;

    const edgeFactor = across * across * Math.sin(Math.PI * v);
    const budCup = -0.026 * edgeFactor * (1 - open);
    const openCup = 0.024 * edgeFactor * open;
    const keel =
      0.008 * Math.exp(-across * across * 14) * Math.sin(Math.PI * v);
    const ripple =
      0.008 *
      Math.sin(v * Math.PI * 5 + index * 1.7) *
      edgeFactor *
      open;
    const normalOffset = budCup + openCup + keel + ripple;

    const r = spineR + Math.cos(phi) * normalOffset;
    const y = spineY - Math.sin(phi) * normalOffset;

    return [sinA * r + cosA * widthOffset, y, cosA * r - sinA * widthOffset];
  };
}

/** Swollen 5-carpellate syncarpous ovary/capsule with five prominent sutures and horned shoulders. */
export function nigellaCapsuleSample(
  u: number,
  v: number,
  open: number,
): Vec3 {
  const phase = Math.PI + Math.PI / NIGELLA_CARPEL_COUNT;
  const a = u * Math.PI * 2 + phase;
  const lobeWave = Math.cos(NIGELLA_CARPEL_COUNT * (a - phase));
  const belly =
    (0.038 + 0.068 * open) *
    Math.max(0, Math.sin(Math.PI * Math.pow(Math.max(0, v), 0.82)));
  const lobe =
    (0.011 + 0.023 * open) *
    lobeWave *
    Math.pow(Math.max(0, Math.sin(Math.PI * v)), 0.75);
  const r =
    0.042 * (1 - v) +
    (0.036 + 0.008 * lobeWave) * v +
    belly +
    lobe * (0.35 + 0.65 * Math.sin(Math.PI * v));
  const y =
    0.018 +
    v * (0.19 + 0.08 * open) +
    0.034 *
      (0.5 + 0.5 * lobeWave) *
      Math.pow(v, 3.2) *
      (0.45 + 0.55 * open);
  return [Math.sin(a) * r, y, Math.cos(a) * r];
}

function carpelStylePoints(index: number, open: number): Vec3[] {
  const a0 =
    Math.PI +
    Math.PI / NIGELLA_CARPEL_COUNT +
    (index * Math.PI * 2) / NIGELLA_CARPEL_COUNT;
  const horn = nigellaCapsuleSample(index / NIGELLA_CARPEL_COUNT, 0.95, open);
  const hornR = Math.hypot(horn[0], horn[2]);
  const rootR = Math.max(0.015, hornR - 0.005);
  return Array.from({ length: 5 }, (_, step) => {
    const t = step / 4;
    if (!open) {
      const a = a0 + 0.34 * t;
      const r = rootR + 0.016 * Math.sin(Math.PI * t);
      const y = horn[1] - 0.004 + 0.255 * t;
      return [Math.sin(a) * r, y, Math.cos(a) * r] as Vec3;
    }
    const a = a0 + 0.74 * t + 0.22 * Math.sin(t * Math.PI * 1.6);
    const r = rootR + 0.132 * Math.pow(t, 1.15);
    const y = horn[1] - 0.004 + 0.255 * t - 0.042 * Math.pow(t, 3);
    return [Math.sin(a) * r, y, Math.cos(a) * r] as Vec3;
  });
}

/** Two-lipped tubular nectar petal: basal claw, swollen nectar pocket, upper hood and bifid lower lip. */
export function nigellaNectaryTubeSample(
  u: number,
  v: number,
  open: number,
): Vec3 {
  const theta = u * Math.PI * 2;
  const size = 0.65 + 0.35 * open;
  const clawBlend = Math.min(1, v / 0.26);
  const pouch = Math.pow(
    Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (v - 0.16) / 0.68)))),
    0.75,
  );
  const mouth = Math.max(0, (v - 0.55) / 0.45);
  const abaxial = Math.max(0, Math.cos(theta));
  const adaxial = Math.max(0, -Math.cos(theta));
  const cleft = Math.exp(
    -Math.pow(Math.atan2(Math.sin(theta), Math.cos(theta)) / 0.34, 2),
  );

  const rx = (0.0095 + 0.015 * clawBlend * pouch + 0.011 * mouth) * size;
  const rz = (0.0085 + 0.013 * clawBlend * pouch + 0.008 * mouth) * size;

  const lipFlareZ =
    mouth *
    size *
    (0.046 * abaxial * (1 - 0.72 * cleft) - 0.014 * adaxial * 0.45);
  const lipLiftY =
    mouth *
    size *
    (0.024 * abaxial * (1 - 0.75 * cleft) * (1 - 0.6 * mouth) +
      0.028 * adaxial);

  const cz =
    (0.016 * v + 0.02 * Math.sin(Math.min(1, v * 1.3) * Math.PI * 0.6)) * size;
  const cy = 0.012 + 0.072 * v * (0.78 + 0.22 * open);

  return [
    Math.sin(theta) * rx,
    cy + lipLiftY,
    cz + Math.cos(theta) * rz + lipFlareZ,
  ];
}

function pseudonectaryPoints(side: -1 | 1, open: number): Vec3[] {
  if (!open) {
    const x = side * 0.008;
    return [
      [x, 0.058, 0.02],
      [x, 0.064, 0.023],
      [x, 0.07, 0.02],
    ];
  }
  const x = side * 0.0145;
  return [
    [x, 0.084, 0.036],
    [x, 0.092, 0.043],
    [x, 0.097, 0.037],
  ];
}

function bractAngle(index: number) {
  return (
    Math.PI +
    Math.PI / NIGELLA_BRACT_COUNT +
    (index * Math.PI * 2) / NIGELLA_BRACT_COUNT +
    0.04 * Math.cos(index * 2.3)
  );
}

/** Spine of each feathery involucral bract cradling the blossom from beneath the receptacle. */
export function nigellaBractAxisPoint(
  index: number,
  s: number,
  open: number,
): Vec3 {
  const a = bractAngle(index);
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  const sway = 0.038 * Math.sin(s * Math.PI * 1.5 + index * 1.9) * s * open;

  const rOpen = 0.052 + 0.84 * s;
  const yOpen =
    -0.024 -
    0.045 * Math.sin(Math.PI * s * 0.72) +
    0.185 * Math.pow(s, 1.75) +
    0.015 * Math.sin(index * 2.1 + s * 4) * s;

  const rBud =
    0.052 + 0.235 * Math.sin(Math.PI * Math.pow(s, 0.78)) + 0.04 * s * (1 - s);
  const yBud = -0.024 + 0.84 * s + 0.012 * Math.sin(index * 2.1 + s * 3) * s;

  const r = rBud + (rOpen - rBud) * open;
  const y = yBud + (yOpen - yBud) * open;
  return [sinA * r + cosA * sway, y, cosA * r - sinA * sway];
}

function bractPinnaPoints(
  bractIndex: number,
  s: number,
  side: -1 | 1,
  length: number,
  open: number,
): Vec3[] {
  const a = bractAngle(bractIndex);
  const root = nigellaBractAxisPoint(bractIndex, s, open);
  const fwdX = Math.sin(a);
  const fwdZ = Math.cos(a);
  const latX = Math.cos(a) * side;
  const latZ = -Math.sin(a) * side;
  const lift = open ? 0.26 * length : 0.76 * length;
  const reach = open ? 0.68 * length : 0.28 * length;
  const spread = open ? 0.76 * length : 0.34 * length;
  return [
    root,
    [
      root[0] + fwdX * reach * 0.52 + latX * spread * 0.54,
      root[1] + lift * 0.42,
      root[2] + fwdZ * reach * 0.52 + latZ * spread * 0.54,
    ],
    [
      root[0] + fwdX * reach + latX * spread,
      root[1] + lift,
      root[2] + fwdZ * reach + latZ * spread,
    ],
  ];
}

function quadPoint(pts: Vec3[], t: number): Vec3 {
  const u = 1 - t;
  return [
    u * u * pts[0][0] + 2 * u * t * pts[1][0] + t * t * pts[2][0],
    u * u * pts[0][1] + 2 * u * t * pts[1][1] + t * t * pts[2][1],
    u * u * pts[0][2] + 2 * u * t * pts[1][2] + t * t * pts[2][2],
  ];
}

function bractForkletPoints(
  bractIndex: number,
  pinnaPtsOpen: Vec3[],
  pinnaPtsBud: Vec3[],
  side: -1 | 1,
  open: number,
): Vec3[] {
  const parent = open ? pinnaPtsOpen : pinnaPtsBud;
  const root = quadPoint(parent, 0.46);
  const dirX = parent[2][0] - parent[0][0];
  const dirY = parent[2][1] - parent[0][1];
  const dirZ = parent[2][2] - parent[0][2];
  const len = Math.max(1e-5, Math.hypot(dirX, dirY, dirZ));
  const fx = dirX / len;
  const fy = dirY / len;
  const fz = dirZ / len;
  const a = bractAngle(bractIndex);
  const lx = Math.cos(a) * side * 0.45 - Math.sin(a) * 0.22;
  const lz = -Math.sin(a) * side * 0.45 - Math.cos(a) * 0.22;
  const forkLen = open ? 0.13 : 0.085;
  return [
    root,
    [
      root[0] + (fx * 0.65 + lx * 0.55) * forkLen * 0.5,
      root[1] + (fy * 0.72 + 0.24) * forkLen * 0.5,
      root[2] + (fz * 0.65 + lz * 0.55) * forkLen * 0.5,
    ],
    [
      root[0] + (fx * 0.6 + lx * 0.65) * forkLen,
      root[1] + (fy * 0.68 + 0.34) * forkLen,
      root[2] + (fz * 0.6 + lz * 0.65) * forkLen,
    ],
  ];
}

const HEAD_CLUSTER = anchoredHeadCluster(0.76, -0.1, 1, 0.015);
export const NIGELLA_HEAD_CENTER = specimenClusterPoint(
  HEAD_CLUSTER,
  [0, 0.2, 0],
);

const bractAxes: SpecimenOrgan[] = [];
const bractPrimarySegments: SpecimenOrgan[] = [];
const bractFineForklets: SpecimenOrgan[] = [];

const PINNA_SPECS: readonly { s: number; side: -1 | 1; len: number }[] = [
  { s: 0.24, side: -1, len: 0.32 },
  { s: 0.32, side: 1, len: 0.31 },
  { s: 0.48, side: -1, len: 0.28 },
  { s: 0.56, side: 1, len: 0.27 },
  { s: 0.74, side: -1, len: 0.21 },
];

for (let k = 0; k < NIGELLA_BRACT_COUNT; k++) {
  bractAxes.push({
    name: "involucral bract axis",
    cluster: 0,
    bloomMorph: true,
    overviewSides: 3,
    points: [0, 0.34, 0.68, 1].map((s) => nigellaBractAxisPoint(k, s, 1)),
    foldedPoints: [0, 0.34, 0.68, 1].map((s) => nigellaBractAxisPoint(k, s, 0)),
    radius: 0.008,
    endRadius: 0.0022,
    color: "#4a773c",
    tipColor: "#75a254",
  });

  PINNA_SPECS.forEach((spec, pIdx) => {
    const openPts = bractPinnaPoints(k, spec.s, spec.side, spec.len, 1);
    const budPts = bractPinnaPoints(k, spec.s, spec.side, spec.len, 0);
    bractPrimarySegments.push({
      name: "involucral bract segment",
      cluster: 0,
      bloomMorph: true,
      overviewSides: 3,
      points: openPts,
      foldedPoints: budPts,
      radius: 0.0045,
      endRadius: 0.0014,
      color: "#528240",
      tipColor: "#80ad5a",
    });

    const forkSide: -1 | 1 = pIdx % 2 === 0 ? 1 : -1;
    bractFineForklets.push({
      name: "involucral bract segment",
      cluster: 0,
      bloomMorph: true,
      fine: true,
      overviewSides: 3,
      points: bractForkletPoints(k, openPts, budPts, forkSide, 1),
      foldedPoints: bractForkletPoints(k, openPts, budPts, forkSide, 0),
      radius: 0.0026,
      endRadius: 0.0009,
      color: "#5b8d45",
      tipColor: "#8cb762",
    });
  });
}

const stamenOrgans: SpecimenOrgan[] = [];
for (let i = 0; i < NIGELLA_STAMEN_COUNT; i++) {
  const t = (i + 0.5) / NIGELLA_STAMEN_COUNT;
  const a = i * GOLDEN_ANGLE;
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  const rBase = 0.082 + 0.048 * Math.sqrt(t);
  const rTip = 0.135 + 0.115 * t;
  const yTip = 0.285 - 0.085 * t + 0.016 * Math.sin(i * 1.3);

  const rBaseBud = 0.046 + 0.016 * Math.sqrt(t);
  const rTipBud = 0.056 + 0.044 * t;
  const yTipBud = 0.29 - 0.065 * t;

  const filOpen: Vec3[] = [
    [sinA * rBase, 0.028, cosA * rBase],
    [sinA * (rBase * 0.4 + rTip * 0.62), (0.028 + yTip) * 0.56, cosA * (rBase * 0.4 + rTip * 0.62)],
    [sinA * rTip, yTip, cosA * rTip],
  ];
  const filBud: Vec3[] = [
    [sinA * rBaseBud, 0.03, cosA * rBaseBud],
    [sinA * ((rBaseBud + rTipBud) * 0.52), (0.03 + yTipBud) * 0.52, cosA * ((rBaseBud + rTipBud) * 0.52)],
    [sinA * rTipBud, yTipBud, cosA * rTipBud],
  ];

  stamenOrgans.push({
    name: "stamen filament",
    cluster: 0,
    bloomMorph: true,
    overviewSides: 3,
    points: filOpen,
    foldedPoints: filBud,
    radius: 0.0042,
    endRadius: 0.003,
    color: "#b8c7dc",
    tipColor: "#8ea8d4",
  });

  stamenOrgans.push({
    name: "stamen anther",
    cluster: 0,
    bloomMorph: true,
    overviewSides: 3,
    points: [
      filOpen[2],
      [filOpen[2][0] + sinA * 0.006, filOpen[2][1] + 0.015, filOpen[2][2] + cosA * 0.006],
      [filOpen[2][0] + sinA * 0.009, filOpen[2][1] + 0.031, filOpen[2][2] + cosA * 0.009],
    ],
    foldedPoints: [
      filBud[2],
      [filBud[2][0], filBud[2][1] + 0.011, filBud[2][2]],
      [filBud[2][0], filBud[2][1] + 0.022, filBud[2][2]],
    ],
    radius: 0.01,
    endRadius: 0.0075,
    flatten: 0.52,
    color: "#e6d88c",
    tipColor: "#95a76d",
  });
}

export const NIGELLA_MODEL: SpecimenModel = {
  ambientSurfaceBatching: true,
  clusters: [HEAD_CLUSTER],
  surfaces: [
    ...Array.from({ length: NIGELLA_SEPAL_COUNT }, (_, i): SpecimenSurface => ({
      name: "petaloid sepal",
      cluster: 0,
      role: "petal",
      sample: nigellaSepal(i),
      thickness: 0.01,
      flexible: true,
      delay: (i % 2) * 0.02,
      cage: [4, 7],
      mobileCage: [2, 4],
      overviewColumns: 6,
      overviewRows: 5,
      compliance: 0.000048,
      shapeCompliance: 0.0007,
    })),
    {
      name: "swollen 5-carpellate capsule",
      cluster: 0,
      role: "bract",
      tissue: "disc",
      periodic: true,
      thickness: 0.012,
      overviewColumns: 10,
      overviewRows: 4,
      contactObstacle: true,
      cage: [10, 4],
      mobileCage: [5, 2],
      sample: nigellaCapsuleSample,
    },
    {
      name: "floral receptacle",
      cluster: 0,
      role: "calyx",
      periodic: true,
      thickness: 0.014,
      overviewColumns: 8,
      overviewRows: 2,
      contactObstacle: true,
      cage: [6, 3],
      mobileCage: [4, 2],
      sample: (u, v) => {
        const a = u * Math.PI * 2;
        const r =
          0.023 +
          0.065 * Math.pow(v, 0.72) +
          0.007 * Math.cos(5 * a) * v;
        return [Math.sin(a) * r, -0.108 + 0.134 * v, Math.cos(a) * r];
      },
    },
  ],
  organs: [
    {
      name: "capsule crown",
      cluster: 0,
      bloomMorph: true,
      points: [
        [0, 0.24, 0],
        [0, 0.272, 0],
        [0, 0.292, 0],
      ],
      foldedPoints: [
        [0, 0.17, 0],
        [0, 0.195, 0],
        [0, 0.212, 0],
      ],
      radius: 0.036,
      foldedRadius: 0.028,
      endRadius: 0.016,
      color: "#6b934c",
      tipColor: "#85ab63",
    },
    ...Array.from({ length: NIGELLA_CARPEL_COUNT }, (_, i): SpecimenOrgan => ({
      name: "carpel style",
      cluster: 0,
      bloomMorph: true,
      overviewSides: 3,
      points: carpelStylePoints(i, 1),
      foldedPoints: carpelStylePoints(i, 0),
      radius: 0.012,
      foldedRadius: 0.009,
      endRadius: 0.0035,
      color: "#7ca35b",
      tipColor: "#8978b8",
    })),
    ...stamenOrgans,
    ...bractAxes,
    ...bractPrimarySegments,
    ...bractFineForklets,
  ],
  instances: [
    {
      name: "bilabiate nectar petals",
      cluster: 0,
      surfaces: [
        {
          name: "two-lipped tubular nectar petal",
          cluster: 0,
          role: "petal",
          tissue: "inner",
          periodic: true,
          thickness: 0.004,
          overviewColumns: 5,
          sample: nigellaNectaryTubeSample,
        },
      ],
      organs: ([-1, 1] as const).map((side): SpecimenOrgan => ({
        name: "pseudonectary",
        cluster: 0,
        overviewSides: 3,
        points: pseudonectaryPoints(side, 1),
        foldedPoints: pseudonectaryPoints(side, 0),
        radius: 0.008,
        foldedRadius: 0.0055,
        endRadius: 0.006,
        color: "#d4de52",
        tipColor: "#f3ee7a",
      })),
      poses: Array.from({ length: NIGELLA_NECTARY_COUNT }, (_, i) => {
        const a = (i * Math.PI * 2) / NIGELLA_NECTARY_COUNT + Math.PI / 5;
        const rOpen = 0.145;
        const rBud = 0.068;
        return {
          position: [Math.sin(a) * rOpen, 0.025, Math.cos(a) * rOpen] as Vec3,
          foldedPosition: [Math.sin(a) * rBud, 0.032, Math.cos(a) * rBud] as Vec3,
          rotation: [0, a, 0] as Vec3,
          scale: 1,
          delay: 0.03,
          phase: i * 0.41,
        };
      }),
    },
  ],
};
