import { Euler, Quaternion, Vector3 } from "three";
import type { Quality, Vec3 } from "@/lib/flowers/types";
import { createOrganicTube } from "@/lib/three/organicTube";
import { seededRandom } from "@/lib/three/noise";
import type {
  SpecimenModel,
  SpecimenOrgan,
  SpecimenSurface,
} from "@/lib/three/specimenModel";

const UP = new Vector3(0, 1, 0);

function clusterRotation(dir: Vec3): Vec3 {
  const target = new Vector3(...dir).normalize();
  const q = new Quaternion().setFromUnitVectors(UP, target);
  const e = new Euler().setFromQuaternion(q, "XYZ");
  return [e.x, e.y, e.z];
}

/** Euler-spiral scorpioid cyme rising smoothly from the stem tip and coiling inward. */
export function borageCymeAxis(t: number): Vec3 {
  let x = 0;
  let y = 0;
  const steps = 32;
  for (let i = 0; i < steps; i++) {
    const u = ((i + 0.5) / steps) * t;
    const theta = 5.2 * u * (0.62 + 0.38 * u);
    const ds = (t / steps) * 1.52 * (1 - 0.52 * u);
    x += Math.sin(theta) * ds;
    y += Math.cos(theta) * ds;
  }
  return [x, y, 0.055 * Math.sin(Math.PI * t)];
}

/** Short fused basal corolla tube uniting the five star lobes. */
export function borageCorollaTube(
  u: number,
  v: number,
  stage: number,
  young = false,
): Vec3 {
  const open = stage * (young ? 0.04 : 1);
  const a = u * Math.PI * 2;
  const r = 0.042 + (0.013 + 0.023 * open) * v;
  return [Math.sin(a) * r, 0.008 + 0.043 * v, Math.cos(a) * r];
}

function lobeSpine(
  v: number,
  open: number,
  index: number,
): { r: number; y: number; phi: number } {
  const archOpen = Math.sin((open * Math.PI) / 2);
  const length = 0.262 + (0.112 + 0.012 * Math.sin(index * 1.9)) * archOpen;
  let r = 0.054 + 0.02 * archOpen;
  let y = 0.048;
  const steps = 10;
  const ds = (v * length) / steps;
  let phi = 0;

  for (let step = 0; step < steps; step++) {
    const t = ((step + 0.5) / steps) * v;
    const phiBud = 0.25 * Math.cos(Math.PI * t) - 0.13;
    const phiOpen =
      1.48 + 0.65 * t ** 1.15 + 0.05 * Math.sin(index * 2.3) * t;
    phi = phiBud * (1 - archOpen) + phiOpen * archOpen;
    r += Math.sin(phi) * ds;
    y += Math.cos(phi) * ds;
  }
  return { r, y, phi };
}

/** Pointed ovate-lanceolate star corolla lobe, spreading and slightly reflexed when open. */
export function borageCorollaLobe(
  index: number,
  young = false,
): SpecimenSurface["sample"] {
  const angle = (index * Math.PI * 2) / 5;
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);

  return (u, v, stage) => {
    const open = stage * (young ? 0.04 : 1);
    const across = 2 * u - 1;
    const { r: spineR, y: spineY, phi } = lobeSpine(v, open, index);

    // Ovate-acuminate silhouette: wide shoulder around v=0.25, acute star point at v=1.
    const shoulder = Math.sin(Math.PI * Math.pow(v, 0.62)) ** 0.72;
    const acumen = 1 - 0.25 * Math.max(0, (v - 0.35) / 0.65);
    const openHalfWidth = (0.04 * (1 - v) + 0.118 * shoulder * acumen + 0.003);
    const budHalfWidth =
      0.024 * (1 - v) + 0.026 * Math.sin(Math.PI * v) ** 0.7 + 0.003;
    const halfWidth = budHalfWidth * (1 - open) + openHalfWidth * open;
    const widthOffset = across * halfWidth;

    const midrib = 0.011 * (1 - across * across) * Math.sin(Math.PI * v);
    const budCup = -0.009 * across * across * Math.sin(Math.PI * v) * (1 - open);
    const revolute = -0.008 * across * across * Math.sin(Math.PI * v) * open;
    const normalOffset = midrib + budCup + revolute;

    const r = spineR + Math.cos(phi) * normalOffset;
    const y = spineY - Math.sin(phi) * normalOffset;

    return [sinA * r + cosA * widthOffset, y, cosA * r - sinA * widthOffset];
  };
}

