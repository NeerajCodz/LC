/**
 * Private position-only V1 parity preview. No head-pose/contact/clock solver,
 * mesh, normal, animation, bounds, world transform or rendering integration.
 */
export interface LegacyHeadStalkEndpointsInput {
  /** Exact authored first point, in the undeformed shared head/stem coordinates. */
  readonly root: readonly [number, number, number];
  /** Exact authored last point. Do not infer it from a head-center proxy. */
  readonly tip: readonly [number, number, number];
  /**
   * Actual resolved head-local -> shared stem-local H, column-major affine 4x4.
   * This is NOT head.matrixWorld. Rotation, translation, scale and shear are
   * evaluated as supplied; no inverse or rigid/orthonormal claim is made.
   */
  readonly head: Float64Array;
  readonly stemLength: number;
  /** Already-resolved normalized support height; V1's own clamp is preserved. */
  readonly supportHeight: number;
  /** Already-resolved growth; V1 clamps to at least 0.03, not to at most 1. */
  readonly growth: number;
  readonly motion: {
    readonly x: number;
    readonly z: number;
    readonly drop: number;
  };
}

function finite(value: number, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
  return value;
}

const typedArrayPrototype = Object.getPrototypeOf(Float64Array.prototype);
const getTypedArrayName = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag,
)!.get!;
const getTypedArrayBuffer = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  "buffer",
)!.get!;
const getTypedArrayLength = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  "length",
)!.get!;
const getArrayBufferByteLength = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  "byteLength",
)!.get!;

function isLocalArrayBuffer(value: unknown): boolean {
  try {
    // Unlike a prototype check, this rejects even a relabeled SharedArrayBuffer.
    getArrayBufferByteLength.call(value);
  } catch {
    return false;
  }
  return value instanceof ArrayBuffer;
}

function requireBuffer(
  value: Float64Array,
  length: number,
  name: string,
): void {
  // Read the real element kind before property/prototype checks or proxy traps.
  if (
    getTypedArrayName.call(value) !== "Float64Array" ||
    Object.getPrototypeOf(value) !== Float64Array.prototype ||
    Object.hasOwn(value, "length") ||
    Object.hasOwn(value, "buffer") ||
    !isLocalArrayBuffer(getTypedArrayBuffer.call(value)) ||
    getTypedArrayLength.call(value) !== length
  ) {
    throw new TypeError(
      `${name} must be an ordinary, non-shared Float64Array of length ${length}`,
    );
  }
}

/**
 * Write [rootX, rootY, rootZ, tipX, tipY, tipZ] in shared stem-local space.
 *
 * Below-head roots bridge to the bent/grown stem; tips remain carried by H.
 * Roots at/above Y=0 have no bridge: BOTH endpoints follow H, even for a
 * descending tip. The transform + correction operation order is intentionally
 * retained from frozen LC V1 writeHeadAttachmentVertex, not simplified to a
 * direct stem-root assignment (which changes floating-point cancellation).
 *
 * All inputs are snapshotted and all six results checked before any write.
 * Caller-owned 6-value subviews may overlap H. Shared buffers, nonfinite values,
 * perspective matrices and below-head nonpositive/nonfinite spans are rejected.
 * Singular affine H is valid for positions; this does not validate normals.
 */
export function writeLegacyHeadStalkEndpointsPreview(
  target: Float64Array,
  input: LegacyHeadStalkEndpointsInput,
): Float64Array {
  requireBuffer(target, 6, "target");
  if (!input || typeof input !== "object")
    throw new TypeError("input is required");
  const { root, tip, head, motion } = input;
  if (
    !Array.isArray(root) ||
    root.length !== 3 ||
    !Array.isArray(tip) ||
    tip.length !== 3
  ) {
    throw new TypeError("root and tip must be three-number tuples");
  }
  if (!motion || typeof motion !== "object")
    throw new TypeError("motion is required");
  requireBuffer(head, 16, "head");
  const rx = finite(root[0], "root.x"),
    ry = finite(root[1], "root.y"),
    rz = finite(root[2], "root.z"),
    tx = finite(tip[0], "tip.x"),
    ty = finite(tip[1], "tip.y"),
    tz = finite(tip[2], "tip.z"),
    length = finite(input.stemLength, "stemLength"),
    support = finite(input.supportHeight, "supportHeight"),
    g = Math.max(0.03, finite(input.growth, "growth")),
    mx = finite(motion.x, "motion.x"),
    mz = finite(motion.z, "motion.z"),
    drop = finite(motion.drop, "motion.drop"),
    e0 = finite(head[0], "head[0]"),
    e1 = finite(head[1], "head[1]"),
    e2 = finite(head[2], "head[2]"),
    e3 = finite(head[3], "head[3]"),
    e4 = finite(head[4], "head[4]"),
    e5 = finite(head[5], "head[5]"),
    e6 = finite(head[6], "head[6]"),
    e7 = finite(head[7], "head[7]"),
    e8 = finite(head[8], "head[8]"),
    e9 = finite(head[9], "head[9]"),
    e10 = finite(head[10], "head[10]"),
    e11 = finite(head[11], "head[11]"),
    e12 = finite(head[12], "head[12]"),
    e13 = finite(head[13], "head[13]"),
    e14 = finite(head[14], "head[14]"),
    e15 = finite(head[15], "head[15]");
  if (!(length > 0)) throw new RangeError("stemLength must be positive");
  if (e3 !== 0 || e7 !== 0 || e11 !== 0 || e15 !== 1)
    throw new RangeError("head must be affine, not perspective");

  const hx = e0 * rx + e4 * ry + e8 * rz + e12,
    hy = e1 * rx + e5 * ry + e9 * rz + e13,
    hz = e2 * rx + e6 * ry + e10 * rz + e14;
  let dx = 0,
    dy = 0,
    dz = 0,
    rootAmount = 0,
    tipAmount = 0;
  if (ry < 0) {
    const span = ty - ry;
    if (!(span > 0) || !Number.isFinite(span)) {
      throw new RangeError(
        "A below-head stalk must have a finite positive vertical span",
      );
    }
    const t = Math.max(0, Math.min(1, (ry + length) / length)),
      free = Math.max(0.05, 1 - support),
      height = Math.max(0, Math.min(1, (t - support) / free)),
      weight = (height * height * (3 - height)) / 2;
    dx = rx + mx * weight - hx;
    dy = -length + (ry + length) * g - drop * weight - hy;
    dz = rz + mz * weight - hz;
    rootAmount = Math.max(0, Math.min(1, (ty - ry) / span));
    tipAmount = Math.max(0, Math.min(1, (ty - ty) / span));
  }

  const rootX = finite(hx + dx * rootAmount, "result.root.x"),
    rootY = finite(hy + dy * rootAmount, "result.root.y"),
    rootZ = finite(hz + dz * rootAmount, "result.root.z"),
    tipX = finite(
      e0 * tx + e4 * ty + e8 * tz + e12 + dx * tipAmount,
      "result.tip.x",
    ),
    tipY = finite(
      e1 * tx + e5 * ty + e9 * tz + e13 + dy * tipAmount,
      "result.tip.y",
    ),
    tipZ = finite(
      e2 * tx + e6 * ty + e10 * tz + e14 + dz * tipAmount,
      "result.tip.z",
    );
  // Input accessors must not be able to leave a detached target silently unwritten.
  requireBuffer(target, 6, "target");
  target[0] = rootX;
  target[1] = rootY;
  target[2] = rootZ;
  target[3] = tipX;
  target[4] = tipY;
  target[5] = tipZ;
  return target;
}
