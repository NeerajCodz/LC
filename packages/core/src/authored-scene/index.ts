/** Internal renderer-neutral CORE-002 scene. Not an SDK or V1 import contract. */
import {
  CoreValidationError,
  parseInstanceId,
  parseOrganGraph,
  placementKey,
  type LocalFrame,
  type OrganGraph,
  type OrganNode,
  type Vector3,
} from "../index.js";

type ObjectData = Record<string, unknown>;
type Vec2 = readonly [number, number];
type Vec3 = Vector3;
type Vec4 = readonly [number, number, number, number];
type Version = 1 | 2;
type Kind = "f32" | "u16" | "u32";
type View = Readonly<{
  type: Kind;
  components: number;
  offset: number;
  count: number;
  stride: number;
}>;
type Views = Readonly<{
  position: View;
  normal: View;
  tangent: View;
  uv: View;
  color: View;
  deltaPosition?: View;
  indices: View;
}>;
type MeshLayout = Readonly<{
  id: string;
  organId: string;
  materialId: string;
  bounds: Readonly<{ min: Vec3; max: Vec3 }>;
  views: Views;
}>;
type Affine = Readonly<{
  matrix: readonly number[];
  normalColumns: readonly [Vec3, Vec3, Vec3];
  mirrored: boolean;
}>;
type SceneSummary = Readonly<{
  schemaVersion: Version;
  definitionId: string;
  organIds: readonly string[];
  instanceIds: readonly string[];
  meshIds: readonly string[];
  materialIds: readonly string[];
  vertexCount: number;
  indexCount: number;
  lengthUnit: "m";
  coordinateFrame: "RH_Y_UP_Z_FRONT";
  bufferSha256: string;
}>;

type WireMaterial = Readonly<{
  id: string;
  baseColor: Vec4;
  colorEncoding: "linear-srgb";
  roughness: number;
  textures: readonly Readonly<
    | { role: "baseColor"; ref: string; encoding: "srgb" }
    | { role: "roughness"; ref: string; encoding: "linear" }
  >[];
}>;
type WireInstance = Readonly<{
  id: string;
  frame: LocalFrame;
  stage: "bud" | "opening" | "open" | "closing";
  bloom: number;
  growth: number;
  poses: readonly Readonly<{ organId: string; frame: LocalFrame }>[];
}>;
type WireMesh = Readonly<{
  id: string;
  organId: string;
  bounds: MeshLayout["bounds"];
  motion: Readonly<
    | { kind: "static" }
    | { kind: "shape-key"; target: string; topology: "stable" }
  >;
  views: Views;
}>;
type WireAnchor = Readonly<{ organId: string; point: Vec3 }>;
type WireScene<M> = Readonly<{
  format: "lc-authored-scene";
  definitionId: string;
  source: null;
  graph: Extract<OrganGraph, { origin: "rooted" }>;
  recipe: Readonly<{
    algorithm: "fan-polygon";
    version: 1;
    seed: number;
    namespace: string;
    dependencies: readonly Readonly<{ id: string; version: string }>[];
    stemHeight: number;
    halfWidth: number;
    petalHeight: number;
  }>;
  anchors: Readonly<{ root: WireAnchor; head: WireAnchor }>;
  materials: readonly WireMaterial[];
  snapshot: Readonly<{
    kind: "evaluated-master";
    space: "organ-local";
    matrixOrder: "column-major";
    sourceToLocal: readonly number[];
    frontFace: "CCW";
    meshes: readonly M[];
    buffer: Readonly<{
      byteLength: number;
      sha256: string;
      littleEndian: true;
    }>;
  }>;
}>;

export type AuthoredSceneV1 = WireScene<
  WireMesh & Readonly<{ materialIndex: number }>
> &
  Readonly<{
    schemaVersion: 1;
    instances: readonly (WireInstance & Readonly<{ timeMs: number }>)[];
    legacyFields?: Readonly<{ phaseCoefficient: number }>;
  }>;
export type AuthoredSceneV2 = WireScene<
  WireMesh & Readonly<{ materialId: string }>
> &
  Readonly<{
    schemaVersion: 2;
    instances: readonly (WireInstance & Readonly<{ timeSeconds: number }>)[];
  }>;
export type AuthoredSceneDescriptor = AuthoredSceneV1 | AuthoredSceneV2;
type Disposition = Readonly<{ path: string; code: string }>;
export type AuthoredSceneMigration =
  | Readonly<{
      descriptor: AuthoredSceneV2;
      bytes: Uint8Array<ArrayBuffer>;
      unsupported: readonly [];
    }>
  | Readonly<{
      descriptor: null;
      bytes: null;
      unsupported: readonly Disposition[];
    }>;

export class AuthoredSceneError extends Error {
  constructor(
    readonly code: string,
    readonly path: string,
    message: string,
  ) {
    super(path + ": " + message);
    this.name = "AuthoredSceneError";
  }
}

const MAX_DESCRIPTOR = 65_536;
const MAX_PAYLOAD = 16 * 1024 * 1024;
const MAX_RECORDS = 256;
const MAX_VERTICES = 65_536;
const MAX_INDICES = 3 * 65_536;
const MAX_UINT32 = 2 ** 32 - 1;
const MAX_TIME_MS = Number.MAX_SAFE_INTEGER;
const DIRECTION_TOLERANCE = 1e-5;
const LEGACY_UNSUPPORTED = Object.freeze({
  path: "$.legacyFields.phaseCoefficient",
  code: "ambiguous-time",
});

function requireThat(
  ok: unknown,
  code: string,
  path: string,
  message: string,
): asserts ok {
  if (!ok) throw new AuthoredSceneError(code, path, message);
}

function object(
  raw: unknown,
  path: string,
  fields?: readonly string[],
): ObjectData {
  requireThat(
    raw !== null && typeof raw === "object" && !Array.isArray(raw),
    "shape",
    path,
    "expected a JSON object",
  );
  if (fields) {
    for (const key of Object.keys(raw))
      requireThat(
        fields.includes(key),
        "unknown-field",
        path + "." + key,
        "unsupported field",
      );
    for (const key of fields)
      requireThat(
        Object.hasOwn(raw, key),
        "shape",
        path + "." + key,
        "required field is missing",
      );
  }
  return raw as ObjectData;
}

