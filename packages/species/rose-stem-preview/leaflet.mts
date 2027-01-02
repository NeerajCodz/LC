import {
  samplePetal,
  type Petal,
  type PetalJob,
  type PetalProfile,
} from "../../geometry/src/sealed-petal/index.mjs";

// Frozen V1 LeafSprig Rose profile, in blade-local source units.
const SEED = 73;
const LENGTH = 0.43;
const WIDTH = 0.26;
const CUP = 0.12;
const CURL = 0.12;
const EDGE = 0.05;
const RIPPLE = 0.006;
const TWIST = 0.025;
const TAPER = 0.72;
const THICKNESS = 0.005;
const MARGIN_TEETH = 15;
const MARGIN_DEPTH = 0.09;
const ASYMMETRY_AMPLITUDE = 0.09;
const FOLD_WRAP = 1.13;

// The first two seed-73 Mulberry32 draws (uint32 / 2^32) from the frozen
// lib/three/noise.ts, in round-trip decimal form. Keep the V1 transforms.
const PHASE = 0.7474775793962181 * Math.PI * 2;
const BIAS = (0.8875488217454404 - 0.5) * ASYMMETRY_AMPLITUDE;

const sampleBladeSite: ReturnType<PetalProfile["prepare"]> = (s, t) => {
  const u = s * 2 - 1;
  const wave = Math.sin(t * Math.PI);
  const envelope =
    0.006 + Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.83))), TAPER);
  const margin =
    1 - MARGIN_DEPTH * (0.5 + 0.5 * Math.cos(t * Math.PI * 2 * MARGIN_TEETH));
  const edge = Math.pow(Math.abs(u), 3);
  const x =
    u * WIDTH * 0.5 * envelope * margin * (1 + BIAS * u) + wave * BIAS * WIDTH;
  const y = LENGTH * t + Math.sin(u * 4.8 + PHASE) * RIPPLE * edge * wave;
  const z =
    LENGTH * (CUP * t * t + CURL * Math.pow(t, 5)) -
    EDGE * u * u * envelope * Math.sqrt(t) +
    RIPPLE * Math.sin(u * 13 + t * 18 + PHASE) * edge * wave +
    TWIST * u * t * t * envelope;

  const radius = 0.028 + LENGTH * 0.235 * wave;
  const foldAngle = u * FOLD_WRAP;
  const shade =
    0.83 +
    0.13 * Math.pow(t, 0.55) +
    edge * 0.025 +
    Math.cos(u * 24 + t * 3) * 0.018 * wave;
  return {
    open: [x, y, z],
    folded: [
      Math.sin(foldAngle) * radius,
      LENGTH * t * (1 - 0.12 * u * u),
      Math.cos(foldAngle) * radius + LENGTH * 0.125 * t - 0.028,
    ],
    color: [shade, shade, shade],
  };
};

const profile: PetalProfile = {
  profileId: "legacy-rose-leaflet-73",
  length: LENGTH,
  width: WIDTH,
  marginTeeth: MARGIN_TEETH,
  thickness: THICKNESS,
  prepare: () => sampleBladeSite,
};

/** One occurrence-neutral blade in local source units; buffers are caller-owned. */
export function sampleLegacyRoseLeafletBlade(quality: PetalJob["quality"]): Petal {
  return samplePetal(
    {
      meshId: "blade-73",
      organId: "leaflet",
      materialId: "leaf",
      seed: SEED,
      quality,
    },
    profile,
  );
}
