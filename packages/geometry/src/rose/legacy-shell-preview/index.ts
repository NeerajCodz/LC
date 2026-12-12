/**
 * Isolated GEO-001 shell-kernel preview, derived from LC 6c3604f.
 * Six petal and two support profiles, NOT a Rose graph, evaluator or placed plant.
 * Coordinates retain unknown legacy units. No renderer/DOM or accepted core-ID binding.
 * DEC-004 (#59): Frozen-source inbound rights are unresolved; release on hold.
 */
export type LegacyRoseShellQuality =
  "overview" | "low" | "medium" | "high" | "ultra";

export interface LegacyRoseShellBuffers {
  readonly sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
  /** Source-array locator only, not a stable botanical organ ID. */
  readonly sourceLayerIndex: number;
  readonly coordinateSpace: "legacy-unmeasured";
  readonly columns: number;
  readonly rows: number;
  /** Open shell, xyz triples. All arrays are fresh and caller-owned. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint16Array;
  /** Absolute (not delta) closed shell with identical ordered topology. */
  readonly closedPositions: Float32Array;
  readonly closedNormals: Float32Array;
}

/** Closed set of reusable support bodies, not placement or organ identities. */
export type LegacyRoseSupportShellKind = "sepal" | "leaf-blade";

export interface LegacyRoseSupportShellBuffers
  extends Omit<LegacyRoseShellBuffers, "sourceLayerIndex"> {
  readonly supportKind: LegacyRoseSupportShellKind;
  /** Fixed seed from the original Calyx/LeafSprig geometry call. */
  readonly sourceSeed: 32 | 73;
}

type ShellGeometryBuffers = Omit<LegacyRoseShellBuffers, "sourceLayerIndex">;

// Internal only: exact authored profiles, never an arbitrary-shape API.
interface PetalProfile {
  length: number;
  width: number;
  cup: number;
  curl: number;
  edge: number;
  ripple: number;
  twist: number;
  taper: number;
  thickness: number;
  roundness?: number;
  marginTeeth?: number;
  marginDepth?: number;
  lobes?: number;
  notch?: number;
  basalLobes?: boolean;
  crinkle?: number;
  wrapAngle?: number;
  foldWrap?: number;
}
const DEFAULTS: PetalProfile = {
  length: 1,
  width: 0.8,
  cup: 0.22,
  curl: 0.12,
  edge: 0.12,
  ripple: 0.015,
  twist: 0.025,
  taper: 0.6,
  thickness: 0.014,
};
const PROFILES: readonly PetalProfile[] = [
  {
    ...DEFAULTS,
    roundness: 1,
    length: 1.02,
    width: 1.12,
    cup: 0.12,
    curl: 0.15,
    edge: 0.19,
    ripple: 0.022,
  },
  {
    ...DEFAULTS,
    roundness: 1,
    length: 0.97,
    width: 1.07,
    cup: 0.15,
    curl: 0.12,
    edge: 0.18,
  },
  {
    ...DEFAULTS,
    roundness: 1,
    length: 0.82,
    width: 0.86,
    cup: 0.18,
    curl: 0.12,
    edge: 0.16,
  },
  {
    ...DEFAULTS,
    roundness: 1,
    length: 0.66,
    width: 0.59,
    cup: 0.3,
    curl: 0.24,
    edge: 0.14,
  },
  {
    ...DEFAULTS,
    roundness: 1,
    length: 0.49,
    width: 0.43,
    cup: 0.22,
    curl: 0.18,
    twist: 0.08,
    edge: 0.065,
  },
  {
    ...DEFAULTS,
    roundness: 1,
    length: 0.35,
    width: 0.28,
    cup: 0.12,
    curl: 0.1,
    twist: 0.08,
    edge: 0.04,
  },
];
// Resolved Calyx.tsx and LeafSprig.tsx + FOLIAGE.rose inputs at the frozen revision.
// These are pointed support blades, not resized rounded petal-layer profiles.
const SEPAL_PROFILE: PetalProfile = {
  ...DEFAULTS,
  length: 0.27,
  width: 0.11,
  cup: 0.08,
  curl: 0.18,
  edge: 0.02,
  taper: 1.25,
  thickness: 0.006,
};
const LEAF_PROFILE: PetalProfile = {
  ...DEFAULTS,
  length: 0.43,
  width: 0.26,
  taper: 0.72,
  cup: 0.12,
  curl: 0.12,
  edge: 0.05,
  thickness: 0.005,
  ripple: 0.006,
  marginTeeth: 15,
  marginDepth: 0.09,
};
const RESOLUTION: Record<LegacyRoseShellQuality, [number, number]> = {
  overview: [6, 8],
  low: [20, 28],
  medium: [30, 44],
  high: [42, 64],
  ultra: [56, 88],
};

