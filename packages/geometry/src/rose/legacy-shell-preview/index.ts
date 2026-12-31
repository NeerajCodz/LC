/**
 * Isolated GEO-001 shell-kernel preview, derived from LC 6c3604f.
 * Six authored source profiles, NOT a Rose graph, evaluator, plant or 42 placements.
 * Coordinates retain unknown legacy units. No renderer/DOM or accepted core-ID binding.
 * DEC-004 (#59): Frozen-source inbound rights are unresolved; release on hold.
 */
import { samplePetal, type PetalProfile } from "../../sealed-petal/index.mjs";

export type LegacyRoseShellQuality =
  "overview" | "low" | "medium" | "high" | "ultra";

export interface LegacyRoseShellBuffers {
  readonly sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
  /** Source-array locator only, not a stable botanical organ ID. */
  readonly sourceLayerIndex: number;
  readonly coordinateSpace: "legacy-unmeasured";
  readonly columns: number;
  readonly rows: number;
  /** Open shell, xyz triples. All arrays are fresh and caller-owned. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint16Array;
  /** Absolute (not delta) closed shell with identical ordered topology. */
  readonly closedPositions: Float32Array;
  readonly closedNormals: Float32Array;
}

// Internal only: supported inputs are the six exact authored profiles, not arbitrary shapes.
const DEFAULTS = {
  length: 1,
  width: 0.8,
  cup: 0.22,
  curl: 0.12,
  edge: 0.12,
  ripple: 0.015,
  twist: 0.025,
  taper: 0.6,
  thickness: 0.014,
  roundness: 1,
};
const PROFILES: readonly PetalProfile[] = [
  {
    ...DEFAULTS,
    length: 1.02,
    width: 1.12,
    cup: 0.12,
    curl: 0.15,
    edge: 0.19,
    ripple: 0.022,
  },
  {
    ...DEFAULTS,
    length: 0.97,
    width: 1.07,
    cup: 0.15,
    curl: 0.12,
    edge: 0.18,
  },
  {
    ...DEFAULTS,
    length: 0.82,
    width: 0.86,
    cup: 0.18,
    curl: 0.12,
    edge: 0.16,
  },
  {
    ...DEFAULTS,
    length: 0.66,
    width: 0.59,
    cup: 0.3,
    curl: 0.24,
    edge: 0.14,
  },
  {
    ...DEFAULTS,
    length: 0.49,
    width: 0.43,
    cup: 0.22,
    curl: 0.18,
    twist: 0.08,
    edge: 0.065,
  },
  {
    ...DEFAULTS,
    length: 0.35,
    width: 0.28,
    cup: 0.12,
    curl: 0.1,
    twist: 0.08,
    edge: 0.04,
  },
].map(
  (profile, layer): PetalProfile => ({
    profileId: `legacy-rose-shell-${layer}`,
    length: profile.length,
    width: profile.width,
    thickness: profile.thickness,
    marginTeeth: 0,
    prepare(seed) {
      return prepareRoseShell(profile, seed);
    },
  }),
);
const QUALITIES: Record<LegacyRoseShellQuality, true> = {
  overview: true,
  low: true,
  medium: true,
  high: true,
  ultra: true,
};

/**
 * Generate one reusable local petal shell for an authored Rose layer.
 * layer is 0..5, seed is an explicit uint32; default quality is legacy high.
 * There is no placement, bloom animation, material, calibration or identity binding.
 * Invalid/out-of-contract inputs throw RangeError before allocation.
 */
export function createLegacyRoseShellPreview(
  sourceLayerIndex: number,
  seed: number,
  quality: LegacyRoseShellQuality = "high",
): LegacyRoseShellBuffers {
  if (
    !Number.isInteger(sourceLayerIndex) ||
    sourceLayerIndex < 0 ||
    sourceLayerIndex >= PROFILES.length
  ) {
    throw new RangeError(
      "sourceLayerIndex must be an integer from 0 through 5",
    );
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError("seed must be a uint32 integer");
  }
  if (typeof quality !== "string" || !Object.hasOwn(QUALITIES, quality)) {
    throw new RangeError(
      "quality must be overview, low, medium, high or ultra",
    );
  }
  const profile = PROFILES[sourceLayerIndex]!;
  const shell = samplePetal(
    {
      // Private sampler labels, not botanical IDs or a material binding.
      meshId: profile.profileId,
      organId: profile.profileId,
      materialId: "legacy-rose-shell-preview",
      // Legacy accepts -0; the shared sampler requires canonical uint32.
      seed: seed >>> 0,
      quality,
    },
    profile,
  );
  return {
    sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
    sourceLayerIndex,
    coordinateSpace: "legacy-unmeasured",
    columns: shell.metadata.columns,
    rows: shell.metadata.rows,
    positions: shell.position,
    normals: shell.normal,
    uvs: shell.uv,
    colors: shell.color,
    // These six profiles are bounded to 10,146 vertices at every quality.
    indices: shell.index as Uint16Array,
    closedPositions: shell.foldedPosition,
    closedNormals: shell.foldedNormal,
  };
}

function prepareRoseShell(
  profile: typeof DEFAULTS,
  seed: number,
): ReturnType<PetalProfile["prepare"]> {
  const random = seededRandom(seed);
  const phase = random() * Math.PI * 2;
  const asymmetry = (random() - 0.5) * 0.09;
  const rounded = profile.roundness;
  return (across, t) => {
    const u = across * 2 - 1;
    const sinHeight = Math.sin(Math.PI * t);
    // The tiny nonzero root margin keeps the shell manifold.
    const envelope =
      0.006 +
      Math.pow(
        Math.max(
          0,
          Math.sin(Math.PI * Math.pow(t, 0.83) * (1 - rounded * 0.43)),
        ),
        profile.taper,
      );
    const edge = Math.pow(Math.abs(u), 3);
    const ruffle = Math.max(edge, Math.pow(t, 6) * rounded * 0.8);
    const ruffleEnvelope = Math.sin(t * Math.PI * (1 - rounded * 0.3));
    const x =
      u * profile.width * 0.5 * envelope * (1 + asymmetry * u) +
      sinHeight * asymmetry * profile.width;
    const y =
      profile.length *
        (t * (1 - rounded * 0.3 * (1 - Math.sqrt(Math.max(0, 1 - u * u))))) +
      Math.sin(u * 4.8 + phase) * profile.ripple * ruffle * ruffleEnvelope;
    const z =
      profile.length * (profile.cup * t * t + profile.curl * Math.pow(t, 5)) -
      profile.edge * u * u * envelope * Math.sqrt(t) +
      profile.ripple * Math.sin(u * 13 + t * 18 + phase) * ruffle *
        ruffleEnvelope +
      profile.twist * u * t * t * envelope;
    const veins = Math.cos(u * 24 + t * 3) * 0.018 * sinHeight;
    const shade = 0.83 + 0.13 * Math.pow(t, 0.55) + edge * 0.025 + veins;

    // Wrap around the bud envelope; tips approach the axis without crossing it.
    const radius = 0.028 + profile.length * 0.235 * sinHeight;
    const angle = u * 1.13;
    return {
      open: [x, y, z],
      folded: [
        Math.sin(angle) * radius,
        profile.length * t * (1 - 0.12 * u * u),
        Math.cos(angle) * radius + profile.length * 0.125 * t - 0.028,
      ],
      color: [shade, shade, shade],
    };
  };
}

// Same Mulberry32 draw order as the frozen kernel: phase, then asymmetry.
function seededRandom(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

