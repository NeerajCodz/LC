import {
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  Matrix4,
  Vector3,
} from "three";
import type { TubeMesh } from "../../../geometry/src/organic-tube/index.mjs";
import type { ParametricShell } from "../../../geometry/src/parametric-shell/index.mjs";
import type { Petal } from "../../../geometry/src/sealed-petal/index.mjs";

type NeutralMesh = TubeMesh | ParametricShell | Petal;
type DrawLayout = Readonly<{
  index: NeutralMesh["index"];
  sourceVertex: Uint32Array;
}>;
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

function copy(src: Float32Array, width: 2 | 3, map: Uint32Array | undefined) {
  if (!map) return new Float32Array(src);
  const dst = new Float32Array(map.length * width);
  for (let i = 0; i < map.length; i++) {
    const from = width * map[i]!;
    for (let k = 0; k < width; k++) dst[width * i + k] = src[from + k]!;
  }
  return dst;
}

function affine(id: string, matrix: Matrix4) {
  if (!(matrix instanceof Matrix4) || !matrix.elements.every(Number.isFinite))
    fail(id, "transform", "expected a finite Matrix4");
  const e = matrix.elements;
  if (e[3] !== 0 || e[7] !== 0 || e[11] !== 0 || e[15] !== 1)
    fail(id, "transform", "expected an affine Matrix4");
  const normal = new Matrix3().setFromMatrix4(matrix);
  const det = normal.determinant();
  if (!Number.isFinite(det) || det === 0)
    fail(id, "transform", "expected a nonsingular linear part");
  normal.invert().transpose();
  if (!normal.elements.every(Number.isFinite))
    fail(id, "transform", "non-finite inverse transpose");
  return { normal, reflected: det < 0 };
}

function bake(
  id: string,
  field: string,
  src: Float32Array,
  matrix: Matrix4 | Matrix3 | undefined,
  map: Uint32Array | undefined,
) {
  if (!matrix) return copy(src, 3, map);
  const dst = new Float32Array(map ? 3 * map.length : src.length);
  transformTuples(id, field, src, dst, matrix, map);
  return dst;
}

function transformTuples(
  id: string,
  field: string,
  src: Float32Array,
  dst: Float32Array,
  matrix: Matrix4 | Matrix3,
  map?: Uint32Array,
) {
  const v = new Vector3();
  const isNormal = matrix instanceof Matrix3;
  for (let i = 0; i < dst.length / 3; i++) {
    const source = map ? map[i]! : i;
    v.fromArray(src, 3 * source);
    if (isNormal) v.applyMatrix3(matrix);
    else v.applyMatrix4(matrix);
    const x = (dst[3 * i] = Math.fround(v.x));
    const y = (dst[3 * i + 1] = Math.fround(v.y));
    const z = (dst[3 * i + 2] = Math.fround(v.z));
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
      fail(
        id,
        field + "[" + source + "]",
        "non-finite transformed Float32 tuple",
      );
    if (isNormal && x === 0 && y === 0 && z === 0)
      fail(id, field + "[" + source + "]", "zero transformed normal");
  }
}

function reverseFaces(index: NeutralMesh["index"]) {
  for (let i = 0; i < index.length; i += 3) {
    const b = index[i + 1]!;
    index[i + 1] = index[i + 2]!;
    index[i + 2] = b;
  }
}

