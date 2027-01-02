/** Frozen legacy cage-transfer preview, not the rooted V2 solver contract. */
export interface LegacyCageGrid {
  readonly columns: number;
  readonly rows: number;
  readonly periodic: boolean;
  readonly thickness: number;
}
export interface LegacyCageMapping {
  /** Applied to UV lookup only; signed thickness still uses the original V. */
  readonly mapUv: (u: number, v: number) => readonly [number, number];
  readonly thickness: number;
}
export interface LegacyCageBinding {
  readonly indices: Float32Array;
  readonly weights: Float32Array;
  readonly sides: Float32Array;
}
export interface LegacyCageState {
  readonly positions: Float64Array;
  readonly rest: Float64Array;
  readonly normals: Float64Array;
  readonly restNormals: Float64Array;
  /** Local array slot into caller-supplied inverses, not an organ/graph ID. */
  readonly surface: Uint16Array;
}
const MAX_NODES = 2048;
const MAX_VERTICES = 262144;
const MAX_INPUT = 1e6;

function integer(value: number, min: number, max: number, label: string) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw new RangeError(`${label} outside preview capacity`);
}
function finite(value: number, label: string, max = MAX_INPUT) {
  if (!Number.isFinite(value) || Math.abs(value) > max)
    throw new RangeError(`${label} outside finite preview range`);
}
function floats(
  value: Float32Array | Float64Array,
  label: string,
  max = MAX_INPUT,
) {
  for (let i = 0; i < value.length; i++) finite(value[i], label, max);
}
function overlaps(a: ArrayBufferView, b: ArrayBufferView) {
  return (
    a.buffer === b.buffer &&
    a.byteOffset < b.byteOffset + b.byteLength &&
    b.byteOffset < a.byteOffset + a.byteLength
  );
}
function noOverlap(target: ArrayBufferView, input: ArrayBufferView) {
  if (overlaps(target, input))
    throw new RangeError("Output overlaps an input buffer");
}

/** One-time allocation. UVs are interleaved; the first half is the positive skin. */
export function bindLegacyCage(
  uv: Float32Array,
  patch: LegacyCageGrid,
  offset = 0,
  mapping?: LegacyCageMapping,
): LegacyCageBinding {
  if (!(uv instanceof Float32Array) || uv.length % 2 !== 0)
    throw new RangeError("UVs must be interleaved Float32 pairs");
  integer(uv.length / 2, 0, MAX_VERTICES, "Vertex count");
  integer(patch.columns, 1, MAX_NODES, "Columns");
  integer(patch.rows, 1, MAX_NODES, "Rows");
  integer(offset, 0, MAX_NODES - 1, "Offset");
  if (typeof patch.periodic !== "boolean")
    throw new RangeError("periodic must be boolean");
  finite(patch.thickness, "Thickness");
  if (patch.thickness < 0)
    throw new RangeError("Thickness must be nonnegative");
  const thickness = mapping?.thickness ?? patch.thickness;
  finite(thickness, "Mapping thickness");
  if (thickness < 0)
    throw new RangeError("Mapping thickness must be nonnegative");
  floats(uv, "UV");
  const stride = patch.periodic ? patch.columns : patch.columns + 1;
  integer(offset + stride * (patch.rows + 1), 1, MAX_NODES, "Last node");
  const count = uv.length / 2;
  const indices = new Float32Array(count * 4);
  const weights = new Float32Array(count * 4);
  const sides = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const mapped = mapping?.mapUv(uv[i * 2], uv[i * 2 + 1]);
    const rawU = mapped?.[0] ?? uv[i * 2];
    const rawV = mapped?.[1] ?? uv[i * 2 + 1];
    finite(rawU, "Mapped U");
    finite(rawV, "Mapped V");
    const unitU =
      mapping && patch.periodic
        ? ((rawU % 1) + 1) % 1
        : Math.max(0, Math.min(1, rawU));
    const u = unitU * patch.columns;
    const v = Math.max(0, Math.min(1, rawV)) * patch.rows;
    const col = Math.min(patch.columns - 1, Math.floor(u));
    const row = Math.min(patch.rows - 1, Math.floor(v));
    const right = patch.periodic ? (col + 1) % stride : col + 1;
    const x = u - col,
      y = v - row,
      k = i * 4;
    indices[k] = offset + row * stride + col;
    indices[k + 1] = offset + row * stride + right;
    indices[k + 2] = offset + (row + 1) * stride + col;
    indices[k + 3] = offset + (row + 1) * stride + right;
    weights[k] = (1 - x) * (1 - y);
    weights[k + 1] = x * (1 - y);
    weights[k + 2] = (1 - x) * y;
    weights[k + 3] = x * y;
    sides[i] =
      (i < count / 2 ? 1 : -1) * thickness * 0.5 * (1 - 0.2 * uv[i * 2 + 1]);
  }
  return { indices, weights, sides };
}

