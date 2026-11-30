import type { Vec3 } from "@/lib/flowers/types";
import {
  SINGLE_CLUSTER,
  type SpecimenModel,
  type SpecimenOrgan,
  type SpecimenSurface,
} from "@/lib/three/specimenModel";

const GOLDEN_ANGLE = 2.3999632297;

export const JADE_VINE_STEM_LENGTH = 3.05;
export const JADE_VINE_SUPPORT_HEIGHT = 0.68;

/** Center of the hanging pendant raceme in cluster-0 head coordinates. */
export const JADE_VINE_HEAD_CENTER: Vec3 = [0, -0.68, 0.22];

function rachisX(y: number): number {
  if (y > 0.05) return 0;
  const depth = Math.min(1, Math.max(0, -y / 1.72));
  return 0.008 * Math.sin(depth * Math.PI * 2.1);
}

const MATURE_CLUSTERS = 9;
const TOTAL_CLUSTERS = 12;

interface RacemeClusterSpec {
  position: Vec3;
  rotation: Vec3;
  scale: number;
  nod: number;
  delay: number;
  young: boolean;
  rachisAttach: Vec3;
}

export const JADE_VINE_RACEME_SPECS: RacemeClusterSpec[] = Array.from(
  { length: TOTAL_CLUSTERS },
  (_, i) => {
    const young = i >= MATURE_CLUSTERS;
    if (!young) {
      const tier = Math.floor(i / 3);
      const member = i % 3;
      const azimuth = (member * Math.PI * 2) / 3 + tier * 0.58 + 0.35;
      const yNode = -0.18 - tier * 0.42;
      const reach = 0.165 + (tier === 1 ? 0.015 : 0);
      const drop = 0.085;
      return {
        position: [
          rachisX(yNode) + Math.sin(azimuth) * reach,
          yNode - drop,
          0.22 + Math.cos(azimuth) * reach,
        ],
        rotation: [0.18 + tier * 0.03, azimuth, 0],
        scale: 0.56 - tier * 0.035,
        nod: 0.011 + tier * 0.002,
        delay: tier * 0.045 + member * 0.012,
        young: false,
        rachisAttach: [rachisX(yNode + 0.05), yNode + 0.05, 0.22],
      };
    }
    const budIndex = i - MATURE_CLUSTERS;
    const azimuth = budIndex * GOLDEN_ANGLE + 0.85;
    const yNode = -1.36 - budIndex * 0.13;
    const reach = 0.105 - budIndex * 0.018;
    const drop = 0.06;
    return {
      position: [
        rachisX(yNode) + Math.sin(azimuth) * reach,
        yNode - drop,
        0.22 + Math.cos(azimuth) * reach,
      ],
      rotation: [0.46 + budIndex * 0.08, azimuth, 0],
      scale: 0.41 - budIndex * 0.04,
      nod: 0.013,
      delay: 0.17 + budIndex * 0.015,
      young: true,
      rachisAttach: [rachisX(yNode + 0.03), yNode + 0.03, 0.22],
    };
  },
);

export const JADE_VINE_FLOWER_POSITIONS: Vec3[] = JADE_VINE_RACEME_SPECS.map(
  (spec) => spec.position,
);

/** Smoothly curved J-claw centerline of the fused keel petals and enclosed organs. */
export function jadeVineKeelSpine(v: number, open: number) {
  const thetaSpan = 1.44 + 0.38 * open;
  const theta = v * thetaSpan;
  const zAmp = 0.41 + 0.39 * open;
  const z = 0.04 + zAmp * Math.sin(theta);

  const dropAmp = 0.045 + 0.19 * open;
  const hookAmp = 0.04 + 0.41 * open;
  const powV = Math.pow(Math.max(1e-6, v), 0.76);
  const y = -0.02 - dropAmp * Math.sin(Math.PI * powV) + hookAmp * v ** 2.35;

  const dz = zAmp * thetaSpan * Math.cos(theta);
  const dy =
    -dropAmp *
      Math.PI *
      0.76 *
      Math.pow(Math.max(1e-4, v), -0.24) *
      Math.cos(Math.PI * powV) +
    hookAmp * 2.35 * Math.pow(Math.max(1e-4, v), 1.35);
  const invLen = 1 / Math.hypot(dy, dz);
  // In the (Y, Z) plane, (ny, nz) = (tz, -ty) points upward when moving along +Z and inward when hooking toward +Y.
  return {
    y,
    z,
    ny: dz * invLen,
    nz: -dy * invLen,
  };
}

