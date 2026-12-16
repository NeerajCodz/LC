// Head-local, renderer-independent interpolation of the authored controls.
export type Vec = [number, number, number];

export function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
export function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
export function mul(a: Vec, s: number): Vec {
  return [a[0] * s, a[1] * s, a[2] * s];
}
export function cross(a: Vec, b: Vec): Vec {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
export function unit(v: Vec) {
  const d = Math.hypot(...v);
  if (!(d > 0)) throw new RangeError("undefined Borage tangent");
  return mul(v, 1 / d);
}
export function reject(v: Vec, n: Vec) {
  return sub(v, mul(n, v[0] * n[0] + v[1] * n[1] + v[2] * n[2]));
}

export function cubic(a: Vec, b: Vec, c: Vec, d: Vec, u: number): Vec {
  const v = 1 - u;
  return add(
    add(mul(a, v * v * v), mul(b, 3 * v * v * u)),
    add(mul(c, 3 * v * u * u), mul(d, u * u * u)),
  );
}

// Non-uniform C1 Hermite interpolation. The .125 and .14 axis samples are
// distinct, so their derivatives cannot be estimated with uniform spacing.
export function path(points: Vec[], knots: number[], arrival?: Vec) {
  const widths = knots.slice(1).map((t, i) => t - knots[i]);
  const chords = widths.map((dt, i) =>
    mul(sub(points[i + 1], points[i]), 1 / dt),
  );
  const derivatives = points.map((_, i) => {
    if (!i) return chords[0];
    if (i === chords.length) return arrival ?? chords[i - 1];
    const a = widths[i - 1],
      b = widths[i];
    return mul(add(mul(chords[i - 1], b), mul(chords[i], a)), 1 / (a + b));
  });
  return (t: number) => {
    const i = widths.findIndex((_, k) => t <= knots[k + 1]);
    if (i < 0 || t < knots[0]) throw new RangeError("outside Borage path");
    const u = (t - knots[i]) / widths[i],
      v = 1 - u;
    const a = points[i],
      d = points[i + 1];
    const b = add(a, mul(derivatives[i], widths[i] / 3));
    const c = sub(d, mul(derivatives[i + 1], widths[i] / 3));
    return {
      center: cubic(a, b, c, d, u),
      tangent: unit(
        add(
          add(mul(sub(b, a), v * v), mul(sub(c, b), 2 * v * u)),
          mul(sub(d, c), u * u),
        ),
      ),
    };
  };
}
