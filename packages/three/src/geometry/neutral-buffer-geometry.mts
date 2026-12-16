import { BufferAttribute, BufferGeometry } from "three";
import type { TubeMesh } from "../../../geometry/src/organic-tube/index.mjs";
import type { ParametricShell } from "../../../geometry/src/parametric-shell/index.mjs";
import type { Petal } from "../../../geometry/src/sealed-petal/index.mjs";

type NeutralMesh = TubeMesh | ParametricShell | Petal;
type ViewClass =
  | typeof Float32Array
  | typeof Float64Array
  | typeof Uint16Array
  | typeof Uint32Array;

const streams = ["metadata", "index", "position", "normal", "color"] as const;
const petalFormat = {
  position: "f32.xyz/12",
  normal: "f32.xyz/12",
  color: "f32.linear-rgb/12",
  uv: "f32.uv/8",
  foldedPosition: "f32.xyz/12",
  foldedNormal: "f32.xyz/12",
} as const satisfies Omit<Petal["metadata"]["layout"], "index">;

function fail(id: string, field: string, reason: string): never {
  throw new RangeError(id + " " + field + ": " + reason);
}

function dataField(record: object, key: string, id: string) {
  const d = Object.getOwnPropertyDescriptor(record, key);
  if (!d || !("value" in d)) fail(id, key, "missing required data field");
}

function exactFields(record: object, keys: readonly string[], id: string) {
  for (const key of Reflect.ownKeys(record))
    if (typeof key !== "string" || !keys.includes(key))
      fail(
        id,
        typeof key === "string" && /^[a-zA-Z0-9_.-]{1,64}$/.test(key)
          ? key
          : "payload",
        "unexpected field",
      );
  for (const key of keys) dataField(record, key, id);
}

function bounded(x: number, min: number, max: number) {
  return Number.isInteger(x) && x >= min && x <= max;
}

function stableId(id: string) {
  return (
    typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(id)
  );
}

function isTube(mesh: NeutralMesh): mesh is TubeMesh {
  return mesh.metadata.layout === "organic-tube/v1";
}

function isShell(mesh: NeutralMesh): mesh is ParametricShell {
  return mesh.metadata.layout === "parametric-shell/v1";
}

function isPetal(mesh: NeutralMesh): mesh is Petal {
  return (
    "algorithm" in mesh.metadata &&
    mesh.metadata.algorithm === "lc.sealed-petal/1"
  );
}

function count(
  id: string,
  field: "vertices" | "triangles",
  supplied: number,
  expected: number,
  limit: number,
) {
  if (!bounded(supplied, 1, limit) || supplied !== expected)
    fail(id, field, "count does not match declared layout");
}

function view(
  id: string,
  field: string,
  a: unknown,
  ctor: ViewClass,
  length: number,
  owners: Set<ArrayBuffer>,
) {
  if (
    !ArrayBuffer.isView(a) ||
    !(a instanceof ctor) ||
    Object.getPrototypeOf(a) !== ctor.prototype ||
    ["buffer", "length", "byteLength", "byteOffset"].some((key) =>
      Object.hasOwn(a, key),
    ) ||
    !(a.buffer instanceof ArrayBuffer) ||
    ("resizable" in a.buffer && a.buffer.resizable) ||
    a.length !== length ||
    a.byteOffset !== 0 ||
    a.byteLength !== a.buffer.byteLength
  )
    fail(id, field, "wrong " + ctor.name + " count or dense buffer layout");
  if (owners.has(a.buffer)) fail(id, field, "aliased input buffer owner");
  owners.add(a.buffer);
  if (ctor === Uint16Array || ctor === Uint32Array) return;
  for (let i = 0; i < a.length; i++)
    if (!Number.isFinite(a[i])) fail(id, field + "[" + i + "]", "non-finite");
}

function attr(a: Float32Array, itemSize: 2 | 3) {
  return new BufferAttribute(new Float32Array(a), itemSize, false);
}

/**
 * Copy the exact in-memory, already-produced neutral streams into a fresh
 * Three BufferGeometry. Caller retains the source and its neutral sidecars,
 * and owns the returned geometry. This checks the transfer layout, not mesh
 * topology, provenance, coordinates, joint contact, or shading.
 */
