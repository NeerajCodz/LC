// Fourth-whorl radial charts, in inherited pedicel radii. The two skins
// meet via a third rounded margin, not a flat cut through the blade.
type Sample = [height: number, radius: number, bearing: number];
const deg = Math.PI / 180;
const sepal = [
  [2.62, 0.82, 0.064, 1.18, -0.034],
  [3.15, 0.57, 0.081, -1.42, 0.023],
  [2.76, 0.67, 0.052, -0.71, 0.037],
  [2.97, 0.78, 0.095, 1.36, -0.016],
  [2.86, 0.62, 0.071, 0.86, 0.024],
];
const petal = [
  [3.86, 0.035, 0.11, 0.048, -1.18, 0.027, -0.74],
  [3.38, -0.043, 0.18, -0.042, 1.38, -0.014, 0.58],
  [3.49, 0.058, 0.073, 0.027, 0.96, 0.04, -0.85],
  [3.68, -0.022, 0.15, -0.05, -1.27, 0.047, 0.87],
  [3.79, 0.018, 0.094, 0.054, 0.72, -0.029, 0.68],
];
type Skin = { outside: Sample; inside: Sample; round: Sample };
export function lance(k: number, t: number, q: number): Skin {
  const [reach, flare, keel, drift, roll] = sepal[k];
  const mid = Math.sin(Math.PI * t),
    t2 = t * t,
    q2 = q * q;
  const w = 13.5 - 1.52 * t - 8.91 * t2;
  const a = (72 * k + drift * t + q * w) * deg;
  const h = 0.74 + (reach - 0.74) * t + roll * q * t - 0.042 * t2 * q2;
  const r =
    1.48 +
    flare * t2 * (1.4 - 0.4 * t) +
    keel * mid * (1 - q2) -
    0.035 * mid * q2;
  const depth = 0.17 - 0.079 * t + 0.012 * mid * (1 - q2);
  return {
    outside: [h, r, a],
    inside: [h, r - depth, a],
    round: [
      h + 0.043 * t ** 5,
      r - depth / 2,
      a + ((0.028 * mid + 0.018 * t) * q) / r,
    ],
  };
}
export function foldedStar(k: number, t: number, q: number): Skin {
  const [reach, tilt, ridge, twist, aim, cup, turn] = petal[k];
  const t2 = t * t,
    q2 = q * q,
    belly = 4 * t * (1 - t),
    bend = Math.sin(Math.PI * t);
  // Slightly offset keel under a canted, ovate shoulder. Separate axes
  // control the nose direction, leaf cup, and reverse turn at the tip.
  const half = 13.5 - 0.22 * belly - (10.6 * t ** 3) / (2.15 - 1.15 * t);
  const a = (36 + 72 * k + aim * t2 + turn * bend + q * half) * deg;
  const crest = (1 - q2) * (1 + 0.23 * turn * q);
  const h =
    1.153 +
    tilt * t +
    ridge * bend * crest +
    twist * belly * q +
    cup * t2 * q2 +
    0.036 * t ** 4;
  const r = 0.819 + (reach - 0.819) * t - 0.052 * t ** 4 * q2;
  const depth = 0.138 - 0.051 * t + 0.026 * belly * (1 - q2),
    heel = 0.067 * (1 - t) ** 4;
  return {
    outside: [h - depth / 2, r + heel, a],
    inside: [h + depth / 2, r - heel, a],
    round: [
      h,
      r + 0.039 * t ** 5 + 0.016 * (1 - t) ** 5,
      a + ((0.048 * bend + 0.014 * t) * q) / r,
    ],
  };
}
