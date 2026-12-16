import type { Vec } from "../rooted-fork/path.mjs";

// Authored radial hold, width, floor, cheek curvature, back thickness,
// lip blend and pitch; no measured dimensions or inherited surface samples.
const stations = [
  [0.769, 0.079, 1.31, 0.014, 0.159, 0, 0],
  [0.75, 0.088, 1.282, 0.031, 0.083, 0.1, 0],
  [0.736, 0.098, 1.261, 0.053, 0.045, 0.24, 0],
  [0.722, 0.105, 1.252, 0.073, 0.04, 0.38, 0.07],
  [0.708, 0.108, 1.257, 0.081, 0.039, 0.51, 0.23],
  [0.695, 0.108, 1.274, 0.08, 0.042, 0.64, 0.43],
  [0.682, 0.105, 1.302, 0.075, 0.044, 0.74, 0.6],
  [0.678, 0.103, 1.346, 0.074, 0.044, 0.84, 0.68],
  [0.664, 0.101, 1.382, 0.076, 0.043, 0.92, 0.62],
  [0.645, 0.098, 1.386, 0.076, 0.042, 1, 0.56],
];
const variation = [
  [-0.009, 0.012, 0.87, 0.014, -0.011, 0.024, 0.003],
  [0.024, -0.011, 1.11, -0.018, 0.01, 0.016, -0.002],
  [-0.003, 0.019, 0.98, 0.006, 0.015, 0.021, 0.002],
  [0.007, -0.019, 1.04, 0.017, -0.004, 0.018, -0.004],
  [-0.013, 0.004, 0.915, -0.011, -0.013, 0.027, 0.001],
];

export function thirdFaucalRows(k: number) {
  const [reach, lift, gain, cant, drift, notch, bias] = variation[k];
  return stations.map(([X, W, H, A, D, t, pitch]) => {
    const roof: Vec[] = [],
      backing: Vec[] = [];
    const c = Math.cos(pitch),
      s = Math.sin(pitch);
    for (let j = 0; j < 7; j++) {
      const q = (j - 3) / 3,
        q2 = q * q;
      const x =
        X +
        reach * t * t +
        notch * t ** 3 * (4 - 3 * t) * (1 - q2) ** 2 +
        0.0015 * t * q2 +
        0.17 * drift * t * q;
      const y = W * (1 + (gain - 1) * t) * q + drift * t * t * (1 - 0.3 * q2);
      const h =
        H +
        A * (1 - Math.exp(-3.8 * q2)) * (1 + 0.18 * t * q) +
        lift * t +
        cant * t * q;
      const a = (D + bias * t) * (1 - 0.13 * q2) + 0.002 * t * t * q2;
      roof.push([x, y, h]);
      backing.push([x - a * s, y, h - a * c]);
    }
    return { roof, backing, t };
  });
}
