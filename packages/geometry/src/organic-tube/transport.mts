// Open, centripetal interpolation in authored units. All chart arithmetic
// remains binary64 until the section is sampled for a render buffer.
export type Point = readonly [number, number, number];

type Axis = 0 | 1 | 2;
function axes(component: (axis: Axis) => number): Point {
  return [component(0), component(1), component(2)];
}
export function dot(a: Point, b: Point) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
export function cross(a: Point, b: Point): Point {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
export function delta(a: Point, b: Point) {
  return axes((k) => a[k] - b[k]);
}
function length(v: Point) {
  return Math.sqrt(dot(v, v));
}
function unit(v: Point, label: string) {
  const norm = length(v);
  if (!(norm > 0) || !Number.isFinite(norm))
    throw new RangeError(label + ": undefined direction");
  const scale = 1 / norm;
  return axes((k) => v[k] * scale);
}

// Interpolate a single Hermite span. A chord of length d occupies a
// parameter interval sqrt(d); endpoint tangents use one extrapolated knot.
function span(a: Point, b: Point, c: Point, d: Point) {
  const step = (x: Point, y: Point) => {
    const v = delta(x, y);
    return Math.pow(dot(v, v), 0.25);
  };
  const chord = step(b, c);
  const width = chord < 1e-4 ? 1 : chord;
  const prev = step(a, b),
    next = step(c, d);
  const left = prev < 1e-4 ? width : prev;
  const right = next < 1e-4 ? width : next;
  function slope(before: Point, at: Point, after: Point, x: number, y: number) {
    return axes(
      (k) =>
        ((at[k] - before[k]) / x -
          (after[k] - before[k]) / (x + y) +
          (after[k] - at[k]) / y) *
        width,
    );
  }
  const start = slope(a, b, c, left, width),
    stop = slope(b, c, d, width, right);
  const quadratic = axes((k) => -3 * b[k] + 3 * c[k] - 2 * start[k] - stop[k]);
  const cubic = axes((k) => 2 * b[k] - 2 * c[k] + start[k] + stop[k]);
  return (t: number) => {
    const t2 = t * t,
      t3 = t2 * t;
    return axes((k) => b[k] + start[k] * t + quadratic[k] * t2 + cubic[k] * t3);
  };
}

function centerline(points: readonly Point[], id: string) {
  if (!Array.isArray(points) || points.length < 2 || points.length > 128)
    throw new RangeError(id + " points: require 2–128 controls");
  const path: Point[] = [];
  let previous: Point | undefined;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const label = id + " points[" + i + "]";
    if (
      !Array.isArray(p) ||
      p.length !== 3 ||
      !Number.isFinite(p[0]) ||
      !Number.isFinite(p[1]) ||
      !Number.isFinite(p[2])
    )
      throw new RangeError(label + ": expected a finite xyz triple");
    const q: Point = [p[0], p[1], p[2]];
    // This is an open centerline. Repeated controls would encode a
    // zero-length span or bring the tube into contact with an earlier ring.
    if (path.some((r) => r[0] === q[0] && r[1] === q[1] && r[2] === q[2]))
      throw new RangeError(label + ": repeated control");
    if (i) {
      const direction = unit(delta(q, path[i - 1]!), label);
      if (previous && dot(direction, previous) <= -1 + 1e-10)
        throw new RangeError(label + ": centerline reverses");
      previous = direction;
    }
    path.push(q);
  }
  const ghost = (p: Point, q: Point) => axes((k) => p[k] - q[k] + p[k]);
  const end = path.length - 1;
  const spans = Array.from({ length: end }, (_, i) =>
    span(
      path[i - 1] ?? ghost(path[0]!, path[1]!),
      path[i]!,
      path[i + 1]!,
      path[i + 2] ?? ghost(path[end]!, path[end - 1]!),
    ),
  );
  const sample = (t: number) => {
    const position = t * end;
    const index = Math.min(end - 1, Math.floor(position));
    return spans[index]!(position - index);
  };

  // Match the fixed reference chord grid, not a variable-step quadrature
  // or the spline parameter itself. The cursor only advances as u increases.
  const intervals = 200;
  const cumulative = new Float64Array(intervals + 1);
  let prior = sample(0);
  for (let i = 1; i <= intervals; i++) {
    const point = sample(i / intervals);
    cumulative[i] = cumulative[i - 1]! + length(delta(point, prior));
    if (!Number.isFinite(cumulative[i]) || cumulative[i]! <= cumulative[i - 1]!)
      throw new RangeError(
        id + " chord[" + i + "]: collapsed or non-finite arc",
      );
    prior = point;
  }
  let cursor = 0;
  return (u: number) => {
    const target = cumulative[intervals]! * u;
    while (cursor < intervals && cumulative[cursor + 1]! <= target) cursor++;
    const fraction =
      target === cumulative[cursor]
        ? 0
        : (target - cumulative[cursor]!) /
          (cumulative[cursor + 1]! - cumulative[cursor]!);
    const t = (cursor + fraction) / intervals;
    return {
      center: sample(t),
      tangent: unit(
        delta(sample(Math.min(t + 0.0001, 1)), sample(Math.max(t - 0.0001, 0))),
        id + " tangent[" + u + "]",
      ),
    };
  };
}

