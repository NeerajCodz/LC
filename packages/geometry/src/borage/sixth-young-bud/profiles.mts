import type { Vec } from "../rooted-fork/path.mjs";

export const panels = 100;
export const sector = panels / 5;
const half = sector / 2;
export const crestSteps = 4;
export const bowlCenter: Vec = [0.854, 0.006, -0.005];
export const saddle = [1.735, 1.692, 1.788, 1.704, 1.72];
const high = [2.31, 2.195, 2.35, 2.122, 2.255];
const curl = [0.012, -0.006, 0.018, -0.011, 0.004];
const Tau = 2 * Math.PI;
const angular = (j: number, n: number) => (Tau * j) / n;
const blend = (a: number, b: number, t: number) => a + (b - a) * t;
function atH(table: number[][], h: number) {
  for (const [i, [x, r]] of table.entries()) {
    const next = table[i + 1];
    if (!next) return r;
    if (h <= next[0]) return blend(r, next[1], (h - x) / (next[0] - x));
  }
  throw new RangeError("missing sixth calyx section");
}
function hood(j: number) {
  const k = Math.floor(((j + half + panels) % panels) / sector),
    d = (((j - sector * k + panels + half) % panels) - half) / half;
  const a = saddle[(k + (d < 0 ? 4 : 0)) % 5],
    t = (1 + Math.cos(Math.PI * d)) / 2;
  return { h: blend(a, high[k], t) + curl[k] * d * t * (1 - t), t };
}
export const sepalOwner = (j: number) =>
  Math.floor(((j + half + panels) % panels) / sector);
const flankOutside = [
  [0.645, 1.188],
  [0.78, 1.208],
  [0.93, 1.215],
  [1.05, 1.202],
  [1.18, 1.147],
  [1.32, 1.074],
  [1.48, 0.968],
  [1.63, 0.846],
  [1.77, 0.731],
  [1.9, 0.606],
  [2.03, 0.482],
  [2.17, 0.366],
  [2.3, 0.276],
  [2.42, 0.224],
];
const flankInside = [
  [1.043, 0.672],
  [1.085, 0.695],
  [1.16, 0.731],
  [1.29, 0.753],
  [1.42, 0.725],
  [1.56, 0.654],
  [1.7, 0.568],
  [1.82, 0.491],
  [1.95, 0.41],
  [2.08, 0.334],
  [2.21, 0.273],
  [2.35, 0.215],
  [2.42, 0.187],
];
export function circular(h: number, r: number, j: number, n: number): Vec {
  const a = angular(j, n);
  return [h, r * Math.cos(a), r * Math.sin(a)];
}
function rad(inside: boolean, h: number, k: number) {
  const p = hood(k),
    theta = angular(k, panels);
  const roll =
    (0.008 * Math.sin(theta + 0.47) + 0.013 * (p.t - 0.35)) *
    Math.sin((Math.PI * 0.8 * (h - 0.645)) / 1.7);
  return (
    atH(inside ? flankInside : flankOutside, h) + roll * (inside ? 0.65 : 1)
  );
}
// The crest return progresses radially in four wide ordered steps.
// A circular arc with a near-vertical first tangent becomes almost
// parallel to the steep inter-sepal shoulders and makes sliver facets.
const crestLift = 0.032;
const crestStations = [
  [0, 0],
  [0.26, 0.003],
  [0.53, 0.014],
  [0.79, 0.031],
  [1, 0],
];
export function hoodSide(inside: boolean, t: number, j: number): Vec {
  const h = blend(inside ? 1.043 : 0.645, hood(j).h - crestLift, t);
  return circular(h, rad(inside, h, j), j, panels);
}
export function hoodTurn(step: number, j: number): Vec {
  const [w, rise] = crestStations[step],
    h = hood(j).h - crestLift;
  const exterior = rad(false, h, j),
    interior = rad(true, h, j);
  const thickness = exterior - interior;
  // At the narrower high tips the lift shrinks with the true cross width.
  // Radial advance remains positive so this cannot lay a cap across air.
  const lift = rise * Math.min(1, (0.32 * thickness) / crestLift);
  return circular(h + lift, blend(exterior, interior, w), j, panels);
}