function list(
  raw: unknown,
  path: string,
  min = 1,
  max = MAX_RECORDS,
): unknown[] {
  requireThat(
    Array.isArray(raw) && raw.length >= min && raw.length <= max,
    "shape",
    path,
    "expected a bounded array",
  );
  return raw as unknown[];
}

function finite(raw: unknown, path: string) {
  requireThat(
    typeof raw === "number" && Number.isFinite(raw),
    "nonfinite",
    path,
    "expected a finite numeric value",
  );
  return raw;
}

function ranged(raw: unknown, path: string, min: number, max: number) {
  const n = finite(raw, path);
  requireThat(
    n >= min && n <= max,
    "range",
    path,
    "value lies outside the supported interval",
  );
  return n;
}

function uint(
  raw: unknown,
  path: string,
  min: number,
  max: number,
  code = "range",
) {
  requireThat(
    typeof raw === "number" &&
      Number.isSafeInteger(raw) &&
      raw >= min &&
      raw <= max,
    code,
    path,
    "expected a bounded unsigned integer",
  );
  return raw;
}

function literal<T extends number | string | boolean | null>(
  raw: unknown,
  expected: T,
  path: string,
  code = "unsupported",
): T {
  requireThat(raw === expected, code, path, "expected " + String(expected));
  return expected;
}

function id(raw: unknown, path: string): string {
  requireThat(
    typeof raw === "string" &&
      raw.length > 0 &&
      raw.length <= 128 &&
      raw === raw.trim() &&
      !/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(raw),
    "identity",
    path,
    "expected a bounded, well-formed opaque identifier",
  );
  return raw;
}

function unique(ids: Set<string>, value: string, path: string) {
  requireThat(
    !ids.has(value),
    "duplicate-id",
    path,
    "identity must be unique in its table",
  );
  ids.add(value);
}

function vec3(raw: unknown, path: string): Vec3 {
  const a = list(raw, path, 3, 3);
  return [finite(a[0], path), finite(a[1], path), finite(a[2], path)];
}

function vec4(raw: unknown, path: string): Vec4 {
  const a = list(raw, path, 4, 4);
  return [
    finite(a[0], path),
    finite(a[1], path),
    finite(a[2], path),
    finite(a[3], path),
  ];
}

function localFrame(raw: unknown, path: string): LocalFrame {
  const d = object(raw, path, ["translation", "rotationXYZW"]);
  const rotationXYZW = vec4(d.rotationXYZW, path + ".rotationXYZW");
  requireThat(
    Math.abs(Math.hypot(...rotationXYZW) - 1) <= 1e-10,
    "quaternion",
    path + ".rotationXYZW",
    "expected an authored unit XYZW quaternion",
  );
  return {
    translation: vec3(d.translation, path + ".translation"),
    rotationXYZW,
  };
}

// JSON.parse handles syntax. Check original tokens afterwards so duplicate names
// and rounded or underflowed tokens do not become valid unsigned metadata.
const UINT_MEMBERS = new Set([
  "schemaVersion",
  "version",
  "seed",
  "materialIndex",
  "timeMs",
  "member",
  "components",
  "offset",
  "count",
  "stride",
  "byteLength",
]);

function scan(text: string): unknown {
  requireThat(
    typeof text === "string" &&
      text.length > 0 &&
      text.length <= MAX_DESCRIPTOR,
    "argument",
    "$",
    "expected a bounded JSON descriptor string",
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new AuthoredSceneError("json", "$", "invalid JSON syntax");
  }
  const scopes: ({ names: Set<string>; field: string } | null)[] = [];
  for (const [token, key, colon, numeric] of text.matchAll(
    /("(?:[^"\\]|\\.)*")([ \t\r\n]*:)?|\{|\}|\[|\]|(-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/gu,
  )) {
    if (token === "{" || token === "[") {
      requireThat(
        scopes.length < 32,
        "json",
        "$",
        "descriptor nesting exceeds the profile limit",
      );
      scopes.push(token === "{" ? { names: new Set(), field: "" } : null);
    } else if (token === "}" || token === "]") scopes.pop();
    else if (key !== undefined && colon !== undefined) {
      const scope = scopes.at(-1)!;
      const name = JSON.parse(key) as string;
      requireThat(!scope.names.has(name), "json", "$", "duplicate JSON member");
      scope.names.add(name);
      scope.field = name;
    } else if (numeric !== undefined) {
      const scope = scopes.at(-1);
      if (scope && UINT_MEMBERS.has(scope.field)) {
        requireThat(
          /^(?:0|[1-9][0-9]*)$/u.test(numeric),
          "json",
          "$",
          "unsigned metadata requires canonical decimal digits",
        );
      }
    }
  }
  return parsed;
}

