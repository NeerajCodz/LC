/**
 * Opt-in CORE-002 runtime preview of the pinned synthetic triangle subset.
 * Not a complete scene IR, migration, public ABI, or measured botanical asset.
 * No renderer, filesystem, network, Node-specific imports, or mutable byte views.
 */
export type BinarySnapshotErrorCode =
  | "argument"
  | "json"
  | "shape"
  | "unsupported"
  | "number"
  | "length"
  | "layout"
  | "overlap"
  | "unclaimed-bytes"
  | "checksum"
  | "value"
  | "normal"
  | "bounds"
  | "index"
  | "degenerate"
  | "winding"
  | "environment";

export class BinarySnapshotValidationError extends Error {
  readonly code: BinarySnapshotErrorCode;
  readonly path: string;
  constructor(code: BinarySnapshotErrorCode, path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "BinarySnapshotValidationError";
    this.code = code;
    this.path = path;
  }
}

export type BinaryVector2 = readonly [number, number];
export type BinaryVector3 = readonly [number, number, number];
export type BinaryIdentityMatrix = readonly [
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  1,
];
export interface BinaryAttributeLayout<
  T extends "float32" | "uint16",
  C extends number,
> {
  readonly type: T;
  readonly components: C;
  readonly byteOffset: number;
  readonly byteStride: number;
  readonly count: number;
}
export interface BinaryTriangleDescriptor {
  readonly schema: "lc-core002-draft-mesh/1";
  readonly representation: "synthetic-evaluated-snapshot";
  readonly definitionId: string;
  readonly organId: string;
  readonly instanceId: string;
  readonly sourceContract: Readonly<{
    pr: 581;
    sha: "e65e89348d022281d7c821a9030f7ca08f14e9ef";
  }>;
  readonly coordinates: Readonly<{
    handedness: "right";
    up: "+Y";
    front: "+Z";
    units: "m";
    unitBasis: "synthetic-test-input-not-measured";
    matrixStorage: "column-major";
    sourceToLocal: BinaryIdentityMatrix;
  }>;
  readonly algorithm: Readonly<{
    id: "synthetic-triangle";
    version: 1;
    dependencies: readonly [];
  }>;
  readonly buffer: Readonly<{
    byteLength: number;
    byteOrder: "little";
    sha256: string;
  }>;
  readonly vertexCount: number;
  readonly attributes: Readonly<{
    position: BinaryAttributeLayout<"float32", 3>;
    normal: BinaryAttributeLayout<"float32", 3>;
    uv: BinaryAttributeLayout<"float32", 2>;
  }>;
  readonly indices: BinaryAttributeLayout<"uint16", 1>;
  readonly topology: Readonly<{
    primitive: "triangles";
    winding: "CCW";
    degeneratePolicy: "reject" | "allow";
  }>;
  readonly lifecycle: Readonly<{ kind: "static"; topologyStable: true }>;
  readonly bounds: Readonly<{ min: BinaryVector3; max: BinaryVector3 }>;
}
export interface BinarySnapshotVertex {
  readonly position: BinaryVector3;
  readonly normal: BinaryVector3;
  readonly uv: BinaryVector2;
}
export interface BinaryTriangleSnapshot {
  readonly descriptor: BinaryTriangleDescriptor;
  readonly triangleCount: number;
  readonly degenerateTriangleCount: number;
  getVertex(index: number): BinarySnapshotVertex;
  getTriangle(index: number): readonly [number, number, number];
}

