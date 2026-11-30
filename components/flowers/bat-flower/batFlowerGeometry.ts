import { Euler, Quaternion, Vector3 } from "three";
import type { Vec3 } from "@/lib/flowers/types";
import {
  SINGLE_CLUSTER,
  specimenClusterPoint,
  type SpecimenCluster,
  type SpecimenModel,
  type SpecimenOrgan,
  type SpecimenSurface,
} from "@/lib/three/specimenModel";
import { seededRandom } from "@/lib/three/noise";

/** Umbel hub where pedicels, involucral bracts, and filiform bracteoles converge. */
export const BAT_FLOWER_HUB: Vec3 = [0, 0.14, 0.04];

/** Center of the nodding dark umbel in cluster-0 head coordinates. */
export const BAT_FLOWER_HEAD_CENTER: Vec3 = [0, 0.1, 0.24];

interface FlowerPoseSpec {
  position: Vec3;
  aim: Vec3;
  scale: number;
  young: boolean;
}

const BAT_FLOWER_POSES: FlowerPoseSpec[] = [
  {
    position: [0.01, -0.01, 0.3],
    aim: [0.02, -0.46, 0.89],
    scale: 0.96,
    young: false,
  },
  {
    position: [-0.22, 0.05, 0.25],
    aim: [-0.36, -0.44, 0.82],
    scale: 0.91,
    young: false,
  },
  {
    position: [0.23, 0.04, 0.24],
    aim: [0.38, -0.45, 0.81],
    scale: 0.91,
    young: false,
  },
  {
    position: [-0.11, 0.22, 0.23],
    aim: [-0.18, -0.25, 0.95],
    scale: 0.86,
    young: false,
  },
  {
    position: [0.16, 0.24, 0.2],
    aim: [0.24, -0.26, 0.93],
    scale: 0.68,
    young: true,
  },
  {
    position: [0.0, 0.34, 0.15],
    aim: [0.03, -0.18, 0.98],
    scale: 0.62,
    young: true,
  },
];

function aimEuler(aim: Vec3): Vec3 {
  const dir = new Vector3(...aim).normalize();
  const euler = new Euler().setFromQuaternion(
    new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir),
  );
  return [euler.x, euler.y, euler.z];
}

const FLOWER_CLUSTERS: SpecimenCluster[] = BAT_FLOWER_POSES.map((spec) => ({
  position: spec.position,
  rotation: aimEuler(spec.aim),
  scale: spec.scale,
  nod: spec.young ? 0.016 : 0.022,
}));

/** Broad winged inner involucral bract spreading laterally like a bat wing. */
export function batWingBract(side: -1 | 1): SpecimenSurface["sample"] {
  return (u, v, open) => {
    const across = 2 * u - 1;
    const arch = Math.sin((open * Math.PI) / 2);
    const heightEnv =
      0.085 + 0.37 * Math.sin(Math.PI * Math.pow(v, 0.74)) ** 0.75;
    const halfHeight = Math.max(0.018, heightEnv * (1 - 0.12 * v * v));

    const openX = side * (0.04 + 0.9 * Math.pow(v, 0.94));
    const openY =
      0.14 +
      0.34 * Math.sin(v * Math.PI * 0.62) +
      across * halfHeight * (1 + 0.07 * v) +
      0.075 * across * v +
      0.022 * Math.sin(v * Math.PI * 5) * across * Math.sin(Math.PI * v);
    const pleats =
      0.024 *
      Math.cos(across * Math.PI * 4.5 + v * 0.6) *
      Math.sin(Math.PI * v);
    const openZ =
      0.015 +
      0.16 * Math.sin(v * Math.PI * 0.85) -
      0.19 * v * v +
      0.055 * across * across * Math.sin(Math.PI * v) +
      pleats;

    const foldX = side * (0.04 + 0.24 * Math.sin(v * Math.PI * 0.88));
    const foldY = 0.14 + 0.5 * v + across * halfHeight * 0.45;
    const foldZ =
      0.015 + 0.36 * v - 0.075 * across * across * Math.sin(Math.PI * v);

    return [
      foldX + (openX - foldX) * arch,
      foldY + (openY - foldY) * arch,
      foldZ + (openZ - foldZ) * arch,
    ];
  };
}