function initialNormal(t: Point, id: string) {
  // Last minimum wins, including the axial case.
  let least: Axis = 0;
  for (const k of [1, 2] as const)
    if (Math.abs(t[k]) <= Math.abs(t[least])) least = k;
  const helper = axes((k) => (k === least ? 1 : 0));
  return cross(t, unit(cross(t, helper), id + " frame[0]"));
}

function carry(n: Point, a: Point, b: Point, label: string) {
  const rotation = cross(a, b);
  const cosine = Math.min(1, Math.max(-1, dot(a, b)));
  if (cosine <= -1 + 1e-10) throw new RangeError(label + ": tangent reversal");
  if (length(rotation) <= Number.EPSILON) return n;
  const unitAxis = unit(rotation, label);
  const angle = Math.acos(cosine),
    c = Math.cos(angle),
    s = Math.sin(angle);
  // Rodrigues rotation. Keep the symmetric products in fixed axis order.
  const mixed = (i: Axis, j: Axis) =>
    (1 - c) * unitAxis[i < j ? i : j] * unitAxis[i < j ? j : i];
  const [x, y, z] = unitAxis;
  const skew = [
    [0, -s * z, s * y],
    [s * z, 0, -s * x],
    [-s * y, s * x, 0],
  ] as const;
  return axes((i) => {
    const element = (j: Axis) => mixed(i, j) + (i === j ? c : skew[i][j]);
    return element(0) * n[0] + element(1) * n[1] + element(2) * n[2];
  });
}

function turn(v: Point, t: Point, angle: number): Point {
  if (!angle) return v;
  const half = angle / 2;
  const q = axes((i) => Math.sin(half) * t[i]);
  const w = Math.cos(half);
  const axisCross = cross(q, v);
  // Rotate each section direction about T, not the carried state.
  return axes((k) => {
    const j = ([1, 2, 0] as const)[k],
      l = ([2, 0, 1] as const)[k];
    return (
      v[k] +
      w * (2 * axisCross[k]) +
      q[j] * (2 * axisCross[l]) -
      q[l] * (2 * axisCross[j])
    );
  });
}

export function transport(
  points: readonly Point[],
  segments: number,
  roll: number,
  id: string,
) {
  const sample = centerline(points, id);
  const result = new Float64Array((segments + 1) * 12);
  let last: { t: Point; n: Point } | undefined;
  for (let i = 0; i <= segments; i++) {
    const { center, tangent: t } = sample(i / segments);
    const n = last
      ? carry(last.n, last.t, t, id + " frames[" + i + "]")
      : initialNormal(t, id);
    const b = cross(t, n);
    result.set(center, 12 * i);
    result.set(t, 12 * i + 3);
    result.set(turn(n, t, roll), 12 * i + 6);
    result.set(turn(b, t, roll), 12 * i + 9);
    last = { t, n };
  }
  return result;
}