/** Reflexed upper standard petal (banner) with basal auricles and acute apex. */
export function jadeVineBanner(u: number, v: number, open: number): Vec3 {
  const across = 2 * u - 1;
  const length = 0.42 + 0.24 * open;
  let y = 0.036;
  let z = 0.044;
  const steps = 10;
  const ds = (v * length) / steps;
  const archOpen = Math.sin((open * Math.PI) / 2);
  let phi = 0;

  for (let step = 0; step < steps; step++) {
    const t = ((step + 0.5) / steps) * v;
    const phiBud = 0.36 * Math.cos(Math.PI * t * 0.92);
    const phiOpen =
      0.86 + 1.54 * (1 - (1 - t) ** 1.45) + 0.08 * Math.sin(Math.PI * t);
    phi = phiBud * (1 - archOpen) + phiOpen * archOpen;
    z += Math.cos(phi) * ds;
    y += Math.sin(phi) * ds;
  }

  const clawMask = Math.min(1, v / 0.13);
  const auricle = 0.032 * Math.exp(-(((v - 0.17) / 0.055) ** 2)) * open;
  const blade =
    Math.sin(Math.PI * Math.pow(v, 0.72)) ** 0.76 *
    (1 - 0.26 * Math.max(0, (v - 0.72) / 0.28));
  const openHalfWidth = 0.006 + 0.028 * clawMask + auricle + 0.205 * blade;
  const budRadius = 0.005 + 0.058 * Math.sin(Math.PI * v) ** 0.68;

  // Normal to banner spine in (Y, Z) plane: (+cos(phi), -sin(phi)) points outward/upward.
  const budSpan = across * 2.45;
  const normalOffsetOpen =
    0.042 * across * across * Math.sin(Math.PI * v) -
    0.017 * Math.exp(-across * across * 14) * Math.sin(Math.PI * v);
  const normalOffsetBud =
    Math.cos(budSpan) * budRadius - budRadius * 0.55;
  const normalOffset =
    normalOffsetBud * (1 - archOpen) + normalOffsetOpen * archOpen;

  const lateralX =
    openHalfWidth * across * archOpen +
    Math.sin(budSpan) * budRadius * (1 - archOpen);

  return [
    lateralX,
    y + Math.cos(phi) * normalOffset,
    z - Math.sin(phi) * normalOffset,
  ];
}

/** Short lateral wing petals flanking the upper keel base. */
export function jadeVineWing(sign: number): SpecimenSurface["sample"] {
  return (u, v, open) => {
    const across = 2 * u - 1;
    const width =
      (0.004 + 0.088 * Math.sin(Math.PI * v * 0.985) ** 0.68) *
      (0.45 + 0.55 * open);
    const length = 0.26 + 0.095 * open;
    return [
      sign * (0.028 + (0.012 + 0.105 * open) * v + width * across * 0.34),
      -0.012 +
        width * across * 0.88 -
        0.045 * v * v +
        0.024 * open * Math.sin(Math.PI * v),
      0.042 + length * v + 0.022 * open * Math.sin(Math.PI * v),
    ];
  };
}

/** Long, laterally compressed, sharply upward-hooked beak-like keel petals. */
export function jadeVineKeel(sign: number): SpecimenSurface["sample"] {
  return (u, v, open) => {
    const spine = jadeVineKeelSpine(v, open);
    const env = Math.sin(Math.PI * Math.pow(v, 0.72)) ** 0.78;
    const ry = 0.0045 + (0.048 + 0.135 * open) * env;
    const rx = 0.003 + (0.026 + 0.044 * open) * env;
    const s = -Math.cos(u * Math.PI);
    const lat = Math.sin(u * Math.PI);
    const slit =
      u > 0.8 ? ((u - 0.8) / 0.2) * 0.014 * open * Math.sin(Math.PI * v) : 0;
    const radialOffset = ry * s * 0.65 + 0.012 * env;
    return [
      sign * (0.002 + rx * lat * (0.5 + 0.5 * open) + slit),
      spine.y + spine.ny * radialOffset,
      spine.z + spine.nz * radialOffset,
    ];
  };
}