const twist = 0.58;
function ellipse(
  h: number,
  a: number,
  b: number,
  j: number,
  n: number,
  slip: number,
  roll: number,
): Vec {
  const t = angular(j, n),
    a0 = t - twist;
  // Use a fixed physical angular ray and intersect the turned ellipse.
  // Turning the sample index itself would twist the first circular seat.
  const radius = (a * b) / Math.hypot(b * Math.cos(a0), a * Math.sin(a0));
  return [
    h + roll * (0.024 * Math.cos(t - 0.83) + 0.008 * Math.sin(2 * t + 0.11)),
    0.02 * slip + radius * Math.cos(t),
    -0.018 * slip + radius * Math.sin(t),
  ];
}
// Outer reaches ease into a tucked lip. The hollow side opens long before
// the thicker sunk bottom. Stages are authored, not sampled biology.
export const outside = [
  [0.991, 0.606, 0.606, 60, 0, 0],
  [1.026, 0.597, 0.596, 60, 0, 0],
  [1.085, 0.586, 0.582, 48, 0.12, 0.02],
  [1.156, 0.566, 0.559, 48, 0.22, 0.06],
  [1.235, 0.542, 0.531, 48, 0.34, 0.11],
  [1.322, 0.515, 0.5, 48, 0.47, 0.17],
  [1.411, 0.475, 0.459, 44, 0.59, 0.24],
  [1.496, 0.437, 0.42, 44, 0.7, 0.3],
  [1.575, 0.4, 0.384, 40, 0.8, 0.38],
  [1.65, 0.359, 0.343, 40, 0.88, 0.45],
  [1.72, 0.315, 0.299, 36, 0.94, 0.52],
  [1.793, 0.269, 0.256, 36, 0.98, 0.58],
  [1.856, 0.227, 0.216, 32, 1, 0.66],
  [1.909, 0.192, 0.187, 32, 1, 0.74],
  [1.951, 0.161, 0.16, 28, 1, 0.82],
  [1.986, 0.139, 0.144, 28, 1, 0.9],
  [2.014, 0.123, 0.136, 24, 1, 0.96],
  [2.036, 0.116, 0.132, 24, 1, 1],
];
export const hollow = [
  [2.015, 0.066, 0.083, 24, 1, 0.97],
  [1.985, 0.077, 0.095, 24, 1, 0.89],
  [1.951, 0.094, 0.112, 24, 1, 0.8],
  [1.913, 0.115, 0.131, 24, 1, 0.72],
  [1.866, 0.137, 0.152, 28, 1, 0.62],
  [1.814, 0.16, 0.175, 28, 0.97, 0.53],
  [1.755, 0.18, 0.197, 28, 0.93, 0.44],
  [1.69, 0.198, 0.215, 32, 0.86, 0.36],
  [1.614, 0.218, 0.233, 32, 0.77, 0.27],
  [1.53, 0.236, 0.251, 36, 0.64, 0.2],
  [1.442, 0.249, 0.265, 36, 0.54, 0.14],
  [1.352, 0.258, 0.275, 36, 0.44, 0.1],
  [1.266, 0.26, 0.275, 36, 0.38, 0.06],
  [1.188, 0.255, 0.27, 36, 0.31, 0.03],
  [1.12, 0.244, 0.258, 32, 0.29, 0.01],
  [1.058, 0.222, 0.236, 32, 0.28, 0],
  [1.003, 0.193, 0.206, 32, 0.27, 0],
  [0.954, 0.16, 0.173, 28, 0.26, 0],
  [0.912, 0.119, 0.132, 28, 0.25, 0],
  [0.882, 0.08, 0.092, 24, 0.24, 0],
  [0.867, 0.045, 0.054, 24, 0.25, 0],
];
export function corollaSample(z: number[], j: number): Vec {
  const [h, x, y, n, s, p] = z;
  return ellipse(h, x, y, j, n, s, p);
}
export function lipSample(phi: number, j: number): Vec {
  const x = 0.0905 + 0.0255 * Math.cos(phi),
    y = 0.107 + 0.025 * Math.cos(phi);
  return ellipse(2.036 + 0.027 * Math.sin(phi), x, y, j, 24, 1, 1);
}
