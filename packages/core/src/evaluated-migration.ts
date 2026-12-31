/** Standalone internal CORE-002 evaluated-only static triangle profiles. */
export const EVALUATED_TRIANGLES_V1 = "lc-core002-evaluated-triangles/1";
export const EVALUATED_TRIANGLES_V2 = "lc-core002-evaluated-triangles/2";
export type EvaluatedTriangleSchema =
  typeof EVALUATED_TRIANGLES_V1 | typeof EVALUATED_TRIANGLES_V2;

export type EvaluatedTriangleErrorCode =
  | "argument"
  | "json"
  | "shape"
  | "unsupported-version"
  | "unsupported-edge"
  | "unsupported"
  | "layout"
  | "checksum"
  | "value"
  | "normal"
  | "bounds"
  | "index"
  | "degenerate"
  | "winding"
  | "range"
  | "environment";

export class EvaluatedTriangleSnapshotError extends Error {
  readonly code: EvaluatedTriangleErrorCode;
  readonly path: string;
  constructor(code: EvaluatedTriangleErrorCode, path: string, message: string) {
    super(path + ": " + message);
    this.name = "EvaluatedTriangleSnapshotError";
    this.code = code;
    this.path = path;
  }
}

type Vec2 = readonly [number, number];
type Vec3 = readonly [number, number, number];
type IndexType = "uint16" | "uint32";
type Layout<T extends "float32" | IndexType, C extends number> = Readonly<{
  type: T;
  components: C;
  count: number;
  byteOffset: number;
  byteStride: number;
}>;
type Identity = Readonly<{
  definitionId: string;
  organId: string;
  instanceId: string;
}>;
type Coordinates = Readonly<
  {
    frame: "RH_Y_UP_Z_FRONT";
    origin: "organ-local";
  } & (
    | { units: "m"; unitBasis: "authored-synthetic" }
    | { units: "source-unit"; unitBasis: "uncalibrated" }
  )
>;
type VersionedId = Readonly<{ id: string; version: number }>;

export type EvaluatedTriangleDescriptor = Readonly<{
  schema: EvaluatedTriangleSchema;
  representation: "evaluated-snapshot";
  identity: Identity;
  coordinates: Coordinates;
  algorithm: VersionedId & Readonly<{ dependencies: readonly VersionedId[] }>;
  vertexCount: number;
  attributes: Readonly<{
    position: Layout<"float32", 3>;
    normal: Layout<"float32", 3>;
    uv: Layout<"float32", 2>;
  }>;
  indices: Layout<IndexType, 1>;
  topology: Readonly<{
    primitive: "triangles";
    winding: "CCW";
    degeneracy: "reject";
    lifecycle: "static";
  }>;
  bounds: Readonly<{ min: Vec3; max: Vec3 }>;
  buffer: Readonly<{ byteOrder: "little"; byteLength: number; sha256: string }>;
}>;

export type EvaluatedTriangleSnapshot = Readonly<{
  descriptor: EvaluatedTriangleDescriptor;
  triangleCount: number;
  getVertex(
    ordinal: number,
  ): Readonly<{ position: Vec3; normal: Vec3; uv: Vec2 }>;
  getTriangle(ordinal: number): Vec3;
}>;

export type MigratedEvaluatedTriangles = Readonly<{
  descriptorJson: string;
  /** Caller-owned fresh storage. Its digest is for the unmodified returned bytes. */
  bytes: Uint8Array;
  migration: Readonly<{
    sourceSchema: typeof EVALUATED_TRIANGLES_V1;
    targetSchema: typeof EVALUATED_TRIANGLES_V2;
    sourcePayloadSha256: string;
    targetPayloadSha256: string;
  }>;
}>;

export type EvaluatedTriangleAuthoringUnavailable = Readonly<{
  status: "unavailable";
  code: "missing-authoring-evidence";
  sourceSchema: EvaluatedTriangleSchema;
  identity: Identity;
  missing: readonly ["graph", "attachment", "recipe"];
}>;

