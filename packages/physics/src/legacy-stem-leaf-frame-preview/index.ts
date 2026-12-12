// Renderer-neutral preview of frozen LC's stem-local leaf carrier (6c3604f).
// The separate BotanicalStem node decoration uses an unpitched affine frame.

type Scalar3 = readonly [number, number, number];

export interface LegacyStemLeafNode {
  /** Normalized authored height on the undeformed stem. */
  readonly t: number;
  readonly angle: number;
  readonly scale?: number;
  readonly offset?: Scalar3;
}

export interface LegacyStemLeafPose {
  readonly stemLength: number;
  readonly supportHeight: number;
  /** The source's optional authored base pitch. Its presence selects YXZ. */
  readonly leafTilt?: number;
  readonly growth: number;
  readonly motion: {
    readonly x: number;
    readonly z: number;
    readonly drop: number;
  };
  /** Retained scene phase, not either clock exposed by the spring replay. */
  readonly scenePhaseSeconds: number;
  /** Resolved source windStrength × profile.flutter, zero in reduced motion. */
  readonly bladeWind: number;
}

export interface LegacyStemLeafFrame {
  readonly position: Scalar3;
  readonly rotationRadians: Scalar3;
  readonly rotationOrder: "XYZ" | "YXZ";
  readonly uniformScale: number;
}

function finite(value: number, name: string): number {
  if (!Number.isFinite(value)) throw new RangeError(name + " must be finite");
  return value;
}

function unit(value: number, name: string): number {
  const n = finite(value, name);
  if (n < 0 || n > 1) throw new RangeError(name + " must be within [0, 1]");
  return n;
}

function positive(value: number, name: string): number {
  const n = finite(value, name);
  if (n <= 0) throw new RangeError(name + " must be positive");
  return n;
}

/** Evaluates one authored carrier without changing the provided pose or node. */
export function evaluateLegacyStemLeafFrame(
  node: LegacyStemLeafNode,
  ordinal: number,
  pose: LegacyStemLeafPose,
): LegacyStemLeafFrame {
  const t = unit(node.t, "node.t");
  const angle = finite(node.angle, "node.angle");
  const nodeScale = node.scale;
  const scalar =
    nodeScale === undefined ? 1 : positive(nodeScale, "node.scale");
  if (!Number.isSafeInteger(ordinal) || ordinal < 0) {
    throw new RangeError("ordinal must be a nonnegative safe integer");
  }

  let ox = 0;
  let oy = 0;
  let oz = 0;
  const offset = node.offset;
  if (offset !== undefined) {
    if (!Array.isArray(offset) || offset.length !== 3)
      throw new RangeError("node.offset must contain three components");
    ox = finite(offset[0], "node.offset.x");
    oy = finite(offset[1], "node.offset.y");
    oz = finite(offset[2], "node.offset.z");
  }
  const length = positive(pose.stemLength, "stemLength");
  const support = unit(pose.supportHeight, "supportHeight");
  const g = Math.max(0.03, unit(pose.growth, "growth"));
  const motion = pose.motion;
  const mx = finite(motion.x, "motion.x");
  const mz = finite(motion.z, "motion.z");
  const drop = finite(motion.drop, "motion.drop");
  const phase = finite(pose.scenePhaseSeconds, "scenePhaseSeconds");
  if (phase < 0) throw new RangeError("scenePhaseSeconds must be nonnegative");
  const wind = finite(pose.bladeWind, "bladeWind");
  const leafTilt = pose.leafTilt;
  const tilt = leafTilt === undefined ? 0.9 : finite(leafTilt, "leafTilt");

  // Preserve the V1 support remapping and arithmetic order for the carrier.
  const h = Math.max(
    0,
    Math.min(1, (t - support) / Math.max(0.05, 1 - support)),
  );
  const w = (h * h * (3 - h)) / 2;
  const x = finite(
    0.025 * Math.sin(t * Math.PI) + ox * g + mx * w,
    "position.x",
  );
  const y = finite(-length + (length * t + oy) * g - drop * w, "position.y");
  const z = finite(oz * g + mz * w, "position.z");
  const pitch = finite(
    tilt + Math.sin(phase * 1.3 + ordinal) * 0.035 * wind,
    "pitch",
  );
  const uniformScale = positive(
    scalar * Math.max(0.03, Math.min(1, (g - 0.15) / 0.85)),
    "uniform scale",
  );

  return {
    position: [x, y, z],
    rotationRadians: [pitch, angle, 0.1],
    rotationOrder: leafTilt === undefined ? "XYZ" : "YXZ",
    uniformScale,
  };
}
