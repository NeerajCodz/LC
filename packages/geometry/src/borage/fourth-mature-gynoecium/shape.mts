// Original authored chart in units of the fourth pedicel rim. The
// asymmetrical fourfold roof and returning elliptical style are not
// calibrated measurements or a resize of another Borage flower.
export type Sample = [height: number, x: number, y: number];
export const collar: [
  height: number,
  radius: number,
  count: number,
  angle: number,
][] = [
  [0.292, 0.299, 24, 0],
  [0.327, 0.339, 36, 0.053],
  [0.354, 0.378, 48, 0.132],
];
export const organCount = 48;
export const lobeCount = 4;
export const lobePitch = organCount / lobeCount;
export const bearing = 0.32;
const TAU = 2 * Math.PI;
const lobes = [
  [0.87, 1.065, -0.09],
  [1.09, 0.8, 0.12],
  [0.76, 1.145, 0.075],
  [1.01, 0.915, -0.15],
];
const outline = [
  [0.374, 0.408, 0.018, 0.028],
  [0.399, 0.436, 0.044, 0.042],
  [0.422, 0.456, 0.081, 0.058],
  [0.446, 0.466, 0.123, 0.076],
  [0.461, 0.439, 0.189, 0.085],
  [0.465, 0.393, 0.228, 0.096],
  [0.459, 0.347, 0.22, 0.078],
  [0.445, 0.301, 0.182, 0.063],
  [0.432, 0.248, 0.122, 0.043],
  [0.423, 0.194, 0.067, 0.029],
  [0.421, 0.14, 0.024, 0.012],
  [0.417, 0.095, 0.005, 0.002],
];
export const roofSections = outline.length;
export function lobeOf(j: number) {
  return Math.floor(((j + lobePitch / 2) % organCount) / lobePitch);
}
export function crown(i: number, j: number): Sample {
  const [base, reach, lift, spread] = outline[i],
    k = lobeOf(j);
  const [rise, widen, flank] = lobes[k];
  const a0 = (TAU * j) / organCount;
  const offset =
    ((((j - k * lobePitch + organCount + lobePitch / 2) % organCount) -
      lobePitch / 2) *
      TAU) /
    organCount;
  const down = Math.cos(2 * offset) ** 2;
  const weight = down * (2 - down) * (1 + flank * Math.sin(4 * offset));
  const a =
    bearing +
    a0 +
    (i < 3 ? (i + 1) * 0.052 : 0.156) +
    0.031 *
      Math.sin(2 * a0 + 0.3) *
      Math.sin((Math.PI * (i + 1)) / outline.length);
  const radial = reach + spread * widen * weight;
  return [
    base + lift * rise * weight,
    radial * Math.cos(a),
    radial * Math.sin(a),
  ];
}
function cubic(t: number, a: number, b: number, c: number, d: number) {
  const s = 1 - t;
  return (a * s + 3 * b * t) * s * s + (3 * c * s + d * t) * t * t;
}
export function styleCenter(t: number): Sample {
  return [
    0.423 + 0.619 * t,
    cubic(t, -0.006, 0.067, 0.041, 0.016),
    cubic(t, 0.006, 0.044, -0.044, -0.012),
  ];
}
function ellipse(
  [height, x, y]: Sample,
  major: number,
  minor: number,
  turn: number,
  angle: number,
): Sample {
  const a = major * Math.cos(angle),
    b = minor * Math.sin(angle);
  return [
    height,
    x + a * Math.cos(turn) - b * Math.sin(turn),
    y + a * Math.sin(turn) + b * Math.cos(turn),
  ];
}
// Two flared, slightly eccentric intermediate rings distribute the
// turn from the inward basin floor to the nearly vertical style.
export const neckStations = [36, 24] as const;
export function basinNeck(i: number, j: number, n: number): Sample {
  const [h, a, b, x, y, phase] = [
    [0.413, 0.081, 0.078, -0.0023, 0.0025, 0.42],
    [0.411, 0.065, 0.059, -0.0043, 0.0048, 0.345],
  ][i];
  return ellipse([h, x, y], a, b, phase, (TAU * j) / n);
}
export const shaftSections = 27;
export function style(i: number, j: number, n: number): Sample {
  const t = i / (shaftSections - 1),
    major = 0.053 - 0.016 * t + 0.004 * Math.sin(Math.PI * t);
  return ellipse(
    styleCenter(t),
    major,
    major * (0.85 + 0.024 * t),
    0.28 + 0.58 * t,
    (TAU * j) / n,
  );
}
const summit = [
  [1.054, 0.041, 0.036, 0.017, -0.013],
  [1.067, 0.05, 0.04, 0.018, -0.015],
  [1.081, 0.053, 0.041, 0.019, -0.017],
  [1.094, 0.047, 0.034, 0.021, -0.02],
  [1.109, 0.032, 0.026, 0.023, -0.021],
  [1.12, 0.017, 0.016, 0.023, -0.022],
];
export const stigmaSections = summit.length;
export function stigma(i: number, j: number, n: number): Sample {
  const [h, major, minor, x, y] = summit[i];
  return ellipse([h, x, y], major, minor, 0.86 + 0.11 * i, (TAU * j) / n);
}
export const tip: Sample = [1.129, 0.022, -0.021];
