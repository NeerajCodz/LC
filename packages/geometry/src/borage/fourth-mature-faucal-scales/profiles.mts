import type { Vec } from "../rooted-fork/path.mjs";

// Radial position, half width, roof, cheek rise, backing depth, pitch
// and distal progression. The proximal stations spread the turn across
// the brow and floor; there is no sharp inward vertex at the old crest.
const stations = [
  [0.7314, 0.0582, 1.253, 0.01, 0.0883, 0, 0],
  [0.7218, 0.0652, 1.2473, 0.023, 0.069, 0, 0.1],
  [0.7094, 0.068, 1.2259, 0.048, 0.0319, 0, 0.22],
  [0.7, 0.0771, 1.2285, 0.061, 0.0281, 0, 0.35],
  [0.6865, 0.082, 1.273, 0.066, 0.025, 0, 0.49],
  [0.673, 0.085, 1.306, 0.067, 0.031, 0.12, 0.61],
  [0.66, 0.085, 1.336, 0.069, 0.034, 0.2, 0.73],
  [0.648, 0.084, 1.356, 0.07, 0.035, 0.21, 0.84],
  [0.635, 0.083, 1.37, 0.071, 0.033, 0.18, 0.93],
  [0.623, 0.081, 1.374, 0.075, 0.033, 0.16, 1],
];
// Independent contour changes: reach, rise, width, cant, drift, notch,
// backing depth, off-center basin and distal flank. Authored dimensions.
const contour = [
  [-0.004, 0.009, 0.93, 0.01, -0.007, 0.02, 0.002, 0.15, 0.01],
  [0.018, -0.013, 1.12, -0.012, 0.006, 0.014, -0.001, -0.17, 0.007],
  [0.001, 0.019, 0.99, 0.009, 0.01, 0.018, 0.003, 0.21, 0.012],
  [0.011, -0.017, 0.865, 0.013, -0.009, 0.016, -0.002, -0.12, 0.009],
  [-0.005, 0.005, 1.04, -0.011, -0.006, 0.025, 0.001, 0.1, 0.015],
];
export function fourthFaucalRows(k: number) {
  const [reach, lift, gain, cant, drift, notch, tissue, ecc, flank] =
    contour[k];
  return stations.map(([r, W, H, A, D, pitch, t]) => {
    const top: Vec[] = [],
      back: Vec[] = [];
    const T = t * t,
      t3 = t * T,
      bias = ecc * 4 * t * (1 - t) * (0.6 + 0.4 * t);
    const e = Math.max(0, (0.6865 - r) / 0.0635),
      lat = drift * (0.31 * Math.sin(Math.PI * t) + T);
    for (let i = 0; i < 9; i++) {
      const q = (i - 4) / 4,
        q2 = q * q,
        s = (q - bias) ** 2,
        profile = s / (0.36 + s);
      const x =
        r +
        e * (reach + 0.85 * notch * (1 - q2) ** 3 + 0.21 * drift * q) +
        0.0015 * t * q2;
      const y = W * (1 + (gain - 1) * t) * q + lat * (1 - 0.26 * q2);
      const h =
        H +
        lift * t3 +
        cant * t * q +
        A * profile +
        flank * t3 * q2 * (1 + 0.62 * q);
      const d = (D + tissue * t) * (1 - 0.1 * q2);
      top.push([x, y, h]);
      back.push([x - d * Math.sin(pitch), y, h - d * Math.cos(pitch)]);
    }
    return { top, back };
  });
}
