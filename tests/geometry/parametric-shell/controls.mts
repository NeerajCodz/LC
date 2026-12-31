import type { ShellOptions } from "../../../packages/geometry/src/parametric-shell/index.mts";

// Analytic controls in authored, uncalibrated coordinates, not species inputs.
export const strip: ShellOptions = {
  columns: 7,
  rows: 5,
  thickness: 0.026,
  sample(u, v, open) {
    const x = 2 * u - 1;
    return [
      x * (0.24 + 0.07 * v + 0.06 * open),
      v + 0.016 * x * v,
      0.13 * (1 - open) * v * v + 0.04 * x * x + 0.028 * x * v * open,
    ];
  },
};

export const cuff: ShellOptions = {
  columns: 16,
  rows: 6,
  thickness: 0.04,
  periodic: true,
  sample(u, v, open) {
    const phase = 2 * Math.PI * u + 0.12 * v;
    const r = 0.43 + 0.14 * open * v + 0.044 * Math.cos(3 * phase);
    return [r * Math.cos(phase), v, -r * Math.sin(phase)];
  },
};

export const plane: ShellOptions = {
  columns: 1,
  rows: 1,
  thickness: 0.125,
  sample: (u, v) => [u, v, 0],
};
