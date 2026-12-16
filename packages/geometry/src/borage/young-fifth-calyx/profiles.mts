import type { Vec } from "../rooted-fork/path.mjs";

const base = "borage-original/cluster/5/";
export const fifthYoungOwners = {
  receptacle: base + "receptacle",
  calyx: base + "calyx",
  lining: base + "receptacle/lining",
  floor: base + "receptacle/chamber-floor",
} as const;

type Station = [
  height: number,
  radius: number,
  radialFold: number,
  axialFold: number,
  samples: 24 | 48,
];

// The sleeve fattens around a recessed pocket, then the five lobes fold
// inward while still distinctly rising. These are authored, in units of
// the inlet radius, not inferred flower development or V1 geometry.
const outside: Station[] = [
  [0.335, 1.01, 0, 0, 48],
  [0.515, 1.064, 0.02, 0.008, 48],
  [0.704, 1.158, 0.05, 0.022, 48],
  [0.903, 1.258, 0.085, 0.038, 48],
  [1.104, 1.344, 0.111, 0.057, 48],
  [1.3, 1.388, 0.137, 0.084, 48],
  [1.496, 1.381, 0.154, 0.116, 48],
  [1.682, 1.322, 0.163, 0.143, 48],
  [1.854, 1.226, 0.17, 0.171, 48],
  [2.008, 1.098, 0.165, 0.205, 48],
  [2.151, 0.959, 0.152, 0.238, 48],
  [2.28, 0.814, 0.131, 0.268, 48],
  [2.394, 0.665, 0.111, 0.295, 48],
  [2.49, 0.519, 0.097, 0.324, 48],
  [2.563, 0.39, 0.078, 0.351, 48],
  [2.607, 0.316, 0.064, 0.369, 48],
  [2.628, 0.281, 0.053, 0.377, 48],
  [2.64, 0.246, 0.044, 0.378, 48],
];
const inside: Station[] = [
  [2.632, 0.221, 0.045, 0.375, 48],
  [2.615, 0.205, 0.042, 0.365, 48],
  [2.59, 0.193, 0.038, 0.354, 48],
  [2.558, 0.189, 0.034, 0.34, 48],
  [2.523, 0.198, 0.031, 0.324, 48],
  [2.488, 0.221, 0.03, 0.304, 48],
  [2.409, 0.282, 0.038, 0.28, 48],
  [2.312, 0.367, 0.054, 0.255, 48],
  [2.202, 0.476, 0.066, 0.229, 48],
  [2.077, 0.599, 0.079, 0.204, 48],
  [1.93, 0.732, 0.09, 0.177, 48],
  [1.763, 0.872, 0.096, 0.147, 48],
  [1.584, 0.965, 0.099, 0.11, 48],
  [1.404, 1.006, 0.086, 0.079, 48],
  [1.24, 0.983, 0.068, 0.056, 48],
  [1.075, 0.923, 0.053, 0.04, 48],
  [0.922, 0.825, 0.039, 0.029, 48],
  [0.798, 0.699, 0.033, 0.023, 48],
  [0.697, 0.568, 0.028, 0.016, 48],
  [0.615, 0.444, 0.02, 0.009, 24],
  [0.551, 0.321, 0.015, 0.005, 24],
  [0.507, 0.215, 0.01, 0.003, 24],
];

function ring([H, r, A, L, count]: Station): Vec[] {
  const t = Math.min(1, H / 2.6),
    ease = t * t * (3 - 2 * t);
  return Array.from({ length: count }, (_, j) => {
    const a = (2 * Math.PI * j) / count;
    const phase =
      5 * (a - 0.176 - 0.03 * ease) +
      0.19 * Math.sin(a + 0.32) +
      0.11 * Math.sin(2 * a - 0.6);
    const fold = (0.5 + 0.5 * Math.cos(phase)) ** 1.05;
    const riser =
      1 + 0.075 * Math.sin(a + 0.19) - 0.041 * Math.cos(2 * a - 0.41);
    const breadth =
      1 + 0.085 * Math.sin(a + 1.04) + 0.045 * Math.cos(2 * a + 0.53);
    const radius =
      r +
      A * breadth * (fold - 0.27) +
      0.013 * ease * Math.sin(a + 0.28) -
      0.008 * ease * Math.sin(2 * a + 0.37);
    return [
      0.018 * ease + radius * Math.cos(a),
      -0.014 * ease + radius * Math.sin(a),
      H +
        0.56 * L * fold * riser +
        0.01 * ease * Math.cos(a + 0.53) +
        0.049 * ease ** 4,
    ];
  });
}

export function fifthYoungProfile() {
  return {
    outer: outside.map(ring),
    inner: inside.map(ring),
    floor: [0.002, -0.0015, 0.481] as Vec,
  };
}
