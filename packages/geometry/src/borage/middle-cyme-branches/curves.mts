import { add, sub, mul, unit, cubic, type Vec } from "../rooted-fork/path.mjs";
/** C1 chart on public source samples, with the initial tangent pinned to the
 * actual welded seam and an optional terminal arrival in chord-length space. */
export function pinnedCurve(
  points: Vec[],
  knots: number[],
  departure: Vec,
  arrival?: Vec,
) {
  const h = knots.slice(1).map((k, i) => k - knots[i]);
  const chords = h.map((d, i) => mul(sub(points[i + 1], points[i]), 1 / d));
  const v = points.map((_, i) => {
    if (i === 0) return mul(departure, Math.hypot(...chords[0]));
    if (i === h.length) return arrival ?? chords[i - 1];
    return mul(
      add(mul(chords[i - 1], h[i]), mul(chords[i], h[i - 1])),
      1 / (h[i - 1] + h[i]),
    );
  });
  const spans = h.map((span, i) => [
    points[i],
    add(points[i], mul(v[i], span / 3)),
    sub(points[i + 1], mul(v[i + 1], span / 3)),
    points[i + 1],
  ]);
  return {
    spans,
    at(t: number) {
      const i = h.findIndex((_, j) => t <= knots[j + 1]);
      if (i < 0 || t < knots[0])
        throw new RangeError("outside middle Borage curve");
      const [a, b, c, d] = spans[i],
        q = (t - knots[i]) / h[i],
        u = 1 - q;
      return {
        center: cubic(a, b, c, d, q),
        tangent: unit(
          add(
            add(mul(sub(b, a), u * u), mul(sub(c, b), 2 * u * q)),
            mul(sub(d, c), q * q),
          ),
        ),
      };
    },
  };
}

export function chordLengths(p: Vec[]) {
  const lengths = [0];
  for (let i = 1; i < p.length; i++)
    lengths.push(lengths[i - 1] + Math.hypot(...sub(p[i], p[i - 1])));
  return lengths;
}