/** Campanulate fused calyx with five rounded teeth ("Strongylodon" = round tooth). */
export function jadeVineCalyx(u: number, v: number, open: number): Vec3 {
  const angle = u * Math.PI * 2;
  const toothWave = 0.5 + 0.5 * Math.cos(angle * 5);
  const roundedTeeth = Math.pow(toothWave, 0.65);
  const flare = (0.76 + 0.24 * open) * (0.032 + 0.068 * Math.pow(v, 0.58));
  return [
    Math.sin(angle) * flare,
    Math.cos(angle) * flare - 0.006 * v,
    -0.035 + 0.185 * v + 0.03 * Math.pow(v, 3) * (roundedTeeth - 0.35),
  ];
}

function stamenPoints(
  stamenIndex: number,
  open: number,
  stageScale: number,
): Vec3[] {
  const s = open * stageScale;
  const free = stamenIndex === 9;
  const vMax = free ? 0.55 + 0.31 * s : 0.58 + 0.32 * s;
  const vStops = [0.05, vMax * 0.52, vMax];
  // 9 united stamens curve around the lower-lateral sheath arc; the 10th sits along the upper channel.
  const arcAngle = free
    ? 0
    : ((stamenIndex - 4) / 4.5) * Math.PI * 0.68;
  const sheathR = free ? 0 : 0.013 + 0.006 * s;
  return vStops.map((v, idx) => {
    const spine = jadeVineKeelSpine(v, s);
    const taper = idx === 2 ? 0.65 : 1;
    const x = free ? 0 : Math.sin(arcAngle) * sheathR * taper;
    const nOff = free
      ? 0.024 * s + 0.014
      : -Math.cos(arcAngle) * sheathR * 0.85 * taper + 0.01 * s;
    return [x, spine.y + spine.ny * nOff, spine.z + spine.nz * nOff];
  });
}

function stylePoints(open: number, stageScale: number): Vec3[] {
  const s = open * stageScale;
  const vMax = 0.6 + 0.33 * s;
  return [0.04, vMax * 0.5, vMax].map((v) => {
    const spine = jadeVineKeelSpine(v, s);
    const nOff = 0.018 * s + 0.008;
    return [0, spine.y + spine.ny * nOff, spine.z + spine.nz * nOff];
  });
}

function clusterAxis(rotation: Vec3): Vec3 {
  const [rx, ry] = rotation;
  return [
    Math.sin(ry) * Math.cos(rx),
    -Math.sin(rx),
    Math.cos(ry) * Math.cos(rx),
  ];
}

function racemeDelay(delay: number, organIndex: number) {
  return delay - organIndex * 0.31 * 0.004;
}

