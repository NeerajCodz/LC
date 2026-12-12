// Renderer-neutral compatibility preview of LC's V1 stem node collar frame.
// Frozen formula: lib/three/plantAttachments.ts and lib/flowers/wind.ts at 6c3604f.

export interface LegacyStemNode {
  readonly t: number;
  readonly angle: number;
  readonly offset?: readonly [number, number, number];
}

export interface LegacyStemPose {
  readonly stemLength: number;
  readonly supportHeight: number;
  readonly growth: number;
  readonly motion: {
    readonly x: number;
    readonly z: number;
    readonly drop: number;
  };
}

// Use intrinsic getters rather than instanceof: the caller may live in a
// different realm, and plain objects can spoof length or Symbol.toStringTag.
const typedArrayPrototype: object = Object.getPrototypeOf(
  Float64Array.prototype,
);
const typedArrayTag = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag,
)!.get!;
const typedArrayLength = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  "length",
)!.get!;

function requireOutput(out: Float64Array): void {
  if (
    typedArrayTag.call(out) !== "Float64Array" ||
    typedArrayLength.call(out) !== 16
  )
    throw new TypeError(
      "out must be a live Float64Array with exactly 16 slots",
    );
}

function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(label + " must be finite");
  return value;
}

function unitInterval(value: number, label: string): number {
  if (finite(value, label) < 0 || value > 1)
    throw new RangeError(label + " must be between 0 and 1");
  return value;
}

/**
 * Write the frozen stem-local column-major affine, returning the caller's view.
 * Derived entries must be finite before any write. Invertibility is not implied.
 */
export function writeLegacyStemNodeFrame(
  out: Float64Array,
  node: LegacyStemNode,
  pose: LegacyStemPose,
): Float64Array {
  requireOutput(out);
  const t = unitInterval(node.t, "t"),
    angle = finite(node.angle, "angle"),
    growth = unitInterval(pose.growth, "growth"),
    support = unitInterval(pose.supportHeight, "supportHeight"),
    length = finite(pose.stemLength, "stemLength");
  if (length <= 0) throw new RangeError("stemLength must be positive");

  const offset = node.offset;
  if (offset !== undefined && (!Array.isArray(offset) || offset.length !== 3))
    throw new TypeError("offset must contain exactly three coordinates");
  const ox = offset === undefined ? 0 : finite(offset[0], "offset x"),
    oy = offset === undefined ? 0 : finite(offset[1], "offset y"),
    oz = offset === undefined ? 0 : finite(offset[2], "offset z");
  const motion = pose.motion;
  const x = finite(motion.x, "motion x"),
    z = finite(motion.z, "motion z"),
    drop = finite(motion.drop, "motion drop");

  // Keep V1 operation order, including its support normalization before
  // dividing slope by stem length and its collar-specific minimum growth.
  const g = Math.max(0.03, growth),
    free = Math.max(0.05, 1 - support),
    h = Math.max(0, Math.min(1, (t - support) / free)),
    w = (h * h * (3 - h)) / 2,
    slope = (3 * h - 1.5 * h * h) / free / length,
    ca = Math.cos(angle),
    sa = Math.sin(angle);
  const shearX = finite(x * slope, "x shear"),
    scaleY = finite(g - drop * slope, "y scale"),
    shearZ = finite(z * slope, "z shear"),
    tx = finite(0.025 * Math.sin(t * Math.PI) + ox * g + x * w, "frame x"),
    ty = finite(-length + (length * t + oy) * g - drop * w, "frame y"),
    tz = finite(oz * g + z * w, "frame z");

  // A caller's input getter could have resized or detached the buffer. No
  // user code runs after this check and normal element writes are in-range.
  requireOutput(out);
  out[0] = ca;
  out[1] = 0;
  out[2] = -sa;
  out[3] = 0;
  out[4] = shearX;
  out[5] = scaleY;
  out[6] = shearZ;
  out[7] = 0;
  out[8] = sa;
  out[9] = 0;
  out[10] = ca;
  out[11] = 0;
  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}