/** Narrower ascending outer involucral bract rising behind the umbel. */
export function batOuterBract(side: -1 | 1): SpecimenSurface["sample"] {
  return (u, v, open) => {
    const across = 2 * u - 1;
    const arch = Math.sin((open * Math.PI) / 2);
    const widthEnv =
      0.042 + 0.165 * Math.sin(Math.PI * Math.pow(v, 0.68)) ** 0.78;
    const halfWidth = Math.max(0.014, widthEnv * (1 - 0.15 * v * v));
    const rib =
      0.013 * Math.cos(across * Math.PI * 3) * Math.sin(Math.PI * v) * arch;

    const openX =
      side * (0.035 + 0.25 * v + 0.045 * Math.sin(Math.PI * v)) +
      across * halfWidth;
    const openY = 0.15 + 0.81 * v - 0.04 * across * across * v;
    const openZ =
      -0.025 +
      0.14 * v * v +
      0.032 * across * across * Math.sin(Math.PI * v) +
      rib;

    const foldX =
      side * (0.035 + 0.08 * Math.sin(v * Math.PI * 0.8)) +
      across * halfWidth * 0.52;
    const foldY = 0.15 + 0.68 * v;
    const foldZ = -0.02 + 0.27 * Math.sin(v * Math.PI * 0.65);

    return [
      foldX + (openX - foldX) * arch,
      foldY + (openY - foldY) * arch,
      foldZ + (openZ - foldZ) * arch,
    ];
  };
}