/** Column-major affine inverse, restricted to proper rigid/positive uniform scale. */
function validateInverse(m: Float64Array) {
  if (!(m instanceof Float64Array) || m.length !== 16)
    throw new RangeError("Inverse must have 16 Float64 elements");
  floats(m, "Inverse");
  if (m[3] !== 0 || m[7] !== 0 || m[11] !== 0 || Math.abs(m[15] - 1) > 1e-12)
    throw new RangeError("Perspective inverses are unsupported");
  const a = Math.hypot(m[0], m[1], m[2]);
  const b = Math.hypot(m[4], m[5], m[6]);
  const c = Math.hypot(m[8], m[9], m[10]);
  if (
    a < 1e-6 ||
    a > 1e6 ||
    Math.abs(b / a - 1) > 1e-10 ||
    Math.abs(c / a - 1) > 1e-10 ||
    Math.abs((m[0] * m[4] + m[1] * m[5] + m[2] * m[6]) / (a * b)) > 1e-10 ||
    Math.abs((m[0] * m[8] + m[1] * m[9] + m[2] * m[10]) / (a * c)) > 1e-10 ||
    Math.abs((m[4] * m[8] + m[5] * m[9] + m[6] * m[10]) / (b * c)) > 1e-10
  )
    throw new RangeError(
      "Only nonsingular rigid/uniform-scale inverses are supported",
    );
  const determinant =
    m[0] * (m[5] * m[10] - m[6] * m[9]) -
    m[4] * (m[1] * m[10] - m[2] * m[9]) +
    m[8] * (m[1] * m[6] - m[2] * m[5]);
  if (determinant <= 0)
    throw new RangeError("Reflection inverses are unsupported");
}
function validateStateArray(
  array: Float64Array,
  count: number,
  target: Float32Array,
) {
  if (!(array instanceof Float64Array) || array.length !== count * 3)
    throw new RangeError(
      "State must contain exactly three Float64 values per node",
    );
  floats(array, "State");
  noOverlap(target, array);
}

/**
 * Reuses caller output: two RGBA-shaped Float32 rows, displacement then normal delta.
 * Padding is zeroed. Translation is deliberately ignored for vector differences.
 * Inputs are already solved; this function owns no integration or time policy.
 */
export function packLegacyCageState(
  state: LegacyCageState,
  inverses: readonly Float64Array[],
  target: Float32Array,
): Float32Array {
  if (!(state.surface instanceof Uint16Array))
    throw new RangeError("Surface slots must be Uint16");
  integer(inverses.length, 0, MAX_NODES, "Inverse count");
  const count = state.surface.length;
  integer(count, 0, MAX_NODES, "Node count");
  if (
    !(target instanceof Float32Array) ||
    target.length !== Math.max(1, count) * 8
  )
    throw new RangeError("Packed output has the wrong size");
  validateStateArray(state.positions, count, target);
  validateStateArray(state.rest, count, target);
  validateStateArray(state.normals, count, target);
  validateStateArray(state.restNormals, count, target);
  noOverlap(target, state.surface);
  for (let i = 0; i < inverses.length; i++) {
    validateInverse(inverses[i]);
    noOverlap(target, inverses[i]);
  }
  for (let i = 0; i < count; i++)
    integer(state.surface[i], 0, inverses.length - 1, "Surface slot");
  // All validation precedes writes, including the last node and inverse.
  target.fill(0);
  for (let node = 0; node < count; node++) {
    const k = node * 3,
      o = node * 4,
      n = o + count * 4;
    const m = inverses[state.surface[node]];
    const x = state.positions[k] - state.rest[k];
    const y = state.positions[k + 1] - state.rest[k + 1];
    const z = state.positions[k + 2] - state.rest[k + 2];
    target[o] = m[0] * x + m[4] * y + m[8] * z;
    target[o + 1] = m[1] * x + m[5] * y + m[9] * z;
    target[o + 2] = m[2] * x + m[6] * y + m[10] * z;
    let nx =
      m[0] * state.normals[k] +
      m[4] * state.normals[k + 1] +
      m[8] * state.normals[k + 2];
    let ny =
      m[1] * state.normals[k] +
      m[5] * state.normals[k + 1] +
      m[9] * state.normals[k + 2];
    let nz =
      m[2] * state.normals[k] +
      m[6] * state.normals[k + 1] +
      m[10] * state.normals[k + 2];
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;
    let rx =
      m[0] * state.restNormals[k] +
      m[4] * state.restNormals[k + 1] +
      m[8] * state.restNormals[k + 2];
    let ry =
      m[1] * state.restNormals[k] +
      m[5] * state.restNormals[k + 1] +
      m[9] * state.restNormals[k + 2];
    let rz =
      m[2] * state.restNormals[k] +
      m[6] * state.restNormals[k + 1] +
      m[10] * state.restNormals[k + 2];
    const restLength = Math.hypot(rx, ry, rz) || 1;
    rx /= restLength;
    ry /= restLength;
    rz /= restLength;
    target[n] = nx - rx;
    target[n + 1] = ny - ry;
    target[n + 2] = nz - rz;
  }
  return target;
}