const MAX_DESCRIPTOR = 16_384;
const MAX_VERTICES = 65_536;
const MAX_TRIANGLES = 65_536;
const LAYOUT_KEYS = [
  "type",
  "components",
  "count",
  "byteOffset",
  "byteStride",
] as const;
const TOPOLOGY = Object.freeze({
  primitive: "triangles",
  winding: "CCW",
  degeneracy: "reject",
  lifecycle: "static",
} as const);

function check(
  ok: boolean,
  code: EvaluatedTriangleErrorCode,
  path: string,
  message: string,
): asserts ok {
  if (!ok) throw new EvaluatedTriangleSnapshotError(code, path, message);
}

function object(raw: unknown, path: string, keys?: readonly string[]) {
  check(
    raw !== null && typeof raw === "object" && !Array.isArray(raw),
    "shape",
    path,
    "expected a descriptor object",
  );
  if (keys)
    check(
      Object.keys(raw).length === keys.length &&
        keys.every((key) => Object.hasOwn(raw, key)),
      "shape",
      path,
      "missing or unsupported fields",
    );
  return raw as Record<string, unknown>;
}

function parseJson(text: string): unknown {
  check(
    typeof text === "string" &&
      text.length > 0 &&
      text.length <= MAX_DESCRIPTOR,
    "argument",
    "descriptor",
    "expected 1..16384 UTF-16 code units of JSON",
  );
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new EvaluatedTriangleSnapshotError(
      "json",
      "descriptor",
      "invalid JSON",
    );
  }

  // JSON.parse alone drops repeated members and can round nonintegral
  // tokens into integers. Inspect the validated JSON's original tokens.
  const scopes: (Set<string> | null)[] = [];
  for (const [token, key, colon, numeric] of text.matchAll(
    /("(?:[^"\\]|\\.)*")([ \t\r\n]*:)?|\{|\}|\[|\]|(-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/gu,
  )) {
    if (token === "{") scopes.push(new Set());
    else if (token === "[") scopes.push(null);
    else if (token === "}" || token === "]") scopes.pop();
    else if (key !== undefined && colon !== undefined) {
      const decoded = JSON.parse(key) as string;
      const keys = scopes.at(-1)!;
      check(!keys.has(decoded), "json", "descriptor", "duplicate JSON member");
      keys.add(decoded);
    } else if (numeric !== undefined && scopes.at(-1)) {
      // Object scalar numbers are layout counts/offsets or versions. Bounds
      // numbers are array elements and keep the ordinary JSON number grammar.
      check(
        /^(?:0|[1-9][0-9]*)$/u.test(numeric),
        "json",
        "descriptor",
        "object numeric metadata requires a canonical unsigned decimal integer",
      );
    }
  }
  return value;
}

function version(raw: unknown, path: string): EvaluatedTriangleSchema {
  check(
    raw === EVALUATED_TRIANGLES_V1 || raw === EVALUATED_TRIANGLES_V2,
    "unsupported-version",
    path,
    "expected an explicitly supported evaluated triangle schema",
  );
  return raw;
}

function literal<T extends string | number>(
  actual: unknown,
  expected: T,
  path: string,
  code: "unsupported" | "layout" = "unsupported",
): T {
  check(actual === expected, code, path, "expected " + expected);
  return expected;
}

function integer(
  raw: unknown,
  min: number,
  max: number,
  path: string,
  code: "shape" | "layout" | "range",
) {
  check(
    typeof raw === "number" &&
      Number.isSafeInteger(raw) &&
      raw >= min &&
      raw <= max,
    code,
    path,
    "expected an integer in " + min + ".." + max,
  );
  return raw;
}

function id(raw: unknown, path: string): string {
  check(
    typeof raw === "string" &&
      raw.length > 0 &&
      raw.length <= 128 &&
      raw === raw.trim() &&
      !/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(raw),
    "shape",
    path,
    "expected an opaque well-formed, nonempty identity of at most 128 code units",
  );
  return raw;
}

function versionedId(
  value: Record<string, unknown>,
  path: string,
): VersionedId {
  return {
    id: id(value.id, path + ".id"),
    version: integer(
      value.version,
      1,
      Number.MAX_SAFE_INTEGER,
      path + ".version",
      "shape",
    ),
  };
}

