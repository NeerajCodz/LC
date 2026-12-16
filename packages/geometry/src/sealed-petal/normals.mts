import { reject, separation, type Description, type Petal } from "./grid.mjs";

type Coordinates = Float32Array | Float64Array;
// The comparison domain is O(1) authored controls, not metres. This is
// twice-area in source units². The initial two coincident skins have no
// perimeter until displaced, so only that *first* pass omits the rim.
const minimumCross = 1e-12;

/** Walk the actual indexed surface. The normal buffer is the accumulator:
 * a single conversion from a final Float64 sum would not reproduce the
 * source renderer's addition order and rounding. */
export function inspectFaces(
  m: Description,
  positions: Coordinates,
  index: Petal["index"],
  pose: string,
  normals: Float32Array | null,
  unfinished = false,
) {
  const end = unfinished ? 12 * m.columns * m.rows : index.length;
  const ox = positions[0]!,
    oy = positions[1]!,
    oz = positions[2]!;
  let volume6 = 0;
  for (let i = 0; i < end; i += 3) {
    const a = index[i]! * 3,
      b = index[i + 1]! * 3,
      c = index[i + 2]! * 3;
    // Form the oriented bivector at the triangle's second vertex.
    const cx = positions[c]! - positions[b]!,
      cy = positions[c + 1]! - positions[b + 1]!,
      cz = positions[c + 2]! - positions[b + 2]!;
    const ax = positions[a]! - positions[b]!,
      ay = positions[a + 1]! - positions[b + 1]!,
      az = positions[a + 2]! - positions[b + 2]!;
    const x = cy * az - cz * ay,
      y = cz * ax - cx * az,
      z = cx * ay - cy * ax;
    if (!(x * x + y * y + z * z > minimumCross * minimumCross))
      reject(m, pose + " triangle " + i / 3 + ": degenerate surface");
    volume6 +=
      x * (positions[b]! - ox) +
      y * (positions[b + 1]! - oy) +
      z * (positions[b + 2]! - oz);
    if (normals !== null) {
      for (let j = i; j < i + 3; j++) {
        const v = 3 * index[j]!;
        normals[v] = normals[v]! + x;
        normals[v + 1] = normals[v + 1]! + y;
        normals[v + 2] = normals[v + 2]! + z;
      }
    }
  }
  if (!unfinished && (!(volume6 > 0) || !Number.isFinite(volume6)))
    reject(m, pose + " surface: nonpositive or invalid signed volume");
  if (normals !== null) {
    for (let i = 0; i < normals.length; i += 3) {
      const x = normals[i]!,
        y = normals[i + 1]!,
        z = normals[i + 2]!;
      const mag = Math.sqrt(x * x + y * y + z * z);
      if (!(mag > 0) || !Number.isFinite(mag))
        reject(m, pose + " normal " + i / 3 + ": unusable average");
      const scale = 1 / mag;
      normals[i] = x * scale;
      normals[i + 1] = y * scale;
      normals[i + 2] = z * scale;
    }
  }
}

export function inflate(
  m: Description,
  positions: Float32Array,
  index: Petal["index"],
  pose: string,
) {
  const normals = new Float32Array(positions.length);
  inspectFaces(m, positions, index, pose, normals, true);
  const size = m.vertices / 2;
  for (let site = 0; site < size; site++) {
    const halfWidth = separation(m, site) / 2;
    for (let i = site * 3; i < site * 3 + 3; i++) {
      const opposite = i + size * 3;
      positions[i] = positions[i]! + normals[i]! * halfWidth;
      positions[opposite] =
        positions[opposite]! + normals[opposite]! * halfWidth;
    }
  }
  normals.fill(0);
  inspectFaces(m, positions, index, pose, normals);
  return normals;
}