/**
 * Adds cage displacement to caller-morphed local positions, including signed skin
 * offset times normal delta. Float64 output preserves CPU query arithmetic; an
 * adapter may choose its own final storage conversion. Exact in-place use is valid.
 */
export function deformLegacyCagePositions(
  base: Float64Array,
  binding: LegacyCageBinding,
  packed: Float32Array,
  nodeCount: number,
  enabled: boolean,
  target: Float64Array,
): Float64Array {
  integer(nodeCount, 0, MAX_NODES, "Node count");
  if (
    !(base instanceof Float64Array) ||
    !(target instanceof Float64Array) ||
    base.length % 3 ||
    target.length !== base.length
  )
    throw new RangeError("Position buffers must have matching Float64 triples");
  const count = base.length / 3;
  integer(count, 0, MAX_VERTICES, "Vertex count");
  if (
    !(binding.indices instanceof Float32Array) ||
    !(binding.weights instanceof Float32Array) ||
    !(binding.sides instanceof Float32Array) ||
    binding.indices.length !== count * 4 ||
    binding.weights.length !== count * 4 ||
    binding.sides.length !== count
  )
    throw new RangeError("Binding lengths do not match positions");
  if (
    !(packed instanceof Float32Array) ||
    packed.length !== Math.max(1, nodeCount) * 8
  )
    throw new RangeError("Packed state has the wrong size");
  if (typeof enabled !== "boolean")
    throw new RangeError("Enabled must be boolean");
  floats(base, "Base positions");
  floats(packed, "Packed state", Number.MAX_VALUE);
  floats(binding.sides, "Sides", 1e12);
  if (
    overlaps(target, base) &&
    !(
      target.byteOffset === base.byteOffset &&
      target.byteLength === base.byteLength
    )
  )
    throw new RangeError("Partial position overlap is unsupported");
  noOverlap(target, binding.indices);
  noOverlap(target, binding.weights);
  noOverlap(target, binding.sides);
  noOverlap(target, packed);
  for (let i = 0; i < count; i++) {
    let total = 0;
    for (let corner = 0; corner < 4; corner++) {
      const k = i * 4 + corner;
      integer(binding.indices[k], 0, nodeCount - 1, "Binding index");
      const w = binding.weights[k];
      if (!Number.isFinite(w) || w < 0 || w > 1)
        throw new RangeError("Invalid binding weight");
      total += w;
    }
    if (Math.abs(total - 1) > 1e-6)
      throw new RangeError("Binding weights must sum to one");
  }
  const row = nodeCount * 4;
  for (let i = 0; i < count; i++) {
    const k = i * 3;
    if (!enabled) {
      target[k] = base[k];
      target[k + 1] = base[k + 1];
      target[k + 2] = base[k + 2];
      continue;
    }
    let x = 0,
      y = 0,
      z = 0;
    const side = binding.sides[i];
    for (let corner = 0; corner < 4; corner++) {
      const b = i * 4 + corner,
        offset = binding.indices[b] * 4,
        weight = binding.weights[b];
      x += (packed[offset] + packed[row + offset] * side) * weight;
      y += (packed[offset + 1] + packed[row + offset + 1] * side) * weight;
      z += (packed[offset + 2] + packed[row + offset + 2] * side) * weight;
    }
    target[k] = base[k] + x;
    target[k + 1] = base[k + 1] + y;
    target[k + 2] = base[k + 2] + z;
  }
  return target;
}
