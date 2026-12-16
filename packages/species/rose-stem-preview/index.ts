/** Private, renderer-neutral preview of the authored mature Rose stem and sprig support. */
interface MeshBuffers {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint16Array;
}

export interface RoseLeafletMount {
  /** Leaflet-local to sprig-local, column-major. The leaflet blade is not generated. */
  readonly localToSprig: Float64Array;
  /** Leaflet-local to the stem parent's coordinate frame, column-major. */
  readonly toStem: Float64Array;
}

export interface RoseSprigPlacement {
  /** Bowed stem-node pose (translation and yaw), column-major. */
  readonly nodeToStem: Float64Array;
  /** Evaluated sprig pitch relative to its node, column-major. */
  readonly sprigToNode: Float64Array;
  /** Sprig-local (also rachis-local) to the stem parent's frame, column-major. */
  readonly toStem: Float64Array;
  readonly leaflets: readonly RoseLeafletMount[];
}

export interface LegacyRoseStemPreview {
  readonly units: "legacy-unmeasured";
  readonly stem: MeshBuffers & { readonly uvs: Float32Array };
  /** One closed, sprig-local mesh reused at each placement. RGB channels are linear. */
  readonly rachis: MeshBuffers & { readonly colors: Float32Array };
  readonly sprigs: readonly RoseSprigPlacement[];
}

const STEM_LENGTH = 2.15;
const STEM_RADIUS = 0.031;
const RACHIS_LENGTH = 0.56;
const RACHIS_TIP_Z = 0.02;
const SIDES = 10;
const TAU = 2 * Math.PI;

function normalizeVectors(vectors: Float32Array) {
  for (let i = 0; i < vectors.length; i += 3) {
    const inverse =
      1 / (Math.hypot(vectors[i], vectors[i + 1], vectors[i + 2]) || 1);
    vectors[i] *= inverse;
    vectors[i + 1] *= inverse;
    vectors[i + 2] *= inverse;
  }
  return vectors;
}

/** Area-weighted vertex normals. Duplicate seam vertices are deliberately unwelded. */
function vertexNormals(positions: Float32Array, indices: Uint16Array) {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const bx = positions[b] - positions[a];
    const by = positions[b + 1] - positions[a + 1];
    const bz = positions[b + 2] - positions[a + 2];
    const cx = positions[c] - positions[a];
    const cy = positions[c + 1] - positions[a + 1];
    const cz = positions[c + 2] - positions[a + 2];
    const nx = by * cz - bz * cy;
    const ny = bz * cx - bx * cz;
    const nz = bx * cy - by * cx;
    for (const vertex of [a, b, c]) {
      normals[vertex] += nx;
      normals[vertex + 1] += ny;
      normals[vertex + 2] += nz;
    }
  }
  return normalizeVectors(normals);
}

function bow(t: number) {
  // The legacy stem uses 3.14, not Math.PI; even its top ring retains this bow.
  return Math.sin(t * 3.14) * 0.07;
}

function buildStem(): LegacyRoseStemPreview["stem"] {
  const segments = 28;
  const ringSize = SIDES + 1;
  const p: number[] = [],
    texcoords: number[] = [],
    faces: number[] = [];
  for (let ring = 0; ring <= segments; ring++) {
    const t = ring / segments;
    const r = STEM_RADIUS * (1.35 - 0.45 * t);
    for (let side = 0; side < ringSize; side++) {
      const u = side / SIDES;
      const angle = u * TAU;
      p.push(
        bow(t) + Math.cos(angle) * r,
        -STEM_LENGTH * (1 - t),
        Math.sin(angle) * r,
      );
      texcoords.push(u, t);
      if (ring === segments || side === SIDES) continue;
      const start = ring * ringSize + side;
      faces.push(
        start,
        start + 1,
        start + ringSize + 1,
        start,
        start + ringSize + 1,
        start + ringSize,
      );
    }
  }
  const positions = Float32Array.from(p);
  const indices = Uint16Array.from(faces);
  const normals = vertexNormals(positions, indices);
  // The actual mature no-motion frame still renormalizes the stored normals.
  normalizeVectors(normals);
  // V1's mature-frame Y recomposition changes the authored -0 top to +0.
  for (
    let topY = segments * ringSize * 3 + 1;
    topY < positions.length;
    topY += 3
  ) {
    positions[topY] = 0;
  }
  return { positions, uvs: Float32Array.from(texcoords), indices, normals };
}

