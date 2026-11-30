import type { Vec3 } from "@/lib/flowers/types";
import { Euler, Vector3 } from "three";
import {
  SINGLE_CLUSTER,
  type SpecimenModel,
  type SpecimenOrgan,
} from "@/lib/three/specimenModel";

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const KANGAROO_PAW_HEAD_CENTER: Vec3 = [0, 0.38, 0.34];

/** Arched perianth spine in the local (Y, Z) plane; v=0 enters aligned with +Y. */
export function perianthSpine(
  v: number,
  open: number,
): { y: number; z: number; alpha: number } {
  const length = 0.76 + 0.08 * open;
  const steps = 12;
  const ds = (v * length) / steps;
  let y = 0;
  let z = 0;
  let alpha = 0;
  for (let step = 0; step < steps; step++) {
    const t = ((step + 0.5) / steps) * v;
    const alphaBud = 0.62 * t ** 1.35;
    const alphaOpen = 0.86 * t ** 1.2;
    alpha = alphaBud * (1 - open) + alphaOpen * open;
    y += Math.cos(alpha) * ds;
    z += Math.sin(alpha) * ds;
  }
  return { y, z, alpha };
}

/**
 * Asymmetric curved tubular perianth split longitudinally down its ventral side
 * and flaring distally into six reflexed claw-like tepal lobes.
 */
export function kangarooPawPerianth(
  u: number,
  v: number,
  stage: number,
  young = false,
): Vec3 {
  const open = stage * (young ? 0.055 : 1);
  const lobe = Math.sin(u * Math.PI * 6) ** 2;
  const limb = Math.max(0, (v - 0.7) / 0.3);
  const vReach =
    v <= 0.7
      ? v
      : 0.7 + limb * (0.3 * (1 - open) + (0.06 + 0.24 * lobe) * open);
  const { y: sy, z: sz, alpha } = perianthSpine(vReach, open);

  const splitMask = smooth(0.24, 0.76, vReach);
  const gap = 0.28 + open * splitMask * 1.98;
  const uWarped = u - 0.011 * Math.sin(u * 12 * Math.PI) * limb * open;
  const theta = gap / 2 + uWarped * (Math.PI * 2 - gap);

  const ovaryEnv = Math.sin(Math.PI * clamp01(vReach / 0.2)) ** 0.85;
  const budTaper = 1 - 0.36 * Math.max(0, (vReach - 0.78) / 0.22) ** 1.35;
  const rBud =
    (0.042 + 0.017 * ovaryEnv + 0.007 * Math.sin(Math.PI * vReach)) * budTaper +
    0.0018 * lobe * Math.sin(Math.PI * vReach);
  const rOpen =
    0.043 + 0.021 * ovaryEnv + 0.024 * smooth(0.24, 0.74, vReach);
  const flareRadial =
    open * (0.046 * limb + 0.15 * lobe * Math.sin(limb * 1.55));
  const r = rBud * (1 - open) + (rOpen + flareRadial) * open;

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);

  const curlBack = -0.14 * open * lobe * Math.max(0, limb - 0.18) ** 1.45;
  const dorsalSweep = -0.028 * open * limb;
  const radialN = cosT * r + dorsalSweep;

  return [
    sinT * r,
    sy - sinA * radialN + cosA * curlBack,
    sz + cosA * radialN + sinA * curlBack,
  ];
}

function spinePoint(
  t: number,
  open: number,
  x: number,
  offsetN: number,
): Vec3 {
  const { y, z, alpha } = perianthSpine(t, open);
  return [x, y - Math.sin(alpha) * offsetN, z + Math.cos(alpha) * offsetN];
}

interface FlowerPlacement {
  node: Vec3;
  mid: Vec3;
  position: Vec3;
  pitch: number;
  yaw: number;
  scale: number;
  delay: number;
  young: boolean;
}

const FLOWER_PLACEMENTS: FlowerPlacement[] = [
  // Primary (upper) raceme branch: 3 sequential open flowers + 1 terminal bud.
  {
    node: [0.045, 0.12, -0.018],
    mid: [0.082, 0.155, 0.016],
    position: [0.13, 0.15, 0.085],
    pitch: 1.06,
    yaw: 0.34,
    scale: 0.96,
    delay: 0.0,
    young: false,
  },
  {
    node: [0.08, 0.245, -0.03],
    mid: [0.118, 0.282, 0.005],
    position: [0.17, 0.29, 0.07],
    pitch: 0.94,
    yaw: 0.24,
    scale: 0.91,
    delay: 0.045,
    young: false,
  },
  {
    node: [0.105, 0.37, -0.042],
    mid: [0.138, 0.41, -0.006],
    position: [0.18, 0.425, 0.055],
    pitch: 0.78,
    yaw: 0.16,
    scale: 0.82,
    delay: 0.095,
    young: false,
  },
  {
    node: [0.12, 0.49, -0.05],
    mid: [0.132, 0.54, -0.032],
    position: [0.155, 0.575, 0.015],
    pitch: 0.52,
    yaw: 0.1,
    scale: 0.64,
    delay: 0.18,
    young: true,
  },
  // Secondary (lower-left) raceme branch: 2 sequential open flowers + 1 terminal bud.
  {
    node: [-0.082, 0.125, 0.03],
    mid: [-0.118, 0.162, 0.058],
    position: [-0.165, 0.165, 0.12],
    pitch: 1.04,
    yaw: -0.34,
    scale: 0.94,
    delay: 0.03,
    young: false,
  },
  {
    node: [-0.142, 0.24, 0.048],
    mid: [-0.174, 0.278, 0.072],
    position: [-0.215, 0.285, 0.125],
    pitch: 0.86,
    yaw: -0.25,
    scale: 0.85,
    delay: 0.085,
    young: false,
  },
  {
    node: [-0.185, 0.345, 0.06],
    mid: [-0.205, 0.39, 0.07],
    position: [-0.235, 0.415, 0.105],
    pitch: 0.56,
    yaw: -0.18,
    scale: 0.62,
    delay: 0.18,
    young: true,
  },
];