/**
 * Generate one reusable local petal shell for an authored Rose layer.
 * layer is 0..5, seed is an explicit uint32; default quality is legacy high.
 * There is no placement, bloom animation, material, calibration or identity binding.
 * Invalid/out-of-contract inputs throw RangeError before allocation.
 */
export function createLegacyRoseShellPreview(
  sourceLayerIndex: number,
  seed: number,
  quality: LegacyRoseShellQuality = "high",
): LegacyRoseShellBuffers {
  if (
    !Number.isInteger(sourceLayerIndex) ||
    sourceLayerIndex < 0 ||
    sourceLayerIndex >= PROFILES.length
  ) {
    throw new RangeError(
      "sourceLayerIndex must be an integer from 0 through 5",
    );
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError("seed must be a uint32 integer");
  }
  if (typeof quality !== "string" || !Object.hasOwn(RESOLUTION, quality)) {
    throw new RangeError(
      "quality must be overview, low, medium, high or ultra",
    );
  }
  const { sourceRevision, ...buffers } = generateShell(
    PROFILES[sourceLayerIndex], seed, quality,
  );
  return { sourceRevision, sourceLayerIndex, ...buffers };
}

/**
 * Generate a reusable authored sepal or Rose leaf-blade body, with its fixed seed.
 * No placement or material is generated. The original callers use open bodies;
 * dormant absolute closed targets are retained only for faithful buffer parity.
 */
export function createLegacyRoseSupportShellPreview(
  supportKind: LegacyRoseSupportShellKind,
  quality: LegacyRoseShellQuality = "high",
): LegacyRoseSupportShellBuffers {
  if (supportKind !== "sepal" && supportKind !== "leaf-blade") {
    throw new RangeError("supportKind must be sepal or leaf-blade");
  }
  if (typeof quality !== "string" || !Object.hasOwn(RESOLUTION, quality)) {
    throw new RangeError(
      "quality must be overview, low, medium, high or ultra",
    );
  }
  const sourceSeed = supportKind === "sepal" ? 32 : 73;
  return {
    ...generateShell(
      supportKind === "sepal" ? SEPAL_PROFILE : LEAF_PROFILE,
      sourceSeed,
      quality,
    ),
    supportKind,
    sourceSeed,
  };
}

