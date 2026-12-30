import type { Point, Sample } from "./samples.mjs";
import {
  ambientWeights,
  morphShell,
  previewResolution,
  shell,
  type BoragePreviewQuality,
} from "./shell.mjs";

type AuthoredSurface = {
  name: string;
  role: "petal" | "calyx";
  tissue?: "inner";
  overviewColumns: number;
  overviewRows: number;
  thickness: number;
  sample: Sample;
};

/** Extra local specimens from frozen cluster 1, separate from the corolla/cyme APIs. */
export function evaluateBorageCalyxPreview(
  quality: BoragePreviewQuality,
  bloom: number,
) {
  const [tierColumns, tierRows] = previewResolution(quality, bloom);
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
    const weights = ambientWeights(sourceSurfaceOrdinal, bloom);
    return {
      id: "borage-preview/surface/" + sourceSurfaceOrdinal,
      sourceSurfaceOrdinal,
      cluster: 1 as const,
      delay: 0,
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
    const scaleOrdinal = 2 + 3 * lobe;
    const calyxAngle = ((lobe + 0.5) * Math.PI * 2) / 5;
    const sinA = Math.sin(calyxAngle);
    const cosA = Math.cos(calyxAngle);
    const calyx = evaluateSurface(scaleOrdinal + 1, {
      name: "hairy persistent borage calyx lobe",
      role: "calyx",
      overviewColumns: 1,
      overviewRows: 2,
      thickness: 0.009,
      sample: matureCalyxLobe(sinA, cosA),
    });
    surfaces.push(
      evaluateSurface(scaleOrdinal, {
        name: "white notched borage faucal scale",
        role: "petal",
        tissue: "inner",
        overviewColumns: 1,
        overviewRows: 1,
        thickness: 0.008,
        sample: matureFaucalScale(lobe),
      }),
      calyx,
    );
    bristles.push(calyxBristle(lobe, sinA, cosA, calyx));
  }
  return {
    coordinateSpace: "first-mature-flower-local" as const,
    units: "legacy-authored-units-unresolved" as const,
    quality,
    bloom,
    surfaces,
    bristles,
  };
}

function matureFaucalScale(index: number): Sample {
  const angle = (index * Math.PI * 2) / 5;
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);
  return (u, v, open) => {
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

function matureCalyxLobe(sinA: number, cosA: number): Sample {
  return (u, v, open) => {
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
  lobe: number,
  sinA: number,
  cosA: number,
  carrier: {
    id: string;
    sourceSurfaceOrdinal: number;
    cluster: 1;
    sample: Sample;
  },
) {
  // Cluster 1 has frozen cyme-node index 0. This is an analytic sampler root,
  // not a vertex of, or attachment constraint on, the offset shell.
  const rootUV = [0.5, 0.36 + ((lobe * 7) % 5) * 0.08] as const;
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
  // Ten stalk/bract organs precede the first cluster; each lobe adds three
  // reproductive organs followed by its bristle.
  const sourceOrganOrdinal = 13 + 4 * lobe;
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
