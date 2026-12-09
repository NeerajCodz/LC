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
  const determinant = a * co[0] + b * co[1] + c * co[2];
  // Narrow fixture domain: reject singular/ill-scaled rather than guess.
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12)
    fail("singular or unsupported near-singular transform");
  const linear = (q) => [
    a * q[0] + b * q[1] + c * q[2],
    d * q[0] + e * q[1] + f0 * q[2],
    g * q[0] + h * q[1] + i * q[2],
  ];
  const point = linear(p).map((x, j) => x + m[12 + j]);
  const normal = norm(
    [0, 1, 2].map(
      (r) =>
        (co[r * 3] * n[0] + co[r * 3 + 1] * n[1] + co[r * 3 + 2] * n[2]) /
        determinant,
    ),
    "normal output",
  );
  const tangent = norm(linear(t), "tangent output");
  vec(point, 3, "point output");
  const reflected = determinant < 0;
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