function clusterEuler(pitch: number, yaw: number): Vec3 {
  const e = new Euler(pitch, yaw, 0, "YXZ").reorder("XYZ");
  return [e.x, e.y, e.z];
}

export const KANGAROO_PAW_BRANCHES: SpecimenOrgan[] = [
  {
    name: "primary crimson kangaroo paw raceme branch",
    cluster: 0,
    overviewSides: 4,
    points: [
      [0, -0.025, 0],
      [0.045, 0.12, -0.018],
      [0.095, 0.32, -0.038],
      [0.12, 0.49, -0.05],
    ],
    radius: 0.025,
    endRadius: 0.013,
    color: "#961824",
    tipColor: "#b41d29",
  },
  {
    name: "secondary crimson kangaroo paw raceme branch",
    cluster: 0,
    overviewSides: 4,
    points: [
      [0, 0.015, 0],
      [-0.082, 0.125, 0.03],
      [-0.142, 0.24, 0.048],
      [-0.185, 0.345, 0.06],
    ],
    radius: 0.021,
    endRadius: 0.012,
    color: "#961824",
    tipColor: "#b41d29",
  },
  {
    name: "primary kangaroo paw inflorescence bract",
    cluster: 0,
    overviewSides: 3,
    flatten: 0.28,
    points: [
      [0, -0.01, 0.012],
      [-0.025, 0.065, 0.035],
      [-0.04, 0.135, 0.062],
    ],
    radius: 0.017,
    endRadius: 0.004,
    color: "#7f1922",
    tipColor: "#545b2f",
  },
];

export const KANGAROO_PAW_PEDICELS: SpecimenOrgan[] = FLOWER_PLACEMENTS.map(
  (placement): SpecimenOrgan => {
    const axis = new Vector3(0, 1, 0).applyEuler(
      new Euler(placement.pitch, placement.yaw, 0, "YXZ"),
    );
    const tip = new Vector3(...placement.position);
    const preTip = tip.clone().addScaledVector(axis, -0.045);
    return {
      name: "velvety crimson kangaroo paw pedicel",
      cluster: 0,
      overviewSides: 3,
      points: [
        placement.node,
        placement.mid,
        [preTip.x, preTip.y, preTip.z],
        placement.position,
      ],
      radius: 0.016,
      endRadius: 0.014,
      color: "#991924",
      tipColor: "#b81d2a",
    };
  },
);

