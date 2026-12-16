import { BufferAttribute, BufferGeometry } from "three";
import { tubeIndices } from "../../../geometry/src/organic-tube/mesh.mjs";
import { walkIndices } from "../../../geometry/src/parametric-shell/grid.mjs";
import { trianglesOf } from "../../../geometry/src/sealed-petal/grid.mjs";
import { toNeutralBufferGeometry } from "./neutral-buffer-geometry.mjs";

type NeutralMesh = Parameters<typeof toNeutralBufferGeometry>[0];
type PackedIndex = Uint16Array | Uint32Array;
type Counts = readonly [number, number, number];
type TubeSlots = Readonly<{ wall: number; baseCap: number; tipCap: number }>;
type SkinSlots = Readonly<{ front: number; back: number; rim: number }>;
type Options = Readonly<{
  slots: TubeSlots | SkinSlots;
  materialCount: number;
}>;

const tubeRoles = ["wall", "baseCap", "tipCap"] as const;
const skinRoles = ["front", "back", "rim"] as const;
// A finite cap for application slot declarations, not a renderer index mode.
const maxMaterialSlots = 65_536;
const maxNeutralVertices = 262_144;

function fail(id: string, field: string, reason: string): never {
  throw new RangeError(id + " " + field + ": " + reason);
}

function plainData(value: unknown, id: string, field: string) {
  if (!value || typeof value !== "object")
    fail(id, field, "expected a plain data record");
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null)
    fail(id, field, "expected own data fields on a plain record");
  for (const k of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (typeof k !== "string" || !d || !("value" in d))
      fail(id, field, "only own string data fields; no accessors");
  }
  return value as Record<string, unknown>;
}

function required(
  record: object,
  fields: readonly string[],
  id: string,
  label: string,
) {
  for (const k of fields)
    if (!Object.hasOwn(record, k))
      fail(id, label + "." + k, "missing own data field");
}

function exact(
  record: object,
  fields: readonly string[],
  id: string,
  label: string,
) {
  required(record, fields, id, label);
  if (Reflect.ownKeys(record).length !== fields.length)
    fail(id, label, "unexpected data field");
}

// Check the records before the ordinary transfer reads any descriptors.
// That transfer still owns all numeric limits, identity/view validation,
// and the type/attribute layout. We only admit the built-in sampler shapes.
function inspect(mesh: NeutralMesh) {
  const label = "neutral material grouping";
  const data = plainData(mesh, label, "payload");
  required(data, ["metadata"], label, "payload");
  const metadata = mesh.metadata;
  const fields = plainData(metadata, label, "metadata");
  required(
    metadata,
    ["meshId", "organId", "layout", "vertices"],
    label,
    "metadata",
  );
  const id =
    typeof metadata.meshId === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,102}$/.test(metadata.meshId)
      ? metadata.meshId
      : fail(label, "metadata.meshId", "expected stable sampler identity");
  const petal =
    Object.hasOwn(fields, "algorithm") &&
    fields.algorithm === "lc.sealed-petal/1";
  if (
    petal &&
    (fields.layout === "organic-tube/v1" ||
      fields.layout === "parametric-shell/v1")
  )
    fail(
      id,
      "metadata.algorithm",
      "conflicts with declared tube or shell layout",
    );

  // Canonical scalar order is meaningful only with the corresponding
  // producer's own role-order declaration. Bind one checked family here.
  if (metadata.layout === "organic-tube/v1") {
    required(
      metadata,
      ["attributes", "frameLayout", "segments", "sides", "indices", "winding"],
      id,
      "metadata",
    );
    if (
      metadata.winding !==
      "outward CCW; ring-major, welded wrap, start and end fans"
    )
      fail(
        id,
        "metadata.winding",
        "expected canonical tube wall, base cap, then tip cap",
      );
    return { id, family: "tube", roles: tubeRoles, metadata } as const;
  }
  if (metadata.layout === "parametric-shell/v1") {
    required(
      metadata,
      [
        "attributes",
        "morph",
        "columns",
        "rows",
        "periodic",
        "stride",
        "triangles",
        "indices",
        "winding",
      ],
      id,
      "metadata",
    );
    if (
      metadata.winding !==
      "positive du cross dv on front; reversed back, then rim walls"
    )
      fail(
        id,
        "metadata.winding",
        "expected canonical shell front, back, then rim",
      );
    return { id, family: "shell", roles: skinRoles, metadata } as const;
  }
  if (petal && "algorithm" in metadata) {
    required(
      metadata,
      ["columns", "rows", "triangles", "morph", "tangent", "topology"],
      id,
      "metadata",
    );
    plainData(metadata.layout, id, "metadata.layout");
    if (metadata.topology !== "front-back-perimeter;ccw")
      fail(
        id,
        "metadata.topology",
        "expected canonical petal front, back, then perimeter",
      );
    return { id, family: "petal", roles: skinRoles, metadata } as const;
  }
  return fail(id, "metadata.layout", "unsupported neutral sampler layout");
}

function parseSlots(options: Options, roles: readonly string[], id: string) {
  const data = plainData(options, id, "options");
  exact(data, ["slots", "materialCount"], id, "options");
  const { slots, materialCount } = data;
  if (
    typeof materialCount !== "number" ||
    !Number.isInteger(materialCount) ||
    materialCount < 1 ||
    materialCount > maxMaterialSlots
  )
    fail(id, "materialCount", "expected an integer 1..65536");
  const values = plainData(slots, id, "slots");
  exact(values, roles, id, "slots");
  return roles.map((role) => {
    const slot = values[role];
    if (
      typeof slot !== "number" ||
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= materialCount
    )
      fail(
        id,
        "slots." + role,
        "expected an integer within the declared material array",
      );
    return slot;
  });
}