export function toNeutralBufferGeometry(mesh: NeutralMesh): BufferGeometry {
  const label = "neutral geometry";
  if (!mesh || typeof mesh !== "object")
    fail(label, "payload", "expected a sampler output");
  dataField(mesh, "metadata", label);
  const m = mesh.metadata;
  if (!m || typeof m !== "object")
    fail(label, "metadata", "expected a sampler layout");
  dataField(m, "meshId", label);
  dataField(m, "organId", label);
  dataField(m, "layout", label);
  if (!stableId(m.organId))
    fail(label, "organId", "expected a stable identifier");
  const id =
    typeof m.meshId === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,102}$/.test(m.meshId)
      ? m.meshId
      : fail(m.organId, "meshId", "expected a stable identifier");
  const n = m.vertices;
  const u16 = n <= 65535;
  const width = u16 ? "u16" : "u32";
  let triangles: number;
  let morph:
    | {
        uv: Float32Array;
        position: Float32Array;
        normal: Float32Array;
        positions: "closedPosition" | "foldedPosition";
        normals: "closedNormal" | "foldedNormal";
      }
    | undefined;
  const owners = new Set<ArrayBuffer>();

  if (isTube(mesh)) {
    const d = mesh.metadata;
    if (id !== d.organId + "/tube")
      fail(id, "meshId", "does not match tube identity");
    exactFields(mesh, [...streams, "frames"], id);
    if (
      d.attributes !==
        "position:f32x3 normal:f32x3 color:linear-srgb-f32x3; owned per vertex" ||
      d.frameLayout !== "center tangent normal binormal; f64x12 per ring"
    )
      fail(id, "attributes", "unsupported tube layout");
    if (!bounded(d.segments, 1, 4096) || !bounded(d.sides, 3, 512))
      fail(id, "metadata", "unsupported tube dimensions");
    const ringVertices = (d.segments + 1) * d.sides;
    count(id, "vertices", n, ringVertices + 2, 131072);
    triangles = 2 * ringVertices;
    if (d.indices !== width)
      fail(id, "index", "declared width does not match vertex count");
    // Frames stay with the tube; verify their view ownership, not the transport.
    view(
      id,
      "frames",
      mesh.frames,
      Float64Array,
      12 * (d.segments + 1),
      owners,
    );
  } else if (isShell(mesh)) {
    const d = mesh.metadata;
    if (id !== d.organId + "/shell")
      fail(id, "meshId", "does not match shell identity");
    exactFields(mesh, [...streams, "uv", "closedPosition", "closedNormal"], id);
    if (d.morph !== "absolute closed target; closed weight = 1 - open")
      fail(id, "morph", "expected one absolute closed target");
    if (
      d.attributes !==
      "owned packed per-vertex f32x3: position normal closedPosition closedNormal color (linear white); f32x2: uv"
    )
      fail(id, "attributes", "unsupported shell layout");
    if (
      typeof d.periodic !== "boolean" ||
      !bounded(d.columns, d.periodic ? 3 : 1, 2048) ||
      !bounded(d.rows, 1, 2048) ||
      d.stride !== (d.periodic ? d.columns : d.columns + 1)
    )
      fail(id, "metadata", "unsupported shell layout dimensions");
    count(id, "vertices", n, 2 * d.stride * (d.rows + 1), 262144);
    triangles = d.triangles;
    count(
      id,
      "triangles",
      triangles,
      4 * (d.columns * d.rows + d.columns + (d.periodic ? 0 : d.rows)),
      524288,
    );
    if (d.indices !== width)
      fail(id, "index", "declared width does not match vertex count");
    morph = {
      uv: mesh.uv,
      position: mesh.closedPosition,
      normal: mesh.closedNormal,
      positions: "closedPosition",
      normals: "closedNormal",
    };
  } else if (isPetal(mesh)) {
    const d = mesh.metadata;
    if (!stableId(id)) fail(id, "meshId", "does not match petal identity");
    exactFields(mesh, [...streams, "uv", "foldedPosition", "foldedNormal"], id);
    if (d.morph !== "absolute-folded")
      fail(id, "morph", "expected one absolute folded target");
    if (d.tangent !== null) fail(id, "tangent", "unsupported petal layout");
    if (!d.layout || typeof d.layout !== "object")
      fail(id, "layout", "expected petal stream descriptors");
    exactFields(
      d.layout,
      [...Object.keys(petalFormat), "index"],
      id + " layout",
    );
    for (const k of Object.keys(petalFormat) as (keyof typeof petalFormat)[])
      if (d.layout[k] !== petalFormat[k])
        fail(id, k, "unsupported petal layout");
    if (!bounded(d.columns, 1, 56) || !bounded(d.rows, 1, 768))
      fail(id, "metadata", "unsupported petal layout dimensions");
    count(id, "vertices", n, 2 * (d.columns + 1) * (d.rows + 1), 2 * 57 * 769);
    triangles = d.triangles;
    count(id, "triangles", triangles, 2 * n - 4, 4 * 57 * 769 - 4);
    if (d.layout.index !== (u16 ? "u16.abc/6" : "u32.abc/12"))
      fail(id, "index", "declared width does not match vertex count");
    morph = {
      uv: mesh.uv,
      position: mesh.foldedPosition,
      normal: mesh.foldedNormal,
      positions: "foldedPosition",
      normals: "foldedNormal",
    };
  } else {
    fail(id, "layout", "unsupported neutral sampler layout");
  }

  view(
    id,
    "index",
    mesh.index,
    u16 ? Uint16Array : Uint32Array,
    3 * triangles,
    owners,
  );
  for (let i = 0; i < mesh.index.length; i++)
    if (mesh.index[i]! >= n)
      fail(id, "index[" + i + "]", "outside vertex range");
  for (const name of ["position", "normal", "color"] as const)
    view(id, name, mesh[name], Float32Array, 3 * n, owners);
  if (morph) {
    view(id, "uv", morph.uv, Float32Array, 2 * n, owners);
    view(id, morph.positions, morph.position, Float32Array, 3 * n, owners);
    view(id, morph.normals, morph.normal, Float32Array, 3 * n, owners);
  }

  const g = new BufferGeometry();
  const index = u16 ? new Uint16Array(mesh.index) : new Uint32Array(mesh.index);
  g.setIndex(new BufferAttribute(index, 1, false));
  g.setAttribute("position", attr(mesh.position, 3));
  g.setAttribute("normal", attr(mesh.normal, 3));
  g.setAttribute("color", attr(mesh.color, 3));
  g.morphTargetsRelative = false;
  if (morph) {
    g.setAttribute("uv", attr(morph.uv, 2));
    g.morphAttributes.position = [attr(morph.position, 3)];
    g.morphAttributes.normal = [attr(morph.normal, 3)];
  }
  return g;
}