const MAX_BYTES = 1048576;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const;
const fail = (
  code: BinarySnapshotErrorCode,
  path: string,
  message: string,
): never => {
  throw new BinarySnapshotValidationError(code, path, message);
};
function check(
  condition: boolean,
  code: BinarySnapshotErrorCode,
  path: string,
  message: string,
): asserts condition {
  if (!condition) fail(code, path, message);
}
function record(
  value: unknown,
  keys: readonly string[],
  path: string,
): Record<string, unknown> {
  check(
    value !== null && typeof value === "object" && !Array.isArray(value),
    "shape",
    path,
    "expected an object",
  );
  const obj = value as Record<string, unknown>;
  const actual = Object.keys(obj);
  check(
    actual.length === keys.length &&
      keys.every((key) => Object.hasOwn(obj, key)),
    "shape",
    path,
    "missing or unsupported fields",
  );
  return obj;
}
function integer(
  value: unknown,
  min: number,
  max: number,
  path: string,
): number {
  check(
    typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= min &&
      value <= max,
    "number",
    path,
    `expected an integral number in [${min}, ${max}]`,
  );
  return value;
}
function finiteVector(value: unknown, length: number, path: string): number[] {
  check(
    Array.isArray(value) && value.length === length,
    "shape",
    path,
    `expected ${length} components`,
  );
  for (let i = 0; i < length; i++) {
    check(
      typeof value[i] === "number" && Number.isFinite(value[i]),
      "number",
      `${path}[${i}]`,
      "expected a finite number",
    );
  }
  return value;
}
function exactValue(value: unknown, expected: unknown, path: string): void {
  check(
    value === expected,
    "unsupported",
    path,
    "unsupported value in this synthetic preview; no implicit migration",
  );
}
function layout(
  value: unknown,
  type: "float32" | "uint16",
  components: number,
  count: number | null,
  bytes: number,
  path: string,
): void {
  const d = record(
    value,
    ["type", "components", "byteOffset", "byteStride", "count"],
    path,
  );
  exactValue(d.type, type, `${path}.type`);
  integer(d.components, components, components, `${path}.components`);
  const n = integer(d.count, count ?? 3, count ?? 30000, `${path}.count`);
  if (count === null)
    check(
      n % 3 === 0,
      "number",
      `${path}.count`,
      "triangle index count must be divisible by three",
    );
  const offset = integer(d.byteOffset, 0, MAX_BYTES, `${path}.byteOffset`);
  const stride = integer(d.byteStride, 0, MAX_BYTES, `${path}.byteStride`);
  const size = type === "float32" ? 4 : 2;
  check(
    offset % size === 0 && stride % size === 0 && stride >= components * size,
    "layout",
    path,
    "offset/stride must align to the component width; stride must cover an element",
  );
  // All operands are bounded before multiplication, well below the safe integer limit.
  check(
    offset + (n - 1) * stride + components * size <= bytes,
    "layout",
    path,
    "declared elements exceed the supplied byte view",
  );
}
function parseDescriptor(
  json: string,
  byteLength: number,
): BinaryTriangleDescriptor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    fail("json", "descriptor", "invalid JSON");
  }
  const d = record(
    parsed,
    [
      "schema",
      "representation",
      "definitionId",
      "organId",
      "instanceId",
      "sourceContract",
      "coordinates",
      "algorithm",
      "buffer",
      "vertexCount",
      "attributes",
      "indices",
      "topology",
      "lifecycle",
      "bounds",
    ],
    "descriptor",
  );
  exactValue(d.schema, "lc-core002-draft-mesh/1", "schema");
  exactValue(
    d.representation,
    "synthetic-evaluated-snapshot",
    "representation",
  );
  for (const key of ["definitionId", "organId", "instanceId"] as const) {
    check(
      typeof d[key] === "string" && /^[A-Za-z0-9-]+$/.test(d[key]),
      "shape",
      key,
      "expected a nonempty opaque alphanumeric/hyphen identifier",
    );
  }
  const source = record(d.sourceContract, ["pr", "sha"], "sourceContract");
  exactValue(source.pr, 581, "sourceContract.pr");
  exactValue(
    source.sha,
    "e65e89348d022281d7c821a9030f7ca08f14e9ef",
    "sourceContract.sha",
  );
  const c = record(
    d.coordinates,
    [
      "handedness",
      "up",
      "front",
      "units",
      "unitBasis",
      "matrixStorage",
      "sourceToLocal",
    ],
    "coordinates",
  );
  for (const [key, expected] of Object.entries({
    handedness: "right",
    up: "+Y",
    front: "+Z",
    units: "m",
    unitBasis: "synthetic-test-input-not-measured",
    matrixStorage: "column-major",
  })) {
    exactValue(c[key], expected, `coordinates.${key}`);
  }
  const matrix = finiteVector(c.sourceToLocal, 16, "coordinates.sourceToLocal");
  check(
    matrix.every((v, i) => v === IDENTITY[i]),
    "unsupported",
    "coordinates.sourceToLocal",
    "only identity source transforms are supported",
  );
  const a = record(d.algorithm, ["id", "version", "dependencies"], "algorithm");
  exactValue(a.id, "synthetic-triangle", "algorithm.id");
  exactValue(a.version, 1, "algorithm.version");
  check(
    Array.isArray(a.dependencies) && a.dependencies.length === 0,
    "unsupported",
    "algorithm.dependencies",
    "this preview supports no algorithm dependencies",
  );
  const b = record(d.buffer, ["byteLength", "byteOrder", "sha256"], "buffer");
  integer(b.byteLength, 1, MAX_BYTES, "buffer.byteLength");
  check(
    b.byteLength === byteLength,
    "length",
    "buffer.byteLength",
    "declared byte length differs from the supplied view",
  );
  exactValue(b.byteOrder, "little", "buffer.byteOrder");
  check(
    typeof b.sha256 === "string" && /^[a-f0-9]{64}$/.test(b.sha256),
    "shape",
    "buffer.sha256",
    "expected a lowercase SHA-256 hex digest",
  );
  const vertexCount = integer(d.vertexCount, 3, 10000, "vertexCount");
  const attributes = record(
    d.attributes,
    ["position", "normal", "uv"],
    "attributes",
  );
  layout(
    attributes.position,
    "float32",
    3,
    vertexCount,
    byteLength,
    "attributes.position",
  );
  layout(
    attributes.normal,
    "float32",
    3,
    vertexCount,
    byteLength,
    "attributes.normal",
  );
  layout(attributes.uv, "float32", 2, vertexCount, byteLength, "attributes.uv");
  layout(d.indices, "uint16", 1, null, byteLength, "indices");
  const t = record(
    d.topology,
    ["primitive", "winding", "degeneratePolicy"],
    "topology",
  );
  exactValue(t.primitive, "triangles", "topology.primitive");
  exactValue(t.winding, "CCW", "topology.winding");
  check(
    t.degeneratePolicy === "allow" || t.degeneratePolicy === "reject",
    "unsupported",
    "topology.degeneratePolicy",
    "expected allow or reject",
  );
  const l = record(d.lifecycle, ["kind", "topologyStable"], "lifecycle");
  exactValue(l.kind, "static", "lifecycle.kind");
  exactValue(l.topologyStable, true, "lifecycle.topologyStable");
  const bounds = record(d.bounds, ["min", "max"], "bounds");
  finiteVector(bounds.min, 3, "bounds.min");
  finiteVector(bounds.max, 3, "bounds.max");
  // Every field has been checked above; there are no external objects/getters in JSON.parse output.
  return parsed as BinaryTriangleDescriptor;
}
function freezeData(value: object): void {
  for (const child of Object.values(value))
    if (child !== null && typeof child === "object") freezeData(child);
  Object.freeze(value);
}