function proveIndexRoles(
  checked: ReturnType<typeof inspect>,
  index: PackedIndex,
): Counts {
  const { id, family, metadata } = checked;
  let offset = 0;
  const check = (expected: number) => {
    if (index[offset] !== expected)
      fail(
        id,
        "index[" + offset + "]",
        "does not match canonical sampler order",
      );
    offset++;
  };
  let counts: Counts;
  if (family === "tube") {
    const { segments, sides } = metadata;
    const Index = index instanceof Uint16Array ? Uint16Array : Uint32Array;
    for (const i of tubeIndices(segments, sides, Index)) check(i);
    counts = [6 * segments * sides, 3 * sides, 3 * sides];
  } else if (family === "shell") {
    const { columns, rows, periodic } = metadata;
    walkIndices(metadata, check);
    const skin = 6 * columns * rows;
    counts = [skin, skin, 12 * (columns + (periodic ? 0 : rows))];
  } else {
    const { columns, rows } = metadata;
    for (const i of trianglesOf(metadata)) check(i);
    const skin = 6 * columns * rows;
    counts = [skin, skin, 12 * (columns + rows)];
  }
  if (
    offset !== index.length ||
    counts.some((n) => !Number.isSafeInteger(n) || n <= 0 || n % 3 !== 0) ||
    counts[0] + counts[1] + counts[2] !== index.length
  )
    fail(id, "index", "canonical roles do not cover the source index exactly");
  return counts;
}

function splitVertices(
  index: PackedIndex,
  counts: Counts,
  vertexCount: number,
  id: string,
) {
  const limit = Math.min(index.length, 3 * vertexCount);
  if (
    !Number.isSafeInteger(limit) ||
    limit <= 0 ||
    limit > 3 * maxNeutralVertices
  )
    fail(id, "sourceVertex", "grouped vertex budget exceeded");

  const lookup = new Uint32Array(vertexCount);
  const reversed = new Uint32Array(limit);
  const remapped = new Uint32Array(index.length);
  let start = 0,
    used = 0;
  for (const count of counts) {
    // Index plus one leaves zero available as the missing entry. No vertex
    // is ever reused across groups, including if two roles use one slot.
    lookup.fill(0);
    for (let i = start; i < start + count; i++) {
      const source = index[i]!;
      let mapped = lookup[source]!;
      if (mapped === 0) {
        if (used === limit)
          fail(id, "sourceVertex", "grouped vertex budget exceeded");
        reversed[used] = source;
        mapped = ++used;
        lookup[source] = mapped;
      }
      remapped[i] = mapped - 1;
    }
    start += count;
  }
  return {
    sourceVertex: reversed.slice(0, used),
    index: used <= 0xffff ? new Uint16Array(remapped) : remapped,
  };
}

function copyAttribute(
  value: unknown,
  width: 2 | 3,
  vertices: number,
  map: Uint32Array,
  id: string,
  field: string,
) {
  if (
    !(value instanceof BufferAttribute) ||
    !(value.array instanceof Float32Array) ||
    value.itemSize !== width ||
    value.count !== vertices ||
    value.normalized ||
    value.array.length !== width * vertices
  )
    fail(id, field, "expected a complete owned Float32 tuple stream");
  const a = value.array;
  const source = new Uint32Array(a.buffer, a.byteOffset, a.length);
  const result = new Float32Array(map.length * width);
  const dest = new Uint32Array(result.buffer);
  // Copy stored tuple bits, not derived normals or new UVs. This includes -0.
  for (const [i, from] of map.entries())
    for (let k = 0; k < width; k++)
      dest[width * i + k] = source[width * from + k]!;
  return new BufferAttribute(result, width, false);
}

/**
 * Opt-in Three draw geometry for the built-in authored-local neutral layouts.
 * Renderer seam copies are not neutral topology, and are unsuitable as input
 * to neutral contact, export or shading routines. Slots only address the
 * caller's declared material array; no materials or palette are generated.
 * No transforms, normals, tangents or UV charts are inferred or applied.
 */
export function toRoleGroupedNeutralBufferGeometry(
  mesh: NeutralMesh,
  options: Options,
) {
  const checked = inspect(mesh);
  const { id, roles, family, metadata } = checked;
  const slots = parseSlots(options, roles, id);
  const neutral = toNeutralBufferGeometry(mesh);
  try {
    const source = neutral.getIndex()?.array;
    if (!(source instanceof Uint16Array || source instanceof Uint32Array))
      fail(id, "index", "expected staged owned sampler index");
    const counts = proveIndexRoles(checked, source);
    const n = metadata.vertices;
    const { index, sourceVertex } = splitVertices(source, counts, n, id);
    const geometry = new BufferGeometry();
    const copy = (name: string, a: unknown, width: 2 | 3) =>
      copyAttribute(a, width, n, sourceVertex, id, name);
    try {
      geometry.setIndex(new BufferAttribute(index, 1, false));
      for (const key of ["position", "normal", "color"] as const)
        geometry.setAttribute(key, copy(key, neutral.getAttribute(key), 3));
      geometry.morphTargetsRelative = false;
      if (family !== "tube") {
        geometry.setAttribute("uv", copy("uv", neutral.getAttribute("uv"), 2));
        geometry.morphAttributes.position = [
          copy("target position", neutral.morphAttributes.position?.[0], 3),
        ];
        geometry.morphAttributes.normal = [
          copy("target normal", neutral.morphAttributes.normal?.[0], 3),
        ];
      }
      let start = 0;
      for (const [i, count] of counts.entries()) {
        geometry.addGroup(start, count, slots[i]!);
        start += count;
      }
      return { geometry, sourceVertex };
    } catch (error) {
      geometry.dispose();
      throw error;
    }
  } finally {
    neutral.dispose();
  }
}