function vec(raw: unknown, path: string): Vec3 {
  check(
    Array.isArray(raw) && raw.length === 3,
    "shape",
    path,
    "expected a three-component vector",
  );
  const [x, y, z]: unknown[] = raw;
  check(
    typeof x === "number" &&
      Number.isFinite(x) &&
      typeof y === "number" &&
      Number.isFinite(y) &&
      typeof z === "number" &&
      Number.isFinite(z),
    "value",
    path,
    "expected finite components",
  );
  return [x, y, z];
}

function validateLayout<T extends "float32" | IndexType, C extends number>(
  raw: Record<string, unknown>,
  path: string,
  expected: Layout<T, C>,
): Layout<T, C> {
  for (const key of LAYOUT_KEYS)
    literal(raw[key], expected[key], path + "." + key, "layout");
  return expected;
}

function indexLayout(
  schema: EvaluatedTriangleSchema,
  count: number,
  byteOffset: number,
): Layout<IndexType, 1> {
  const wide = schema === EVALUATED_TRIANGLES_V2;
  return {
    type: wide ? "uint32" : "uint16",
    components: 1,
    count,
    byteOffset,
    byteStride: wide ? 4 : 2,
  };
}

function parseDescriptor(text: string): EvaluatedTriangleDescriptor {
  const raw = object(parseJson(text), "descriptor");
  const schema = version(raw.schema, "schema");
  object(raw, "descriptor", [
    "schema",
    "representation",
    "identity",
    "coordinates",
    "algorithm",
    "vertexCount",
    "attributes",
    "indices",
    "topology",
    "bounds",
    "buffer",
  ]);
  const representation = literal(
    raw.representation,
    "evaluated-snapshot",
    "representation",
  );

  const i = object(raw.identity, "identity", [
    "definitionId",
    "organId",
    "instanceId",
  ]);
  const identity = {
    definitionId: id(i.definitionId, "identity.definitionId"),
    organId: id(i.organId, "identity.organId"),
    instanceId: id(i.instanceId, "identity.instanceId"),
  };
  const c = object(raw.coordinates, "coordinates", [
    "frame",
    "origin",
    "units",
    "unitBasis",
  ]);
  const frame = literal(c.frame, "RH_Y_UP_Z_FRONT", "coordinates.frame");
  const origin = literal(c.origin, "organ-local", "coordinates.origin");
  const units = c.units;
  check(
    units === "m" || units === "source-unit",
    "unsupported",
    "coordinates.units",
    "only authored synthetic metres or explicitly unknown source units are supported",
  );
  const coordinates: Coordinates =
    units === "m"
      ? {
          frame,
          origin,
          units,
          unitBasis: literal(
            c.unitBasis,
            "authored-synthetic",
            "coordinates.unitBasis",
          ),
        }
      : {
          frame,
          origin,
          units,
          unitBasis: literal(
            c.unitBasis,
            "uncalibrated",
            "coordinates.unitBasis",
          ),
        };

  const a = object(raw.algorithm, "algorithm", [
    "id",
    "version",
    "dependencies",
  ]);
  check(
    Array.isArray(a.dependencies) && a.dependencies.length <= 32,
    "shape",
    "algorithm.dependencies",
    "expected up to 32 explicitly versioned dependencies",
  );
  const seen = new Set<string>();
  const dependencies = (a.dependencies as unknown[]).map((item, index) => {
    const path = "algorithm.dependencies[" + index + "]";
    const dependency = versionedId(object(item, path, ["id", "version"]), path);
    check(
      !seen.has(dependency.id),
      "shape",
      path + ".id",
      "duplicate dependency ID",
    );
    seen.add(dependency.id);
    return dependency;
  });
  const algorithm = { ...versionedId(a, "algorithm"), dependencies };
  const vertexCount = integer(
    raw.vertexCount,
    3,
    MAX_VERTICES,
    "vertexCount",
    "layout",
  );
  const attributesValue = object(raw.attributes, "attributes", [
    "position",
    "normal",
    "uv",
  ]);
  const attribute = <C extends 2 | 3>(
    name: string,
    components: C,
    byteOffset: number,
  ) => {
    const path = "attributes." + name;
    return validateLayout(
      object(attributesValue[name], path, LAYOUT_KEYS),
      path,
      {
        type: "float32",
        components,
        count: vertexCount,
        byteOffset,
        byteStride: components * 4,
      },
    );
  };
  const attributes = {
    position: attribute("position", 3, 0),
    normal: attribute("normal", 3, vertexCount * 12),
    uv: attribute("uv", 2, vertexCount * 24),
  };
  const indexValue = object(raw.indices, "indices", LAYOUT_KEYS);
  const indexCount = integer(
    indexValue.count,
    3,
    MAX_TRIANGLES * 3,
    "indices.count",
    "layout",
  );
  check(
    indexCount % 3 === 0,
    "layout",
    "indices.count",
    "triangle index count must be divisible by three",
  );
  const indices = validateLayout(
    indexValue,
    "indices",
    indexLayout(schema, indexCount, vertexCount * 32),
  );

  const t = object(raw.topology, "topology", Object.keys(TOPOLOGY));
  for (const [key, value] of Object.entries(TOPOLOGY))
    literal(t[key], value, "topology." + key);
  const box = object(raw.bounds, "bounds", ["min", "max"]);
  const bounds = {
    min: vec(box.min, "bounds.min"),
    max: vec(box.max, "bounds.max"),
  };

  const b = object(raw.buffer, "buffer", ["byteOrder", "byteLength", "sha256"]);
  const byteLength = indices.byteOffset + indices.count * indices.byteStride;
  const buffer = {
    byteOrder: literal(b.byteOrder, "little", "buffer.byteOrder", "layout"),
    byteLength: literal(
      b.byteLength,
      byteLength,
      "buffer.byteLength",
      "layout",
    ),
    sha256: b.sha256,
  };
  check(
    typeof buffer.sha256 === "string" && /^[a-f0-9]{64}$/u.test(buffer.sha256),
    "shape",
    "buffer.sha256",
    "expected a lowercase SHA-256 digest",
  );

  // Reconstruct only fully validated fields in one stable order.
  return {
    schema,
    representation,
    identity,
    coordinates,
    algorithm,
    vertexCount,
    attributes,
    indices,
    topology: TOPOLOGY,
    bounds,
    buffer: { ...buffer, sha256: buffer.sha256 },
  };
}