/** Validate and privately copy a byte view before the first asynchronous operation. */
function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  check(
    bytes instanceof Uint8Array,
    "argument",
    "bytes",
    "expected a Uint8Array",
  );
  // Intrinsic getters avoid subclass properties; proxy/detached/shared input is rejected.
  const proto = Object.getPrototypeOf(Uint8Array.prototype);
  let buffer: unknown, length: number;
  try {
    buffer = Object.getOwnPropertyDescriptor(proto, "buffer")!.get!.call(bytes);
    length = Object.getOwnPropertyDescriptor(proto, "byteLength")!.get!.call(
      bytes,
    );
  } catch {
    return fail(
      "argument",
      "bytes",
      "expected a genuine, attached Uint8Array view",
    );
  }
  check(
    buffer instanceof ArrayBuffer && length > 0 && length <= MAX_BYTES,
    "argument",
    "bytes",
    "expected 1..1048576 bytes on a non-shared ArrayBuffer",
  );
  // The typed-array constructor copies genuine typed-array storage, without calling its iterator.
  return new Uint8Array(bytes);
}

/**
 * Accept raw JSON with parsed binary64 numeric semantics and a bounded byte view.
 * Returns no usable geometry until every layout, checksum and semantic check passes.
 * Web Crypto SHA-256 is required (Node 24 or a secure web context).
 */
