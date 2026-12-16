import {
  add,
  sub,
  mul,
  cross,
  unit,
  reject,
  type Vec,
} from "../rooted-fork/path.mjs";

// Authored head-local fractions of the fifth pedicel radius. Static,
// immature role geometry only; not measurements or a flowering schedule.
const radius = 0.0085;
const forms: [
  length: number,
  width: number,
  depth: number,
  bend: number,
  drift: number,
  rise: number,
  imbalance: number,
  seat: number,
][] = [
  [0.112, 0.023, 0.0165, 0.006, 0.004, -0.006, 0.16, 1.019],
  [0.107, 0.026, 0.014, -0.007, -0.003, -0.003, -0.19, 0.955],
  [0.11, 0.021, 0.0185, 0.004, 0.006, -0.01, 0.11, 1.075],
  [0.105, 0.0245, 0.0152, -0.0055, -0.004, -0.004, -0.13, 0.997],
  [0.111, 0.024, 0.0173, 0.0075, 0.002, -0.007, 0.22, 1.045],
];
const sections: [along: number, width: number, depth: number, cleft: number][] =
  [
    [0.29, 0.61, 0.87, 0],
    [0.43, 0.49, 0.74, 0],
    [0.55, 0.68, 0.88, 0.18],
    [0.65, 0.94, 0.94, 0.65],
    [0.74, 1, 1, 1],
    [0.82, 0.96, 0.93, 0.98],
    [0.89, 0.78, 0.77, 0.71],
    [0.947, 0.49, 0.52, 0.42],
    [0.982, 0.205, 0.27, 0.18],
  ];
const dot = (x: Vec, y: Vec) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
const pi = Math.PI;
export function fifthStamenProfile(k: number, rim: Vec[], patch: Vec[][]) {
  const [length, width, depth, bend, drift, rise, imbalance, seat] = forms[k];
  const origin = mul(rim.reduce(add), 1 / 6);
  const inward = unit(
    patch.map(([a, b, c]) => cross(sub(b, a), sub(c, a))).reduce(add),
  );
  const tangent = unit(reject(sub(rim[2], rim[0]), inward)),
    bisector = cross(inward, tangent);
  function place(t: number, u: number, v: number) {
    const x = u + drift * t + bend * Math.sin(2 * pi * t) * Math.sin(pi * t),
      y = v + rise * t * t;
    return add(
      origin,
      mul(
        add(add(mul(tangent, x), mul(bisector, y)), mul(inward, t * length)),
        radius,
      ),
    );
  }
  const inlet = rim.map((p) => {
    const d = mul(sub(p, origin), 1 / radius);
    return [dot(d, tangent), dot(d, bisector)];
  });
  const shoulder = inlet.map(([u, v]) =>
    place(0.14, u * 0.55 * seat, v * 0.56 * seat),
  );
  const rows = sections.map(([t, w, h, f], i) => {
    const count = i < 2 ? 6 : 12;
    return Array.from({ length: count }, (_, j) => {
      let phi = (-2 * pi) / 3 + (j * 2 * pi) / count;
      if (i === 0) {
        const [x, y] = inlet[j],
          d = Math.atan2(y, x) - phi;
        phi += 0.35 * Math.atan2(Math.sin(d), Math.cos(d));
      }
      const c = Math.cos(phi),
        lobe = f * imbalance * c;
      // The opposing shoulders retain an actual bridge through both
      // valleys. Paired relief broadens after the narrow bent neck.
      const lift = 1 - f + f * (0.4 + 1.15 * Math.abs(c) ** 0.95);
      return place(
        t,
        width * w * c * (1 + 0.12 * lobe),
        depth * h * Math.sin(phi) * lift * (1 + lobe),
      );
    });
  });
  return {
    stalk: [shoulder, ...rows.slice(0, 2)],
    head: rows.slice(2),
    tip: place(1, 0, 0),
  };
}