function copyBytes(
  input: Uint8Array,
  byteLength: number,
): Uint8Array<ArrayBuffer> {
  check(
    ArrayBuffer.isView(input),
    "argument",
    "bytes",
    "expected an attached Uint8Array view",
  );
  const proto = Object.getPrototypeOf(Uint8Array.prototype) as object;
  const read = (key: PropertyKey): unknown =>
    Reflect.apply(Object.getOwnPropertyDescriptor(proto, key)!.get!, input, []);
  check(
    read(Symbol.toStringTag) === "Uint8Array",
    "argument",
    "bytes",
    "expected actual Uint8Array storage",
  );
  const buffer = read("buffer");
  const length = read("byteLength");
  // The native ArrayBuffer getter checks the internal brand, not the prototype.
  try {
    Reflect.apply(
      Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "byteLength")!
        .get!,
      buffer,
      [],
    );
  } catch {
    throw new EvaluatedTriangleSnapshotError(
      "argument",
      "bytes",
      "expected non-shared ArrayBuffer storage",
    );
  }
  check(
    typeof length === "number" && length > 0,
    "argument",
    "bytes",
    "expected an attached nonempty ArrayBuffer",
  );
  check(
    length === byteLength,
    "layout",
    "buffer.byteLength",
    "supplied view length differs from descriptor",
  );
  // Intrinsic typed-array copy uses only the received view window, not its iterator.
  return new Uint8Array(input);
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  // Keep the workspace's ES2022-only type environment and no Node/renderer imports.
  const runtime = globalThis as typeof globalThis & {
    crypto?: {
      subtle?: {
        digest(name: "SHA-256", data: ArrayBuffer): Promise<ArrayBuffer>;
      };
    };
  };
  try {
    const result = await runtime.crypto?.subtle?.digest(
      "SHA-256",
      bytes.buffer,
    );
    if (result instanceof ArrayBuffer && result.byteLength === 32)
      return Array.from(new Uint8Array(result), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
  } catch {
    /* the diagnostic below covers missing and failing host capability */
  }
  throw new EvaluatedTriangleSnapshotError(
    "environment",
    "crypto.subtle",
    "SHA-256 Web Crypto is required",
  );
}

