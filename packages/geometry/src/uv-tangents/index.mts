type TangentInput = Readonly<{
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  index: Uint16Array | Uint32Array;
}>;

const axisEpsilon = 2 ** -20;
const normalSquaredTolerance = 2 ** -19;

function fail(field: string, reason: string): never {
  throw new RangeError(`uv tangents ${field}: ${reason}`);
}

function faceError(offset: number, reason: string): never {
  fail(`triangle[${offset / 3}]`, reason);
}

function squared(x: number, y: number, z: number) {
  return x * x + y * y + z * z;
}

/**
 * Recompute a static basis from one authored position/normal/UV sample. The
 * owned result packs (unit tangent xyz, parity) at each input index offset,
 * not at each vertex. +U follows the triangle's affine UV derivative projected
 * perpendicular to the authored normal. Parity is +1 or -1 so that
 * parity * cross(normal, tangent) has positive dot product with the +V
 * derivative. It is the sign of the UV determinant times the sign of the
 * normal's agreement with indexed winding. Opposite-facing normals are not
 * flipped.
 *
 * Inputs are packed, non-shared views; normal length squared must be within
 * 2^-19 of one. The geometric and UV triangles must have a shortest altitude
 * greater than 2^-20 times their longest edge, with an additional absolute
 * UV altitude floor of 2^-20. Each normal must have more than 2^-20 absolute
 * agreement with the unit face direction, and the projected derivative pair's
 * area must exceed 2^-20 times its greater squared axis length. Throws a
 * RangeError instead of emitting a partial result or fallback frame.
 *
 * No cross-face smoothing, welding, UV unwrap, or morph interpolation is
 * performed. This convention is not a MikkTSpace or renderer compatibility claim.
 */
export function recomputeCornerTangents({
  position,
  normal,
  uv,
  index,
}: TangentInput): Float32Array {
  if (
    !(position instanceof Float32Array) ||
    !(position.buffer instanceof ArrayBuffer) ||
    position.length < 9 ||
    position.length % 3 !== 0
  )
    fail("position", "expected packed non-shared Float32 xyz");
  const vertices = position.length / 3;
  if (
    !(normal instanceof Float32Array) ||
    !(normal.buffer instanceof ArrayBuffer) ||
    normal.length !== position.length
  )
    fail("normal", "expected packed non-shared Float32 xyz per vertex");
  if (
    !(uv instanceof Float32Array) ||
    !(uv.buffer instanceof ArrayBuffer) ||
    uv.length !== 2 * vertices
  )
    fail("uv", "expected packed non-shared Float32 pairs per vertex");
  if (
    !(index instanceof Uint16Array || index instanceof Uint32Array) ||
    !(index.buffer instanceof ArrayBuffer) ||
    index.length === 0 ||
    index.length % 3 !== 0
  )
    fail("index", "expected packed non-shared Uint16 or Uint32 triangles");

  for (let i = 0; i < position.length; i++)
    if (!Number.isFinite(position[i])) fail(`position[${i}]`, "non-finite");
  for (let i = 0; i < uv.length; i++)
    if (!Number.isFinite(uv[i])) fail(`uv[${i}]`, "non-finite");
  for (let i = 0; i < normal.length; i += 3) {
    const n2 = squared(normal[i]!, normal[i + 1]!, normal[i + 2]!);
    if (!Number.isFinite(n2) || Math.abs(n2 - 1) > normalSquaredTolerance)
      fail(`normal[${i / 3}]`, "expected finite unit xyz");
  }

  const tangent = new Float32Array(4 * index.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]!,
      b = index[i + 1]!,
      c = index[i + 2]!;
    if (a >= vertices || b >= vertices || c >= vertices)
      faceError(i, "index outside vertex range");

    const pa = 3 * a,
      pb = 3 * b,
      pc = 3 * c;
    const ex = position[pb]! - position[pa]!;
    const ey = position[pb + 1]! - position[pa + 1]!;
    const ez = position[pb + 2]! - position[pa + 2]!;
    const fx = position[pc]! - position[pa]!;
    const fy = position[pc + 1]! - position[pa + 1]!;
    const fz = position[pc + 2]! - position[pa + 2]!;
    const wx = ey * fz - ez * fy;
    const wy = ez * fx - ex * fz;
    const wz = ex * fy - ey * fx;
    const area = Math.sqrt(squared(wx, wy, wz));
    const edge2 = Math.max(
      squared(ex, ey, ez),
      squared(fx, fy, fz),
      squared(fx - ex, fy - ey, fz - ez),
    );
    if (area <= axisEpsilon * edge2)
      faceError(i, "degenerate or tiny geometric axis");

    const ua = 2 * a,
      ub = 2 * b,
      uc = 2 * c;
    const u1 = uv[ub]! - uv[ua]!;
    const v1 = uv[ub + 1]! - uv[ua + 1]!;
    const u2 = uv[uc]! - uv[ua]!;
    const v2 = uv[uc + 1]! - uv[ua + 1]!;
    const det = u1 * v2 - u2 * v1;
    const uvEdge = Math.sqrt(
      Math.max(
        u1 * u1 + v1 * v1,
        u2 * u2 + v2 * v2,
        (u2 - u1) ** 2 + (v2 - v1) ** 2,
      ),
    );
    if (Math.abs(det) <= axisEpsilon * uvEdge * Math.max(1, uvEdge))
      faceError(i, "degenerate or tiny UV chart axis");

    // Derivative numerators. Dividing by det here is unnecessary: its sign
    // sets +U and its magnitude cancels out of the conditioning check.
    const ux = v2 * ex - v1 * fx,
      vx = u1 * fx - u2 * ex;
    const uy = v2 * ey - v1 * fy,
      vy = u1 * fy - u2 * ey;
    const uz = v2 * ez - v1 * fz,
      vz = u1 * fz - u2 * ez;
    for (let j = i; j < i + 3; j++) {
      const p = 3 * index[j]!;
      const nx = normal[p]!,
        ny = normal[p + 1]!,
        nz = normal[p + 2]!;
      const n2 = squared(nx, ny, nz);
      const nLength = Math.sqrt(n2);
      const winding = wx * nx + wy * ny + wz * nz;
      if (Math.abs(winding) <= axisEpsilon * area * nLength)
        fail(
          `corner[${j}]`,
          "normal is tangent or too close to the triangle plane",
        );

      const alongU = (ux * nx + uy * ny + uz * nz) / n2;
      const alongV = (vx * nx + vy * ny + vz * nz) / n2;
      const tx = ux - alongU * nx;
      const ty = uy - alongU * ny;
      const tz = uz - alongU * nz;
      const t2 = squared(tx, ty, tz);
      const b2 = squared(vx - alongV * nx, vy - alongV * ny, vz - alongV * nz);
      // cross(U numerator, V numerator) = det * winding vector. Its
      // component along the unit normal is the projected pair's area.
      const signedArea = det * winding;
      if (Math.abs(signedArea) <= axisEpsilon * Math.max(t2, b2) * nLength)
        fail(`corner[${j}]`, "degenerate or tiny projected chart axis");

      const scale = (det < 0 ? -1 : 1) / Math.sqrt(t2);
      const out = 4 * j;
      tangent[out] = tx * scale;
      tangent[out + 1] = ty * scale;
      tangent[out + 2] = tz * scale;
      tangent[out + 3] = signedArea < 0 ? -1 : 1;
    }
  }
  return tangent;
}
