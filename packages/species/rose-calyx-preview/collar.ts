/**
 * Neutral specialization of the frozen LC organic tube for the three-point Rose collar.
 * Scalar centripetal interpolation and arc-length sampling adapted from Three.js r185:
 * https://github.com/mrdoob/three.js/blob/r185/src/extras/curves/CatmullRomCurve3.js
 * https://github.com/mrdoob/three.js/blob/r185/src/extras/core/Curve.js
 * The sRGB transfer constants follow Three.js r185:
 * https://github.com/mrdoob/three.js/blob/r185/src/math/ColorManagement.js
 * See THIRD_PARTY_NOTICES.md.
 */
const SEGMENTS = 24;
const SIDES = 24;
const KNOTS = [-0.15, -0.04, 0.025] as const;
const BASE = 0x405a32;
const TIP = 0x5d7040;
const ARC_DIVISIONS = 200; // V1's execution of the r185 centripetal curve.

function segment([p0, p1, p2, p3]: readonly number[]) {
  const distanceParameter = (a: number, b: number) =>
    Math.pow((b - a) ** 2, 0.25);
  const a = distanceParameter(p0, p1);
  const b = distanceParameter(p1, p2);
  const c = distanceParameter(p2, p3);
  const m1 = ((p1 - p0) / a - (p2 - p0) / (a + b) + (p2 - p1) / b) * b;
  const m2 = ((p2 - p1) / b - (p3 - p1) / (b + c) + (p3 - p2) / c) * b;
  const c2 = -3 * p1 + 3 * p2 - 2 * m1 - m2;
  const c3 = 2 * p1 - 2 * p2 + m1 + m2;
  return (t: number) => {
    const t2 = t * t;
    return p1 + m1 * t + c2 * t2 + c3 * (t2 * t);
  };
}

function centerline() {
  const [a, b, c] = KNOTS;
  const lower = segment([a - (b - a), a, b, c]);
  const upper = segment([a, b, c, c + (c - b)]);
  const y = (t: number) => (t < 0.5 ? lower(2 * t) : upper(2 * t - 1));
  // This curve is strictly monotonic along +Y. Distance from the first knot
  // is therefore y(t)-a; keep V1's sampled inverse rather than snapping rings
  // to an idealized linear Y, which would shift the authored Float32 vertices.
  const distances = Array.from(
    { length: ARC_DIVISIONS + 1 },
    (_, i) => y(i / ARC_DIVISIONS) - a,
  );
  const total = distances[ARC_DIVISIONS];
  const centers = [y(0)];
  let lowerIndex = 0;
  for (let j = 1; j < SEGMENTS; j++) {
    const distance = (j / SEGMENTS) * total;
    while (distances[lowerIndex + 1] < distance) lowerIndex++;
    const start = distances[lowerIndex];
    const fraction = (distance - start) / (distances[lowerIndex + 1] - start);
    centers.push(y((lowerIndex + fraction) / ARC_DIVISIONS));
  }
  centers.push(y(1));
  return centers;
}

function toLinear(color: number) {
  return [16, 8, 0].map((shift) => {
    const srgb = ((color >> shift) & 255) / 255;
    return srgb < 0.04045
      ? srgb * 0.0773993808
      : Math.pow(srgb * 0.9478672986 + 0.0521327014, 2.4);
  });
}

function vertexNormals(position: Float32Array, indices: Uint16Array) {
  const normal = new Float32Array(position.length);
  for (let face = 0; face < indices.length; face += 3) {
    const a = indices[face] * 3;
    const b = indices[face + 1] * 3;
    const c = indices[face + 2] * 3;
    const cbx = position[c] - position[b];
    const cby = position[c + 1] - position[b + 1];
    const cbz = position[c + 2] - position[b + 2];
    const abx = position[a] - position[b];
    const aby = position[a + 1] - position[b + 1];
    const abz = position[a + 2] - position[b + 2];
    const x = cby * abz - cbz * aby;
    const y = cbz * abx - cbx * abz;
    const z = cbx * aby - cby * abx;
    // Area-weighted accumulation rounds at each write, as in the V1 buffer.
    for (const vertex of [a, b, c]) {
      normal[vertex] += x;
      normal[vertex + 1] += y;
      normal[vertex + 2] += z;
    }
  }
  for (let i = 0; i < normal.length; i += 3) {
    const [x, y, z] = [normal[i], normal[i + 1], normal[i + 2]];
    const inverseLength = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    normal[i] = x * inverseLength;
    normal[i + 1] = y * inverseLength;
    normal[i + 2] = z * inverseLength;
  }
  return normal;
}

export function createCollarBuffers() {
  const rings = (SEGMENTS + 1) * SIDES;
  const position = new Float32Array((rings + 2) * 3);
  const linearRgb = new Float32Array(position.length);
  const indices = new Uint16Array((SEGMENTS * 2 + 2) * SIDES * 3);
  const centers = centerline();
  const base = toLinear(BASE);
  const tip = toLinear(TIP);
  let cursor = 0;
  for (let j = 0; j <= SEGMENTS; j++) {
    const t = j / SEGMENTS;
    const cap = Math.pow(Math.max(0.018, Math.sin(Math.PI * t)), 0.24);
    const r = (0.045 + (0.075 - 0.045) * t) * cap;
    for (let i = 0; i < SIDES; i++) {
      const angle = (i / SIDES) * Math.PI * 2;
      const vertex = j * SIDES + i;
      // Frozen transported frame is -Z normal, -X binormal around +Y.
      position[vertex * 3] = 0 - Math.sin(angle) * r;
      position[vertex * 3 + 1] = centers[j];
      position[vertex * 3 + 2] = -Math.cos(angle) * r;

      const tint = 0.95 + 0.05 * Math.sin(angle * 2 + t * 12);
      for (let channel = 0; channel < 3; channel++) {
        linearRgb[vertex * 3 + channel] =
          (base[channel] + (tip[channel] - base[channel]) * t) * tint;
      }
      if (j < SEGMENTS) {
        const next = j * SIDES + ((i + 1) % SIDES);
        indices.set(
          [vertex, next, next + SIDES, vertex, next + SIDES, vertex + SIDES],
          cursor,
        );
        cursor += 6;
      }
    }
  }
  for (const end of [0, 1]) {
    const center = rings + end;
    position[center * 3 + 1] = centers[end * SEGMENTS];
    linearRgb.set(end ? tip : base, center * 3);
    const offset = end * SEGMENTS * SIDES;
    for (let i = 0; i < SIDES; i++) {
      const a = offset + i;
      const b = offset + ((i + 1) % SIDES);
      indices.set(end ? [center, a, b] : [center, b, a], cursor);
      cursor += 3;
    }
  }
  return {
    position,
    normal: vertexNormals(position, indices),
    linearRgb,
    indices,
  };
}
