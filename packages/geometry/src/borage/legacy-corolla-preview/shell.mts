import type { Sample } from "./samples.mjs";

/** Internal fixed-size shell builder. All indices fit Uint16 for the five tiers. */
export function shell(
  columns: number,
  rows: number,
  periodic: boolean,
  sample: Sample,
) {
  const stride = periodic ? columns : columns + 1;
  const count = stride * (rows + 1);
  const indices: number[] = [],
    uv = new Float32Array(count * 2 * 2);
  for (let side = 0; side < 2; side++) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < stride; i++) {
        const a = side * count + j * stride + i;
        uv[2 * a] = i / columns;
        uv[2 * a + 1] = j / rows;
        if (j === rows || (!periodic && i === columns)) continue;
        const b = side * count + j * stride + ((i + 1) % stride);
        const c = a + stride,
          d = b + stride;
        indices.push(...(side ? [a, d, b, a, c, d] : [a, b, d, a, d, c]));
      }
    }
  }
  const join = (a: number, b: number) =>
    indices.push(a, a + count, b + count, a, b + count, b);
  if (periodic) {
    for (let i = 0; i < columns; i++) {
      const next = (i + 1) % columns;
      join(i, next);
      join(rows * stride + next, rows * stride + i);
    }
  } else {
    const edge: number[] = [];
    for (let i = 0; i <= columns; i++) edge.push(i);
    for (let j = 1; j <= rows; j++) edge.push(j * stride + columns);
    for (let i = columns - 1; i >= 0; i--) edge.push(rows * stride + i);
    for (let j = rows - 1; j > 0; j--) edge.push(j * stride);
    for (let i = 0; i < edge.length; i++)
      join(edge[i], edge[(i + 1) % edge.length]);
  }
  const index = new Uint16Array(indices);
  const state = (endpoint: 0 | 1) => {
    const position = new Float32Array(count * 2 * 3);
    for (let side = 0; side < 2; side++) {
      for (let j = 0; j <= rows; j++) {
        for (let i = 0; i < stride; i++) {
          const u = i / columns,
            v = j / rows,
            p = sample(u, v, endpoint);
          const left = sample(
            periodic ? u - 0.0001 : Math.max(0, u - 0.0001),
            v,
            endpoint,
          );
          const right = sample(
            periodic ? u + 0.0001 : Math.min(1, u + 0.0001),
            v,
            endpoint,
          );
          const bottom = sample(u, Math.max(0, v - 0.0001), endpoint);
          const top = sample(u, Math.min(1, v + 0.0001), endpoint);
          const ux = right[0] - left[0],
            uy = right[1] - left[1],
            uz = right[2] - left[2];
          const vx = top[0] - bottom[0],
            vy = top[1] - bottom[1],
            vz = top[2] - bottom[2];
          const nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx;
          const inverseLength =
            1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
          const offset = 0.0085 * (1 - 0.2 * v) * (side ? -0.5 : 0.5);
          const n = (side * count + j * stride + i) * 3;
          position[n] = p[0] + nx * inverseLength * offset;
          position[n + 1] = p[1] + ny * inverseLength * offset;
          position[n + 2] = p[2] + nz * inverseLength * offset;
        }
      }
    }
    return { position, normal: indexedNormals(position, index) };
  };
  const open = state(1),
    closed = state(0);
  const tissueSide = new Float32Array(count * 2);
  tissueSide.fill(1, 0, count);
  tissueSide.fill(-1, count);
  return {
    index,
    uv,
    tissueSide,
    color: new Float32Array(count * 2 * 3).fill(1),
    position: open.position,
    normal: open.normal,
    closedPosition: closed.position,
    closedNormal: closed.normal,
  };
}

/** Match frozen indexed area-weighted accumulation, including every Float32 store. */
function indexedNormals(position: Float32Array, index: Uint16Array) {
  const normal = new Float32Array(position.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3,
      b = index[i + 1] * 3,
      c = index[i + 2] * 3;
    const cbx = position[c] - position[b],
      cby = position[c + 1] - position[b + 1],
      cbz = position[c + 2] - position[b + 2];
    const abx = position[a] - position[b],
      aby = position[a + 1] - position[b + 1],
      abz = position[a + 2] - position[b + 2];
    const nx = cby * abz - cbz * aby,
      ny = cbz * abx - cbx * abz,
      nz = cbx * aby - cby * abx;
    for (const vertex of [a, b, c]) {
      normal[vertex] += nx;
      normal[vertex + 1] += ny;
      normal[vertex + 2] += nz;
    }
  }
  for (let i = 0; i < normal.length; i += 3) {
    const x = normal[i],
      y = normal[i + 1],
      z = normal[i + 2];
    const inverseLength = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    normal[i] *= inverseLength;
    normal[i + 1] *= inverseLength;
    normal[i + 2] *= inverseLength;
  }
  return normal;
}