/** Raised white emarginate (notched) faucal scale opposite each corolla lobe at the throat. */
export function borageFaucalScale(
  index: number,
  young = false,
): SpecimenSurface["sample"] {
  const angle = (index * Math.PI * 2) / 5;
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);

  return (u, v, stage) => {
    const open = stage * (young ? 0.04 : 1);
    const w = 2 * u - 1;
    const notch = 1 - 0.26 * Math.exp(-w * w * 14);
    const halfWidth =
      (0.019 + 0.014 * Math.sin(Math.PI * v * 0.85)) *
      (1 - 0.12 * v * v) *
      (0.58 + 0.42 * open);
    const pocket = -0.011 * (1 - w * w) * Math.sin(Math.PI * v) * open;
    const r =
      (0.043 - 0.009 * v) * (1 - open) +
      (0.068 - 0.018 * Math.sin(Math.PI * 0.65 * v) + pocket) * open;
    const y =
      (0.044 + 0.052 * v * notch) * (1 - open) +
      (0.047 + 0.076 * v * notch) * open;
    const widthOffset = w * halfWidth;
    return [sinA * r + cosA * widthOffset, y, cosA * r - sinA * widthOffset];
  };
}

/** Narrow linear-lanceolate persistent green calyx lobe alternating with the corolla lobes. */
export function borageCalyxLobe(
  index: number,
  young = false,
): SpecimenSurface["sample"] {
  const angle = ((index + 0.5) * Math.PI * 2) / 5;
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);

  return (u, v, stage) => {
    const open = stage * (young ? 0.04 : 1);
    const w = 2 * u - 1;
    const halfWidth =
      (0.022 * (1 - v) + 0.015 * Math.sin(Math.PI * v) ** 0.8 + 0.003) *
      (0.84 + 0.16 * open);
    const rClosed = 0.048 + 0.052 * Math.sin(Math.PI * v) - 0.023 * v;
    const yClosed = -0.004 + 0.338 * v;
    const rOpen = 0.046 + 0.295 * v;
    const yOpen = -0.004 + 0.01 * Math.sin(Math.PI * v) - 0.1 * v ** 1.25;

    const r = rClosed * (1 - open) + rOpen * open;
    const y = yClosed * (1 - open) + yOpen * open;
    const widthOffset = w * halfWidth;
    const keel = -0.005 * (1 - w * w) * Math.sin(Math.PI * v);
    return [
      sinA * (r + keel) + cosA * widthOffset,
      y,
      cosA * (r + keel) - sinA * widthOffset,
    ];
  };
}

const CYME_NODES = [
  { t: 0.14, pos: [-0.31, -0.02, 0.22] as Vec3, dir: [-0.42, -0.38, 0.82] as Vec3, scale: 0.84, delay: 0, young: false, nod: 0.02 },
  { t: 0.3, pos: [0.14, 0.18, 0.44] as Vec3, dir: [0.08, -0.44, 0.89] as Vec3, scale: 0.82, delay: 0.03, young: false, nod: 0.02 },
  { t: 0.46, pos: [0.6, 0.22, 0.24] as Vec3, dir: [0.72, -0.46, 0.52] as Vec3, scale: 0.78, delay: 0.06, young: false, nod: 0.02 },
  { t: 0.63, pos: [0.64, 0.09, -0.18] as Vec3, dir: [0.64, -0.48, -0.6] as Vec3, scale: 0.68, delay: 0.09, young: false, nod: 0.018 },
  { t: 0.8, pos: [0.53, -0.04, 0.09] as Vec3, dir: [0.32, -0.88, 0.35] as Vec3, scale: 0.48, delay: 0.12, young: true, nod: 0.014 },
  { t: 0.94, pos: [0.34, -0.07, 0.04] as Vec3, dir: [-0.36, -0.88, 0.31] as Vec3, scale: 0.38, delay: 0.14, young: true, nod: 0.012 },
];

export const BORAGE_HEAD_CENTER: Vec3 = [0.16, 0.14, 0.16];

export const BORAGE_MODEL: SpecimenModel = {
  ambientSurfaceBatching: true,
  clusters: [
    { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1, nod: 0 },
    ...CYME_NODES.map((node) => ({
      position: node.pos,
      rotation: clusterRotation(node.dir),
      scale: node.scale,
      nod: node.nod,
    })),
  ],
  surfaces: [],
  organs: [],
};

