// Test-only draft oracle evaluator, NOT a production core export.
const fail = (name) => {
  throw new Error(name);
};
const dense = (a) => {
  for (let i = 0; i < a.length; i++) if (!Object.hasOwn(a, i)) return false;
  return true;
};
const vec = (a, n, name) => {
  if (
    !Array.isArray(a) ||
    a.length !== n ||
    !dense(a) ||
    !a.every(Number.isFinite)
  )
    fail(name);
  return a;
};
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const norm = (a, name) => {
  const n = Math.hypot(...a);
  if (!Number.isFinite(n) || n === 0) fail(name);
  return a.map((v) => v / n);
};
// A finite binary64 input is exactly coefficient * 2**exponent. Decode its
// bits, then evaluate the six Leibniz terms with BigInt on a common grid.
// This reference does not import or reproduce the runtime interval guard.
const dyadic = (value) => {
  const bits = new DataView(new ArrayBuffer(8));
  bits.setFloat64(0, value);
  const word = bits.getBigUint64(0);
  const encodedExponent = Number((word >> 52n) & 0x7ffn);
  const fraction = word & ((1n << 52n) - 1n);
  const magnitude = encodedExponent === 0 ? fraction : (1n << 52n) | fraction;
  return {
    coefficient: word >> 63n ? -magnitude : magnitude,
    exponent: encodedExponent === 0 ? -1074 : encodedExponent - 1075,
  };
};
const exactDeterminant = (values) => {
  const parts = values.map(dyadic);
  const nonzero = parts.filter(({ coefficient }) => coefficient !== 0n);
  const exponent = nonzero.length
    ? Math.min(...nonzero.map((part) => part.exponent))
    : 0;
  const [a, b, c, d, e, f, g, h, i] = parts.map((part) =>
    part.coefficient === 0n
      ? 0n
      : part.coefficient << BigInt(part.exponent - exponent),
  );
  return {
    coefficient:
      a * e * i + b * f * g + c * d * h - c * e * g - b * d * i - a * f * h,
    exponent: 3 * exponent,
  };
};
const compareMagnitude = (value, limit) => {
  const exponent = Math.min(value.exponent, limit.exponent);
  const magnitude =
    value.coefficient < 0n ? -value.coefficient : value.coefficient;
  const a = magnitude << BigInt(value.exponent - exponent);
  const b = limit.coefficient << BigInt(limit.exponent - exponent);
  return a < b ? -1 : a > b ? 1 : 0;
};
const determinantSign = (values) => {
  const exact = exactDeterminant(values);
  // The original bounded fixture domain is retained. Compare before any
  // rounding, against the exact binary64 values of these two limits.
  if (
    compareMagnitude(exact, dyadic(1e-12)) < 0 ||
    compareMagnitude(exact, dyadic(Number.MAX_VALUE)) > 0
  )
    fail("singular or unsupported near-singular transform");
  return exact.coefficient < 0n ? -1 : 1;
};
export function convert(v) {
  const f = v.frame;
  if (
    !f ||
    f.handedness !== "right" ||
    f.up !== "+Y" ||
    f.front !== "+Z" ||
    f.units !== "m" ||
    f.calibration !== "synthetic-not-measured"
  )
    fail("frame: explicit synthetic RH/Y-up/+Z/meters required");
  const m = vec(v.matrix, 16, "matrix");
  if (m[3] !== 0 || m[7] !== 0 || m[11] !== 0 || m[15] !== 1) fail("affine");
  const p = vec(v.point, 3, "point"),
    n = norm(vec(v.normal, 3, "normal"), "normal"),
    t = norm(vec(v.tangent, 3, "tangent"), "tangent");
  if (Math.abs(dot(n, t)) > 1e-12) fail("orthogonal normal/tangent required");
  if (v.tangentSign !== 1 && v.tangentSign !== -1) fail("tangentSign");
  if (
    !Array.isArray(v.indices) ||
    v.indices.length !== 3 ||
    !dense(v.indices) ||
    !v.indices.every((x) => Number.isSafeInteger(x) && x >= 0) ||
    new Set(v.indices).size !== 3
  )
    fail("indices");
  const [a, b, c, d, e, f0, g, h, i] = [
    m[0],
    m[4],
    m[8],
    m[1],
    m[5],
    m[9],
    m[2],
    m[6],
    m[10],
  ];
  const co = [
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
  const sign = determinantSign([a, b, c, d, e, f0, g, h, i]);
  const linear = (q) => [
    a * q[0] + b * q[1] + c * q[2],
    d * q[0] + e * q[1] + f0 * q[2],
    g * q[0] + h * q[1] + i * q[2],
  ];
  const point = linear(p).map((x, j) => x + m[12 + j]);
  // Unit(A^-T n) = sign(det(A)) * Unit(cofactor(A) n). The magnitude
  // cancels during normalization; no rounded determinant is needed here.
  const normal = norm(
    [0, 1, 2].map(
      (r) =>
        (co[r * 3] * n[0] + co[r * 3 + 1] * n[1] + co[r * 3 + 2] * n[2]) / sign,
    ),
    "normal output",
  );
  const tangent = norm(linear(t), "tangent output");
  vec(point, 3, "point output");
  const reflected = sign < 0;
  return {
    point,
    normal,
    tangent,
    tangentSign: v.tangentSign * (reflected ? -1 : 1),
    indices: reflected
      ? [v.indices[0], v.indices[2], v.indices[1]]
      : [...v.indices],
    calibration: f.calibration,
  };
}