export const JADE_VINE_MODEL: SpecimenModel = {
  clusters: [
    { ...SINGLE_CLUSTER, nod: 0 },
    ...JADE_VINE_RACEME_SPECS.map((spec) => ({
      position: spec.position,
      rotation: spec.rotation,
      scale: spec.scale,
      nod: spec.nod,
    })),
  ],
  surfaces: JADE_VINE_RACEME_SPECS.flatMap((spec, i) => {
    const cluster = i + 1;
    const stageScale = spec.young ? 0.08 : 1;
    const stage = (open: number) => open * stageScale;
    let organSlot = 0;
    const nextDelay = (offset: number) =>
      racemeDelay(spec.delay + offset, cluster * 8 + organSlot++);
    return [
      {
        name: "reflexed jade-vine banner",
        cluster,
        role: "banner" as const,
        tissue: "guide" as const,
        sample: (u: number, v: number, open: number) =>
          jadeVineBanner(u, v, stage(open)),
        thickness: 0.011,
        flexible: !spec.young,
        delay: nextDelay(0),
        cage: [4, 6] as [number, number],
        mobileCage: [2, 3] as [number, number],
        overviewColumns: 2,
        overviewRows: spec.young ? 2 : 3,
        compliance: 0.000048,
        shapeCompliance: 0.0024,
      },
      ...[-1, 1].map((sign) => ({
        name: "short lateral jade-vine wing",
        cluster,
        role: "wing" as const,
        sample: (u: number, v: number, open: number) =>
          jadeVineWing(sign)(u, v, stage(open)),
        thickness: 0.01,
        flexible: !spec.young,
        delay: nextDelay(0.02),
        cage: [3, 4] as [number, number],
        mobileCage: [1, 2] as [number, number],
        overviewColumns: 1,
        overviewRows: spec.young ? 1 : 2,
        compliance: 0.000032,
        shapeCompliance: 0.0018,
      })),
      ...[-1, 1].map((sign) => ({
        name: "curved beak-like jade-vine keel",
        cluster,
        role: "keel" as const,
        tissue: "inner" as const,
        sample: (u: number, v: number, open: number) =>
          jadeVineKeel(sign)(u, v, stage(open)),
        thickness: 0.012,
        flexible: !spec.young,
        delay: nextDelay(0.035),
        cage: [3, 6] as [number, number],
        mobileCage: [2, 3] as [number, number],
        overviewColumns: 2,
        overviewRows: spec.young ? 2 : 4,
        compliance: 0.000024,
        shapeCompliance: 0.0015,
      })),
      {
        name: "round-toothed campanulate calyx",
        cluster,
        role: "calyx" as const,
        periodic: true,
        thickness: 0.01,
        overviewColumns: spec.young ? 5 : 10,
        overviewRows: 1,
        sample: (u: number, v: number, open: number) =>
          jadeVineCalyx(u, v, stage(open)),
      },
    ];
  }),
  organs: [
    {
      name: "pendant jade-vine raceme rachis",
      cluster: 0,
      overviewSides: 4,
      points: [
        [0, 0, 0],
        [0, 0.11, 0.09],
        [0, 0.06, 0.21],
        [rachisX(-0.45), -0.45, 0.22],
        [rachisX(-0.98), -0.98, 0.22],
        [rachisX(-1.42), -1.42, 0.22],
        [rachisX(-1.72), -1.72, 0.22],
      ],
      radius: 0.022,
      endRadius: 0.0075,
      color: "#6b7e53",
      tipColor: "#85a66c",
    },
    ...JADE_VINE_RACEME_SPECS.map((spec): SpecimenOrgan => {
      const axis = clusterAxis(spec.rotation);
      const mid: Vec3 = [
        spec.position[0] - axis[0] * 0.065,
        spec.position[1] - axis[1] * 0.065 + 0.014,
        spec.position[2] - axis[2] * 0.065,
      ];
      return {
        name: "raceme flower pedicel",
        cluster: 0,
        overviewSides: 3,
        points: [spec.rachisAttach, mid, spec.position],
        radius: spec.young ? 0.0085 : 0.011,
        endRadius: spec.young ? 0.005 : 0.0068,
        color: "#6d915c",
        tipColor: "#7ea86e",
      };
    }),
    ...JADE_VINE_RACEME_SPECS.flatMap((spec, i): SpecimenOrgan[] => {
      const cluster = i + 1;
      const stageScale = spec.young ? 0.08 : 1;
      return [
        ...Array.from({ length: 10 }, (_, j): SpecimenOrgan => ({
          name: j === 9 ? "free tenth stamen" : "united stamen",
          overviewSides: 3,
          fine: j < 9,
          cluster,
          bloomMorph: true,
          points: stamenPoints(j, 1, stageScale),
          foldedPoints: stamenPoints(j, 0, stageScale),
          radius: j === 9 ? 0.0042 : 0.0045,
          foldedRadius: 0.0028,
          endRadius: 0.0085,
          color: "#76c9ad",
          tipColor: "#f0e1a8",
        })),
        {
          name: "included curved style",
          overviewSides: 3,
          cluster,
          bloomMorph: true,
          points: stylePoints(1, stageScale),
          foldedPoints: stylePoints(0, stageScale),
          radius: 0.006,
          foldedRadius: 0.0038,
          endRadius: 0.0082,
          color: "#8ce0c2",
          tipColor: "#e6f5d8",
        },
      ];
    }),
  ],
};
