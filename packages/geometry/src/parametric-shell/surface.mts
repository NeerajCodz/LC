import { invalid, type Description, type Grid } from "./grid.mjs";

type XYZ = readonly [number, number, number];
const XYZ_LANES: readonly [0, 1, 2] = [0, 1, 2];
export interface ShellOptions extends Grid {
  /** Trusted, deterministic and regular. A periodic sampler must extend below u=0. */
  sample: (u: number, v: number, open: number) => [number, number, number];
}

function delta(a: XYZ, b: XYZ): XYZ {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross([a, b, c]: XYZ, [x, y, z]: XYZ): XYZ {
  return [b * z - c * y, c * x - a * z, a * y - b * x];
}
function dot(a: XYZ, b: XYZ) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// A fixed resolution limit, independent of translation and not a replacement
// for the local Float32 rounding bound. Even at the thin end of the taper it
// retains (1 - 1/128) * 0.8 = 0.79375 (> 0.79) of the nominal thickness.
const GAP_RELATIVE_ERROR = 1 / 128;

function taper(thickness: number, v: number) {
  return thickness * (1 - 0.2 * v);
}

// If a and b are finite Float32 coordinates, bound the error in their
// difference by half a bin per endpoint. |value|*2^-24 is a conservative
// normal-bin radius, and 2^-149 covers both half-bin subnormal floors.
function gapRounding(a: XYZ, b: XYZ): XYZ {
  const halfPair = (x: number, y: number) =>
    (Math.abs(x) + Math.abs(y)) * 2 ** -24 + 2 ** -149;
  return [halfPair(a[0], b[0]), halfPair(a[1], b[1]), halfPair(a[2], b[2])];
}

export function surface(
  grid: Description,
  sample: ShellOptions["sample"],
  open: 0 | 1,
) {
  const { vertices, stride, meshId, periodic, thickness } = grid;
  const name = open ? "position" : "closedPosition";
  const out = new Float32Array(3 * vertices);
  const back = out.length / 2;
  const h = 0.0001;
  let i = 0;
  function read(u: number, v: number): XYZ {
    const p = sample(u, v, open);
    if (
      !Array.isArray(p) ||
      p.length !== 3 ||
      !Number.isFinite(p[0]) ||
      !Number.isFinite(p[1]) ||
      !Number.isFinite(p[2])
    )
      invalid(meshId, name + "[" + i + "]", "expected finite xyz");
    return [p[0], p[1], p[2]];
  }
  for (; i < vertices / 2; i++) {
    const u = (i % stride) / grid.columns,
      v = Math.floor(i / stride) / grid.rows;
    const p = read(u, v);
    const u0 = read(periodic ? u - h : Math.max(0, u - h), v);
    const u1 = read(periodic ? u + h : Math.min(1, u + h), v);
    const v0 = read(u, Math.max(0, v - h)),
      v1 = read(u, Math.min(1, v + h));
    const axis = cross(delta(u1, u0), delta(v1, v0));
    const length = Math.sqrt(dot(axis, axis));
    if (!Number.isFinite(length) || length === 0)
      invalid(
        meshId,
        name + "[" + i + "]",
        "singular or non-finite differential",
      );
    const expected = taper(thickness, v);
    const distance = expected * 0.5;
    const scale = 1 / length;
    const unit: XYZ = [axis[0] * scale, axis[1] * scale, axis[2] * scale];
    for (const k of XYZ_LANES) {
      const d = unit[k] * distance;
      const j = 3 * i + k;
      out[j] = p[k] + d;
      out[j + back] = p[k] - d;
      if (!Number.isFinite(out[j]) || !Number.isFinite(out[j + back]))
        invalid(meshId, name + "[" + i + "]", "not representable as Float32");
    }

    // Use the differential before rounding to measure the actual separation
    // along the authored through-thickness direction. Tangential rounding
    // cannot substitute for loss of that separation.
    const front = xyz(out, i, meshId, name),
      inner = xyz(out, i + vertices / 2, meshId, name);
    const gap = delta(front, inner);
    if (dot(gap, gap) === 0)
      invalid(meshId, name + "[" + i + "]", "collapsed Float32 offset");
    const rounding = gapRounding(front, inner);
    const projected = dot(unit, gap);
    const projectedBound =
      Math.abs(unit[0]) * rounding[0] +
      Math.abs(unit[1]) * rounding[1] +
      Math.abs(unit[2]) * rounding[2];
    if (
      Math.abs(projected - expected) >
      Math.min(
        expected * GAP_RELATIVE_ERROR,
        projectedBound + expected * 2 ** -48,
      )
    )
      invalid(
        meshId,
        "thickness[" + i + "]",
        name + " projected Float32 offset cannot resolve the declared taper",
      );
  }
  return out;
}

function xyz(
  p: Float32Array | Float64Array,
  i: number,
  meshId: string,
  name: string,
): XYZ {
  const x = p[3 * i],
    y = p[3 * i + 1],
    z = p[3 * i + 2];
  if (x === undefined || y === undefined || z === undefined)
    invalid(meshId, name + "[" + i + "]", "missing packed xyz");
  return [x, y, z];
}

// Local triangle quality, not an intersection/biological certificate. Reject
// shortest altitude <= 8 Float32 epsilons times the longest edge, at either
// endpoint and three interior controls. Rim UV area may be zero; xyz may not.
function inspectTriangles(
  grid: Description,
  index: Uint16Array | Uint32Array,
  p: Float32Array | Float64Array,
  name: string,
  accumulator?: Float32Array,
) {
  const { meshId, vertices, columns, rows } = grid;
  const back = vertices / 2;
  const skinEnd = 12 * columns * rows;
  const normalName = name === "closedPosition" ? "closedNormal" : "normal";
  let lastWall: XYZ | undefined;
  for (let i = 0; i < back; i++) {
    const span = delta(xyz(p, i, meshId, name), xyz(p, i + back, meshId, name));
    if (!(dot(span, span) > 0))
      invalid(meshId, name + "[" + i + "]", "collapsed wall or invalid offset");
  }
  for (let j = 0; j < index.length; j += 3) {
    const a = index[j],
      b = index[j + 1],
      c = index[j + 2];
    if (a === undefined || b === undefined || c === undefined)
      invalid(meshId, "index[" + j / 3 + "]", "missing packed triangle index");
    const va = xyz(p, a, meshId, name),
      vb = xyz(p, b, meshId, name),
      vc = xyz(p, c, meshId, name);
    const cb = delta(vc, vb),
      ab = delta(va, vb),
      ac = delta(va, vc);
    const area = cross(cb, ab);
    const size = dot(area, area);
    const longest2 = Math.max(dot(ab, ab), dot(cb, cb), dot(ac, ac));
    const fail = (reason: string) =>
      invalid(meshId, name + "[" + j / 3 + "]", "triangle " + reason);
    if (!(size > 0) || !Number.isFinite(size)) fail("zero area or non-finite");
    if (size <= longest2 * longest2 * 2 ** -40) fail("sliver");
    if (j < skinEnd) {
      const offset = j < skinEnd / 2 ? back : -back;
      for (const v of [a, b, c]) {
        if (
          dot(
            area,
            delta(xyz(p, v + offset, meshId, name), xyz(p, v, meshId, name)),
          ) >= 0
        )
          fail("opposed skin winding");
      }
    } else if (j % 6 === 0) {
      lastWall = area;
    } else if (!lastWall || dot(lastWall, area) <= 0) {
      fail("reversed wall winding");
    }
    // Preserve the reference's Float32 accumulator, including addition order.
    if (accumulator)
      for (const v of [a, b, c])
        for (const k of XYZ_LANES) {
          const slot = 3 * v + k;
          const previous = accumulator[slot];
          if (previous === undefined)
            invalid(
              meshId,
              normalName + "[" + slot + "]",
              "missing packed scalar",
            );
          accumulator[slot] = previous + area[k];
        }
  }
}

export function normals(
  grid: Description,
  index: Uint16Array | Uint32Array,
  p: Float32Array,
  open: 0 | 1,
) {
  const { meshId, vertices } = grid;
  const n = new Float32Array(p.length);
  inspectTriangles(grid, index, p, open ? "position" : "closedPosition", n);
  const name = open ? "normal" : "closedNormal";
  for (let i = 0; i < vertices; i++) {
    const v = xyz(n, i, meshId, name);
    const length = Math.sqrt(dot(v, v));
    if (!(length > 0) || !Number.isFinite(length))
      invalid(meshId, name + "[" + i + "]", "invalid accumulated area");
    for (const k of XYZ_LANES) n[3 * i + k] = v[k] * (1 / length);
  }
  return n;
}

/** Test correspondence on three interior CPU samples without re-sampling the
 * callback or substituting new normals. Not a continuous collision guarantee. */
export function checkCorrespondence(
  grid: Description,
  index: Uint16Array | Uint32Array,
  position: Float32Array,
  closedPosition: Float32Array,
  normal: Float32Array,
  closedNormal: Float32Array,
) {
  const { meshId, vertices } = grid;
  for (const p of [position, closedPosition]) {
    const name = p === position ? "position" : "closedPosition";
    for (let i = 0; i < vertices / 2; i++) {
      const a = xyz(p, i, meshId, name),
        b = xyz(p, i + vertices / 2, meshId, name);
      const gap = delta(a, b);
      const expected = taper(
        grid.thickness,
        Math.floor(i / grid.stride) / grid.rows,
      );
      const r = gapRounding(a, b);
      const x = Math.abs(gap[0]),
        y = Math.abs(gap[1]),
        z = Math.abs(gap[2]);
      // Once the callback's differential is gone, bound the possible
      // Euclidean width from the three actual coordinate rounding cells.
      // Clamp that allowance with the same relative gate as the sampler.
      const distance = Math.hypot(x, y, z);
      const lower = Math.hypot(
        Math.max(0, x - r[0]),
        Math.max(0, y - r[1]),
        Math.max(0, z - r[2]),
      );
      const upper = Math.hypot(x + r[0], y + r[1], z + r[2]);
      const doubleRoundoff = expected * 2 ** -48;
      if (
        Math.abs(distance - expected) > expected * GAP_RELATIVE_ERROR ||
        expected + doubleRoundoff < lower ||
        expected - doubleRoundoff > upper
      )
        invalid(
          grid.meshId,
          "thickness[" + i + "]",
          "Float32 offset and declared taper disagree",
        );
    }
  }
  const mixed = new Float64Array(position.length);
  for (const w of [0.25, 0.5, 0.75]) {
    for (let j = 0; j < mixed.length; j++) {
      const start = position[j];
      const end = closedPosition[j];
      if (start === undefined)
        invalid(meshId, "position[" + j + "]", "missing packed scalar");
      if (end === undefined)
        invalid(meshId, "closedPosition[" + j + "]", "missing packed scalar");
      mixed[j] = start + w * (end - start);
    }
    inspectTriangles(grid, index, mixed, "position weight " + w);
  }
  // Linear blending of unit endpoint normals is singular for antipodes.
  for (let j = 0; j < normal.length; j += 3) {
    const a = xyz(normal, j / 3, meshId, "normal"),
      b = xyz(closedNormal, j / 3, meshId, "closedNormal");
    const x = a[0] + b[0],
      y = a[1] + b[1],
      z = a[2] + b[2];
    if (x * x + y * y + z * z <= 2 ** -40)
      invalid(
        grid.meshId,
        "normal[" + j / 3 + "]",
        "unstable absolute morph normal",
      );
  }
}
