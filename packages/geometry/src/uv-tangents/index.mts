type TangentInput = Readonly<{
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  index: Uint16Array | Uint32Array;
}>;

const axisEpsilon = 2 ** -20;
const normalSquaredTolerance = 2 ** -19;
const maxTangentBytes = 32 * 1024 * 1024;
const bytesPerCorner = 4 * Float32Array.BYTES_PER_ELEMENT;

const viewPrototypes = {
  Float32Array: Float32Array.prototype,
  Float64Array: Float64Array.prototype,
  Uint16Array: Uint16Array.prototype,
  Uint32Array: Uint32Array.prototype,
};
const viewPrototype = Object.getPrototypeOf(Float32Array.prototype);
const viewTag = Object.getOwnPropertyDescriptor(viewPrototype, Symbol.toStringTag)!.get! as (
  this: unknown,
) => keyof typeof viewPrototypes | undefined;
const viewBuffer = Object.getOwnPropertyDescriptor(viewPrototype, "buffer")!
  .get! as (this: unknown) => ArrayBufferLike;
const viewLength = Object.getOwnPropertyDescriptor(viewPrototype, "length")!
  .get! as (this: unknown) => number;
const bufferPrototype = ArrayBuffer.prototype;
const bufferBytes = Object.getOwnPropertyDescriptor(bufferPrototype, "byteLength")!.get! as (
  this: ArrayBufferLike,
) => number;
const bufferResizable = Object.getOwnPropertyDescriptor(bufferPrototype, "resizable")?.get as
  | ((this: ArrayBufferLike) => boolean)
  | undefined;

const viewMetadata = [
  "buffer",
  "length",
  "byteOffset",
  "byteLength",
  "constructor",
  Symbol.toStringTag,
];
const bufferMetadata = [
  "byteLength",
  "maxByteLength",
  "resizable",
  "detached",
  "constructor",
  Symbol.toStringTag,
];

function fail(field: string, reason: string): never {
  throw new RangeError(`uv tangents ${field}: ${reason}`);
}

function faceError(offset: number, reason: string): never {
  fail(`triangle[${offset / 3}]`, reason);
}

function fixedViewLength(
  field: string,
  view: unknown,
  kind: "Float32Array" | "Float64Array" | "index",
): number {
  const tag = viewTag.call(view);
  const indices = kind === "index";
  if (
    tag === undefined ||
    (indices
      ? tag !== "Uint16Array" && tag !== "Uint32Array"
      : tag !== kind) ||
    Object.getPrototypeOf(view) !== viewPrototypes[tag]
  )
    fail(
      field,
      indices
        ? "expected ordinary Uint16 or Uint32 triangles"
        : kind === "Float32Array"
          ? "expected ordinary Float32 samples"
          : "expected ordinary Float64 samples",
    );

  // The intrinsic tag only succeeds on a real typed-array object.
  for (const key of viewMetadata) {
    if (Object.hasOwn(view as object, key))
      fail(field, "shadowed typed-array metadata");
  }

  const buffer = viewBuffer.call(view);
  if (Object.getPrototypeOf(buffer) !== bufferPrototype)
    fail(field, "expected a fixed non-shared ArrayBuffer");
  for (const key of bufferMetadata) {
    if (Object.hasOwn(buffer, key)) fail(field, "shadowed ArrayBuffer metadata");
  }

  try {
    // The intrinsic still rejects a SharedArrayBuffer with a forged prototype.
    bufferBytes.call(buffer);
  } catch {
    fail(field, "expected a fixed non-shared ArrayBuffer");
  }
  if (bufferResizable?.call(buffer)) fail(field, "expected fixed storage");

  // Detached views report length zero; every operand requires a positive count.
  return viewLength.call(view);
}

/** Check a packed Float32 window before a consumer copies or permutes it. */
export function fixedFloat32Length(field: string, view: unknown): number {
  return fixedViewLength(field, view, "Float32Array");
}

/** Check fixed Float64 storage used by neutral producer frame data. */
export function fixedFloat64Length(field: string, view: unknown): number {
  return fixedViewLength(field, view, "Float64Array");
}

/** Enforce the same index layout and allocation budget before expanding corners. */
export function checkTangentCorners(index: unknown, field = "index"): number {
  const corners = fixedViewLength(field, index, "index");
  if (corners === 0 || corners % 3 !== 0)
    fail(field, "expected packed Uint16 or Uint32 triangles");
  if (corners > maxTangentBytes / bytesPerCorner)
    fail(field, "tangent output exceeds the 32 MiB limit");
  return corners;
}

function squared(x: number, y: number, z: number) {
  return x * x + y * y + z * z;
}

/**
 * Recompute a static basis from supplied position, normal, and UV samples. The
 * owned result packs (unit tangent xyz, parity) at each input index offset,
 * not at each vertex. +U follows the triangle's affine UV derivative projected
 * perpendicular to the supplied normal. Parity is +1 or -1 so that
 * parity * cross(normal, tangent) has positive dot product with the +V
 * derivative. Opposite-facing normals are not flipped.
 *
 * Inputs must be ordinary local Float32Array (xyz or UV pairs) and Uint16Array
 * or Uint32Array (triangle indices) views of fixed, attached, non-shared
 * ArrayBuffers without shadowed storage metadata. Each view is read as its own
 * packed window, including at nonzero byte offsets; other bytes are ignored.
 * The result is limited to 32 MiB.
 *
 * Normal length squared must be within 2^-19 of one. The geometric and UV
 * triangles must have a shortest altitude greater than 2^-20 times their
 * longest edge, with an additional absolute UV altitude floor of 2^-20. Each
 * normal must have more than 2^-20 absolute agreement with the unit face
 * direction, and the projected derivative pair's area must exceed 2^-20 times
 * its greater squared axis length. Invalid input throws a RangeError instead
 * of emitting a partial result or fallback frame.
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
  const positionLength = fixedFloat32Length("position", position);
  if (positionLength < 9 || positionLength % 3 !== 0)
    fail("position", "expected packed Float32 xyz for at least three vertices");
  const vertices = positionLength / 3;
  const normalLength = fixedFloat32Length("normal", normal);
  if (normalLength !== positionLength)
    fail("normal", "expected packed Float32 xyz per vertex");
  const uvLength = fixedFloat32Length("uv", uv);
  if (uvLength !== 2 * vertices)
    fail("uv", "expected packed Float32 pairs per vertex");
  const corners = checkTangentCorners(index);

  for (let i = 0; i < positionLength; i++)
    if (!Number.isFinite(position[i])) fail(`position[${i}]`, "non-finite");
  for (let i = 0; i < uvLength; i++)
    if (!Number.isFinite(uv[i])) fail(`uv[${i}]`, "non-finite");
  for (let i = 0; i < normalLength; i += 3) {
    const n2 = squared(normal[i]!, normal[i + 1]!, normal[i + 2]!);
    if (!Number.isFinite(n2) || Math.abs(n2 - 1) > normalSquaredTolerance)
      fail(`normal[${i / 3}]`, "expected finite unit xyz");
  }

  const tangent = new Float32Array(4 * corners);
  for (let i = 0; i < corners; i += 3) {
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
