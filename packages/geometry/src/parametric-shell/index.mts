import { describe, invalid, walkIndices, type Description } from "./grid.mjs";
import {
  surface,
  normals,
  checkCorrespondence,
  type ShellOptions,
} from "./surface.mjs";

export type { ShellOptions } from "./surface.mts";

export interface ParametricShell {
  readonly metadata: Description;
  readonly index: Uint16Array | Uint32Array;
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly closedPosition: Float32Array;
  readonly closedNormal: Float32Array;
  readonly color: Float32Array;
  readonly uv: Float32Array;
}

function walkUV(
  grid: Description,
  visit: (index: number, value: number) => void,
) {
  for (let i = 0; i < grid.vertices; i++) {
    const local = i % (grid.vertices / 2);
    visit(i * 2, Math.fround((local % grid.stride) / grid.columns));
    visit(i * 2 + 1, Math.fround(Math.floor(local / grid.stride) / grid.rows));
  }
}

/** Evaluates only the authored open and closed endpoints. Consumers interpolate
 * their corresponding vertices, not the sampling callback. No renderer types.
 * The generic surface has no pressure target or anatomical outer-side field.
 * Regular grids only: valid local skin orientation, resolvable wall thickness,
 * and stable area at both ends and three interior weights. No collision claim. */
export function sampleParametricShell(
  organId: string,
  options: ShellOptions,
): ParametricShell {
  const metadata = describe(organId, options);
  const { vertices, triangles, indices, meshId } = metadata;
  const { sample } = options;
  if (typeof sample !== "function")
    invalid(meshId, "sample", "expected a trusted sampler");
  const index =
    indices === "u16"
      ? new Uint16Array(3 * triangles)
      : new Uint32Array(3 * triangles);
  let cursor = 0;
  walkIndices(metadata, (i) => {
    index[cursor++] = i;
  });
  if (cursor !== index.length)
    invalid(meshId, "index", "wrong generated layout");
  const uv = new Float32Array(vertices * 2);
  walkUV(metadata, (i, x) => {
    uv[i] = x;
  });
  const position = surface(metadata, sample, 1);
  const normal = normals(metadata, index, position, 1);
  const closedPosition = surface(metadata, sample, 0);
  const closedNormal = normals(metadata, index, closedPosition, 0);
  checkCorrespondence(
    metadata,
    index,
    position,
    closedPosition,
    normal,
    closedNormal,
  );
  return {
    metadata,
    index,
    position,
    normal,
    closedPosition,
    closedNormal,
    uv,
    color: new Float32Array(vertices * 3).fill(1),
  };
}

/** Check the canonical in-memory bridge after handoff, not arbitrary wire data. */
export function validateParametricShell(shell: ParametricShell): void {
  const { metadata: m, index, position, closedPosition } = shell;
  const grid = describe(m.organId, m);
  const id = grid.meshId;
  const fail = (field: string, reason: string) => invalid(id, field, reason);
  if (Object.keys(m).length !== Object.keys(grid).length)
    fail("metadata", "unexpected keys");
  for (const k of Object.keys(grid) as (keyof Description)[]) {
    if (k === "sourceToLocalColumnMajor") {
      const a = m[k];
      if (
        !Array.isArray(a) ||
        a.length !== 16 ||
        grid[k].some((x, i) => a[i] !== x)
      )
        fail("metadata", "source transform mismatch");
    } else if (grid[k] !== m[k]) fail("metadata", k + " mismatch");
  }
  const owners = new Set<ArrayBuffer>();
  for (const field of [
    "index",
    "position",
    "normal",
    "closedPosition",
    "closedNormal",
    "color",
    "uv",
  ] as const) {
    const view = shell[field];
    const kind =
      field === "index"
        ? grid.indices === "u16"
          ? Uint16Array
          : Uint32Array
        : Float32Array;
    const size =
      field === "index"
        ? 3 * grid.triangles
        : grid.vertices * (field === "uv" ? 2 : 3);
    if (
      !ArrayBuffer.isView(view) ||
      view.constructor !== kind ||
      !(view.buffer instanceof ArrayBuffer) ||
      view.length !== size ||
      view.byteOffset !== 0 ||
      view.byteLength !== view.buffer.byteLength ||
      ("resizable" in view.buffer && view.buffer.resizable)
    )
      invalid(id, field, "buffer layout mismatch");
    if (owners.has(view.buffer)) fail(field, "attribute must own its buffer");
    owners.add(view.buffer);
    if (field === "index") continue;
    for (let i = 0; i < view.length; i++) {
      if (!Number.isFinite(view[i])) fail(field + "[" + i + "]", "non-finite");
      if (field === "color" && view[i] !== 1)
        fail("color[" + i + "]", "not linear white");
    }
  }
  let i = 0;
  walkIndices(grid, (expected) => {
    if (index[i] !== expected)
      fail("index[" + i + "]", "boundary, order or range mismatch");
    i++;
  });
  walkUV(grid, (i, value) => {
    if (shell.uv[i] !== value) fail("uv[" + i + "]", "grid mismatch");
  });
  for (const field of ["normal", "closedNormal"] as const) {
    const n =
      field === "normal"
        ? normals(grid, index, position, 1)
        : normals(grid, index, closedPosition, 0);
    for (let j = 0; j < n.length; j++)
      if (shell[field][j] !== n[j])
        fail(field + "[" + j + "]", "endpoint normal mismatch");
  }
  checkCorrespondence(
    grid,
    index,
    position,
    closedPosition,
    shell.normal,
    shell.closedNormal,
  );
}