// Shared numerical implementation stays in this import-free module and private.
function generateShell(
  profile: PetalProfile,
  seed: number,
  quality: LegacyRoseShellQuality,
): ShellGeometryBuffers {
  const [maximumColumns, baseRows] = RESOLUTION[quality];
  const rows = Math.max(
    baseRows,
    (profile.marginTeeth ?? 0) * (quality === "overview" ? 3 : 6),
  );
  const columns = Math.max(
    quality === "overview" ? 6 : 12,
    Math.round(
      maximumColumns * Math.min(1, Math.sqrt(profile.width / profile.length)),
    ),
  );
  const random = seededRandom(seed);
  const phase = random() * Math.PI * 2;
  const asymmetry = (random() - 0.5) * 0.09;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sideSize = (columns + 1) * (rows + 1);

  for (let side = 0; side < 2; side++) {
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      // A tiny nonzero margin keeps the shell manifold at its root and tip.
      const rounded = profile.roundness ?? 0;
      const envelope =
        0.006 +
        Math.pow(
          Math.max(
            0,
            Math.sin(
              Math.PI *
                (profile.basalLobes ? 0.16 + 0.84 * t : Math.pow(t, 0.83)) *
                (1 - rounded * 0.43),
            ),
          ),
          profile.taper,
        );
      const margin =
        (1 -
          (profile.marginDepth ?? 0) *
            (0.5 +
              0.5 * Math.cos(t * Math.PI * 2 * (profile.marginTeeth ?? 0)))) *
        (1 - (profile.lobes ?? 0) * (0.5 + 0.5 * Math.cos(t * Math.PI * 8)));
      for (let column = 0; column <= columns; column++) {
        const u = (column / columns) * 2 - 1;
        const edge = Math.pow(Math.abs(u), 3);
        const ruffle = Math.max(edge, Math.pow(t, 6) * rounded * 0.8);
        const ruffleEnvelope = Math.sin(t * Math.PI * (1 - rounded * 0.3));
        const x =
          u * profile.width * 0.5 * envelope * margin * (1 + asymmetry * u) +
          Math.sin(t * Math.PI) * asymmetry * profile.width;
        const notch =
          (profile.notch ?? 0) * Math.exp(-u * u * 45) * Math.pow(t, 12);
        const y =
          profile.length *
            (t * (1 - rounded * 0.3 * (1 - Math.sqrt(Math.max(0, 1 - u * u)))) -
              notch -
              (profile.basalLobes
                ? 0.18 * (1 - Math.exp(-u * u * 16)) * (1 - t) ** 3
                : 0)) +
          Math.sin(u * 4.8 + phase) * profile.ripple * ruffle * ruffleEnvelope;
        const z =
          profile.length *
            (profile.cup * t * t + profile.curl * Math.pow(t, 5)) -
          profile.edge * u * u * envelope * Math.sqrt(t) +
          profile.ripple *
            Math.sin(u * 13 + t * 18 + phase) *
            ruffle *
            ruffleEnvelope +
          profile.twist * u * t * t * envelope +
          (profile.crinkle ?? 0) *
            Math.sin(u * 39 + t * 13 + phase) *
            Math.sin(Math.PI * t) *
            (0.35 + 0.65 * Math.abs(u));
        if (profile.wrapAngle) {
          // A tulip tepal is a section of a cup, rather than a radial blade.
          const radius =
            0.065 + profile.width * 0.52 * Math.sin(t * Math.PI * 0.66);
          positions.push(
            Math.sin(u * profile.wrapAngle) * radius,
            profile.length *
              t *
              (0.8 + 0.2 * Math.sqrt(Math.max(0, 1 - u * u))),
            Math.cos(u * profile.wrapAngle) * radius -
              0.065 +
              profile.curl * Math.pow(t, 5),
          );
        } else positions.push(x, y, z);
        uvs.push(column / columns, t);
        const veins = Math.cos(u * 24 + t * 3) * 0.018 * Math.sin(t * Math.PI);
        const shade = 0.83 + 0.13 * Math.pow(t, 0.55) + edge * 0.025 + veins;
        colors.push(shade, shade, shade);
      }
    }
  }
  for (let side = 0; side < 2; side++) {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const a = side * sideSize + row * (columns + 1) + column;
        const b = a + 1,
          c = a + columns + 1,
          d = c + 1;
        if (side === 0) indices.push(a, b, d, a, d, c);
        else indices.push(a, d, b, a, c, d);
      }
    }
  }
  const perimeter: number[] = [];
  for (let c = 0; c <= columns; c++) perimeter.push(c);
  for (let r = 1; r <= rows; r++) perimeter.push(r * (columns + 1) + columns);
  for (let c = columns - 1; c >= 0; c--)
    perimeter.push(rows * (columns + 1) + c);
  for (let r = rows - 1; r > 0; r--) perimeter.push(r * (columns + 1));
  for (let i = 0; i < perimeter.length; i++) {
    const a = perimeter[i],
      b = perimeter[(i + 1) % perimeter.length];
    indices.push(a, a + sideSize, b + sideSize, a, b + sideSize, b);
  }
  // Legacy quantizes positions before normal accumulation and thickness offset.
  // Keeping these float32 boundaries and index order is part of this preview contract.
  const openPositions = new Float32Array(positions);
  const typedIndices = new Uint16Array(indices); // Max 10,146 vertices in this bounded domain.
  let openNormals = vertexNormals(openPositions, typedIndices);
  giveThickness(openPositions, openNormals, uvs, profile.thickness);
  openNormals = vertexNormals(openPositions, typedIndices);
  const folded = positions.slice();
  for (let i = 0; i < folded.length / 3; i++) {
    const t = uvs[i * 2 + 1];
    const u = uvs[i * 2] * 2 - 1;
    // Wrap around the bud envelope; tips approach the axis without crossing it.
    const radius = 0.028 + profile.length * 0.235 * Math.sin(Math.PI * t);
    folded[i * 3] = Math.sin(u * (profile.foldWrap ?? 1.13)) * radius;
    folded[i * 3 + 1] = profile.length * t * (1 - 0.12 * u * u);
    folded[i * 3 + 2] =
      Math.cos(u * (profile.foldWrap ?? 1.13)) * radius +
      profile.length * 0.125 * t -
      0.028;
  }
  const closedPositions = new Float32Array(folded);
  let closedNormals = vertexNormals(closedPositions, typedIndices);
  giveThickness(closedPositions, closedNormals, uvs, profile.thickness);
  closedNormals = vertexNormals(closedPositions, typedIndices);
  return {
    sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
    coordinateSpace: "legacy-unmeasured",
    columns,
    rows,
    positions: openPositions,
    normals: openNormals,
    uvs: new Float32Array(uvs),
    colors: new Float32Array(colors),
    indices: typedIndices,
    closedPositions,
    closedNormals,
  };
}