function srgbByteToLinear(byte: number) {
  const channel = byte / 255;
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

function buildRachis(): LegacyRoseStemPreview["rachis"] {
  const segments = 20;
  // The three authored centers are equally spaced and collinear. Their
  // transported frame is constant: N=(-1,0,0), B=(0,-Tz,Ty).
  const length = Math.hypot(RACHIS_LENGTH, RACHIS_TIP_Z);
  const ty = RACHIS_LENGTH / length;
  const tz = RACHIS_TIP_Z / length;
  const base = [0x36, 0x5d, 0x32].map(srgbByteToLinear);
  const p: number[] = [],
    rgb: number[] = [],
    faces: number[] = [];
  for (let ring = 0; ring <= segments; ring++) {
    const t = ring / segments;
    const cy = t * RACHIS_LENGTH,
      cz = t * RACHIS_TIP_Z;
    const radius =
      (0.008 + (0.004 - 0.008) * t) *
      Math.max(0.018, Math.sin(Math.PI * t)) ** 0.24;
    for (let side = 0; side < SIDES; side++) {
      const angle = (side / SIDES) * TAU;
      const radial = Math.sin(angle) * radius;
      p.push(-Math.cos(angle) * radius, cy - tz * radial, cz + ty * radial);
      const shade = 0.95 + 0.05 * Math.sin(2 * angle + 12 * t);
      rgb.push(base[0] * shade, base[1] * shade, base[2] * shade);
      if (ring === segments) continue;
      const start = ring * SIDES + side;
      const next = ring * SIDES + ((side + 1) % SIDES);
      faces.push(start, next, next + SIDES, start, next + SIDES, start + SIDES);
    }
  }
  for (const end of [0, 1]) {
    const center = p.length / 3;
    p.push(0, end * RACHIS_LENGTH, end * RACHIS_TIP_Z);
    rgb.push(...base);
    const offset = end * segments * SIDES;
    for (let side = 0; side < SIDES; side++) {
      const here = offset + side;
      const next = offset + ((side + 1) % SIDES);
      if (end) faces.push(center, here, next);
      else faces.push(center, next, here);
    }
  }
  const positions = Float32Array.from(p);
  const indices = Uint16Array.from(faces);
  return {
    positions,
    normals: vertexNormals(positions, indices),
    indices,
    colors: Float32Array.from(rgb),
  };
}

/** Column-major parent * child; translation applies after the child transform. */
function compose(parent: Float64Array, child: Float64Array) {
  const out = new Float64Array(16);
  for (let col = 0; col < 16; col += 4) {
    for (let row = 0; row < 4; row++) {
      out[col + row] =
        parent[row] * child[col] +
        parent[4 + row] * child[col + 1] +
        parent[8 + row] * child[col + 2] +
        parent[12 + row] * child[col + 3];
    }
  }
  return out;
}

function buildSprigs(): RoseSprigPlacement[] {
  return Array.from({ length: 3 }, (_, i) => {
    const t = 1 - (0.32 + i * 0.19);
    const yaw = 0.7 + i * 2.4;
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw);
    const nodeToStem = new Float64Array([
      cy,
      0,
      -sy,
      0,
      0,
      1,
      0,
      0,
      sy,
      0,
      cy,
      0,
      bow(t),
      -STEM_LENGTH + STEM_LENGTH * t,
      0,
      1,
    ]);
    const pitch = 0.22 + 0.82;
    const cx = Math.cos(pitch),
      sx = Math.sin(pitch);
    const sprigToNode = new Float64Array([
      1,
      0,
      0,
      0,
      0,
      cx,
      sx,
      0,
      0,
      -sx,
      cx,
      0,
      0,
      0,
      0,
      1,
    ]);
    const toStem = compose(nodeToStem, sprigToNode);
    const leaflets = Array.from({ length: 5 }, (_, j) => {
      const tip = j === 4;
      const pair = Math.floor(j / 2);
      const side = j % 2 ? 1 : -1;
      const x = tip ? 0 : side * 0.005;
      const y = tip ? RACHIS_LENGTH : 0.09 + (pair / 2) * RACHIS_LENGTH;
      const angle = tip ? 0 : side * (0.76 + pair * 0.035);
      const scale = tip ? 1 : 0.83 + pair * 0.06;
      const c = scale * Math.cos(angle),
        s = scale * Math.sin(angle);
      const localToSprig = new Float64Array([
        c,
        s,
        0,
        0,
        -s,
        c,
        0,
        0,
        0,
        0,
        scale,
        0,
        x,
        y,
        y * 0.035,
        1,
      ]);
      return { localToSprig, toStem: compose(toStem, localToSprig) };
    });
    return { nodeToStem, sprigToNode, toStem, leaflets };
  });
}

/** growth=1, wind=0, no plant motion. Arrays are fresh and caller-owned. */
export function createLegacyRoseStemPreview(): LegacyRoseStemPreview {
  return {
    units: "legacy-unmeasured",
    stem: buildStem(),
    rachis: buildRachis(),
    sprigs: buildSprigs(),
  };
}
