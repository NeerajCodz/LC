export type Vec = [number, number, number];
export interface Frame {
  p: Vec;
  n: Vec;
  u: Vec;
  v: Vec;
}
export const add = (a: Vec, b: Vec): Vec => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const sub = (a: Vec, b: Vec): Vec => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec) => Math.hypot(...a);
export function norm(a: Vec) {
  const l = length(a);
  if (!(l > 0 && Number.isFinite(l))) throw new Error("invalid Tulip frame");
  return mul(a, 1 / l);
}
export const mix = (a: Vec, b: Vec, t: number) => add(mul(a, 1 - t), mul(b, t));
const reject = (x: Vec, n: Vec) => sub(x, mul(n, dot(x, n)));
export function onFrame(f: Frame, x: number, y: number, h = 0): Vec {
  return add(f.p, add(add(mul(f.u, x), mul(f.v, y)), mul(f.n, h)));
}
export function radial(f: Frame, a: number, r: number, h = 0): Vec {
  return onFrame(f, r * Math.cos(a), r * Math.sin(a), h);
}
export const tau = 2 * Math.PI;
export const ringCount = 32;
export const phase = (j: number) => (tau * j) / ringCount;
export const around = (i: number) => ((i % ringCount) + ringCount) % ringCount;
export const row = (n: number) => Array.from({ length: n }, (_, i) => i);
export function centerAxis(y: number): Vec {
  const g = y / 6;
  return [
    0.154 * g * g - 0.028 * g * g * g,
    y,
    0.047 * g * g + 0.021 * Math.sin(Math.PI * g) ** 2,
  ];
}
function tangent(y: number) {
  const g = y / 6;
  return norm([
    (0.308 * g - 0.084 * g * g) / 6,
    1,
    (0.094 * g + 0.021 * Math.PI * Math.sin(tau * g)) / 6,
  ]);
}
/** Rotate each transverse vector through the shortest tangent rotation.
 * Propagating the transverse frame avoids around-axis phase reseeding. */
export function axialFrames(heights: number[]): Frame[] {
  let prior: Frame = {
    p: [0, 0, 0],
    n: [0, 1, 0],
    u: [1, 0, 0],
    v: [0, 0, -1],
  };
  return heights.map((y) => {
    const n = tangent(y),
      turn = cross(prior.n, n),
      c = dot(prior.n, n);
    if (c < 0.95) throw new Error("discontinuous Tulip axis");
    const u0 = add(
      add(prior.u, cross(turn, prior.u)),
      mul(cross(turn, cross(turn, prior.u)), 1 / (1 + c)),
    );
    const u = norm(reject(u0, n)),
      v = cross(n, u);
    prior = { p: centerAxis(y), n, u, v };
    return prior;
  });
}