function plus(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function minus(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function times(a: Vec3, scale: number): Vec3 {
  return [a[0] * scale, a[1] * scale, a[2] * scale];
}
function firstThree(q: Vec4): Vec3 {
  return [q[0], q[1], q[2]];
}
function rotate(point: Vec3, q: Vec4): Vec3 {
  const axis = firstThree(q);
  const twice = times(cross(axis, point), 2);
  return plus(plus(point, times(twice, q[3])), cross(axis, twice));
}
function composeRotation(a: Vec4, b: Vec4): Vec4 {
  const x = firstThree(a),
    y = firstThree(b);
  const xyz = plus(plus(times(y, a[3]), times(x, b[3])), cross(x, y));
  return [...xyz, a[3] * b[3] - dot(x, y)];
}

function graphAndAnchors(input: ObjectData): OrganGraph {
  const descriptor = object(input.graph, "$.graph");
  const units = object(descriptor.units, "$.graph.units");
  const calibration = object(descriptor.calibration, "$.graph.calibration");
  literal(
    descriptor.coordinateFrame,
    "RH_Y_UP_Z_FRONT",
    "$.graph.coordinateFrame",
    "coordinates",
  );
  requireThat(
    units.length === "m" && calibration.status === "synthetic",
    "units",
    "$.graph.units.length",
    "authored scene supports synthetic metres; unknown source scale must not be relabeled",
  );
  const original = list(descriptor.nodes, "$.graph.nodes");
  for (const [i, raw] of original.entries()) {
    const n = object(raw, "$.graph.nodes[" + i + "]");
    for (const key of ["id", "role", "lineage"] as const)
      id(n[key], "$.graph.nodes[" + i + "]." + key);
    requireThat(
      n.parent === null || n.attachment !== null,
      "attachment",
      "$.graph.nodes[" + i + "].attachment",
      "a nonroot organ requires a declared carrier",
    );
  }
  let graph: OrganGraph;
  try {
    graph = parseOrganGraph(descriptor);
  } catch (error) {
    if (error instanceof CoreValidationError)
      throw new AuthoredSceneError(
        error.code,
        "$.graph" + error.path.slice(1),
        "invalid CORE-001 graph",
      );
    throw error;
  }
  const nodes: ReadonlyMap<string, OrganNode> = new Map(
    graph.nodes.map((n) => [n.id, n]),
  );
  const anchors = object(input.anchors, "$.anchors", ["root", "head"]);
  for (const key of ["root", "head"] as const) {
    const path = "$.anchors." + key;
    const anchor = object(anchors[key], path, ["organId", "point"]);
    const anchorId = id(anchor.organId, path + ".organId");
    let node = nodes.get(anchorId);
    requireThat(
      node !== undefined &&
        (key === "root" ? node.parent === null : node.parent !== null),
      "reference",
      path + ".organId",
      "unresolved or wrong anchor role",
    );
    const chain: LocalFrame[] = [];
    while (node !== undefined) {
      chain.push(node.frame);
      node = node.parent === null ? undefined : nodes.get(node.parent);
    }
    let translation: Vec3 = [0, 0, 0];
    let rotation: Vec4 = [0, 0, 0, 1];
    for (const frame of chain.reverse()) {
      translation = plus(translation, rotate(frame.translation, rotation));
      rotation = composeRotation(rotation, frame.rotationXYZW);
    }
    const point = vec3(anchor.point, path + ".point");
    requireThat(
      translation.every(
        (n, i) => Number.isFinite(n) && Math.abs(n - point[i]!) <= 1e-10,
      ),
      "anchor",
      path + ".point",
      "point disagrees with the composed rest frame",
    );
  }
  return graph;
}

function readRecipe(value: unknown) {
  const path = "$.recipe";
  const recipe = object(value, path, [
    "algorithm",
    "version",
    "seed",
    "namespace",
    "dependencies",
    "stemHeight",
    "halfWidth",
    "petalHeight",
  ]);
  literal(recipe.algorithm, "fan-polygon", path + ".algorithm");
  literal(recipe.version, 1, path + ".version");
  uint(recipe.seed, path + ".seed", 0, MAX_UINT32);
  id(recipe.namespace, path + ".namespace");
  const ids = new Set<string>();
  for (const [i, item] of list(
    recipe.dependencies,
    path + ".dependencies",
  ).entries()) {
    const depPath = path + ".dependencies[" + i + "]";
    const dependency = object(item, depPath, ["id", "version"]);
    const dependencyId = id(dependency.id, depPath + ".id");
    unique(ids, dependencyId, depPath + ".id");
    if (dependencyId === "graph")
      literal(dependency.version, "core-preview-1", depPath + ".version");
    else id(dependency.version, depPath + ".version");
  }
  requireThat(
    ids.has("graph"),
    "reference",
    path + ".dependencies",
    "graph schema dependency is required",
  );
  for (const key of ["stemHeight", "halfWidth", "petalHeight"] as const)
    requireThat(
      finite(recipe[key], path + "." + key) > 0,
      "range",
      path + "." + key,
      "dimension must be positive",
    );
}

function readMaterials(value: unknown) {
  const ids = new Set<string>();
  const items = list(value, "$.materials");
  return items.map((item, i) => {
    const path = "$.materials[" + i + "]";
    const material = object(item, path, [
      "id",
      "baseColor",
      "colorEncoding",
      "roughness",
      "textures",
    ]);
    const materialId = id(material.id, path + ".id");
    unique(ids, materialId, path + ".id");
    literal(
      material.colorEncoding,
      "linear-srgb",
      path + ".colorEncoding",
      "encoding",
    );
    requireThat(
      vec4(material.baseColor, path + ".baseColor").every(
        (n) => n >= 0 && n <= 1,
      ),
      "range",
      path + ".baseColor",
      "base color components must lie in [0,1]",
    );
    ranged(material.roughness, path + ".roughness", 0, 1);
    const roles = new Set<string>();
    for (const [j, raw] of list(
      material.textures,
      path + ".textures",
      0,
      2,
    ).entries()) {
      const texPath = path + ".textures[" + j + "]";
      const texture = object(raw, texPath, ["role", "ref", "encoding"]);
      const role = id(texture.role, texPath + ".role");
      requireThat(
        role === "baseColor" || role === "roughness",
        "unsupported",
        texPath + ".role",
        "unsupported texture role",
      );
      unique(roles, role, texPath + ".role");
      const ref = id(texture.ref, texPath + ".ref");
      requireThat(
        !/^[./\\]|[:\\?#]/u.test(ref) && !ref.split("/").includes(".."),
        "reference",
        texPath + ".ref",
        "expected an opaque, inert asset-table reference",
      );
      literal(
        texture.encoding,
        role === "baseColor" ? "srgb" : "linear",
        texPath + ".encoding",
        "encoding",
      );
    }
    return materialId;
  });
}

function readInstances(value: unknown, graph: OrganGraph, version: Version) {
  const ids = new Set<string>();
  const organs = new Map<string, OrganNode>(
    graph.nodes.map((organ) => [organ.id, organ]),
  );
  return list(value, "$.instances").map((item, i) => {
    const path = "$.instances[" + i + "]";
    const time = version === 1 ? "timeMs" : "timeSeconds";
    const instance = object(item, path, [
      "id",
      "frame",
      "stage",
      "bloom",
      "growth",
      time,
      "poses",
    ]);
    const instanceId = parseInstanceId(id(instance.id, path + ".id"));
    unique(ids, instanceId, path + ".id");
    localFrame(instance.frame, path + ".frame");
    requireThat(
      ["bud", "opening", "open", "closing"].some((v) => v === instance.stage),
      "unsupported",
      path + ".stage",
      "unsupported lifecycle stage",
    );
    ranged(instance.bloom, path + ".bloom", 0, 1);
    ranged(instance.growth, path + ".growth", 0, 1);
    if (version === 1) uint(instance.timeMs, path + ".timeMs", 0, MAX_TIME_MS);
    else
      requireThat(
        finite(instance.timeSeconds, path + ".timeSeconds") >= 0,
        "range",
        path + ".timeSeconds",
        "expected nonnegative seconds",
      );
    const placements = new Set<string>();
    for (const [j, raw] of list(instance.poses, path + ".poses", 0).entries()) {
      const posePath = path + ".poses[" + j + "]";
      const pose = object(raw, posePath, ["organId", "frame"]);
      const organ = organs.get(id(pose.organId, posePath + ".organId"));
      requireThat(
        organ !== undefined,
        "reference",
        posePath + ".organId",
        "unresolved organ",
      );
      unique(
        placements,
        placementKey(instanceId, organ.id),
        posePath + ".organId",
      );
      localFrame(pose.frame, posePath + ".frame");
    }
    return instanceId;
  });
}

// Express a binary64 column as integer multiples of 2**-1074. A small
// rounded cofactor error must not invent the inverse of an exactly singular
// matrix (or silently reverse the declared orientation).
function exactDeterminant(a: Vec3, b: Vec3, c: Vec3): bigint {
  const bits = new DataView(new ArrayBuffer(8));
  const integer = (value: number) => {
    bits.setFloat64(0, value);
    const word = bits.getBigUint64(0);
    const exponent = Number((word >> 52n) & 0x7ffn);
    const fraction = word & 0xfffffffffffffn;
    const significant = exponent === 0 ? fraction : fraction | (1n << 52n);
    const scaled = significant << BigInt(Math.max(0, exponent - 1));
    return word >> 63n === 1n ? -scaled : scaled;
  };
  const [ax, ay, az] = a.map(integer) as [bigint, bigint, bigint];
  const [bx, by, bz] = b.map(integer) as [bigint, bigint, bigint];
  const [cx, cy, cz] = c.map(integer) as [bigint, bigint, bigint];
  return (
    ax * (by * cz - bz * cy) +
    ay * (bz * cx - bx * cz) +
    az * (bx * cy - by * cx)
  );
}

function affine(value: unknown, path: string): Affine {
  const m = list(value, path, 16, 16).map((n) => finite(n, path));
  requireThat(
    m[3] === 0 && m[7] === 0 && m[11] === 0 && m[15] === 1,
    "transform",
    path,
    "expected a column-major affine matrix",
  );
  const a: Vec3 = [m[0]!, m[1]!, m[2]!],
    b: Vec3 = [m[4]!, m[5]!, m[6]!],
    c: Vec3 = [m[8]!, m[9]!, m[10]!];
  const ca = cross(b, c),
    cb = cross(c, a),
    cc = cross(a, b);
  const det = dot(a, ca);
  const exactDet = exactDeterminant(a, b, c);
  requireThat(
    exactDet !== 0n && exactDet < 0n === det < 0,
    "transform",
    path,
    "singular matrix or unreliable affine orientation",
  );
  requireThat(
    Number.isFinite(det) && det !== 0,
    "transform",
    path,
    "affine linear part is singular or outside the supported numerical range",
  );
  const normalColumns = [ca, cb, cc].map(
    (v) => v.map((n) => n / det) as unknown as Vec3,
  ) as unknown as [Vec3, Vec3, Vec3];
  requireThat(
    normalColumns.every((v) => v.every(Number.isFinite)),
    "transform",
    path,
    "inverse transpose is not finite",
  );
  return { matrix: m, normalColumns, mirrored: det < 0 };
}

function apply(a: Affine, point: Vec3, vector = false): Vec3 {
  const m = a.matrix,
    [x, y, z] = point;
  return [
    m[0]! * x + m[4]! * y + m[8]! * z + (vector ? 0 : m[12]!),
    m[1]! * x + m[5]! * y + m[9]! * z + (vector ? 0 : m[13]!),
    m[2]! * x + m[6]! * y + m[10]! * z + (vector ? 0 : m[14]!),
  ];
}

function readLayout(
  value: unknown,
  path: string,
  type: Kind,
  components: number,
  offset: number,
  count: number,
): View {
  const v = object(value, path, [
    "type",
    "components",
    "offset",
    "count",
    "stride",
  ]);
  literal(v.type, type, path + ".type", "layout");
  literal(v.components, components, path + ".components", "layout");
  literal(v.offset, offset, path + ".offset", "layout");
  literal(v.count, count, path + ".count", "layout");
  const stride = literal(
    v.stride,
    (type === "u16" ? 2 : 4) * components,
    path + ".stride",
    "layout",
  );
  requireThat(
    offset + count * stride <= MAX_PAYLOAD,
    "layout",
    path,
    "view exceeds maximum payload size",
  );
  return { type, components, offset, count, stride };
}

function readSnapshot(
  value: unknown,
  graph: OrganGraph,
  materialIds: readonly string[],
  version: Version,
) {
  const path = "$.snapshot";
  const snapshot = object(value, path, [
    "kind",
    "space",
    "matrixOrder",
    "sourceToLocal",
    "frontFace",
    "meshes",
    "buffer",
  ]);
  literal(snapshot.kind, "evaluated-master", path + ".kind");
  literal(snapshot.space, "organ-local", path + ".space", "coordinates");
  literal(
    snapshot.matrixOrder,
    "column-major",
    path + ".matrixOrder",
    "coordinates",
  );
  literal(snapshot.frontFace, "CCW", path + ".frontFace", "coordinates");
  const transform = affine(snapshot.sourceToLocal, path + ".sourceToLocal");
  const ids = new Set<string>();
  const organs = new Set<string>(graph.nodes.map((n) => n.id));
  let offset = 0;
  const meshes = list(snapshot.meshes, path + ".meshes").map(
    (raw, i): MeshLayout => {
      const p = path + ".meshes[" + i + "]";
      const reference = version === 1 ? "materialIndex" : "materialId";
      const mesh = object(raw, p, [
        "id",
        "organId",
        reference,
        "bounds",
        "motion",
        "views",
      ]);
      const meshId = id(mesh.id, p + ".id");
      unique(ids, meshId, p + ".id");
      const organId = id(mesh.organId, p + ".organId");
      requireThat(
        organs.has(organId),
        "reference",
        p + ".organId",
        "unresolved organ ID",
      );
      const materialId =
        version === 1
          ? materialIds[
              uint(
                mesh.materialIndex,
                p + ".materialIndex",
                0,
                materialIds.length - 1,
                "reference",
              )
            ]!
          : id(mesh.materialId, p + ".materialId");
      requireThat(
        materialIds.includes(materialId),
        "reference",
        p + ".materialId",
        "unresolved material ID",
      );
      const boundSpec = object(mesh.bounds, p + ".bounds", ["min", "max"]);
      const lo = vec3(boundSpec.min, p + ".bounds.min"),
        hi = vec3(boundSpec.max, p + ".bounds.max");
      requireThat(
        lo.every((n, axis) => n <= hi[axis]!),
        "bounds",
        p + ".bounds",
        "inverted bounds",
      );
      const motion = object(mesh.motion, p + ".motion");
      const shape = motion.kind === "shape-key";
      if (shape) {
        object(motion, p + ".motion", ["kind", "target", "topology"]);
        id(motion.target, p + ".motion.target");
        literal(motion.topology, "stable", p + ".motion.topology", "topology");
      } else {
        object(motion, p + ".motion", ["kind"]);
        literal(motion.kind, "static", p + ".motion.kind", "topology");
      }
      const vPath = p + ".views";
      const fields = [
        "position",
        "normal",
        "tangent",
        "uv",
        "color",
        ...(shape ? ["deltaPosition"] : []),
        "indices",
      ];
      const rawViews = object(mesh.views, vPath, fields);
      const n = uint(
        object(rawViews.position, vPath + ".position").count,
        vPath + ".position.count",
        3,
        MAX_VERTICES,
        "layout",
      );
      const k = uint(
        object(rawViews.indices, vPath + ".indices").count,
        vPath + ".indices.count",
        3,
        MAX_INDICES,
        "layout",
      );
      requireThat(
        k % 3 === 0,
        "layout",
        vPath + ".indices.count",
        "triangles need three indices",
      );
      const push = (key: string, type: Kind, width: number, count: number) => {
        const view = readLayout(
          rawViews[key],
          vPath + "." + key,
          type,
          width,
          offset,
          count,
        );
        offset += view.stride * view.count;
        return view;
      };
      const views = {
        position: push("position", "f32", 3, n),
        normal: push("normal", "f32", 3, n),
        tangent: push("tangent", "f32", 4, n),
        uv: push("uv", "f32", 2, n),
        color: push("color", "f32", 4, n),
        ...(shape ? { deltaPosition: push("deltaPosition", "f32", 3, n) } : {}),
        indices: push("indices", version === 1 ? "u16" : "u32", 1, k),
      };
      return {
        id: meshId,
        organId,
        materialId,
        bounds: { min: lo, max: hi },
        views,
      };
    },
  );
  const bPath = path + ".buffer";
  const buffer = object(snapshot.buffer, bPath, [
    "byteLength",
    "sha256",
    "littleEndian",
  ]);
  literal(buffer.littleEndian, true, bPath + ".littleEndian", "layout");
  literal(buffer.byteLength, offset, bPath + ".byteLength", "layout");
  requireThat(
    typeof buffer.sha256 === "string" && /^[a-f0-9]{64}$/u.test(buffer.sha256),
    "checksum",
    bPath + ".sha256",
    "expected lowercase SHA-256",
  );
  return { transform, meshes, byteLength: offset, sha256: buffer.sha256 };
}

type Parsed = ReturnType<typeof parse>;
function parse(descriptorJson: string) {
  const d = object(scan(descriptorJson), "$");
  const rawVersion = d.schemaVersion;
  requireThat(
    rawVersion === 1 || rawVersion === 2,
    "version",
    "$.schemaVersion",
    "unsupported authored scene schema version",
  );
  const version: Version = rawVersion;
  const legacy = version === 1 && Object.hasOwn(d, "legacyFields");
  object(d, "$", [
    "format",
    "schemaVersion",
    "definitionId",
    "source",
    "graph",
    "recipe",
    "anchors",
    "materials",
    "instances",
    "snapshot",
    ...(legacy ? ["legacyFields"] : []),
  ]);
  literal(d.format, "lc-authored-scene", "$.format");
  literal(d.source, null, "$.source");
  const definitionId = id(d.definitionId, "$.definitionId");
  if (legacy)
    finite(
      object(d.legacyFields, "$.legacyFields", ["phaseCoefficient"])
        .phaseCoefficient,
      LEGACY_UNSUPPORTED.path,
    );
  const graph = graphAndAnchors(d);
  readRecipe(d.recipe);
  const materialIds = readMaterials(d.materials);
  const instanceIds = readInstances(d.instances, graph, version);
  return {
    d,
    version,
    legacy,
    definitionId,
    graph,
    materialIds,
    instanceIds,
    ...readSnapshot(d.snapshot, graph, materialIds, version),
  };
}

const typedArray = Object.getPrototypeOf(Uint8Array.prototype) as object;
function ownBytes(raw: Uint8Array, length: number): Uint8Array<ArrayBuffer> {
  requireThat(
    ArrayBuffer.isView(raw),
    "argument",
    "bytes",
    "expected Uint8Array input",
  );
  const read = (key: PropertyKey): unknown =>
    Reflect.apply(
      Object.getOwnPropertyDescriptor(typedArray, key)!.get!,
      raw,
      [],
    );
  requireThat(
    read(Symbol.toStringTag) === "Uint8Array",
    "argument",
    "bytes",
    "expected genuine Uint8Array storage",
  );
  const backing = read("buffer");
  try {
    Reflect.apply(
      Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "byteLength")!
        .get!,
      backing,
      [],
    );
  } catch {
    throw new AuthoredSceneError(
      "argument",
      "bytes",
      "expected nonshared ArrayBuffer storage",
    );
  }
  requireThat(
    read("byteLength") === length,
    "length",
    "$.snapshot.buffer.byteLength",
    "actual payload length differs from descriptor",
  );
  // Copy the view synchronously so caller mutation during digest cannot affect validation.
  return new Uint8Array(raw);
}

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const host = globalThis as typeof globalThis & {
    crypto?: {
      subtle?: {
        digest(name: "SHA-256", data: ArrayBuffer): Promise<ArrayBuffer>;
      };
    };
  };
  try {
    const result = await host.crypto?.subtle?.digest("SHA-256", bytes.buffer);
    if (result instanceof ArrayBuffer && result.byteLength === 32)
      return Array.from(new Uint8Array(result), (v) =>
        v.toString(16).padStart(2, "0"),
      ).join("");
  } catch {
    /* Use the portable capability diagnostic below. */
  }
  throw new AuthoredSceneError(
    "environment",
    "crypto.subtle",
    "SHA-256 Web Crypto capability is required",
  );
}

function component(
  view: DataView,
  layout: View,
  ordinal: number,
  c: number,
): number {
  const offset = layout.offset + ordinal * layout.stride + c * 4;
  return view.getFloat32(offset, true);
}
function sample3(view: DataView, layout: View, n: number): Vec3 {
  return [
    component(view, layout, n, 0),
    component(view, layout, n, 1),
    component(view, layout, n, 2),
  ];
}
function decodeLocalDelta(
  view: DataView,
  layout: View,
  ordinal: number,
  transform: Affine,
): Vec3 {
  return apply(transform, sample3(view, layout, ordinal), true);
}

function sample4(view: DataView, layout: View, n: number): Vec4 {
  return [...sample3(view, layout, n), component(view, layout, n, 3)];
}
function index(view: DataView, layout: View, n: number): number {
  const offset = layout.offset + n * layout.stride;
  return layout.type === "u16"
    ? view.getUint16(offset, true)
    : view.getUint32(offset, true);
}
function indices(view: DataView, layout: View, n: number): Vec3 {
  return [
    index(view, layout, n * 3),
    index(view, layout, n * 3 + 1),
    index(view, layout, n * 3 + 2),
  ];
}
// Every finite binary32 value is an integer multiple of 2**-149. Testing
// the integer cross product rejects exact collinearity even when subtracting
// coordinates of disparate scales first would leave a rounded nonzero cross.
function exactNoncollinear(
  contents: DataView,
  positions: View,
  face: Vec3,
  displacement?: View,
): boolean {
  const exact = (view: View, ordinal: number, axis: number) => {
    const word = contents.getUint32(
      view.offset + ordinal * view.stride + axis * 4,
      true,
    );
    const exponent = (word >>> 23) & 0xff;
    const fraction = word & 0x7fffff;
    const mantissa = exponent === 0 ? fraction : 0x800000 + fraction;
    const scaled = BigInt(mantissa) << BigInt(Math.max(0, exponent - 1));
    return word >>> 31 === 1 ? -scaled : scaled;
  };
  // Positions and shape-key displacements share the same binary32 integer
  // lattice. Add before differencing; an affine transform must not turn
  // an exactly degenerate source endpoint into a nonzero rounded triangle.
  const point = (ordinal: number, axis: number) =>
    exact(positions, ordinal, axis) +
    (displacement ? exact(displacement, ordinal, axis) : 0n);
  const edges = (other: number) =>
    [0, 1, 2].map((axis) => point(other, axis) - point(face[0], axis));
  const a = edges(face[1]),
    b = edges(face[2]);
  return (
    a[1]! * b[2]! !== a[2]! * b[1]! ||
    a[2]! * b[0]! !== a[0]! * b[2]! ||
    a[0]! * b[1]! !== a[1]! * b[0]!
  );
}
function normal(a: Affine, source: Vec3, path: string): Vec3 {
  const [x, y, z] = a.normalColumns;
  return direction(
    plus(plus(times(x, source[0]), times(y, source[1])), times(z, source[2])),
    path,
  );
}
function direction(value: Vec3, path: string): Vec3 {
  const magnitude = Math.hypot(...value);
  requireThat(
    Number.isFinite(magnitude) && magnitude > 0,
    "transform",
    path,
    "direction is not representable after transformation",
  );
  return [value[0] / magnitude, value[1] / magnitude, value[2] / magnitude];
}
function unit(vec: Vec3) {
  return Math.abs(Math.hypot(...vec) - 1) <= DIRECTION_TOLERANCE;
}
function verifyFinite(vector: readonly number[], path: string) {
  requireThat(
    vector.every(Number.isFinite),
    "nonfinite",
    path,
    "attribute contains a nonfinite value",
  );
}
function validateMesh(
  contents: DataView,
  transform: Affine,
  mesh: MeshLayout,
  path: string,
) {
  const v = mesh.views,
    p = path + ".views";
  const minimum = [Infinity, Infinity, Infinity];
  const maximum = [-Infinity, -Infinity, -Infinity];
  for (let n = 0; n < v.position.count; n++) {
    const position = sample3(contents, v.position, n);
    const nrm = sample3(contents, v.normal, n);
    const tangent = sample4(contents, v.tangent, n);
    const tex: Vec2 = [
      component(contents, v.uv, n, 0),
      component(contents, v.uv, n, 1),
    ];
    const color = sample4(contents, v.color, n);
    verifyFinite(position, p + ".position");
    verifyFinite(nrm, p + ".normal");
    verifyFinite(tangent, p + ".tangent");
    verifyFinite(tex, p + ".uv");
    verifyFinite(color, p + ".color");
    requireThat(
      color.every((word) => word >= 0 && word <= 1),
      "range",
      p + ".color",
      "linear color components must lie in [0,1]",
    );
    requireThat(
      unit(nrm),
      "normal",
      p + ".normal",
      "source normal must have unit length",
    );
    const tv = firstThree(tangent);
    requireThat(
      unit(tv) &&
        Math.abs(dot(nrm, tv)) <= DIRECTION_TOLERANCE &&
        (tangent[3] === -1 || tangent[3] === 1),
      "tangent",
      p + ".tangent",
      "expected unit perpendicular tangent and +/-1 handedness",
    );
    const localPoint = apply(transform, position);
    verifyFinite(localPoint, p + ".position");
    const localNormal = normal(transform, nrm, p + ".normal");
    const localTangent = direction(apply(transform, tv, true), p + ".tangent");
    requireThat(
      Math.abs(dot(localNormal, localTangent)) <= DIRECTION_TOLERANCE,
      "transform",
      p + ".tangent",
      "transformed tangent basis lost perpendicularity",
    );
    if (v.deltaPosition) {
      const delta = sample3(contents, v.deltaPosition, n);
      verifyFinite(delta, p + ".deltaPosition");
      const localDelta = decodeLocalDelta(
        contents,
        v.deltaPosition,
        n,
        transform,
      );
      verifyFinite(localDelta, p + ".deltaPosition");
      verifyFinite(plus(localPoint, localDelta), p + ".deltaPosition");
    }
    for (const j of [0, 1, 2] as const) {
      minimum[j] = Math.min(minimum[j]!, localPoint[j]);
      maximum[j] = Math.max(maximum[j]!, localPoint[j]);
    }
  }
  requireThat(
    minimum.every((x, i) => x === mesh.bounds.min[i]) &&
      maximum.every((x, i) => x === mesh.bounds.max[i]),
    "bounds",
    path + ".bounds",
    "bounds must match transformed REST float32 positions exactly",
  );
  for (let n = 0; n < v.indices.count / 3; n++) {
    const face = indices(contents, v.indices, n);
    requireThat(
      face.every((idx) => idx < v.position.count),
      "index-range",
      p + ".indices",
      "triangle index is outside the vertex range",
    );
    const a = sample3(contents, v.position, face[0]),
      b = sample3(contents, v.position, face[1]),
      c = sample3(contents, v.position, face[2]);
    const product = cross(minus(b, a), minus(c, a));
    requireThat(
      product.some((x) => x !== 0) &&
        exactNoncollinear(contents, v.position, face),
      "degenerate",
      p + ".indices",
      "undeclared degenerate source triangle",
    );
    const al = apply(transform, a),
      bl = apply(transform, b),
      cl = apply(transform, c);
    const winding = cross(minus(bl, al), minus(cl, al));
    requireThat(
      winding.every(Number.isFinite) && winding.some((x) => x !== 0),
      "degenerate",
      p + ".indices",
      "source transform collapses a triangle or exceeds numerical range",
    );
    for (const id of face) {
      const nrm = sample3(contents, v.normal, id);
      requireThat(
        dot(product, nrm) > 0 &&
          (transform.mirrored ? -1 : 1) *
            dot(winding, normal(transform, nrm, p + ".normal")) >
            0,
        "winding",
        p + ".indices",
        "triangle disagrees with declared CCW and transformed normals",
      );
    }
    if (v.deltaPosition) {
      const delta = v.deltaPosition;
      requireThat(
        exactNoncollinear(contents, v.position, face, delta),
        "degenerate",
        p + ".deltaPosition",
        "shape-key endpoint is an exactly degenerate source triangle",
      );
      // Match the two rounded values the decoded API actually returns.
      // Applying the affine to source rest + delta directly differs in binary64.
      const af = plus(
        al,
        decodeLocalDelta(contents, delta, face[0], transform),
      );
      const bf = plus(
        bl,
        decodeLocalDelta(contents, delta, face[1], transform),
      );
      const cf = plus(
        cl,
        decodeLocalDelta(contents, delta, face[2], transform),
      );
      const deformed = cross(minus(bf, af), minus(cf, af));
      requireThat(
        deformed.every(Number.isFinite) && deformed.some((x) => x !== 0),
        "degenerate",
        p + ".deltaPosition",
        "shape-key endpoint collapses a triangle",
      );
    }
  }
}

function freezeTree<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

async function validate(parsed: Parsed, source: Uint8Array) {
  const bytes = ownBytes(source, parsed.byteLength);
  requireThat(
    (await digest(bytes)) === parsed.sha256,
    "checksum",
    "$.snapshot.buffer.sha256",
    "payload SHA-256 mismatch",
  );
  const payload = new DataView(bytes.buffer);
  for (const [i, mesh] of parsed.meshes.entries())
    validateMesh(
      payload,
      parsed.transform,
      mesh,
      "$.snapshot.meshes[" + i + "]",
    );
  return { bytes, payload };
}

/** Validate the descriptor and payload. Mesh access reads a private copy in organ-local coordinates. */
export async function readScene(descriptorJson: string, input: Uint8Array) {
  const parsed = parse(descriptorJson);
  const { payload } = await validate(parsed, input);
  const summary: SceneSummary = freezeTree({
    schemaVersion: parsed.version,
    definitionId: parsed.definitionId,
    organIds: parsed.graph.nodes.map((n) => n.id),
    instanceIds: parsed.instanceIds.slice().sort(),
    meshIds: parsed.meshes.map((m) => m.id).sort(),
    materialIds: parsed.materialIds.slice().sort(),
    vertexCount: parsed.meshes.reduce(
      (sum, m) => sum + m.views.position.count,
      0,
    ),
    indexCount: parsed.meshes.reduce(
      (sum, m) => sum + m.views.indices.count,
      0,
    ),
    lengthUnit: "m",
    coordinateFrame: parsed.graph.coordinateFrame,
    bufferSha256: parsed.sha256,
  });
  const a = parsed.transform;
  const meshes = parsed.meshes.map(({ id, organId, materialId, views: v }) =>
    Object.freeze({
      id,
      organId,
      materialId,
      vertexCount: v.position.count,
      triangleCount: v.indices.count / 3,
      getVertex(ordinal: number) {
        const i = uint(ordinal, "vertex", 0, v.position.count - 1);
        const tangent = sample4(payload, v.tangent, i);
        return freezeTree({
          position: apply(a, sample3(payload, v.position, i)),
          normal: normal(a, sample3(payload, v.normal, i), "vertex.normal"),
          tangent: [
            ...direction(apply(a, firstThree(tangent), true), "vertex.tangent"),
            a.mirrored ? -tangent[3] : tangent[3],
          ] as Vec4,
          uv: [
            component(payload, v.uv, i, 0),
            component(payload, v.uv, i, 1),
          ] as Vec2,
          color: sample4(payload, v.color, i),
          ...(v.deltaPosition
            ? {
                deltaPosition: decodeLocalDelta(payload, v.deltaPosition, i, a),
              }
            : {}),
        });
      },
      getTriangle(ordinal: number): Vec3 {
        const face = indices(
          payload,
          v.indices,
          uint(ordinal, "triangle", 0, v.indices.count / 3 - 1),
        );
        return Object.freeze(a.mirrored ? [face[0], face[2], face[1]] : face);
      },
    }),
  );
  return Object.freeze({
    descriptor: freezeTree(parsed.d) as unknown as AuthoredSceneDescriptor,
    summary,
    meshes: Object.freeze(meshes),
  });
}

/** This one edge never tries to restore an evaluated-only historical mesh. */
export async function migrateScene(
  descriptorJson: string,
  input: Uint8Array,
  targetVersion: 2,
): Promise<AuthoredSceneMigration> {
  const parsed = parse(descriptorJson);
  requireThat(
    parsed.version === 1 && targetVersion === 2,
    "unsupported-edge",
    "$.schemaVersion",
    "only the authored /1 to /2 edge is supported",
  );
  const { bytes: old, payload } = await validate(parsed, input);
  const unsupported: { path: string; code: string }[] = parsed.legacy
    ? [LEGACY_UNSUPPORTED]
    : [];
  const instances = (parsed.d.instances as ObjectData[]).map(
    ({ id, frame, stage, bloom, growth, timeMs, poses }, i) => {
      const ms = timeMs as number;
      const timeSeconds = ms / 1_000;
      // Binary64 seconds need not exactly encode a decimal fraction. Require
      // recovery at the resolution of the old milliseconds, not exact decimals.
      if (Math.round(timeSeconds * 1_000) !== ms)
        unsupported.push({
          path: "$.instances[" + i + "].timeMs",
          code: "lossy-time",
        });
      return { id, frame, stage, bloom, growth, timeSeconds, poses };
    },
  );
  if (unsupported.length > 0)
    return Object.freeze({
      descriptor: null,
      bytes: null,
      unsupported: freezeTree(unsupported),
    });
  const size =
    parsed.byteLength +
    2 * parsed.meshes.reduce((acc, m) => acc + m.views.indices.count, 0);
  requireThat(
    size <= MAX_PAYLOAD,
    "layout",
    "$.snapshot.buffer.byteLength",
    "migrated payload exceeds the v2 bound",
  );
  const bytes = new Uint8Array(size),
    widened = new DataView(bytes.buffer);
  let cursor = 0;
  const snapshot = parsed.d.snapshot as ObjectData;
  const originalMeshes = snapshot.meshes as ObjectData[];
  const meshes = parsed.meshes.map((mesh, i) => {
    const base = originalMeshes[i]!;
    const oldViews = mesh.views;
    const newViews: ObjectData = {};
    for (const [name, layout] of Object.entries(oldViews) as [string, View][]) {
      if (name === "indices") {
        newViews[name] = { ...layout, type: "u32", offset: cursor, stride: 4 };
        for (let j = 0; j < layout.count; j++)
          widened.setUint32(cursor + 4 * j, index(payload, layout, j), true);
        cursor += 4 * layout.count;
      } else {
        newViews[name] = { ...layout, offset: cursor };
        const span = layout.count * layout.stride;
        bytes.set(old.subarray(layout.offset, layout.offset + span), cursor);
        cursor += span;
      }
    }
    return {
      id: base.id,
      organId: base.organId,
      materialId: mesh.materialId,
      bounds: base.bounds,
      motion: base.motion,
      views: newViews,
    };
  });
  const descriptor = freezeTree({
    ...parsed.d,
    schemaVersion: 2,
    instances,
    snapshot: {
      ...snapshot,
      meshes,
      buffer: {
        byteLength: bytes.length,
        sha256: await digest(bytes),
        littleEndian: true,
      },
    },
  });
  // Same compact wire serialization and UTF-16 budget as our reader.
  // Never return nominal success with a descriptor the reader would refuse.
  if (JSON.stringify(descriptor).length > MAX_DESCRIPTOR)
    return Object.freeze({
      descriptor: null,
      bytes: null,
      unsupported: freezeTree([{ path: "$", code: "output-budget" }]),
    });
  return Object.freeze({
    descriptor: descriptor as unknown as AuthoredSceneV2,
    bytes,
    unsupported: Object.freeze([] as const),
  });
}
