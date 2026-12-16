// Static authored ratios in units of the third pedicel's terminal radius.
// These describe a pair of ridges on each anther, not filament horns.
type Section = [
  height: number,
  radius: number,
  halfWidth: number,
  halfDepth: number,
  tilt: number,
  samples: number,
];
const upright = Math.PI / 2;
function elbow(phi: number, w: number, d: number, n: number): Section {
  return [
    0.984 + 0.058 * (1 - Math.cos(phi)),
    0.738 - 0.058 * Math.sin(phi),
    w,
    d,
    phi,
    n,
  ];
}
// Set the base inward before turning the spine through a quarter-circle;
// the cross-section plane follows that same bend.
const filament: Section[] = [
  [0.979, 0.747, 0.073, 0.078, 0, 6],
  [0.984, 0.738, 0.051, 0.04, 0, 6],
  elbow(0.52, 0.045, 0.031, 6),
  elbow(1.06, 0.039, 0.028, 12),
  elbow(upright, 0.036, 0.027, 12),
  [1.083, 0.68, 0.038, 0.028, upright, 12],
  [1.126, 0.682, 0.039, 0.029, upright, 12],
  [1.165, 0.684, 0.04, 0.03, 1.53, 12],
  [1.207, 0.686, 0.041, 0.029, 1.515, 12],
];
// Tip height, reach, width gain, twist (degrees), lift, shoulder station,
// S-bend. Neither the shoulder height nor the twist is shared by all five.
const profiles = [
  [1.818, 0.644, 1.1, -1.4, -0.004, 0.31, 0.007],
  [1.957, 0.673, 0.91, 1.5, 0.009, 0.41, 0.002],
  [1.774, 0.639, 0.95, -0.84, -0.007, 0.346, 0.009],
  [1.898, 0.665, 1.04, 1.12, 0.006, 0.39, 0.005],
  [1.861, 0.651, 0.98, -0.56, 0.001, 0.33, 0.008],
];
const stations = [
  0, 0.061, 0.124, 0.192, 0.264, 0.34, 0.416, 0.493, 0.57, 0.647, 0.722, 0.792,
  0.851, 0.898, 0.929, 0.956, 0.975, 0.986,
];

export function thirdStamenProfile(k: number) {
  const [height, reach, width, skew, lift, shoulder, hook] = profiles[k];
  const base = 1.249 + lift,
    span = height - base,
    drift = (skew * Math.PI) / 180;
  const bearing = (2 * Math.PI * k) / 5;
  function rotate(h: number, r: number, y: number, angle: number) {
    const co = Math.cos(angle),
      si = Math.sin(angle);
    return [h, r * co - y * si, r * si + y * co] as const;
  }
  function ring([h, r, w, d, tilt, n]: Section, angle: number, relief = 0) {
    return Array.from({ length: n }, (_, j) => {
      const a = (2 * Math.PI * j) / n,
        c = -Math.cos(a),
        sine = Math.sin(2 * a);
      const y = -w * Math.sin(a) * (1 + 0.045 * relief * sine);
      const normal = d * c * (c > 0 ? 1 + 0.44 * relief * sine * sine : 1);
      return rotate(
        h + normal * Math.cos(tilt),
        r + normal * Math.sin(tilt),
        y,
        angle,
      );
    });
  }
  const sections = [
    [0, 0.04, 0.029],
    [0.44 * shoulder, 0.063, 0.039],
    [shoulder, 0.074, 0.04],
    [0.56, 0.066, 0.038],
    [0.72, 0.055, 0.032],
    [0.85, 0.043, 0.024],
    [0.94, 0.027, 0.016],
    [1, 0.007, 0.0056],
  ];
  const anther = stations.map((t) => {
    const i = sections.findIndex(([end]) => end > t);
    const [a, w0, d0] = sections[i - 1],
      [b, w1, d1] = sections[i];
    const s = (t - a) / (b - a),
      w = (w0 + (w1 - w0) * s) * width,
      d = d0 + (d1 - d0) * s;
    const x = Math.PI * t,
      sin = Math.sin(x);
    const r =
      0.688 +
      (reach - 0.688) * t * t * (3 - 2 * t) +
      hook * sin * Math.sin(2 * x);
    const slope =
      6 * (reach - 0.688) * t * (1 - t) +
      hook *
        Math.PI *
        (Math.cos(x) * Math.sin(2 * x) + 2 * sin * Math.cos(2 * x));
    const angle = bearing + drift * (t * t + 0.14 * sin);
    return ring(
      [base + span * t, r, w, d, Math.atan2(span, -slope), 12],
      angle,
      sin ** 0.84,
    );
  });
  return {
    filament: filament.map(([h, r, w, d, tilt, n], i) =>
      ring([h + (lift * i) / (filament.length - 1), r, w, d, tilt, n], bearing),
    ),
    anther,
    apex: rotate(height, reach, 0, bearing + drift),
  };
}