export const BORAGE_STALKS: SpecimenOrgan[] = [
  {
    name: "scorpioid borage cyme axis",
    cluster: 0,
    overviewSides: 4,
    points: Array.from({ length: 9 }, (_, i) => borageCymeAxis(i / 8)),
    radius: 0.024,
    endRadius: 0.008,
    color: "#6b8b4d",
    tipColor: "#85a264",
  },
  ...CYME_NODES.map((node): SpecimenOrgan => {
    const root = borageCymeAxis(node.t);
    const dir = new Vector3(...node.dir).normalize();
    const mid: Vec3 = [
      root[0] + (node.pos[0] - root[0]) * 0.42,
      Math.max(root[1], node.pos[1]) + 0.055,
      root[2] + (node.pos[2] - root[2]) * 0.42,
    ];
    const preTip: Vec3 = [
      node.pos[0] - dir.x * 0.055,
      node.pos[1] - dir.y * 0.055,
      node.pos[2] - dir.z * 0.055,
    ];
    return {
      name: "nodding borage floral pedicel",
      cluster: 0,
      overviewSides: 3,
      points: [root, mid, preTip, node.pos],
      radius: 0.012,
      endRadius: 0.0085,
      color: "#729154",
      tipColor: "#839f63",
    };
  }),
  ...CYME_NODES.slice(0, 3).map((node, index): SpecimenOrgan => {
    const root = borageCymeAxis(node.t);
    const side = index === 1 ? -1 : 1;
    return {
      name: "leafy borage cyme bract",
      cluster: 0,
      overviewSides: 3,
      flatten: 0.26,
      points: [
        root,
        [root[0] - 0.03 * side, root[1] + 0.075, root[2] - 0.035],
        [root[0] - 0.06 * side, root[1] + 0.145, root[2] - 0.07],
      ],
      radius: 0.026,
      endRadius: 0.003,
      color: "#557c42",
      tipColor: "#6d9452",
    };
  }),
];

BORAGE_MODEL.organs.push(...BORAGE_STALKS);

for (let index = 0; index < CYME_NODES.length; index++) {
  const cluster = index + 1;
  const { delay, young } = CYME_NODES[index];

  BORAGE_MODEL.surfaces.push({
    name: "short fused borage corolla tube",
    cluster,
    role: "tube",
    periodic: true,
    thickness: 0.0085,
    overviewColumns: 5,
    overviewRows: 1,
    delay,
    sample: (u, v, stage) => borageCorollaTube(u, v, stage, young),
  });

  for (let lobe = 0; lobe < 5; lobe++) {
    BORAGE_MODEL.surfaces.push(
      {
        name: "pointed borage star corolla lobe",
        cluster,
        role: "petal",
        flexible: true,
        cage: young ? [2, 3] : [3, 5],
        mobileCage: [2, 3],
        overviewColumns: 2,
        overviewRows: 2,
        thickness: 0.0085,
        delay,
        compliance: 0.000042,
        shapeCompliance: 0.00045,
        sample: borageCorollaLobe(lobe, young),
      },
      {
        name: "white notched borage faucal scale",
        cluster,
        role: "petal",
        tissue: "inner",
        overviewColumns: 1,
        overviewRows: 1,
        thickness: 0.008,
        delay,
        sample: borageFaucalScale(lobe, young),
      },
      {
        name: "hairy persistent borage calyx lobe",
        cluster,
        role: "calyx",
        overviewColumns: 1,
        overviewRows: young ? 1 : 2,
        thickness: 0.009,
        delay,
        sample: borageCalyxLobe(lobe, young),
      },
    );

    // Stamens alternate with the five corolla lobes and faucal scales.
    const a = ((lobe + 0.5) * Math.PI * 2) / 5;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const maturity = (o: number) => o * (young ? 0.04 : 1);

    const filamentPts = (o: number): Vec3[] => {
      const m = maturity(o);
      const r0 = 0.036 + 0.02 * m;
      const r1 = 0.024 + 0.008 * m;
      return [
        [sinA * r0, 0.024 + 0.002 * m, cosA * r0],
        [sinA * r1, 0.056 + 0.01 * m, cosA * r1],
      ];
    };
    const appendagePts = (o: number): Vec3[] => {
      const m = maturity(o);
      const r0 = 0.027 + 0.015 * m;
      const r1 = 0.024 + 0.014 * m;
      return [
        [sinA * r0, 0.052 + 0.01 * m, cosA * r0],
        [sinA * r1, 0.115 + 0.033 * m, cosA * r1],
      ];
    };
    const antherPts = (o: number): Vec3[] => {
      const m = maturity(o);
      const r0 = 0.022 + 0.009 * m;
      const rMid = 0.015 + 0.006 * m;
      const rTip = 0.006 + 0.001 * m;
      return [
        [sinA * r0, 0.054 + 0.01 * m, cosA * r0],
        [sinA * rMid, 0.132 + 0.03 * m, cosA * rMid],
        [sinA * rTip, 0.215 + 0.06 * m, cosA * rTip],
      ];
    };

    BORAGE_MODEL.organs.push(
      {
        name: "dilated borage stamen filament",
        cluster,
        bloomMorph: true,
        overviewSides: 3,
        points: filamentPts(1),
        foldedPoints: filamentPts(0),
        radius: 0.0085,
        foldedRadius: 0.006,
        endRadius: 0.0055,
        color: "#e2dfec",
        tipColor: "#b7afc8",
      },
      {
        name: "borage anther basal appendage",
        cluster,
        bloomMorph: true,
        overviewSides: 3,
        flatten: 0.65,
        points: appendagePts(1),
        foldedPoints: appendagePts(0),
        radius: 0.0075,
        foldedRadius: 0.005,
        endRadius: 0.0025,
        color: "#2d1e40",
        tipColor: "#180f24",
      },
      {
        name: "connivent dark borage anther",
        cluster,
        bloomMorph: true,
        overviewSides: 3,
        flatten: 0.62,
        points: antherPts(1),
        foldedPoints: antherPts(0),
        radius: 0.0135,
        foldedRadius: 0.009,
        endRadius: 0.004,
        color: "#241733",
        tipColor: "#140c1e",
      },
    );

    if (!young || lobe < 3) {
      const calyxSample = borageCalyxLobe(lobe, young);
      const v = 0.36 + ((lobe * 7 + index * 3) % 5) * 0.08;
      const hairPts = (o: number): Vec3[] => {
        const root = calyxSample(0.5, v, o);
        const dirScale = 0.022 + 0.006 * (lobe % 2);
        return [
          root,
          [
            root[0] + sinA * dirScale * (0.4 + 0.6 * o),
            root[1] - dirScale * (0.65 * o - 0.35 * (1 - o)),
            root[2] + cosA * dirScale * (0.4 + 0.6 * o),
          ],
        ];
      };
      BORAGE_MODEL.organs.push({
        name: "borage calyx bristle hair",
        cluster,
        fine: true,
        bloomMorph: true,
        overviewSides: 3,
        points: hairPts(1),
        foldedPoints: hairPts(0),
        radius: 0.0012,
        endRadius: 0.00025,
        color: "#cad4b3",
        tipColor: "#eef2df",
      });
    }
  }

  BORAGE_MODEL.organs.push(
    {
      name: "central borage style and stigma",
      cluster,
      bloomMorph: true,
      overviewSides: 3,
      points: [
        [0, 0.022, 0],
        [0, 0.15, 0],
        [0, young ? 0.22 : 0.288, 0],
      ],
      foldedPoints: [
        [0, 0.02, 0],
        [0, 0.12, 0],
        [0, 0.22, 0],
      ],
      radius: 0.0042,
      foldedRadius: 0.0032,
      endRadius: 0.0055,
      color: "#cdd6b4",
      tipColor: "#efecda",
    },
    {
      name: "four-parted superior borage ovary",
      cluster,
      bloomMorph: false,
      overviewSides: 3,
      points: [
        [0, 0.006, 0],
        [0, 0.022, 0],
        [0, 0.036, 0],
      ],
      radius: 0.025,
      endRadius: 0.013,
      color: "#70944a",
      tipColor: "#8ead5b",
    },
  );
}

