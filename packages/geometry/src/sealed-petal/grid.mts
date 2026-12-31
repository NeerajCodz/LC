// Only the authored lattice is persisted. A sampler is trusted TypeScript,
// never serialized, fetched from metadata or retained on the result.
const levels = {
  overview: [6, 8],
  low: [20, 28],
  medium: [30, 44],
  high: [42, 64],
  ultra: [56, 88],
} as const;
type Triple = readonly [number, number, number];
type Site = { open: Triple; folded: Triple; color: Triple };
export interface PetalJob {
  readonly meshId: string;
  readonly organId: string;
  readonly materialId: string;
  readonly seed: number;
  readonly quality: keyof typeof levels;
}
interface Sampling {
  readonly profileId: string;
  readonly length: number;
  readonly width: number;
  readonly marginTeeth: number;
  readonly thickness: number;
}
export interface PetalProfile extends Sampling {
  /** Pure factory, called once. Coordinates are unsigned (u,v) in [0,1]^2.
   * Return both authored midsurfaces at that site and the shared linear RGB. */
  prepare(seed: number): (u: number, v: number) => Site;
}
export function reject(
  ids: Pick<PetalJob, "meshId" | "organId">,
  message: string,
): never {
  throw new RangeError(ids.meshId + "/" + ids.organId + ": " + message);
}

export function describe(job: PetalJob, profile: Sampling) {
  const { meshId, organId, materialId, seed, quality } = job;
  const { profileId, length, width, marginTeeth, thickness } = profile;
  for (const [field, value] of Object.entries({
    meshId,
    organId,
    materialId,
    profileId,
  })) {
    if (
      typeof value !== "string" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(value)
    )
      throw new TypeError("invalid " + field);
  }
  if (typeof quality !== "string" || !Object.hasOwn(levels, quality))
    reject(job, "quality");
  if (
    Object.is(seed, -0) ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff
  )
    reject(job, "seed must be a uint32");
  for (const [key, value] of Object.entries({ length, width, thickness })) {
    if (!Number.isFinite(value) || value <= 0)
      reject(job, key + " must be finite and positive");
  }
  // At most 57 x 769 samples per skin even at the finest supported level.
  if (
    Object.is(marginTeeth, -0) ||
    !Number.isInteger(marginTeeth) ||
    marginTeeth < 0 ||
    marginTeeth > 128
  )
    reject(job, "marginTeeth outside integer range 0..128");
  const [ceiling, baseRows] = levels[quality];
  const density = quality === "overview" ? 3 : 6;
  const columns = Math.max(
    2 * density,
    Math.round(ceiling * Math.sqrt(Math.min(width / length, 1))),
  );
  const rows = Math.max(baseRows, density * marginTeeth);
  const vertices = 2 * (rows + 1) * (columns + 1);
  const triangles = 2 * vertices - 4;
  return {
    meshId,
    organId,
    materialId,
    profileId,
    seed,
    quality,
    length,
    width,
    marginTeeth,
    thickness,
    columns,
    rows,
    vertices,
    triangles,
    algorithm: "lc.sealed-petal/1",
    axes: "RH_Y_UP_Z_FRONT",
    coordinates: "authored-local",
    // Source and output share the same head-local frame. No SI inference.
    sourceToLocal: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const,
    matrixOrder: "column-major",
    sourceUnitScale: null,
    metersPerSourceUnit: null,
    dimensionalReference: null,
    uncertaintyMeters: null,
    legacyToSI: null,
    morph: "absolute-folded",
    normalPolicy: "area-weighted-endpoints;normalize-weighted-directions",
    tangent: null,
    uvPolicy: "shared-wall-endpoints;not-a-tangent-chart",
    topology: "front-back-perimeter;ccw",
    ownership: "separate-dense-views;byteOffset=0",
    layout: {
      position: "f32.xyz/12",
      normal: "f32.xyz/12",
      color: "f32.linear-rgb/12",
      uv: "f32.uv/8",
      foldedPosition: "f32.xyz/12",
      foldedNormal: "f32.xyz/12",
      index: vertices > 65535 ? "u32.abc/12" : "u16.abc/6",
    },
  } as const;
}
export type Description = ReturnType<typeof describe>;
export interface Petal {
  metadata: Description;
  position: Float32Array;
  normal: Float32Array;
  foldedPosition: Float32Array;
  foldedNormal: Float32Array;
  uv: Float32Array;
  color: Float32Array;
  index: Uint16Array | Uint32Array;
}

// One canonical diagonal per cell. Back triangles use the same diagonal but
// reverse winding. Traverse the boundary exactly once, without corner copies.
export function trianglesOf(m: Description) {
  const { columns: c, rows: r, vertices, triangles } = m;
  const half = vertices / 2,
    stride = c + 1;
  const indices =
    m.layout.index === "u32.abc/12"
      ? new Uint32Array(3 * triangles)
      : new Uint16Array(3 * triangles);
  let next = 0;
  function pair(a: number, b: number, d: number, e: number) {
    indices[next++] = a;
    indices[next++] = b;
    indices[next++] = d;
    indices[next++] = a;
    indices[next++] = d;
    indices[next++] = e;
  }
  const backStart = 6 * c * r;
  for (let row = 0; row < r; row++)
    for (let col = 0; col < c; col++) {
      const p = row * stride + col;
      const start = next;
      pair(p, p + 1, p + stride + 1, p + stride);
      for (let k = start; k < next; k += 3) {
        indices[backStart + k] = indices[k]! + half;
        indices[backStart + k + 1] = indices[k + 2]! + half;
        indices[backStart + k + 2] = indices[k + 1]! + half;
      }
    }
  next += backStart;
  // Directed steps around +u, +v, -u and -v edges return to site zero.
  let p = 0;
  for (const [count, step] of [
    [c, 1],
    [r, stride],
    [c, -1],
    [r, -stride],
  ] as const) {
    for (let s = 0; s < count; s++) {
      pair(p, p + half, p + half + step, p + step);
      p += step;
    }
  }
  return indices;
}

/** Authored full local separation; use the exact F64 parameters, not the
 * rounded UV attribute. The two sides remain distinct all the way to a rim. */
export function separation(m: Description, site: number) {
  const stride = m.columns + 1;
  const across = 2 * ((site % stride) / m.columns) - 1;
  const height = Math.floor(site / stride) / m.rows;
  const shoulder = 0.65 + 0.35 * Math.sin(Math.PI * height);
  return m.thickness * shoulder * (1 - 0.56 * across ** 4);
}