function vector3(
  view: DataView,
  layout: Layout<"float32", 3>,
  ordinal: number,
): Vec3 {
  const offset = layout.byteOffset + ordinal * layout.byteStride;
  return [
    view.getFloat32(offset, true),
    view.getFloat32(offset + 4, true),
    view.getFloat32(offset + 8, true),
  ];
}

function vector2(
  view: DataView,
  layout: Layout<"float32", 2>,
  ordinal: number,
): Vec2 {
  const offset = layout.byteOffset + ordinal * layout.byteStride;
  return [view.getFloat32(offset, true), view.getFloat32(offset + 4, true)];
}

function indexAt(
  view: DataView,
  layout: Layout<IndexType, 1>,
  ordinal: number,
) {
  const offset = layout.byteOffset + ordinal * layout.byteStride;
  return layout.type === "uint16"
    ? view.getUint16(offset, true)
    : view.getUint32(offset, true);
}

function triangleAt(
  view: DataView,
  layout: Layout<IndexType, 1>,
  ordinal: number,
): Vec3 {
  const index = ordinal * 3;
  return [
    indexAt(view, layout, index),
    indexAt(view, layout, index + 1),
    indexAt(view, layout, index + 2),
  ];
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function validateGeometry(view: DataView, d: EvaluatedTriangleDescriptor) {
  const min = [Infinity, Infinity, Infinity] as [number, number, number];
  const max = [-Infinity, -Infinity, -Infinity] as [number, number, number];
  for (let i = 0; i < d.vertexCount; i++) {
    const position = vector3(view, d.attributes.position, i);
    const normal = vector3(view, d.attributes.normal, i);
    const uv = vector2(view, d.attributes.uv, i);
    for (const [name, v] of [
      ["position", position],
      ["normal", normal],
      ["uv", uv],
    ] as const)
      check(
        v.every(Number.isFinite),
        "value",
        name + "[" + i + "]",
        "non-finite component",
      );
    check(
      Math.abs(Math.hypot(...normal) - 1) <= 1e-6,
      "normal",
      "normal[" + i + "]",
      "expected unit length within 1e-6",
    );
    for (const axis of [0, 1, 2] as const) {
      min[axis] = Math.min(min[axis], position[axis]);
      max[axis] = Math.max(max[axis], position[axis]);
    }
  }
  check(
    min.every((n, axis) => n === d.bounds.min[axis]) &&
      max.every((n, axis) => n === d.bounds.max[axis]),
    "bounds",
    "bounds",
    "expected exact bounds of decoded float32 positions",
  );

  for (let i = 0; i < d.indices.count / 3; i++) {
    const face = triangleAt(view, d.indices, i);
    const path = "triangles[" + i + "]";
    check(
      face.every((index) => index < d.vertexCount),
      "index",
      path,
      "vertex index is out of range",
    );
    const a = vector3(view, d.attributes.position, face[0]);
    const b = vector3(view, d.attributes.position, face[1]);
    const c = vector3(view, d.attributes.position, face[2]);
    const outward = cross(subtract(b, a), subtract(c, a));
    // Zero cross product in binary64 after decoding, not a metre-based epsilon.
    check(
      outward.some((n) => n !== 0),
      "degenerate",
      path,
      "zero-area triangle",
    );
    for (const index of face) {
      const normal = vector3(view, d.attributes.normal, index);
      check(
        outward[0] * normal[0] +
          outward[1] * normal[1] +
          outward[2] * normal[2] >
          0,
        "winding",
        path,
        "vertex normal disagrees with CCW winding",
      );
    }
  }
}

function freezeTree<T extends object>(value: T): Readonly<T> {
  for (const child of Object.values(value))
    if (child !== null && typeof child === "object") freezeTree(child);
  return Object.freeze(value);
}

async function validate(d: EvaluatedTriangleDescriptor, input: Uint8Array) {
  const bytes = copyBytes(input, d.buffer.byteLength);
  check(
    (await sha256(bytes)) === d.buffer.sha256,
    "checksum",
    "buffer.sha256",
    "payload SHA-256 mismatch",
  );
  const view = new DataView(bytes.buffer);
  validateGeometry(view, d);
  return { descriptor: freezeTree(d), bytes, view };
}

/** Read either profile without exposing its validated backing storage. */
export async function readEvaluatedTriangleSnapshot(
  descriptorJson: string,
  input: Uint8Array,
): Promise<EvaluatedTriangleSnapshot> {
  const { descriptor, view } = await validate(
    parseDescriptor(descriptorJson),
    input,
  );
  const triangleCount = descriptor.indices.count / 3;
  return Object.freeze({
    descriptor,
    triangleCount,
    getVertex(ordinal: number) {
      integer(ordinal, 0, descriptor.vertexCount - 1, "vertex", "range");
      return {
        position: vector3(view, descriptor.attributes.position, ordinal),
        normal: vector3(view, descriptor.attributes.normal, ordinal),
        uv: vector2(view, descriptor.attributes.uv, ordinal),
      };
    },
    getTriangle(ordinal: number) {
      integer(ordinal, 0, triangleCount - 1, "triangle", "range");
      return triangleAt(view, descriptor.indices, ordinal);
    },
  });
}

/** Validate /1 and encode its original index order as little-endian uint32 in /2. */
export async function migrateEvaluatedTriangleSnapshot(
  descriptorJson: string,
  input: Uint8Array,
  targetSchema: EvaluatedTriangleSchema,
): Promise<MigratedEvaluatedTriangles> {
  const target = version(targetSchema, "targetSchema");
  const parsed = parseDescriptor(descriptorJson);
  check(
    parsed.schema === EVALUATED_TRIANGLES_V1 &&
      target === EVALUATED_TRIANGLES_V2,
    "unsupported-edge",
    "schema",
    "only the /1 to /2 migration is supported",
  );
  const { descriptor, bytes: original, view } = await validate(parsed, input);

  const indices = indexLayout(
    target,
    descriptor.indices.count,
    descriptor.indices.byteOffset,
  );
  const bytes = new Uint8Array(
    indices.byteOffset + indices.count * indices.byteStride,
  );
  bytes.set(original.subarray(0, indices.byteOffset));
  const encoded = new DataView(bytes.buffer);
  for (let i = 0; i < indices.count; i++)
    encoded.setUint32(
      indices.byteOffset + i * 4,
      indexAt(view, descriptor.indices, i),
      true,
    );
  const targetPayloadSha256 = await sha256(bytes);
  const buffer = {
    byteOrder: "little",
    byteLength: bytes.byteLength,
    sha256: targetPayloadSha256,
  } as const;
  return Object.freeze({
    descriptorJson: JSON.stringify({
      ...descriptor,
      schema: target,
      indices,
      buffer,
    }),
    bytes,
    migration: Object.freeze({
      sourceSchema: parsed.schema,
      targetSchema: target,
      sourcePayloadSha256: descriptor.buffer.sha256,
      targetPayloadSha256,
    }),
  });
}

/** Valid evaluated data makes no claim to contain a reversible authoring recipe. */
export async function restoreEvaluatedTriangleAuthoring(
  descriptorJson: string,
  input: Uint8Array,
): Promise<EvaluatedTriangleAuthoringUnavailable> {
  const { descriptor } = await validate(parseDescriptor(descriptorJson), input);
  return Object.freeze({
    status: "unavailable",
    code: "missing-authoring-evidence",
    sourceSchema: descriptor.schema,
    identity: descriptor.identity,
    missing: Object.freeze(["graph", "attachment", "recipe"] as const),
  });
}