function checkBakedFaces(
  id: string,
  field: string,
  sourceIndex: NeutralMesh["index"],
  drawIndex: NeutralMesh["index"],
  src: Float32Array,
  dst: Float32Array,
  normal: Matrix3 | undefined,
  target?: Readonly<{ src: Float32Array; dst?: Float32Array; bloom: number }>,
) {
  const bloom = target?.bloom ?? 1;
  const closed = 1 - bloom;
  const ab = new Vector3();
  const ac = new Vector3();
  const before = new Vector3();
  const after = new Vector3();
  function edge(
    out: Vector3,
    xyz: Float32Array,
    i: number,
    j: number,
    end: Float32Array | undefined,
  ) {
    const x = xyz[j]! - xyz[i]!;
    const y = xyz[j + 1]! - xyz[i + 1]!;
    const z = xyz[j + 2]! - xyz[i + 2]!;
    if (!end) return out.set(x, y, z);
    // Blend edges in Number precision so a shared translation cannot affect
    // the source reference. Only the static draw has a stored interior pose.
    return out.set(
      bloom * x + closed * (end[j]! - end[i]!),
      bloom * y + closed * (end[j + 1]! - end[i + 1]!),
      bloom * z + closed * (end[j + 2]! - end[i + 2]!),
    );
  }
  function area(
    out: Vector3,
    xyz: Float32Array,
    i: number,
    j: number,
    k: number,
    end: Float32Array | undefined,
  ) {
    return out.crossVectors(edge(ab, xyz, i, j, end), edge(ac, xyz, i, k, end));
  }
  for (let i = 0; i < sourceIndex.length; i += 3) {
    area(
      before,
      src,
      3 * sourceIndex[i]!,
      3 * sourceIndex[i + 1]!,
      3 * sourceIndex[i + 2]!,
      target?.src,
    );
    // Apply A^-T to the original signed source area. It is the reference for
    // the emitted order, whose B/C swap already cancels a negative determinant.
    if (normal) before.applyMatrix3(normal);
    area(
      after,
      dst,
      3 * drawIndex[i]!,
      3 * drawIndex[i + 1]!,
      3 * drawIndex[i + 2]!,
      target?.dst,
    );
    const agreement = after.dot(before);
    if (!Number.isFinite(agreement) || agreement <= 0)
      fail(
        id,
        field + " triangle[" + i / 3 + "]",
        "Float32 face lost area or winding",
      );
  }
}

/** @internal Select and validate a static pose in an owned, untransformed grouped draw. */
export function selectNeutralPose(
  mesh: NeutralMesh,
  geometry: BufferGeometry,
  sourceVertex: Uint32Array,
  bloom: number,
  transform: Matrix4 | undefined,
) {
  const id = mesh.metadata.meshId;
  const field = `bloom ${bloom}`;
  const frame = transform === undefined ? undefined : affine(id, transform);
  const closedPosition = geometry.morphAttributes.position?.[0];
  const closedNormal = geometry.morphAttributes.normal?.[0];
  const sourceTarget = isShell(mesh)
    ? { position: mesh.closedPosition, normal: mesh.closedNormal }
    : isPetal(mesh)
      ? { position: mesh.foldedPosition, normal: mesh.foldedNormal }
      : undefined;
  const source = (bloom === 0 ? sourceTarget : undefined) ?? mesh;
  const blend = bloom > 0 && bloom < 1 ? sourceTarget : undefined;
  const closed = 1 - bloom;

  if (closedPosition && bloom === 0) {
    geometry.setAttribute("position", closedPosition);
    geometry.setAttribute("normal", closedNormal!);
  }
  const position = geometry.getAttribute("position").array as Float32Array;
  const targetPosition = blend
    ? (closedPosition!.array as Float32Array)
    : undefined;
  const index = geometry.getIndex()!.array as NeutralMesh["index"];
  if (transform !== undefined) {
    transformTuples(id, field + " position", position, position, transform);
    if (targetPosition)
      transformTuples(
        id,
        field + " target position",
        targetPosition,
        targetPosition,
        transform,
      );
  }
  if (frame?.reflected) reverseFaces(index);
  if (targetPosition)
    for (let i = 0; i < position.length; i++)
      position[i] = bloom * position[i]! + closed * targetPosition[i]!;

  checkBakedFaces(
    id,
    field,
    mesh.index,
    index,
    source.position,
    position,
    frame?.normal,
    blend && { src: blend.position, bloom },
  );

  const normal = geometry.getAttribute("normal").array as Float32Array;
  const targetNormal = blend
    ? (closedNormal!.array as Float32Array)
    : undefined;
  const basis = frame?.normal;
  if (basis) {
    transformTuples(id, field + " normal", normal, normal, basis);
    if (targetNormal)
      transformTuples(
        id,
        field + " target normal",
        targetNormal,
        targetNormal,
        basis,
      );
  }
  // Keep endpoint inverse-transpose magnitudes, then normalize the sample.
  const reference = basis && new Vector3();
  for (let i = 0; i < normal.length; i += 3) {
    let x = normal[i]!;
    let y = normal[i + 1]!;
    let z = normal[i + 2]!;
    if (targetNormal) {
      x = bloom * x + closed * targetNormal[i]!;
      y = bloom * y + closed * targetNormal[i + 1]!;
      z = bloom * z + closed * targetNormal[i + 2]!;
    }
    const length = Math.hypot(x, y, z);
    if (!Number.isFinite(length) || length === 0)
      fail(id, field + " normal[" + i / 3 + "]", "undefined sample direction");
    normal[i] = x / length;
    normal[i + 1] = y / length;
    normal[i + 2] = z / length;

    if (basis && reference) {
      const offset = 3 * sourceVertex[i / 3]!;
      reference.fromArray(source.normal, offset);
      if (blend)
        reference.set(
          bloom * reference.x + closed * blend.normal[offset]!,
          bloom * reference.y + closed * blend.normal[offset + 1]!,
          bloom * reference.z + closed * blend.normal[offset + 2]!,
        );
      reference.applyMatrix3(basis);
      const agreement =
        normal[i]! * reference.x +
        normal[i + 1]! * reference.y +
        normal[i + 2]! * reference.z;
      if (!Number.isFinite(agreement) || agreement <= 0)
        fail(
          id,
          field + " normal[" + i / 3 + "]",
          "Float32 sample lost normal direction",
        );
    }
  }
  geometry.morphAttributes = {};
}

