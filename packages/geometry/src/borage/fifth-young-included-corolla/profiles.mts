import { add, mul, sub, type Vec } from "../rooted-fork/path.mjs";

type Rims = { A: Vec[]; B: Vec[]; Q: Vec[]; C: Vec };
type Crest = [
  bearing: number,
  leftWidth: number,
  rightWidth: number,
  lift: number,
  curl: number,
  cant: number,
];
const crests: Crest[] = [
  [-161.8, 31, 28, 0.112, 0.019, -0.01],
  [-90.4, 24, 28, 0.122, 0.017, 0.015],
  [-27.0, 30, 26, 0.104, 0.022, -0.013],
  [41.4, 29, 34, 0.128, 0.03, 0.016],
  [118.7, 32, 30, 0.117, 0.024, -0.018],
];
const rad = Math.PI / 180;
type Ripple = { lift: number; curl: number; yaw: number };
function ripple(a: number): Ripple {
  const value = { lift: 0, curl: 0, yaw: 0 };
  for (const [bearing, left, right, lift, curl, cant] of crests) {
    const d = a - bearing * rad;
    const b = Math.atan2(Math.sin(d), Math.cos(d));
    const u = b / ((b < 0 ? left : right) * rad);
    if (Math.abs(u) >= 1) continue;
    const g = Math.cos((u * Math.PI) / 2) ** 2;
    value.lift += lift * g;
    value.curl += curl * g;
    value.yaw += cant * g * (1 + 0.3 * u);
  }
  return value;
}

function radially(
  [x, y, h]: Vec,
  radiusChange: number,
  heightChange: number,
): Vec {
  const r = Math.hypot(x, y);
  return [
    x * (1 + radiusChange / r),
    y * (1 + radiusChange / r),
    h + heightChange,
  ];
}
function section(
  count: 24 | 48,
  R: number,
  H: number,
  fold: number,
  wind: number,
): Vec[] {
  return Array.from({ length: count }, (_, j) => {
    const a = (2 * Math.PI * j) / count,
      b = ripple(a);
    const angle = a + fold * b.yaw;
    const r = R - wind * b.curl + 0.0024 * fold * Math.cos(a - 0.47);
    return [
      0.0025 * fold + r * Math.cos(angle),
      -0.002 * fold + r * Math.sin(angle),
      H + fold * (b.lift + 0.0022 * Math.sin(a + 0.58)),
    ];
  });
}

// Two different roots, followed by actual opposing skins and the turned
// margin between them. Angles/lifts are synthetic; no material, opening
// animation, mature template, or exterior-sepal duplication follows here.
export function fifthIncludedProfile({ A, B, Q, C }: Rims) {
  const toe = A.map((p, k) => add(p, mul(sub(p, Q[k]), 0.35)));
  const heel = B.map((p) => add(p, mul(sub(p, C), 0.1)));
  const toeReturn = toe.map((p) => radially(p, -0.021, 0.008));
  const heelReturn = heel.map((p) => radially(p, 0.006, 0.019));
  const outer = [
    toe,
    toeReturn,
    toeReturn.map((p) => radially(p, -0.0045, 0.028)),
    section(24, 0.27, 0.603, 0, 0),
    section(24, 0.302, 0.645, 0.025, 0),
    section(48, 0.334, 0.697, 0.1, 0.025),
    section(48, 0.371, 0.75, 0.25, 0.065),
    section(48, 0.401, 0.806, 0.45, 0.14),
    section(48, 0.424, 0.858, 0.7, 0.22),
  ];
  // Ordered FROM the actual inner floor rim toward the lip. Mesh traversal
  // is the reverse of this list, which gives the return inward normals.
  const inner = [
    heel,
    heelReturn,
    heelReturn.map((p) => radially(p, -0.01, 0.025)),
    section(24, 0.218, 0.593, 0, 0),
    section(24, 0.229, 0.639, 0.025, 0.02),
    section(48, 0.252, 0.698, 0.11, 0.08),
    section(48, 0.278, 0.752, 0.29, 0.19),
    section(48, 0.306, 0.81, 0.46, 0.32),
    section(48, 0.332, 0.862, 0.68, 0.48),
  ];
  const lip = Array.from({ length: 7 }, (_, i) =>
    Array.from({ length: 48 }, (_, j): Vec => {
      const phase = (Math.PI * i) / 6,
        v = (1 - Math.cos(phase)) / 2;
      const a = (2 * Math.PI * j) / 48,
        b = ripple(a);
      const angle = a + (0.85 - 0.3 * v) * b.yaw;
      const r =
        0.4 +
        (0.047 + 0.003 * Math.sin(a - 0.3)) * Math.cos(phase) -
        (0.29 + 0.31 * v) * b.curl +
        0.0026 * Math.sin(a + 0.24);
      return [
        0.0035 + r * Math.cos(angle),
        -0.0027 + r * Math.sin(angle),
        0.906 +
          0.043 * Math.sin(phase) +
          (1 - 0.13 * v) * b.lift +
          0.003 * Math.sin(a - 0.23),
      ];
    }),
  );
  return { outer, inner, lip };
}