/** Stiff spreading trichomes rooted on real stem vertices for BotanicalStem deformation. */
export function borageStemHairs(
  quality: Quality,
  length: number,
  radius: number,
): SpecimenOrgan[] {
  const low = quality === "overview" || quality === "low";
  const segments = low ? 40 : 80;
  const sides = low ? 10 : 18;
  const stem = createOrganicTube({
    points: [
      [0, -length, 0],
      [0.025, -length * 0.55, 0],
      [0, 0, 0],
    ],
    radius: radius * 1.2,
    endRadius: radius,
    segments,
    sides,
    grain: 0.05,
  });
  const random = seededRandom(6421);
  const count = { overview: 6, low: 16, medium: 28, high: 48, ultra: 72 }[
    quality
  ];
  const positions = stem.getAttribute("position");
  const normals = stem.getAttribute("normal");
  const root = new Vector3();
  const normal = new Vector3();
  const tip = new Vector3();

  try {
    return Array.from({ length: count }, () => {
      const ring = Math.floor(segments * (0.1 + random() * 0.85));
      const vertex = ring * sides + Math.floor(random() * sides);
      root.fromBufferAttribute(positions, vertex);
      normal.fromBufferAttribute(normals, vertex).normalize();
      tip.copy(root).addScaledVector(normal, 0.022 + random() * 0.014);
      tip.y += 0.004;
      return {
        name: "borage hispid stem bristle",
        cluster: 0,
        points: [root.toArray(), tip.toArray()],
        radius: 0.0015,
        endRadius: 0.00025,
        color: "#c5cfb0",
        tipColor: "#eef2df",
      };
    });
  } finally {
    stem.dispose();
  }
}