/**
 * Copy the in-memory neutral streams into an owned Three BufferGeometry.
 * Without a transform this preserves the sampled bytes and checks only the
 * transfer layout. An explicit affine matrix bakes both absolute poses from
 * their sampled local coordinates; reflected transforms reverse each face.
 * Endpoint normals retain inverse-transpose magnitudes so consumers can
 * interpolate first and normalize the resulting direction, even under
 * nonuniform scale. The transform path checks the packed endpoints and
 * Number-precision blends of their edges at three interior weights. It does
 * not check a Float32 store at those weights or continuous contact.
 * UVs are copied verbatim. Welded seams and collapsed rim UVs are not a
 * tangent chart; no tangent attribute is inferred for either pose.
 */
export function toNeutralBufferGeometry(
  mesh: NeutralMesh,
  transform?: Matrix4,
): BufferGeometry {
  return convertNeutralBufferGeometry(mesh, transform);
}

/** @internal Map validated source vertices without changing source face order or winding. */
export function convertNeutralBufferGeometry(
  mesh: NeutralMesh,
  transform: Matrix4 | undefined,
): BufferGeometry;
export function convertNeutralBufferGeometry<T extends DrawLayout>(
  mesh: NeutralMesh,
  transform: Matrix4 | undefined,
  layout: (index: NeutralMesh["index"], vertices: number) => T,
): { geometry: BufferGeometry; draw: T };
export function convertNeutralBufferGeometry<T extends DrawLayout>(
  mesh: NeutralMesh,
  transform: Matrix4 | undefined,
  layout?: (index: NeutralMesh["index"], vertices: number) => T,
) {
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

  const frame = transform === undefined ? undefined : affine(id, transform);
  const draw = layout?.(mesh.index, n);
  const map = draw?.sourceVertex;
  const position = bake(id, "position", mesh.position, transform, map);
  const normal = bake(id, "normal", mesh.normal, frame?.normal, map);
  const target = morph && {
    position: bake(id, morph.positions, morph.position, transform, map),
    normal: bake(id, morph.normals, morph.normal, frame?.normal, map),
  };
  const index =
    draw?.index ??
    (u16 ? new Uint16Array(mesh.index) : new Uint32Array(mesh.index));
  if (frame) {
    if (frame.reflected) reverseFaces(index);

    const { normal: basis } = frame;
    checkBakedFaces(
      id,
      "position",
      mesh.index,
      index,
      mesh.position,
      position,
      basis,
    );
    if (morph && target) {
      checkBakedFaces(
        id,
        morph.positions,
        mesh.index,
        index,
        morph.position,
        target.position,
        basis,
      );
      for (const weight of [0.25, 0.5, 0.75])
        checkBakedFaces(
          id,
          "position weight " + weight,
          mesh.index,
          index,
          mesh.position,
          position,
          basis,
          { src: morph.position, dst: target.position, bloom: 1 - weight },
        );
    }
  }

  const g = new BufferGeometry();
  g.setIndex(new BufferAttribute(index, 1, false));
  g.setAttribute("position", new BufferAttribute(position, 3, false));
  g.setAttribute("normal", new BufferAttribute(normal, 3, false));
  g.setAttribute(
    "color",
    new BufferAttribute(copy(mesh.color, 3, map), 3, false),
  );
  g.morphTargetsRelative = false;
  if (morph && target) {
    g.setAttribute("uv", new BufferAttribute(copy(morph.uv, 2, map), 2, false));
    g.morphAttributes.position = [
      new BufferAttribute(target.position, 3, false),
    ];
    g.morphAttributes.normal = [new BufferAttribute(target.normal, 3, false)];
  }
  return draw ? { geometry: g, draw } : g;
}