// Same Mulberry32 draw order as the frozen kernel: phase, then asymmetry.
function seededRandom(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ordered area-weighted normals. Round each accumulated component to float32. */
function vertexNormals(
  positions: Float32Array,
  indices: Uint16Array,
): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const cbx = positions[c] - positions[b],
      cby = positions[c + 1] - positions[b + 1],
      cbz = positions[c + 2] - positions[b + 2];
    const abx = positions[a] - positions[b],
      aby = positions[a + 1] - positions[b + 1],
      abz = positions[a + 2] - positions[b + 2];
    const x = cby * abz - cbz * aby,
      y = cbz * abx - cbx * abz,
      z = cbx * aby - cby * abx;
    for (const offset of [a, b, c]) {
      normals[offset] += x;
      normals[offset + 1] += y;
      normals[offset + 2] += z;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const x = normals[i],
      y = normals[i + 1],
      z = normals[i + 2];
    const inverse = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    normals[i] = x * inverse;
    normals[i + 1] = y * inverse;
    normals[i + 2] = z * inverse;
  }
  return normals;
}

function giveThickness(
  positions: Float32Array,
  normals: Float32Array,
  uvs: number[],
  thickness: number,
): void {
  for (let i = 0; i < positions.length / 3; i++) {
    const t = uvs[i * 2 + 1],
      crossBlade = Math.abs(uvs[i * 2] * 2 - 1);
    const shoulder = 0.65 + 0.35 * Math.sin(Math.PI * t),
      margin = 1 - 0.56 * crossBlade ** 4;
    const offset = thickness * shoulder * margin * 0.5;
    positions[i * 3] += normals[i * 3] * offset;
    positions[i * 3 + 1] += normals[i * 3 + 1] * offset;
    positions[i * 3 + 2] += normals[i * 3 + 2] * offset;
  }
}
