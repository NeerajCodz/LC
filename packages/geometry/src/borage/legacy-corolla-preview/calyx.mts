import type { Point, Sample } from "./samples.mjs";
import {
  ambientWeights,
  morphShell,
  previewResolution,
  shell,
  type BoragePreviewQuality,
} from "./shell.mjs";

// The authored surface can be sampled between the endpoints used by the shell.
type AuthoredSample = (u: number, v: number, stage: number) => Point;

type AuthoredSurface = {
  name: string;
  role: "petal" | "calyx";
  tissue?: "inner";
  overviewColumns: number;
  overviewRows: number;
  thickness: number;
  sample: AuthoredSample;
};

// Frozen cyme node order and absolute organ offsets, without constructing cyme frames.
// Ten stalk/bract organs precede these slots; each has 15 stamens/appendages/anthers,
// five (mature) or three (young) bristles, then a style and an ovary.
const floralSlots = [
  { delay: 0, young: false, firstOrganOrdinal: 10 },
  { delay: 0.03, young: false, firstOrganOrdinal: 32 },
  { delay: 0.06, young: false, firstOrganOrdinal: 54 },
  { delay: 0.09, young: false, firstOrganOrdinal: 76 },
  { delay: 0.12, young: true, firstOrganOrdinal: 98 },
  { delay: 0.14, young: true, firstOrganOrdinal: 118 },
] as const;

/** Opt-in specimens in one frozen flower's local space, separate from the corolla/cyme APIs. */
export function evaluateBorageCalyxPreview(
  quality: BoragePreviewQuality,
  bloom: number,
  sourceClusterOrdinal = 1,
) {
  const [tierColumns, tierRows] = previewResolution(quality, bloom);
  if (
    !Number.isInteger(sourceClusterOrdinal) ||
    sourceClusterOrdinal < 1 ||
    sourceClusterOrdinal > floralSlots.length
  ) {
    throw new RangeError("Unsupported Borage preview cluster ordinal");
  }
  const nodeIndex = sourceClusterOrdinal - 1;
  const { delay, young, firstOrganOrdinal } = floralSlots[nodeIndex];
  const openingScale = young ? 0.04 : 1;
  // A tube plus five triples of corolla lobe, faucal scale and calyx lobe.
  const firstSurfaceOrdinal = nodeIndex * 16;
  const overview = quality === "overview";

  function evaluateSurface(
    sourceSurfaceOrdinal: number,
    authored: AuthoredSurface,
  ) {
    const columns = overview ? authored.overviewColumns : tierColumns;
    const rows = overview ? authored.overviewRows : tierRows;
    const geometry = shell(
      columns,
      rows,
      false,
      authored.sample,
      authored.thickness,
    );
    const weights = ambientWeights(sourceSurfaceOrdinal, bloom, delay);
    return {
      id: "borage-preview/surface/" + sourceSurfaceOrdinal,
      sourceSurfaceOrdinal,
      cluster: sourceClusterOrdinal,
      delay,
      ...authored,
      columns,
      rows,
      ...weights,
      ...geometry,
      ...morphShell(geometry, weights.openWeight),
    };
  }

  const surfaces: ReturnType<typeof evaluateSurface>[] = [];
  const bristles: ReturnType<typeof calyxBristle>[] = [];
  for (let lobe = 0; lobe < 5; lobe++) {
    const scaleOrdinal = firstSurfaceOrdinal + 2 + 3 * lobe;
    const calyxAngle = ((lobe + 0.5) * Math.PI * 2) / 5;
    const sinA = Math.sin(calyxAngle);
    const cosA = Math.cos(calyxAngle);
    const calyx = evaluateSurface(scaleOrdinal + 1, {
      name: "hairy persistent borage calyx lobe",
      role: "calyx",
      overviewColumns: 1,
      overviewRows: young ? 1 : 2,
      thickness: 0.009,
      sample: calyxLobe(sinA, cosA, openingScale),
    });
    surfaces.push(
      evaluateSurface(scaleOrdinal, {
        name: "white notched borage faucal scale",
        role: "petal",
        tissue: "inner",
        overviewColumns: 1,
        overviewRows: 1,
        thickness: 0.008,
        sample: faucalScale(lobe, openingScale),
      }),
      calyx,
    );
    if (!young || lobe < 3) {
      // Each bristle follows the lobe's three reproductive organs.
      const sourceOrganOrdinal = firstOrganOrdinal + 4 * lobe + 3;
      bristles.push(calyxBristle(sourceOrganOrdinal, lobe, sinA, cosA, calyx));
    }
  }
  return {
    coordinateSpace:
      sourceClusterOrdinal === 1
        ? ("first-mature-flower-local" as const)
        : ("borage-flower-local" as const),
    units: "legacy-authored-units-unresolved" as const,
    quality,
    bloom,
    surfaces,
    bristles,
  };
}

function faucalScale(index: number, openingScale: number): AuthoredSample {
  const angle = (index * Math.PI * 2) / 5;
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);
  return (u, v, stage) => {
    const open = stage * openingScale;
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

function calyxLobe(
  sinA: number,
  cosA: number,
  openingScale: number,
): AuthoredSample {
  return (u, v, stage) => {
    const open = stage * openingScale;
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

function calyxBristle(
  sourceOrganOrdinal: number,
  lobe: number,
  sinA: number,
  cosA: number,
  carrier: {
    id: string;
    sourceSurfaceOrdinal: number;
    cluster: number;
    sample: Sample;
  },
) {
  // The source roots hairs on the analytic sampler, not the offset shell grid.
  const nodeIndex = carrier.cluster - 1;
  const rootUV = [0.5, 0.36 + ((lobe * 7 + nodeIndex * 3) % 5) * 0.08] as const;
  const dirScale = 0.022 + 0.006 * (lobe % 2);
  const hairPoints = (open: 0 | 1): [Point, Point] => {
    const root = carrier.sample(...rootUV, open);
    return [
      root,
      [
        root[0] + sinA * dirScale * (0.4 + 0.6 * open),
        root[1] - dirScale * (0.65 * open - 0.35 * (1 - open)),
        root[2] + cosA * dirScale * (0.4 + 0.6 * open),
      ],
    ];
  };
  return {
    id: "borage-preview/organ/" + sourceOrganOrdinal,
    sourceOrganOrdinal,
    name: "borage calyx bristle hair",
    cluster: carrier.cluster,
    carrierSurfaceId: carrier.id,
    carrierSurfaceOrdinal: carrier.sourceSurfaceOrdinal,
    rootUV,
    fine: true,
    bloomMorph: true,
    overviewSides: 3,
    points: hairPoints(1),
    foldedPoints: hairPoints(0),
    radius: 0.0012,
    endRadius: 0.00025,
    color: "#cad4b3",
    tipColor: "#eef2df",
  };
}
