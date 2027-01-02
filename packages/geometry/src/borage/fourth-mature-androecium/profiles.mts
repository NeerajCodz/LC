// Original fourth-whorl section bank. Values are in normalized authored
// mount units, not a transfer of the third profile or plant measurements.
// Five separate reaches, lift, sway and paired dorsal reliefs.
export type Station = [h: number, x: number, y: number];
type Organ = [
  tipH: number,
  tipR: number,
  shoulder: number,
  returnBulge: number,
  filamentGain: number,
  yaw: number,
  shoulderT: number,
  lift: number,
  leftCrest: number,
  rightCrest: number,
  antherBow: number,
];
const flowering: Organ[] = [
  [1.598, 0.63, 0.061, 0.023, 0.01, -1.7, 0.35, -0.004, 0.46, 0.3, 0.013],
  [1.742, 0.647, 0.054, 0.019, 0.012, 1.3, 0.44, 0.008, 0.29, 0.53, 0.014],
  [1.566, 0.622, 0.059, 0.026, 0.008, -0.8, 0.31, -0.006, 0.54, 0.34, 0.017],
  [1.704, 0.638, 0.067, 0.021, 0.009, 1.8, 0.38, 0.004, 0.36, 0.51, 0.01],
  [1.641, 0.627, 0.057, 0.024, 0.011, -1.1, 0.34, 0.002, 0.52, 0.33, 0.016],
];
type Section = [
  sectors: number,
  h: number,
  radius: number,
  width: number,
  depth: number,
  phi: number,
  yaw: number,
  relief: number,
];
const tau = 2 * Math.PI,
  rad = Math.PI / 180;
const ease = (t: number) => t * t * (3 - 2 * t);
const cubicSlope = (t: number) => 6 * t * (1 - t);
const linear = (x: number, y: number, t: number) => x + (y - x) * t;

function gasket(
  bearing: number,
  left: number,
  right: number,
  [n, h, r, w, d, phi, yaw, B]: Section,
): Station[] {
  const head = bearing + yaw,
    co = Math.cos(head),
    si = Math.sin(head);
  return Array.from({ length: n }, (_, j) => {
    // Keep the centre strand and paired crest spokes fixed. Only the
    // crowded side returns redistribute samples as relief increases.
    const a =
      (tau * j) / n +
      (n !== 12 ? 0 : j % 6 === 2 ? 0.163 * B : j % 6 === 4 ? -0.163 * B : 0);
    const sine = Math.sin(a),
      c = -Math.cos(a);
    const bell = (z: number, spread: number) =>
      Math.exp(-((a - z) ** 2) / spread);
    const m =
      d *
      c *
      (c > 0
        ? 1 +
          B *
            (left * bell(Math.PI - Math.PI / 6, 0.1089) +
              right * bell(Math.PI + Math.PI / 6, 0.1089) -
              0.113 * bell(Math.PI, 0.0529))
        : 1 - 0.09 * B * Math.cos(2 * a) ** 2);
    const beta =
      -w * sine * (1 + 0.075 * B * sine) + 0.0045 * B * Math.cos(2 * a);
    const radius = r + m * Math.sin(phi);
    return [
      h + m * Math.cos(phi),
      radius * co - beta * si,
      radius * si + beta * co,
    ];
  });
}

function mantle(t: number, width: number, shoulder: number) {
  const chart = [
    [0, 0.042, 0.022],
    [0.46 * shoulder, 0.9 * width, 0.024],
    [shoulder, width, 0.026],
    [0.55, 0.962 * width, 0.025],
    [0.68, 0.77 * width, 0.021],
    [0.8, 0.581 * width, 0.015],
    [0.91, 0.38 * width, 0.01],
    [1, 0.0097, 0.0075],
  ];
  for (let i = 1; i < chart.length; i++) {
    const [b, W, D] = chart[i],
      [a, w, d] = chart[i - 1];
    if (t <= b) {
      const l = (t - a) / (b - a);
      return [linear(w, W, l), linear(d, D, l)];
    }
  }
  throw new RangeError("outside fourth anther contour");
}

export function fourthStamenProfile(k: number) {
  const [H, T, W, A, G, yaw, S, L, left, right, bow] = flowering[k];
  const angle = (tau * k) / 5,
    Y = yaw * rad,
    end = 1.116 + L;
  const section = (s: Section) => gasket(angle, left, right, s);
  const foot: Section[] = [
    [6, 0.905, 0.685, 0.049, 0.052, 0, 0, 0],
    [6, 0.909, 0.67, 0.036, 0.031, 0, 0, 0],
  ];
  const course = [
    [0.57, 0.034, 0.023],
    [1.13, 0.031, 0.019],
    [Math.PI / 2, 0.029, 0.018],
  ];
  for (const [phi, width, depth] of course)
    foot.push([
      6,
      0.909 + 0.032 * (1 - Math.cos(phi)),
      0.67 - 0.032 * Math.sin(phi),
      width,
      depth,
      phi,
      0,
      0,
    ]);
  for (const t of [0.146, 0.322, 0.492, 0.671, 0.843, 1]) {
    const q = Math.sin(Math.PI * t),
      s = ease(t);
    foot.push([
      12,
      linear(0.941, end, t),
      0.638 + G * s + A * q * q,
      0.029 + 0.011 * s,
      0.018 + 0.005 * s,
      Math.atan2(
        end - 0.941,
        -(G * cubicSlope(t) + A * Math.PI * Math.sin(tau * t)),
      ),
      Y * (0.4 * s - 0.39 * q * Math.sin(tau * t)),
      0,
    ]);
  }
  const tList = [
    0, 0.063, 0.126, 0.19, 0.258, 0.325, 0.396, 0.466, 0.536, 0.603, 0.642,
    0.68, 0.719, 0.756, 0.793, 0.83, 0.87, 0.909, 0.931, 0.95, 0.973, 0.986,
  ];
  const baseH = 1.155 + L,
    baseR = 0.638 + G;
  const head = tList.map((t) => {
    const q = Math.sin(Math.PI * t),
      s = ease(t),
      [w, d] = mantle(t, W, S);
    const phi = Math.atan2(
      H - baseH,
      -((T - baseR) * cubicSlope(t) + bow * Math.PI * Math.sin(tau * t)),
    );
    return section([
      12,
      linear(baseH, H, t),
      linear(baseR, T, s) + bow * q * q,
      w,
      d,
      phi,
      Y * (0.4 + 0.6 * s + 0.08 * q),
      q ** 0.74,
    ]);
  });
  const apex: Station = [H, T * Math.cos(angle + Y), T * Math.sin(angle + Y)];
  return { filament: foot.map(section), anther: head, apex };
}
