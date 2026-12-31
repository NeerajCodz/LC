/** Derived from the authored LC Rose Calyx at 6c3604f, not a V2 geometry contract. */
import { createCollarBuffers } from "./collar";

const QUALITIES = ["overview", "low", "medium", "high", "ultra"] as const;
export type LegacyRoseCalyxQuality = (typeof QUALITIES)[number];
export interface LegacyRoseCollar {
  /** Column-major binary64 matrix from collar-local into authored head space. */
  readonly headFromLocal: Float64Array;
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** Linear-sRGB vertex RGB triples, not a material. */
  readonly linearRgb: Float32Array;
  readonly indices: Uint16Array;
}
export interface LegacyRoseSepalPlacement {
  /** Source array ordinal only, not a stable V2 organ ID. */
  readonly sourceSepalIndex: number;
  /** Column-major binary64 matrix from the common prototype into authored head space. */
  readonly headFromLocal: Float64Array;
}

const SEPAL_PROFILE = {
  length: 0.27,
  width: 0.11,
  cup: 0.08,
  curl: 0.18,
  edge: 0.02,
  ripple: 0.015,
  twist: 0.025,
  taper: 1.25,
  thickness: 0.006,
} as const;
export interface LegacyRoseCalyxPreview {
  readonly sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
  readonly coordinateSpace: "head-local";
  readonly units: "legacy-unmeasured";
  readonly collar: LegacyRoseCollar;
  /** Five source-ordered placements referring to the one unresolved prototype. */
  readonly sepals: readonly LegacyRoseSepalPlacement[];
  readonly sepalPrototype: {
    readonly geometryStatus: "not-generated";
    readonly componentSource: "components/flowers/Calyx.tsx";
    readonly generatorSource: "lib/three/geometry.ts#createPetalGeometry";
    readonly seed: 32;
    readonly quality: LegacyRoseCalyxQuality;
    readonly profile: typeof SEPAL_PROFILE;
    /** The source has an absolute folded target, but never applies it in Calyx. */
    readonly foldedWeight: 0;
    readonly animation: "none";
  };
}

/** Static calyx only. Returned arrays are caller-owned; no stem or whole-head transform. */
export function createLegacyRoseCalyxPreview(
  quality: LegacyRoseCalyxQuality = "high",
): LegacyRoseCalyxPreview {
  if (!QUALITIES.includes(quality)) {
    throw new RangeError(
      "quality must be overview, low, medium, high or ultra",
    );
  }

  const pitch = 1.8;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const sepals = Array.from({ length: 5 }, (_, i) => {
    const yaw = (i / 5) * Math.PI * 2;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    // Group translation and yaw precede local mesh pitch: T * Ry * Rx.
    return {
      sourceSepalIndex: i,
      headFromLocal: new Float64Array([
        cy,
        0,
        0 - sy,
        0,
        sy * sp,
        cp,
        cy * sp,
        0,
        sy * cp,
        -sp,
        cy * cp,
        0,
        0,
        -0.045,
        0,
        1,
      ]),
    };
  });
  return {
    sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
    coordinateSpace: "head-local",
    units: "legacy-unmeasured",
    collar: {
      ...createCollarBuffers(),
      headFromLocal: new Float64Array([
        1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
      ]),
    },
    sepals,
    sepalPrototype: {
      geometryStatus: "not-generated",
      componentSource: "components/flowers/Calyx.tsx",
      generatorSource: "lib/three/geometry.ts#createPetalGeometry",
      seed: 32,
      quality,
      profile: { ...SEPAL_PROFILE },
      foldedWeight: 0,
      animation: "none",
    },
  };
}
