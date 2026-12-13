/**
 * Private, provisional synthetic-coordinate preview. Not a stable LC ABI.
 * Conventions are bounded by the reviewed CORE-004 oracle draft (#591).
 * No renderer, scene, binary format, unit inference or physical calibration.
 */
export type Vec3 = [number, number, number];
export type TriangleIndices = [number, number, number];
export type SyntheticFrame = Readonly<{
  handedness: "right";
  up: "+Y";
  front: "+Z";
  units: "m";
  calibration: "synthetic-not-measured";
}>;
export type TangentFrame = { normal: Vec3; tangent: Vec3; sign: 1 | -1 };
export type Triangle = {
  positions: [Vec3, Vec3, Vec3];
  indices: TriangleIndices;
};
export interface SyntheticTransform {
  readonly frame: SyntheticFrame;
  /** Affine position: A*p + translation. */
  point(value: unknown): Vec3;
  /** Linear displacement: A*v. Magnitude is retained, including zero. */
  vector(value: unknown): Vec3;
  /** Unit inverse-transpose normal. */
  normal(value: unknown): Vec3;
  /** Unit tangent and normal; reflection flips handedness sign. */
  tangentFrame(normal: unknown, tangent: unknown, sign: unknown): TangentFrame;
  /** Exactly three positions and a permutation of their indices, not a mesh ABI. */
  triangle(positions: unknown, indices: unknown): Triangle;
}

