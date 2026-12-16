// Authored profile chart for this one mature whorl: independent compact,
// broad-shouldered petals and outward-flaring narrow sepals. Coordinates
// are normalized to the inherited mount; no biological measurements.
type Sample = [height: number, radius: number, bearing: number];
type Pair = [Sample, Sample];
const rad = Math.PI / 180;
const sepal = [
  [3.28, 0.63, 0.09, 0.75, 1.12, 0.018],
  [2.91, 0.53, 0.12, 0.79, -1.04, -0.009],
  [3.12, 0.71, 0.07, 0.76, 0.71, 0.015],
  [3.34, 0.61, 0.1, 0.81, -1.21, -0.016],
  [3.04, 0.66, 0.14, 0.73, 0.47, 0.01],
];
const petal = [
  [4.09, 0.043, 0.0384, 0.64, 0.17, 0.035, 1.2, 0.032],
  [3.74, -0.079, 0.064, 0.74, 0.08, 0.085, -0.9, -0.028],
  [4.22, 0.097, 0.0512, 0.67, 0.23, -0.04, 1.35, 0.018],
  [4.18, -0.05, 0.0704, 0.6, 0.105, 0.04, -1.48, -0.035],
  [3.86, 0.065, 0.048, 0.72, 0.19, 0.065, 0.73, 0.04],
];

export function evertedSepal(k: number, t: number, q: number): Pair {
  const [height, eversion, ridge, narrow, steer, edgeCant] = sepal[k];
  const s = Math.sin(Math.PI * t),
    q2 = q * q,
    t2 = t * t;
  const bend =
    72 * k + 12 * (1 + 0.068 * s) * (1 - narrow * t ** 2.7) * q + steer * t2;
  const h =
    0.73 +
    (height - 0.73) * t -
    0.1 * t ** 3 * q2 +
    edgeCant * t2 * q +
    0.061 * s * (1 - q2);
  const r =
    1.48 +
    eversion * (0.26 * t + 0.74 * t2) +
    ridge * s * s * (1 - q2) +
    0.027 * t2 * q2;
  const depth = 0.16 - 0.064 * t + 0.009 * s * (1 - q2);
  return [
    [h, r, bend * rad],
    [h, r - depth, bend * rad],
  ];
}

export function compactPetal(k: number, t: number, q: number): Pair {
  const [reach, slope, round, narrow, crown, bend, steer, cant] = petal[k];
  const s = Math.sin(Math.PI * t),
    q2 = q * q;
  const a =
    36 +
    72 * k +
    12 * (1 + 0.087 * s) * (1 - narrow * t ** 2.8) * q +
    steer * t * (0.35 + 0.65 * t);
  // Fold the transverse ridge gradually, then roll the two rounded
  // shoulders unequally rather than applying a common tapered silhouette.
  const z =
    1.25 +
    slope * t +
    bend * s * s +
    crown * s * (1 - q2) ** 2 +
    cant * t * (1 - 0.4 * t) * q +
    0.034 * t * t * q2;
  const depth = 0.14 - 0.063 * t + 0.009 * s * (1 - q2),
    // Longitudinal return and transverse taper must not fold the polar
    // chart near the tip. Keep the rounded return shallow as it narrows.
    tipInset = round * t ** 3 * q2;
  return [
    [z - depth / 2, 0.886 + (reach - 0.886) * t - tipInset, a * rad],
    [z + depth / 2, 0.818 + (reach - 0.818) * t - tipInset, a * rad],
  ];
}
