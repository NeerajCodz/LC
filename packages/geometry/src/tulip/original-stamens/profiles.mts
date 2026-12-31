// Six independent synthetic forms. These R-unit dimensions do not
// describe measured anthers, pollen or the development of a cultivar.
type Form = {
  x: number;
  end: number;
  midY: number;
  endY: number;
  start: number;
  station: number;
  peak: number;
  spread: number;
  wall: number;
  groove: number;
  weak: number;
  side: number;
  shaft: number;
  shear: number;
  crest: number;
};
const forms: Form[] = [
  {
    x: 0.126,
    end: 0.13,
    midY: 0.0041,
    endY: -0.003,
    start: 0.333,
    station: 0.3662,
    peak: 0.407,
    spread: 0.0184,
    wall: 0.0074,
    groove: 2.32,
    weak: 0.0051,
    side: 1,
    shaft: 0.0092,
    shear: 0.16,
    crest: 0.02465,
  },
  {
    x: 0.125,
    end: 0.13,
    midY: -0.0048,
    endY: 0.0062,
    start: 0.39,
    station: 0.4368,
    peak: 0.489,
    spread: 0.0207,
    wall: 0.0076,
    groove: 2.21,
    weak: 0.0056,
    side: -1,
    shaft: 0.0087,
    shear: -0.13,
    crest: 0.0245,
  },
  {
    x: 0.125,
    end: 0.128,
    midY: 0.0059,
    endY: 0.0016,
    start: 0.346,
    station: 0.3827,
    peak: 0.42,
    spread: 0.0167,
    wall: 0.0078,
    groove: 2.36,
    weak: 0.0048,
    side: -1,
    shaft: 0.0095,
    shear: 0.22,
    crest: 0.0243,
  },
  {
    x: 0.127,
    end: 0.131,
    midY: -0.0036,
    endY: 0.0044,
    start: 0.4,
    station: 0.4509,
    peak: 0.503,
    spread: 0.0193,
    wall: 0.0077,
    groove: 2.27,
    weak: 0.0061,
    side: 1,
    shaft: 0.0088,
    shear: -0.19,
    crest: 0.02485,
  },
  {
    x: 0.123,
    end: 0.127,
    midY: 0.0044,
    endY: -0.0049,
    start: 0.324,
    station: 0.3587,
    peak: 0.397,
    spread: 0.0201,
    wall: 0.0073,
    groove: 2.18,
    weak: 0.0044,
    side: 1,
    shaft: 0.0096,
    shear: 0.11,
    crest: 0.02455,
  },
  {
    x: 0.126,
    end: 0.132,
    midY: 0.0032,
    endY: -0.0041,
    start: 0.381,
    station: 0.4321,
    peak: 0.477,
    spread: 0.0175,
    wall: 0.0072,
    groove: 2.43,
    weak: 0.0057,
    side: -1,
    shaft: 0.0083,
    shear: -0.23,
    crest: 0.02475,
  },
];
type Stage = [
  h: number,
  x: number,
  y: number,
  a: number,
  b: number,
  saddle: number,
];
function rate(a: Stage, b: Stage, k: number) {
  return (b[k] - a[k]) / (b[0] - a[0]);
}
function derivative(st: Stage[], i: number, k: number) {
  if (!i) return rate(st[0], st[1], k);
  if (i === st.length - 1) return rate(st[i - 1], st[i], k);
  const a = rate(st[i - 1], st[i], k),
    b = rate(st[i], st[i + 1], k);
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
}
const along = (a: number, b: number, t: number) => a + (b - a) * t;
export function design(slot: number, center: number) {
  const p = forms[slot];
  const {
    x,
    end,
    midY,
    endY,
    start,
    station,
    peak,
    spread,
    wall,
    groove,
    shaft,
    shear,
  } = p;
  const branch: Stage[] = [
    [0.124, center + 0.0008, midY * 0.14, 0.0101, 0.0107, 0],
    [0.159, along(center, x, 0.62), midY * 0.49, shaft, shaft * 1.06, 0],
    [0.214, x, midY, shaft * 0.971, shaft * (1 + 0.12 * shear), 0],
    [0.259, x + 0.0014, midY * 1.07, shaft * 1.041, shaft * 0.96, 0],
    [
      start - 0.041,
      along(x, end, 0.49),
      along(midY, endY, 0.21),
      shaft * 0.98,
      shaft * 1.08,
      0,
    ],
    [
      start - 0.017,
      along(x, end, 0.71),
      along(midY, endY, 0.6),
      shaft * 0.953,
      shaft * 1.1,
      0,
    ],
    [
      start,
      along(x, end, 0.83),
      along(midY, endY, 0.8),
      wall * 1.08,
      along(shaft, spread, 0.3),
      0.39,
    ],
    [
      start + 0.017,
      end - 0.0007,
      along(midY, endY, 0.96),
      wall * 1.03,
      spread * 0.879,
      1.83,
    ],
    [station - 0.0035, end, endY, wall, spread, groove],
    [peak - 0.0361, end, endY, wall * 1.015, spread * 1.016, groove],
  ];
  const sections: Stage[] = [];
  for (const [i, a] of branch.entries()) {
    sections.push([...a]);
    if (i === branch.length - 1) break;
    const b = branch[i + 1],
      h = b[0] - a[0],
      n = Math.ceil(Math.max(h / 0.0105, Math.abs(b[4] - a[4]) / 0.005));
    for (let j = 1; j < n; j++) {
      const t = j / n,
        u = 1 - t;
      sections.push(
        a.map(
          (x, k) =>
            x * u * u * (1 + 2 * t) +
            b[k] * t * t * (1 + 2 * u) +
            h *
              t *
              u *
              (u * derivative(branch, i, k) - t * derivative(branch, i + 1, k)),
        ) as Stage,
      );
    }
  }
  return { sections, form: { ...p } };
}
export function outline(
  theta: number,
  a: number,
  b: number,
  groove: number,
  shear: number,
) {
  const s = Math.sin(theta),
    c = Math.cos(theta);
  return [
    a * c * (1 + groove * s * s) * (1 + 0.21 * shear * s),
    b * s * (1 + 0.22 * shear * c),
  ] as const;
}
// The cap is sampled in lateral bands, not concentric polar rings: the
// groove makes the planform nonconvex and a polar zipper can fold.
export function crown(p: Form, s: number, q: number) {
  const primary = s * p.side >= 0;
  const reach =
    p.wall *
    0.975 *
    Math.sqrt(Math.max(0, 1 - s * s)) *
    (1 + p.groove * s * s) *
    (1 + 0.21 * p.shear * s);
  const rim = p.peak - 0.025 + 0.002 * s * s;
  const rise = p.crest - 0.0069 - (primary ? 0 : p.weak);
  // Unequal paired crests follow the same eased lateral support
  // locations. A shallow inner shoulder keeps the groove from forming
  // a sharp V, and the distal shoulder falls gradually past the crest.
  const keys = [0, 0.24, 0.5, 0.72, 0.89, 1],
    heights = [0, 0.315, 1, 0.96, 0.4, 0],
    u = Math.abs(s);
  const i = Math.max(
    1,
    keys.findIndex((a) => u <= a),
  );
  const t = (u - keys[i - 1]) / (keys[i] - keys[i - 1]);
  const lobe = heights[i - 1] + (heights[i] - heights[i - 1]) * t;
  const ridge = p.peak - 0.0161 - 0.0069 * s ** 4 + rise * lobe;
  const weight = 1 - q * q * (0.38 + 0.62 * q * q);
  return [
    p.end + reach * q,
    p.endY + p.spread * 0.965 * s,
    rim + (ridge - rim) * weight,
  ] as const;
}
