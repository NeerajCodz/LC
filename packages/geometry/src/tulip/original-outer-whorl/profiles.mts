/*
 * Authored nominal R, not a calibrated scale. Each row is a horizontal
 * knot: height, radial reach, lateral drift, half spread, cup, half wall.
 * Rises between knots refine the two skins, not separate shells.
 */
type Section = [number, number, number, number, number, number];
const spoon: Section[] = [
  [0.125, 0.299, 0.0, 0.08, 0.011, 0.019],
  [0.151, 0.342, 0.001, 0.103, 0.017, 0.022],
  [0.195, 0.414, 0.005, 0.146, 0.034, 0.024],
  [0.255, 0.482, 0.012, 0.204, 0.048, 0.023],
  [0.356, 0.576, 0.022, 0.282, 0.067, 0.021],
  [0.462, 0.659, 0.026, 0.342, 0.085, 0.02],
  [0.542, 0.721, 0.02, 0.357, 0.092, 0.019],
  [0.616, 0.772, 0.008, 0.325, 0.084, 0.017],
  [0.672, 0.807, -0.004, 0.249, 0.058, 0.016],
  [0.714, 0.833, -0.009, 0.153, 0.028, 0.015],
  [0.733, 0.843, -0.006, 0.073, 0.008, 0.014],
  [0.748, 0.854, -0.004, 0.026, 0.001, 0.0125],
];
const spire: Section[] = [
  [0.125, 0.296, -0.001, 0.079, 0.012, 0.019],
  [0.151, 0.34, -0.003, 0.099, 0.018, 0.022],
  [0.195, 0.413, -0.007, 0.138, 0.03, 0.024],
  [0.273, 0.499, -0.013, 0.202, 0.049, 0.023],
  [0.369, 0.574, -0.015, 0.256, 0.061, 0.022],
  [0.48, 0.653, -0.009, 0.298, 0.075, 0.02],
  [0.563, 0.708, 0.005, 0.312, 0.078, 0.019],
  [0.64, 0.749, 0.022, 0.287, 0.069, 0.018],
  [0.723, 0.781, 0.036, 0.234, 0.058, 0.017],
  [0.791, 0.803, 0.042, 0.154, 0.034, 0.016],
  [0.823, 0.811, 0.041, 0.076, 0.011, 0.014],
  [0.838, 0.816, 0.039, 0.026, 0.001, 0.0125],
];
const reflex: Section[] = [
  [0.125, 0.294, 0.0, 0.078, 0.01, 0.019],
  [0.151, 0.343, 0.003, 0.106, 0.017, 0.022],
  [0.195, 0.419, 0.009, 0.163, 0.033, 0.024],
  [0.271, 0.491, 0.022, 0.238, 0.057, 0.023],
  [0.361, 0.566, 0.033, 0.316, 0.072, 0.021],
  [0.447, 0.633, 0.035, 0.376, 0.087, 0.02],
  [0.511, 0.684, 0.027, 0.387, 0.094, 0.019],
  [0.576, 0.734, 0.008, 0.31, 0.08, 0.018],
  [0.632, 0.784, -0.016, 0.233, 0.054, 0.017],
  [0.677, 0.838, -0.034, 0.149, 0.029, 0.017],
  [0.7, 0.878, -0.043, 0.076, 0.011, 0.015],
  [0.717, 0.906, -0.045, 0.026, 0.001, 0.0125],
];
export const profiles = [spoon, spire, reflex];
export const crowns = [
  [0.76, 0.86, -0.003],
  [0.85, 0.82, 0.038],
  [0.73, 0.914, -0.045],
];
// Monotone Hermite tangents damp extrema at the reflected shoulder and
// avoid invented undershoots in the rapidly narrowing distal wall.
function slope(a: Section, b: Section, k: number) {
  return (b[k] - a[k]) / (b[0] - a[0]);
}
function tangent(q: Section[], i: number, k: number) {
  if (i === 0) return slope(q[0], q[1], k);
  if (i === q.length - 1) return slope(q[i - 1], q[i], k);
  const a = slope(q[i - 1], q[i], k),
    b = slope(q[i], q[i + 1], k);
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
}
export function sections(knots: Section[]) {
  const out: Section[] = [knots[0]];
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1],
      b = knots[i],
      h = b[0] - a[0];
    const n = Math.ceil(
      Math.max(
        h / 0.023,
        Math.abs(b[1] - a[1]) / 0.035,
        Math.abs(b[3] - a[3]) / 0.031,
      ),
    );
    for (let j = 1; j < n; j++) {
      const t = j / n,
        u = 1 - t;
      out.push(
        a.map(
          (x, k) =>
            x * u * u * (1 + 2 * t) +
            b[k] * t * t * (1 + 2 * u) +
            h *
              t *
              u *
              (u * tangent(knots, i - 1, k) - t * tangent(knots, i, k)),
        ) as Section,
      );
    }
    out.push(b);
  }
  return out;
}
