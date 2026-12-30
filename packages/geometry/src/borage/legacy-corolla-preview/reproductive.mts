import { borageFlowerFrame } from "./cyme.mjs";
import type { Point } from "./samples.mjs";

type ReproductiveOrgan = {
  id: string;
  sourceOrganOrdinal: number;
  ownerId: string;
  role: "filament" | "appendage" | "anther" | "style" | "ovary";
  name: string;
  cluster: number;
  bloomMorph: boolean;
  overviewSides?: number;
  flatten?: number;
  points: Point[];
  foldedPoints?: Point[];
  radius: number;
  foldedRadius?: number;
  endRadius: number;
  color: string;
  tipColor: string;
};

// Frozen V1 model order (6c3604f3b660f96d1cb708fa9261b44c0e8a78d5).
// Axis, pedicels and bracts occupy the first ten slots. Each flower then
// contributes 17 reproductive organs and five mature or three young bristles.
const firstOrganOrdinals = [10, 32, 54, 76, 98, 118] as const;

function organId(sourceOrganOrdinal: number) {
  return "borage-preview/organ/" + sourceOrganOrdinal;
}

function filamentPoints(sinA: number, cosA: number, m: number): Point[] {
  const r0 = 0.036 + 0.02 * m;
  const r1 = 0.024 + 0.008 * m;
  return [
    [sinA * r0, 0.024 + 0.002 * m, cosA * r0],
    [sinA * r1, 0.056 + 0.01 * m, cosA * r1],
  ];
}

function appendagePoints(sinA: number, cosA: number, m: number): Point[] {
  const r0 = 0.027 + 0.015 * m;
  const r1 = 0.024 + 0.014 * m;
  return [
    [sinA * r0, 0.052 + 0.01 * m, cosA * r0],
    [sinA * r1, 0.115 + 0.033 * m, cosA * r1],
  ];
}

function antherPoints(sinA: number, cosA: number, m: number): Point[] {
  const r0 = 0.022 + 0.009 * m;
  const rMid = 0.015 + 0.006 * m;
  const rTip = 0.006 + 0.001 * m;
  return [
    [sinA * r0, 0.054 + 0.01 * m, cosA * r0],
    [sinA * rMid, 0.132 + 0.03 * m, cosA * rMid],
    [sinA * rTip, 0.215 + 0.06 * m, cosA * rTip],
  ];
}

/** Frozen flower-local organ endpoints and their parent frame, without mesh or morph evaluation. */
export function evaluateBorageReproductivePreview(sourceClusterOrdinal: number) {
  const cluster = borageFlowerFrame(sourceClusterOrdinal);
  const ownerId = cluster.id;
  const young = cluster.kind === "young";
  const open = young ? 0.04 : 1;
  let sourceOrganOrdinal = firstOrganOrdinals[sourceClusterOrdinal - 1];
  const organs: ReproductiveOrgan[] = [];

  for (let lobe = 0; lobe < 5; lobe++) {
    const a = ((lobe + 0.5) * Math.PI * 2) / 5;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    organs.push(
      {
        id: organId(sourceOrganOrdinal),
        sourceOrganOrdinal: sourceOrganOrdinal++,
        ownerId,
        role: "filament",
        name: "dilated borage stamen filament",
        cluster: sourceClusterOrdinal,
        bloomMorph: true,
        overviewSides: 3,
        points: filamentPoints(sinA, cosA, open),
        foldedPoints: filamentPoints(sinA, cosA, 0),
        radius: 0.0085,
        foldedRadius: 0.006,
        endRadius: 0.0055,
        color: "#e2dfec",
        tipColor: "#b7afc8",
      },
      {
        id: organId(sourceOrganOrdinal),
        sourceOrganOrdinal: sourceOrganOrdinal++,
        ownerId,
        role: "appendage",
        name: "borage anther basal appendage",
        cluster: sourceClusterOrdinal,
        bloomMorph: true,
        overviewSides: 3,
        flatten: 0.65,
        points: appendagePoints(sinA, cosA, open),
        foldedPoints: appendagePoints(sinA, cosA, 0),
        radius: 0.0075,
        foldedRadius: 0.005,
        endRadius: 0.0025,
        color: "#2d1e40",
        tipColor: "#180f24",
      },
      {
        id: organId(sourceOrganOrdinal),
        sourceOrganOrdinal: sourceOrganOrdinal++,
        ownerId,
        role: "anther",
        name: "connivent dark borage anther",
        cluster: sourceClusterOrdinal,
        bloomMorph: true,
        flatten: 0.62,
        points: antherPoints(sinA, cosA, open),
        foldedPoints: antherPoints(sinA, cosA, 0),
        radius: 0.0135,
        foldedRadius: 0.009,
        endRadius: 0.004,
        color: "#241733",
        tipColor: "#140c1e",
      },
    );
    // The separate calyx descriptor owns this interleaved source slot.
    if (!young || lobe < 3) sourceOrganOrdinal++;
  }

  organs.push(
    {
      id: organId(sourceOrganOrdinal),
      sourceOrganOrdinal: sourceOrganOrdinal++,
      ownerId,
      role: "style",
      name: "central borage style and stigma",
      cluster: sourceClusterOrdinal,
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
      id: organId(sourceOrganOrdinal),
      sourceOrganOrdinal,
      ownerId,
      role: "ovary",
      name: "four-parted superior borage ovary",
      cluster: sourceClusterOrdinal,
      bloomMorph: false,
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

  return {
    coordinateSpace:
      sourceClusterOrdinal === 1
        ? ("first-mature-flower-local" as const)
        : ("borage-flower-local" as const),
    units: "legacy-authored-units-unresolved" as const,
    cluster,
    organs,
  };
}