export const KANGAROO_PAW_BRACTS: SpecimenOrgan[] = FLOWER_PLACEMENTS.map(
  (placement): SpecimenOrgan => {
    const dx = placement.position[0] - placement.node[0];
    const dy = placement.position[1] - placement.node[1];
    const dz = placement.position[2] - placement.node[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const uz = dz / len;
    return {
      name: "crimson floral bract",
      cluster: 0,
      overviewSides: 3,
      flatten: 0.25,
      points: [
        [placement.node[0], placement.node[1] - 0.008, placement.node[2]],
        [
          placement.node[0] + ux * 0.048,
          placement.node[1] + uy * 0.048 - 0.015,
          placement.node[2] + uz * 0.048 + 0.012,
        ],
        [
          placement.node[0] + ux * 0.095,
          placement.node[1] + uy * 0.095 - 0.025,
          placement.node[2] + uz * 0.095 + 0.022,
        ],
      ],
      radius: 0.014,
      endRadius: 0.003,
      color: "#881922",
      tipColor: "#633627",
    };
  },
);

export const KANGAROO_PAW_MODEL: SpecimenModel = {
  ambientSurfaceBatching: true,
  clusters: [
    { ...SINGLE_CLUSTER, nod: 0.008 },
    ...FLOWER_PLACEMENTS.map((p) => ({
      position: p.position,
      rotation: clusterEuler(p.pitch, p.yaw),
      scale: p.scale,
      nod: 0.016,
    })),
  ],
  surfaces: [],
  organs: [
    ...KANGAROO_PAW_BRANCHES,
    ...KANGAROO_PAW_PEDICELS,
    ...KANGAROO_PAW_BRACTS,
  ],
};

for (let index = 0; index < FLOWER_PLACEMENTS.length; index++) {
  const cluster = index + 1;
  const { young, delay } = FLOWER_PLACEMENTS[index];
  const maturity = (o: number) => o * (young ? 0.055 : 1);

  KANGAROO_PAW_MODEL.surfaces.push({
    name: "velvety bicolored kangaroo paw perianth",
    cluster,
    role: "tube",
    tissue: young ? "guide" : undefined,
    periodic: false,
    thickness: 0.006,
    sample: (u, v, open) => kangarooPawPerianth(u, v, open, young),
    flexible: true,
    delay,
    cage: [12, 6],
    mobileCage: [6, 5],
    overviewColumns: 12,
    overviewRows: young ? 4 : 5,
    minimumColumns: 12,
    compliance: 0.000034,
    shapeCompliance: 0.00032,
  });

  // Inferior ovary swelling embedded inside the crimson perianth base.
  KANGAROO_PAW_MODEL.organs.push({
    name: "crimson inferior kangaroo paw ovary",
    cluster,
    overviewSides: 4,
    points: [
      [0, -0.01, 0],
      [0, 0.055, 0.002],
      [0, 0.125, 0.006],
    ],
    radius: 0.036,
    endRadius: 0.028,
    color: "#981622",
    tipColor: "#b41d2a",
  });

  // Six epitepalous stamens with linear basifixed yellow anthers.
  for (let s = 0; s < 6; s++) {
    const lane = s - 2.5;
    const arc = Math.cos((lane / 2.5) * 1.12);
    const openFilament = (o: number): Vec3[] => [
      spinePoint(0.64, o, lane * 0.015, -0.004 * o),
      spinePoint(0.76 + 0.02 * arc * o, o, lane * 0.016, 0.006 * o),
      spinePoint(0.86 + 0.04 * arc * o, o, lane * 0.017, 0.02 * o),
    ];
    const foldedFilament = openFilament(0).map(
      (pt, k) =>
        [
          lane * (0.004 - k * 0.0003),
          pt[1],
          pt[2] - 0.006 + k * 0.003,
        ] as Vec3,
    );
    const openAnther = (o: number): Vec3[] => {
      const base = spinePoint(0.86 + 0.04 * arc * o, o, lane * 0.017, 0.02 * o);
      const mid = spinePoint(
        0.92 + 0.04 * arc * o,
        o,
        lane * 0.0165,
        0.025 * o,
      );
      const tip = spinePoint(
        0.98 + 0.04 * arc * o,
        o,
        lane * 0.0155,
        0.028 * o,
      );
      return [base, mid, tip];
    };
    const foldedAnther: Vec3[] = [
      foldedFilament[2],
      spinePoint(0.75, 0, lane * 0.0036, 0.002),
      spinePoint(0.82, 0, lane * 0.0032, 0.002),
    ];

    KANGAROO_PAW_MODEL.organs.push(
      {
        name: "exserted kangaroo paw filament",
        cluster,
        bloomMorph: true,
        overviewSides: 3,
        points: young ? foldedFilament : openFilament(maturity(1)),
        foldedPoints: foldedFilament,
        radius: 0.0046,
        foldedRadius: 0.0034,
        endRadius: 0.0036,
        color: "#7ea83e",
        tipColor: "#cad250",
      },
      {
        name: "basifixed yellow kangaroo paw anther",
        cluster,
        bloomMorph: true,
        overviewSides: 3,
        points: young ? foldedAnther : openAnther(maturity(1)),
        foldedPoints: foldedAnther,
        radius: 0.0105,
        foldedRadius: 0.0068,
        endRadius: 0.0085,
        flatten: 0.68,
        color: "#eab91e",
        tipColor: "#d98214",
      },
    );
  }

  // Long filiform green style exserting beyond the anther row with a simple stigma.
  const openStyle: Vec3[] = [
    [0, 0.11, 0.005],
    spinePoint(0.48, 1, 0, 0.014),
    spinePoint(0.84, 1, 0, 0.032),
    spinePoint(1.07, 1, 0, 0.034),
  ];
  const foldedStyle: Vec3[] = [
    [0, 0.11, 0.004],
    spinePoint(0.45, 0, 0, -0.005),
    spinePoint(0.72, 0, 0, -0.004),
    spinePoint(0.88, 0, 0, -0.002),
  ];

  KANGAROO_PAW_MODEL.organs.push({
    name: "long exserted kangaroo paw style",
    cluster,
    bloomMorph: true,
    overviewSides: 3,
    points: young ? foldedStyle : openStyle,
    foldedPoints: foldedStyle,
    radius: 0.0052,
    foldedRadius: 0.0038,
    endRadius: 0.0058,
    color: "#76a23e",
    tipColor: "#c8d964",
  });
}