function fail(field: string, reason: string): never {
  throw new RangeError(`${field}: ${reason}`);
}
function snapshotArray(
  value: unknown,
  length: number,
  field: string,
): unknown[] {
  if (
    !Array.isArray(value) ||
    Object.getOwnPropertyDescriptor(value, "length")?.value !== length
  )
    fail(field, `expected an array of length ${length}`);
  // Capture descriptors, not reads: an accessor could mutate later slots.
  const values: unknown[] = [];
  for (let i = 0; i < length; i++) {
    const element = Object.getOwnPropertyDescriptor(value, i);
    if (!element || !Object.hasOwn(element, "value"))
      fail(field, `expected own data element ${i}`);
    values.push(element.value);
  }
  return values;
}
function numbers(value: unknown, length: number, field: string): number[] {
  const values = snapshotArray(value, length, field);
  const result: number[] = [];
  for (let i = 0; i < length; i++) {
    const x = values[i];
    if (typeof x !== "number" || !Number.isFinite(x))
      fail(field, `element ${i} must be finite`);
    result.push(x);
  }
  return result;
}
function vec3(value: unknown, field: string): Vec3 {
  const a = numbers(value, 3, field);
  return [a[0]!, a[1]!, a[2]!];
}
function unit(value: Vec3, field: string): Vec3 {
  const length = Math.hypot(...value);
  if (!Number.isFinite(length) || length === 0)
    fail(field, "expected finite nonzero length");
  return [value[0] / length, value[1] / length, value[2] / length];
}
function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
const floatBits = new DataView(new ArrayBuffer(8));
function bitsOf(value: number): bigint {
  floatBits.setFloat64(0, value, false);
  return floatBits.getBigUint64(0, false);
}
function exactCoordinate(value: number): bigint {
  // Every finite binary64 is an integer multiple of 2^-1074. Scale onto
  // that common grid without rounding, including subnormals and signed zero.
  const bits = bitsOf(value);
  const exponent = (bits >> 52n) & 0x7ffn;
  const fraction = bits & ((1n << 52n) - 1n);
  const magnitude =
    exponent === 0n ? fraction : ((1n << 52n) | fraction) << (exponent - 1n);
  return bits >> 63n ? -magnitude : magnitude;
}
function exactPoint(p: Vec3): readonly [bigint, bigint, bigint] {
  return [exactCoordinate(p[0]), exactCoordinate(p[1]), exactCoordinate(p[2])];
}
function exactlyCollinear(a: Vec3, b: Vec3, c: Vec3): boolean {
  const [ax, ay, az] = exactPoint(a);
  const [bx, by, bz] = exactPoint(b);
  const [cx, cy, cz] = exactPoint(c);
  const ux = bx - ax,
    uy = by - ay,
    uz = bz - az;
  const vx = cx - ax,
    vy = cy - ay,
    vz = cz - az;
  // A zero 3D cross product is equivalent to all three projected minors vanishing.
  return uy * vz === uz * vy && uz * vx === ux * vz && ux * vy === uy * vx;
}
function requireTriangle(positions: [Vec3, Vec3, Vec3], field: string): void {
  const [a, b, c] = positions;
  const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cross: Vec3 = [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const area = Math.hypot(...cross);
  if (!Number.isFinite(area)) fail(field, "triangle area must be finite");
  // Keep the existing finite/nonzero rounded-area domain, but rounded
  // subtraction and multiplication alone cannot rule out exact collinearity.
  if (area === 0 || exactlyCollinear(a, b, c))
    fail(field, "degenerate triangle");
}

// Internal outward-rounded intervals enclose the determinant of the exact input
// doubles. They are a conservative acceptance filter, not an exact-value API or
// a condition-number estimate. Operations that overflow are unsupported.
type Interval = readonly [number, number];
function nextUp(value: number): number {
  if (value === 0) return Number.MIN_VALUE;
  const bits = bitsOf(value);
  floatBits.setBigUint64(0, value > 0 ? bits + 1n : bits - 1n, false);
  return floatBits.getFloat64(0, false);
}
function outward(low: number, high: number): Interval {
  if (!Number.isFinite(low) || !Number.isFinite(high))
    fail("matrix", "determinant interval outside finite supported domain");
  const bounds: Interval = [-nextUp(-low), nextUp(high)];
  if (!bounds.every(Number.isFinite))
    fail("matrix", "determinant interval outside finite supported domain");
  return bounds;
}
function intervalProduct(left: Interval, right: Interval): Interval {
  const products = [
    left[0] * right[0],
    left[0] * right[1],
    left[1] * right[0],
    left[1] * right[1],
  ];
  return outward(Math.min(...products), Math.max(...products));
}
function determinantSign(values: readonly number[]): 1 | -1 {
  // Six signed triple products, independent of the cofactor evaluation below.
  // Each arithmetic operation is expanded one representable double outward;
  // this also encloses underflow around zero, rather than using a relative-only
  // epsilon bound. Exact singularity necessarily leaves zero inside the result.
  const terms = [
    [0, 4, 8, 1],
    [1, 5, 6, 1],
    [2, 3, 7, 1],
    [2, 4, 6, -1],
    [1, 3, 8, -1],
    [0, 5, 7, -1],
  ] as const;
  let total: Interval = [0, 0];
  for (const [x, y, z, sign] of terms) {
    const a = values[x]!,
      b = values[y]!,
      c = values[z]!;
    const product = intervalProduct(intervalProduct([a, a], [b, b]), [c, c]);
    const term: Interval = sign === 1 ? product : [-product[1], -product[0]];
    total = outward(total[0] + term[0], total[1] + term[1]);
  }
  if (total[0] > 0) return 1;
  if (total[1] < 0) return -1;
  fail("matrix", "singular or unsupported determinant cancellation");
}

/**
 * Snapshot an explicit synthetic RH/+Y-up/+Z-front/metre frame and a
 * column-major 4x4 affine transform. Other conventions are deliberately rejected.
 * Rounded |det(A)| >= 1e-12 plus a finite determinant interval excluding zero
 * bounds this preview domain; neither is future SDK numerical policy.
 */
export function createSyntheticTransform(
  frame: unknown,
  matrix: unknown,
): SyntheticTransform {
  if (typeof frame !== "object" || frame === null || Array.isArray(frame))
    fail("frame", "expected explicit synthetic frame");
  const f = frame as Record<string, unknown>;
  if (
    f.handedness !== "right" ||
    f.up !== "+Y" ||
    f.front !== "+Z" ||
    f.units !== "m" ||
    f.calibration !== "synthetic-not-measured"
  )
    fail(
      "frame",
      "only explicit synthetic RH/+Y-up/+Z-front/meters is supported",
    );
  const m = numbers(matrix, 16, "matrix");
  if (m[3] !== 0 || m[7] !== 0 || m[11] !== 0 || m[15] !== 1)
    fail("matrix", "expected affine last row [0,0,0,1]");
  const [a, b, c, d, e, f0, g, h, i] = [
    m[0]!,
    m[4]!,
    m[8]!,
    m[1]!,
    m[5]!,
    m[9]!,
    m[2]!,
    m[6]!,
    m[10]!,
  ];
  const parity = determinantSign([a, b, c, d, e, f0, g, h, i]);
  // Cofactor rows represent det(A)*A^-T, not A^-1.
  const cofactors = [
    e * i - f0 * h,
    f0 * g - d * i,
    d * h - e * g,
    c * h - b * i,
    a * i - c * g,
    b * g - a * h,
    b * f0 - c * e,
    c * d - a * f0,
    a * e - b * d,
  ];
  const determinant = a * cofactors[0]! + b * cofactors[1]! + c * cofactors[2]!;
  if (
    !Number.isFinite(determinant) ||
    Math.abs(determinant) < 1e-12 ||
    !cofactors.every(Number.isFinite)
  )
    fail(
      "matrix",
      "singular or outside the finite supported determinant domain",
    );
  if ((determinant < 0 ? -1 : 1) !== parity)
    fail("matrix", "unsupported determinant cancellation sign disagreement");
  const linear = (q: Vec3): Vec3 => [
    a * q[0] + b * q[1] + c * q[2],
    d * q[0] + e * q[1] + f0 * q[2],
    g * q[0] + h * q[1] + i * q[2],
  ];
  const point = (value: unknown): Vec3 => {
    const p = linear(vec3(value, "point"));
    return vec3([p[0] + m[12]!, p[1] + m[13]!, p[2] + m[14]!], "point output");
  };
  const vector = (value: unknown): Vec3 =>
    vec3(linear(vec3(value, "vector")), "vector output");
  const normal = (value: unknown): Vec3 => {
    const n = unit(vec3(value, "normal"), "normal");
    const transformed = ([0, 1, 2] as const).map(
      (r) =>
        (cofactors[r * 3]! * n[0] +
          cofactors[r * 3 + 1]! * n[1] +
          cofactors[r * 3 + 2]! * n[2]) /
        determinant,
    );
    return unit(vec3(transformed, "normal output"), "normal output");
  };
  const tangentFrame = (
    normalValue: unknown,
    tangentValue: unknown,
    sign: unknown,
  ): TangentFrame => {
    const n = unit(vec3(normalValue, "normal"), "normal");
    const t = unit(vec3(tangentValue, "tangent"), "tangent");
    if (Math.abs(dot(n, t)) > 1e-12)
      fail("tangent", "normal and tangent must be orthogonal");
    if (sign !== 1 && sign !== -1) fail("sign", "expected +1 or -1");
    return {
      normal: normal(n),
      tangent: unit(vec3(linear(t), "tangent output"), "tangent output"),
      sign: sign === parity ? 1 : -1,
    };
  };
  const triangle = (
    positionsValue: unknown,
    indicesValue: unknown,
  ): Triangle => {
    const raw = snapshotArray(positionsValue, 3, "positions");
    const source: [Vec3, Vec3, Vec3] = [
      vec3(raw[0], "positions[0]"),
      vec3(raw[1], "positions[1]"),
      vec3(raw[2], "positions[2]"),
    ];
    const labels = numbers(indicesValue, 3, "indices");
    if (
      !labels.every((x) => Number.isSafeInteger(x) && x >= 0 && x < 3) ||
      new Set(labels).size !== 3
    )
      fail("indices", "expected three distinct integer indices in [0,3)");
    requireTriangle(source, "positions");
    const positions: [Vec3, Vec3, Vec3] = [
      point(source[0]),
      point(source[1]),
      point(source[2]),
    ];
    requireTriangle(positions, "positions output");
    // Publish only after validating the whole bounded triangle, never a partial result.
    return {
      positions,
      indices:
        parity === 1
          ? [labels[0]!, labels[1]!, labels[2]!]
          : [labels[0]!, labels[2]!, labels[1]!],
    };
  };
  return Object.freeze({
    frame: Object.freeze({
      handedness: "right",
      up: "+Y",
      front: "+Z",
      units: "m",
      calibration: "synthetic-not-measured",
    } as const),
    point,
    vector,
    normal,
    tangentFrame,
    triangle,
  });
}