export async function readBinaryTriangleSnapshot(
  json: string,
  bytes: Uint8Array,
): Promise<BinaryTriangleSnapshot> {
  check(
    typeof json === "string" && json.length > 0 && json.length <= 65536,
    "argument",
    "descriptor",
    "expected 1..65536 UTF-16 code units of JSON text",
  );
  const storage = copyBytes(bytes);
  const d = parseDescriptor(json, storage.byteLength);
  check(
    typeof globalThis.crypto?.subtle?.digest === "function",
    "environment",
    "crypto.subtle",
    "SHA-256 Web Crypto is unavailable",
  );
  let digest: ArrayBuffer;
  try {
    digest = await globalThis.crypto.subtle.digest("SHA-256", storage.buffer);
  } catch {
    return fail("environment", "crypto.subtle", "SHA-256 failed");
  }
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  check(
    hash === d.buffer.sha256,
    "checksum",
    "buffer.sha256",
    "payload checksum mismatch",
  );
  const view = new DataView(storage.buffer);
  const occupied = new Uint8Array(storage.byteLength);
  let used = 0;
  for (const [path, entry] of Object.entries({
    ...d.attributes,
    indices: d.indices,
  })) {
    const size = entry.type === "float32" ? 4 : 2;
    for (let i = 0; i < entry.count; i++)
      for (let j = 0; j < entry.components; j++) {
        const offset = entry.byteOffset + i * entry.byteStride + j * size;
        for (let byte = offset; byte < offset + size; byte++) {
          check(
            occupied[byte] === 0,
            "overlap",
            path,
            "attribute/index storage overlaps another element",
          );
          occupied[byte] = 1;
          used++;
        }
        const value =
          entry.type === "float32"
            ? view.getFloat32(offset, true)
            : view.getUint16(offset, true);
        check(
          Number.isFinite(value),
          "value",
          `${path}[${i}][${j}]`,
          "non-finite component",
        );
      }
  }
  check(
    used === storage.byteLength,
    "unclaimed-bytes",
    "buffer",
    "padding/trailing bytes are unsupported in this preview",
  );
  const vector3 = (
    entry: BinaryAttributeLayout<"float32", 3>,
    index: number,
  ): [number, number, number] => {
    const o = entry.byteOffset + index * entry.byteStride;
    return [
      view.getFloat32(o, true),
      view.getFloat32(o + 4, true),
      view.getFloat32(o + 8, true),
    ];
  };
  const triangle = (index: number): [number, number, number] => {
    const o = d.indices.byteOffset + index * 3 * d.indices.byteStride;
    return [
      view.getUint16(o, true),
      view.getUint16(o + d.indices.byteStride, true),
      view.getUint16(o + 2 * d.indices.byteStride, true),
    ];
  };
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < d.vertexCount; i++) {
    const position = vector3(d.attributes.position, i);
    const normal = vector3(d.attributes.normal, i);
    check(
      Math.abs(Math.hypot(...normal) - 1) <= 1e-6,
      "normal",
      `normal[${i}]`,
      "expected unit length within 1e-6",
    );
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], position[axis]);
      max[axis] = Math.max(max[axis], position[axis]);
    }
  }
  check(
    min.every((v, i) => v === d.bounds.min[i]) &&
      max.every((v, i) => v === d.bounds.max[i]),
    "bounds",
    "bounds",
    "bounds must exactly describe the decoded float32 positions",
  );
  const triangleCount = d.indices.count / 3;
  let degenerateTriangleCount = 0;
  for (let i = 0; i < triangleCount; i++) {
    const indices = triangle(i);
    check(
      indices.every((index) => index < d.vertexCount),
      "index",
      `triangles[${i}]`,
      "vertex index is out of range",
    );
    const [a, b, c] = indices.map((index) =>
      vector3(d.attributes.position, index),
    );
    const u = b.map((v, k) => v - a[k]),
      v = c.map((n, k) => n - a[k]);
    const cross = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    if (Math.hypot(...cross) <= 1e-12) {
      check(
        d.topology.degeneratePolicy === "allow",
        "degenerate",
        `triangles[${i}]`,
        "undeclared degenerate triangle (cross magnitude <= 1e-12 square meters)",
      );
      degenerateTriangleCount++;
    } else
      for (const index of indices) {
        const n = vector3(d.attributes.normal, index);
        check(
          cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] > 0,
          "winding",
          `triangles[${i}].normal[${index}]`,
          "vertex normal disagrees with CCW winding",
        );
      }
  }
  freezeData(d);
  return Object.freeze({
    descriptor: d,
    triangleCount,
    degenerateTriangleCount,
    getVertex(index: number): BinarySnapshotVertex {
      integer(index, 0, d.vertexCount - 1, "vertexIndex");
      const o = d.attributes.uv.byteOffset + index * d.attributes.uv.byteStride;
      const uv: [number, number] = [
        view.getFloat32(o, true),
        view.getFloat32(o + 4, true),
      ];
      return Object.freeze({
        position: Object.freeze(vector3(d.attributes.position, index)),
        normal: Object.freeze(vector3(d.attributes.normal, index)),
        uv: Object.freeze(uv),
      });
    },
    getTriangle(index: number): readonly [number, number, number] {
      integer(index, 0, triangleCount - 1, "triangleIndex");
      return Object.freeze(triangle(index));
    },
  });
}
