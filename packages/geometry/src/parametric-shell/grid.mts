// The internal bridge is neither an SI master nor a general mesh file format.
// Keep the native grid: no weld by position, no artificial U=1 vertex on a ring.
export interface Grid {
  columns: number;
  rows: number;
  periodic?: boolean;
  thickness: number;
}

export function invalid(id: string, field: string, reason: string): never {
  throw new RangeError(id + " " + field + ": " + reason);
}

export function describe(
  organId: string,
  { columns, rows, periodic = false, thickness }: Grid,
) {
  if (
    typeof organId !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(organId)
  )
    throw new TypeError("shell organId: supply a stable named input");
  const id = organId + "/shell";
  if (typeof periodic !== "boolean")
    invalid(id, "periodic", "expected a boolean");
  if (
    !Number.isInteger(columns) ||
    columns < (periodic ? 3 : 1) ||
    columns > 2048
  )
    invalid(id, "columns", "invalid or unsupported column count");
  if (!Number.isInteger(rows) || rows < 1 || rows > 2048)
    invalid(id, "rows", "invalid or unsupported row count");
  if (!Number.isFinite(thickness) || thickness <= 0)
    invalid(id, "thickness", "expected a positive finite source-unit length");

  const stride = periodic ? columns : columns + 1;
  const vertices = 2 * stride * (rows + 1);
  if (vertices > 262144)
    invalid(id, "vertices", "exceeds the bounded internal grid");
  return {
    layout: "parametric-shell/v1",
    meshId: id,
    organId,
    columns,
    rows,
    periodic,
    thickness,
    stride,
    vertices,
    triangles: 4 * (columns * rows + columns + (periodic ? 0 : rows)),
    axes: "right-handed +Y up +Z front",
    units: "legacy-unmeasured",
    sourceUnitScale: null,
    legacyToSI: null,
    uncertaintyMeters: null,
    sourceToLocalColumnMajor: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    indices: vertices > 65535 ? "u32" : "u16",
    attributes:
      "owned packed per-vertex f32x3: position normal closedPosition closedNormal color (linear white); f32x2: uv",
    winding: "positive du cross dv on front; reversed back, then rim walls",
    normalPolicy:
      "area-weighted in endpoint index order, rounded per addition, normalized per vertex",
    morph: "absolute closed target; closed weight = 1 - open",
    uvPolicy:
      "shared rim UVs; wall UV area zero; periodic seam wraps; no tangent",
  } as const;
}
export type Description = ReturnType<typeof describe>;

// Emit scalar indices in the declared order. Iterating the grid also provides
// an index-by-index validator without a second index buffer.
export function walkIndices(grid: Description, emit: (i: number) => void) {
  const { columns: c, rows: r, periodic, stride: s, vertices } = grid;
  const layer = vertices / 2;
  const triangle = (a: number, b: number, d: number) => {
    emit(a);
    emit(b);
    emit(d);
  };
  for (const start of [0, layer]) {
    for (let y = 0; y < r; y++) {
      const base = start + y * s;
      for (let x = 0; x < c; x++) {
        const left = base + x,
          right = base + (x + 1 === s ? 0 : x + 1);
        const opposite = right + s;
        if (start === 0) {
          triangle(left, right, opposite);
          triangle(left, opposite, left + s);
        } else {
          triangle(left, opposite, right);
          triangle(left, left + s, opposite);
        }
      }
    }
  }

  // Traverse only true boundaries, with the front surface on the left.
  const stitch = (i: number, j: number) => {
    triangle(i, i + layer, j + layer);
    triangle(i, j + layer, j);
  };
  const top = r * s;
  if (periodic) {
    for (let x = 0; x < c; x++) {
      const next = (x + 1) % c;
      stitch(x, next);
      stitch(top + next, top + x);
    }
    return;
  }
  for (let x = 0; x < c; x++) stitch(x, x + 1);
  for (let y = c; y < top + c; y += s) stitch(y, y + s);
  for (let x = top + c; x > top; x--) stitch(x, x - 1);
  for (let y = top; y > 0; y -= s) stitch(y, y - s);
}
