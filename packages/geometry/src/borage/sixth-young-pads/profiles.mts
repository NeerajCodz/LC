import type { ChartPoint } from "./seats.mjs";

type Site = { footprint: ChartPoint[]; trim: ChartPoint[][] };
type PadShape = [
  lean: number,
  lift: number,
  depth: number,
  flute: number,
  bias: number,
  curvature: number,
];
const shapes: PadShape[] = [
  [-0.12, 0.09, 0.0152, -0.13, 0.09, 1.79],
  [0.16, -0.14, 0.0219, 0.19, -0.1, 2.1],
  [-0.21, 0.17, 0.0177, 0.08, 0.15, 1.91],
  [0.08, -0.19, 0.0181, -0.15, -0.12, 2.23],
  [0.23, 0.06, 0.0205, 0.17, 0.1, 1.87],
];
const bands = [0.686, 0.557, 0.427, 0.31];
const seatEase = [0.28, 0.65, 0.88, 1];
function area(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

/** The reference wall is an interpolation of the four removed surface
 * triangles, not an imposed circular tube or another anatomical organ. */
function wallAt(t: number, h: number, trim: ChartPoint[][]) {
  for (const [a, b, c] of trim) {
    const d = area(a[1], a[2], b[1], b[2], c[1], c[2]);
    if (Math.abs(d) < 1e-7) throw new Error("degenerate sixth pad seat chart");
    const v = area(a[1], a[2], t, h, c[1], c[2]) / d;
    const w = area(a[1], a[2], b[1], b[2], t, h) / d;
    const u = 1 - v - w;
    if (Math.min(u, v, w) >= -5e-12) return a[0] * u + b[0] * v + c[0] * w;
  }
  throw new Error("sixth pad leaves its actual seat");
}

/** Five independently asymmetric cushions with a shallow folded shoulder
 * and a low thick crest. The seated immature surface is original authored
 * geometry, not a mature stamen, anther, or claim of a measured stage. */
export function padSections({ footprint, trim }: Site, k: number) {
  const [lean, lift, depth, flute, bias, curvature] = shapes[k];
  const minT = Math.min(...footprint.map((p) => p[1])),
    maxT = Math.max(...footprint.map((p) => p[1]));
  const minH = Math.min(...footprint.map((p) => p[2])),
    maxH = Math.max(...footprint.map((p) => p[2]));
  const a = (maxT - minT) / 2,
    b = (maxH - minH) / 2;
  const centerT = (maxT + minT) / 2 + a * lean,
    centerH = (maxH + minH) / 2 + b * lift;
  const boundary = footprint.flatMap((p, i) => {
    const q = footprint[(i + 1) % 6];
    return [
      [p[1], p[2]],
      [(p[1] + q[1]) * 0.5, (p[2] + q[2]) * 0.5],
    ];
  });
  const rings = bands.map((s, i) =>
    boundary.map(([t, h]): ChartPoint => {
      const u = (t - centerT) / a,
        v = (h - centerH) / b;
      const oval = Math.hypot(u + flute * v, v + 0.13 * bias * u);
      const round = 0.22 + 0.11 * i;
      const inside = s * (1 - round + round / oval);
      if (!(inside > 0 && inside < 1))
        throw new Error("unseated sixth pad outline");
      const x = centerT + inside * (t - centerT),
        z = centerH + inside * (h - centerH);
      // Unequal oblique shoulders taper into one softly rounded body, not
      // a ring stack beyond the tissue wall or a separate late-stage anther.
      const cant =
        1 +
        bias * u * s +
        flute * u * v * s * s +
        0.033 * Math.sin(3 * Math.atan2(v, u)) * s;
      const push = depth * (1 - s * s) ** curvature * cant * seatEase[i];
      return [wallAt(x, z, trim) - push, x, z];
    }),
  );
  const crest: ChartPoint = [
    wallAt(centerT, centerH, trim) - depth,
    centerT,
    centerH,
  ];
  return { rings, crest };
}