/** Continuous 6-ribbed inferior ovary, short campanulate tube, and 6 unequal reflexed lobes. */
export function batFlowerPerianth(young = false): SpecimenSurface["sample"] {
  return (u, v, open) => {
    const a = u * Math.PI * 2;
    const stage = open * (young ? 0.12 : 1);
    const rib6 = Math.cos(6 * a);
    const outerWeight = 0.5 + 0.5 * Math.cos(3 * a);
    const lobeProfile =
      (0.5 + 0.5 * Math.cos(6 * a)) ** (0.82 + 0.52 * outerWeight);

    let r: number;
    let y: number;

    if (v <= 0.24) {
      const t = v / 0.24;
      r =
        0.015 +
        0.044 * t ** 0.78 * (1 + 0.13 * rib6 * Math.sin(t * Math.PI * 0.85));
      y = 0.095 * t;
    } else if (v <= 0.46) {
      const t = (v - 0.24) / 0.22;
      const rClosed = 0.059 + 0.016 * Math.sin(t * Math.PI * 0.5);
      const rOpen = 0.059 + 0.042 * t ** 0.85;
      r = rClosed + (rOpen - rClosed) * stage;
      y = 0.095 + 0.075 * t;
    } else {
      const t = (v - 0.46) / 0.54;
      const effectiveT = t * (0.14 + 0.86 * lobeProfile);
      const rClosed =
        0.075 * (1 - 0.84 * t ** 1.25) +
        0.008 * lobeProfile * Math.sin(t * Math.PI);
      const yClosed = 0.17 + 0.095 * Math.sin(t * Math.PI * 0.52);

      const rOpen =
        0.101 +
        (0.112 + 0.012 * (1 - outerWeight)) *
          Math.sin(effectiveT * Math.PI * 0.48);
      const yOpen =
        0.17 +
        0.075 * Math.sin(effectiveT * Math.PI * 0.7) -
        (0.095 + 0.02 * (1 - outerWeight)) * effectiveT ** 2.0;

      r = rClosed + (rOpen - rClosed) * stage;
      y = yClosed + (yOpen - yClosed) * stage;
    }

    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
}

function organInterp(
  openPts: Vec3[],
  foldedPts: Vec3[],
  maturity: number,
): Vec3[] {
  return openPts.map((p, i) => [
    foldedPts[i][0] + (p[0] - foldedPts[i][0]) * maturity,
    foldedPts[i][1] + (p[1] - foldedPts[i][1]) * maturity,
    foldedPts[i][2] + (p[2] - foldedPts[i][2]) * maturity,
  ]);
}

function createWhiskerBracteoles(): SpecimenOrgan[] {
  const random = seededRandom(824);
  const count = 16;
  const whiskers: SpecimenOrgan[] = [];
  for (let i = 0; i < count; i++) {
    const spread = (i / (count - 1)) * 2 - 1;
    const jitterX = (random() - 0.5) * 0.04;
    const jitterZ = (random() - 0.5) * 0.04;
    const drop = 0.82 + random() * 0.36;
    const xRoot = BAT_FLOWER_HUB[0] + spread * 0.075;
    const yRoot = BAT_FLOWER_HUB[1] - 0.01;
    const zRoot = BAT_FLOWER_HUB[2] + 0.04 + (1 - Math.abs(spread)) * 0.04;

    const xOut = spread * (0.28 + random() * 0.16) + jitterX;
    const zMid = zRoot + 0.12 + (1 - Math.abs(spread)) * 0.1 + jitterZ;
    const points: Vec3[] = [
      [xRoot, yRoot, zRoot],
      [xRoot + xOut * 0.52, yRoot - drop * 0.18, zMid],
      [xRoot + xOut * 0.92, yRoot - drop * 0.62, zMid + 0.04 - random() * 0.06],
      [
        xRoot + xOut * (0.78 + random() * 0.25),
        yRoot - drop,
        zMid - 0.02 + (random() - 0.5) * 0.08,
      ],
    ];
    const foldedPoints: Vec3[] = [
      [xRoot, yRoot, zRoot],
      [xRoot + xOut * 0.22, yRoot - drop * 0.11, zRoot + 0.06],
      [xRoot + xOut * 0.35, yRoot - drop * 0.34, zRoot + 0.09],
      [xRoot + xOut * 0.28, yRoot - drop * 0.54, zRoot + 0.05],
    ];
    whiskers.push({
      name: "filiform whisker bracteole",
      cluster: 0,
      bloomMorph: true,
      overviewSides: 3,
      points,
      foldedPoints,
      radius: 0.0068,
      foldedRadius: 0.0052,
      endRadius: 0.0022,
      color: "#381d28",
      tipColor: "#6d4850",
    });
  }
  return whiskers;
}

export const BAT_FLOWER_PEDICELS: SpecimenOrgan[] = FLOWER_CLUSTERS.map((c) => {
  const axis = new Vector3(0, 1, 0).applyEuler(new Euler(...c.rotation));
  const preTip: Vec3 = [
    c.position[0] - axis.x * 0.075,
    c.position[1] - axis.y * 0.075,
    c.position[2] - axis.z * 0.075,
  ];
  const mid: Vec3 = [
    c.position[0] * 0.55,
    Math.max(BAT_FLOWER_HUB[1], c.position[1]) + 0.12,
    (BAT_FLOWER_HUB[2] + c.position[2]) * 0.5 + 0.04,
  ];
  return {
    name: "curved umbel pedicel",
    cluster: 0,
    overviewSides: 3,
    points: [BAT_FLOWER_HUB, mid, preTip, c.position],
    radius: 0.015,
    endRadius: 0.012,
    color: "#462932",
    tipColor: "#331b24",
  };
});

export const BAT_FLOWER_STALKS: SpecimenOrgan[] = [
  {
    name: "upper bat flower scape neck",
    cluster: 0,
    overviewSides: 5,
    points: [[0, -0.025, 0], [0, 0.06, 0.015], BAT_FLOWER_HUB],
    radius: 0.032,
    endRadius: 0.042,
    color: "#4d593a",
    tipColor: "#42272f",
  },
  {
    name: "involucral umbel receptacle",
    cluster: 0,
    overviewSides: 5,
    points: [[0, 0.11, 0.03], BAT_FLOWER_HUB, [0, 0.175, 0.075]],
    radius: 0.056,
    endRadius: 0.045,
    color: "#3c222a",
    tipColor: "#2d161f",
  },
  ...BAT_FLOWER_PEDICELS,
];

function createFloralOrgans(): SpecimenOrgan[] {
  const organs: SpecimenOrgan[] = [];
  for (let i = 0; i < FLOWER_CLUSTERS.length; i++) {
    const cluster = i + 1;
    const young = BAT_FLOWER_POSES[i].young;
    const maturity = young ? 0.12 : 1;

    for (let s = 0; s < 6; s++) {
      const a = (s * Math.PI) / 3;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      const hoodOpen: Vec3[] = [
        [sinA * 0.066, 0.114, cosA * 0.066],
        [sinA * 0.062, 0.186, cosA * 0.062],
        [sinA * 0.036, 0.17, cosA * 0.036],
      ];
      const hoodFolded: Vec3[] = [
        [sinA * 0.042, 0.11, cosA * 0.042],
        [sinA * 0.036, 0.168, cosA * 0.036],
        [sinA * 0.022, 0.158, cosA * 0.022],
      ];
      organs.push({
        name: "hooded stamen filament",
        cluster,
        bloomMorph: true,
        overviewSides: 3,
        points: organInterp(hoodOpen, hoodFolded, maturity),
        foldedPoints: hoodFolded,
        radius: 0.013,
        foldedRadius: 0.008,
        endRadius: 0.015,
        flatten: 0.44,
        sectionRoll: a + Math.PI / 2,
        color: "#381c2b",
        tipColor: "#5c3446",
      });

      const antherOpen: Vec3[] = [
        [sinA * 0.044 - cosA * 0.01, 0.162, cosA * 0.044 + sinA * 0.01],
        [sinA * 0.04, 0.167, cosA * 0.04],
        [sinA * 0.044 + cosA * 0.01, 0.162, cosA * 0.044 - sinA * 0.01],
      ];
      const antherFolded: Vec3[] = [
        [sinA * 0.026 - cosA * 0.006, 0.148, cosA * 0.026 + sinA * 0.006],
        [sinA * 0.024, 0.152, cosA * 0.024],
        [sinA * 0.026 + cosA * 0.006, 0.148, cosA * 0.026 - sinA * 0.006],
      ];
      organs.push({
        name: "hooded anther theca",
        cluster,
        bloomMorph: true,
        overviewSides: 3,
        points: organInterp(antherOpen, antherFolded, maturity),
        foldedPoints: antherFolded,
        radius: 0.0085,
        foldedRadius: 0.0055,
        endRadius: 0.0085,
        flatten: 0.55,
        color: "#d9c278",
        tipColor: "#b8984c",
      });
    }

    const styleOpen: Vec3[] = [
      [0, 0.092, 0],
      [0, 0.118, 0],
      [0, 0.142, 0],
    ];
    const styleFolded: Vec3[] = [
      [0, 0.092, 0],
      [0, 0.112, 0],
      [0, 0.132, 0],
    ];
    organs.push({
      name: "central pistil style",
      cluster,
      bloomMorph: true,
      overviewSides: 3,
      points: organInterp(styleOpen, styleFolded, maturity),
      foldedPoints: styleFolded,
      radius: 0.015,
      foldedRadius: 0.01,
      endRadius: 0.012,
      color: "#4a3338",
      tipColor: "#6e764d",
    });

    for (let lobe = 0; lobe < 3; lobe++) {
      const a = (lobe * Math.PI * 2) / 3 + Math.PI / 6;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      const lobeOpen: Vec3[] = [
        [0, 0.139, 0],
        [sinA * 0.019, 0.149, cosA * 0.019],
        [sinA * 0.034, 0.143, cosA * 0.034],
      ];
      const lobeFolded: Vec3[] = [
        [0, 0.131, 0],
        [sinA * 0.011, 0.137, cosA * 0.011],
        [sinA * 0.019, 0.133, cosA * 0.019],
      ];
      organs.push({
        name: "trilobed notched stigma",
        cluster,
        bloomMorph: true,
        overviewSides: 3,
        points: organInterp(lobeOpen, lobeFolded, maturity),
        foldedPoints: lobeFolded,
        radius: 0.012,
        foldedRadius: 0.0075,
        endRadius: 0.015,
        flatten: 0.42,
        sectionRoll: a + Math.PI / 2,
        color: "#778254",
        tipColor: "#b4b87d",
      });
    }
  }
  return organs;
}

export const BAT_FLOWER_MODEL: SpecimenModel = {
  ambientSurfaceBatching: true,
  clusters: [{ ...SINGLE_CLUSTER, nod: 0.012 }, ...FLOWER_CLUSTERS],
  surfaces: [
    ...([-1, 1] as const).map((side): SpecimenSurface => ({
      name: `broad winged involucral bract ${side < 0 ? "left" : "right"}`,
      cluster: 0,
      role: "bract",
      thickness: 0.012,
      flexible: true,
      cage: [7, 7],
      mobileCage: [4, 4],
      overviewColumns: 7,
      overviewRows: 6,
      compliance: 0.000048,
      shapeCompliance: 0.0014,
      sample: batWingBract(side),
    })),
    ...([-1, 1] as const).map((side): SpecimenSurface => ({
      name: `outer upright involucral bract ${side < 0 ? "left" : "right"}`,
      cluster: 0,
      role: "bract",
      thickness: 0.011,
      flexible: true,
      delay: 0.03,
      cage: [5, 6],
      mobileCage: [3, 4],
      overviewColumns: 5,
      overviewRows: 5,
      compliance: 0.000042,
      shapeCompliance: 0.0012,
      sample: batOuterBract(side),
    })),
    ...BAT_FLOWER_POSES.map((spec, i): SpecimenSurface => ({
      name: spec.young
        ? `nodding bat flower bud ${i + 1}`
        : `six-lobed bat flower perianth ${i + 1}`,
      cluster: i + 1,
      role: "tube",
      tissue: "inner",
      periodic: true,
      thickness: 0.009,
      flexible: !spec.young,
      delay: 0.04 + i * 0.018,
      cage: [12, 4],
      mobileCage: [6, 3],
      overviewColumns: 12,
      overviewRows: spec.young ? 3 : 4,
      compliance: 0.000032,
      shapeCompliance: 0.0006,
      sample: batFlowerPerianth(spec.young),
    })),
  ],
  organs: [
    ...BAT_FLOWER_STALKS,
    ...createWhiskerBracteoles(),
    ...createFloralOrgans(),
  ],
};

export function batFlowerWorldPoint(clusterIndex: number, local: Vec3): Vec3 {
  return specimenClusterPoint(BAT_FLOWER_MODEL.clusters[clusterIndex], local);
}
