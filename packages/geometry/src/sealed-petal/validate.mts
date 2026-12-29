import {
  describe,
  reject,
  separation,
  trianglesOf,
  type Description,
  type Petal,
} from "./grid.mjs";
import { inspectFaces } from "./normals.mjs";

function checkDescriptor(
  m: Description,
  actual: unknown,
  expected: unknown,
  path: string,
) {
  if (expected === null || typeof expected !== "object") {
    if (!Object.is(actual, expected))
      reject(m, path + ": inconsistent metadata");
    return;
  }
  if (
    !actual ||
    typeof actual !== "object" ||
    Array.isArray(actual) !== Array.isArray(expected) ||
    Object.getPrototypeOf(actual) !== Object.getPrototypeOf(expected) ||
    (Array.isArray(actual) &&
      Array.isArray(expected) &&
      actual.length !== expected.length) ||
    Reflect.ownKeys(actual).length !== Reflect.ownKeys(expected).length
  )
    reject(m, path + ": incorrect metadata shape");
  for (const [k, v] of Object.entries(expected)) {
    const property = Object.getOwnPropertyDescriptor(actual, k);
    if (!property?.enumerable || !("value" in property))
      reject(m, path + "." + k + ": missing own field");
    checkDescriptor(m, property.value, v, path + "." + k);
  }
}

function checkStorage(p: Petal, m: Description) {
  const seen = new Set<ArrayBufferLike>();
  for (const key of [
    "index",
    "position",
    "normal",
    "foldedPosition",
    "foldedNormal",
    "color",
    "uv",
  ] as const) {
    const view = p[key];
    const expected =
      key === "index"
        ? m.vertices > 65535
          ? Uint32Array
          : Uint16Array
        : Float32Array;
    const length =
      key === "index" ? 3 * m.triangles : (key === "uv" ? 2 : 3) * m.vertices;
    if (
      !ArrayBuffer.isView(view) ||
      Object.getPrototypeOf(view) !== expected.prototype ||
      view.length !== length ||
      view.byteOffset !== 0 ||
      !(view.buffer instanceof ArrayBuffer) ||
      view.buffer.byteLength !== view.byteLength ||
      seen.has(view.buffer) ||
      ("resizable" in view.buffer && view.buffer.resizable)
    )
      reject(m, key + ": wrong layout or aliased storage");
    seen.add(view.buffer);
    for (let i = 0; i < length; i++)
      if (!Number.isFinite(view[i]))
        reject(m, key + "[" + i + "]: nonfinite scalar");
  }
  // Exact connectivity fixes component count, paired edge orientation, vertex
  // links, rim closure and correspondence. Reject even a plausible re-index.
  const index = trianglesOf(m);
  for (let i = 0; i < index.length; i++)
    if (index[i] !== p.index[i])
      reject(m, "index[" + i + "]: changed topology");
  const half = m.vertices / 2,
    stride = m.columns + 1;
  for (let i = 0; i < m.vertices; i++) {
    const site = i % half,
      u = (site % stride) / m.columns,
      v = Math.floor(site / stride) / m.rows;
    if (p.uv[2 * i] !== Math.fround(u) || p.uv[2 * i + 1] !== Math.fround(v))
      reject(m, "uv site " + i + ": correspondence");
    for (let k = 0; k < 3; k++) {
      const c = p.color[3 * i + k]!;
      if (c < 0 || c > 1 || c !== p.color[3 * site + k])
        reject(m, "color site " + i + ": inconsistent linear RGB");
    }
  }
}
function checkEndpoint(p: Petal, folded: boolean) {
  const m = p.metadata,
    label = folded ? "folded" : "open",
    key = folded ? "foldedNormal" : "normal";
  const values = folded ? p.foldedPosition : p.position;
  const expected = new Float32Array(values.length);
  inspectFaces(m, values, p.index, label, expected);
  for (let i = 0; i < expected.length; i++)
    if (!Object.is(p[key][i], expected[i]))
      reject(m, key + "[" + i + "]: inconsistent direction");

  // Compare the requested distance against what survived the final F32 writes.
  // A large coordinate must not silently erase thickness at a shoulder or tip.
  const half = m.vertices / 2;
  for (let site = 0; site < half; site++) {
    let square = 0,
      max = 0;
    for (let k = 0; k < 3; k++) {
      const a = values[site * 3 + k]!,
        b = values[(site + half) * 3 + k]!;
      max = Math.max(max, Math.abs(a), Math.abs(b));
      square += (a - b) ** 2;
    }
    const actual = Math.sqrt(square),
      target = separation(m, site);
    const limit = Math.min(target * 0.01, target * 1e-6 + max * 3e-7);
    if (!(actual > 0) || Math.abs(actual - target) > limit)
      reject(
        m,
        label + " thickness site " + site + ": unrepresentable separation",
      );
  }
}
function blend(p: Petal, weight: number) {
  const m = p.metadata;
  const position = new Float64Array(p.position.length);
  const normal = new Float64Array(p.position.length);
  const atFoldedEndpoint = weight === 1;
  for (let i = 0; i < position.length; i += 3) {
    let norm2 = 0;
    for (let k = i; k < i + 3; k++) {
      // Subtracting a much larger open coordinate can erase the folded value.
      if (atFoldedEndpoint) {
        position[k] = p.foldedPosition[k]!;
      } else {
        const a = p.position[k]!;
        position[k] = a + weight * (p.foldedPosition[k]! - a);
      }
      const b = p.normal[k]!;
      normal[k] = b + weight * (p.foldedNormal[k]! - b);
      norm2 += normal[k]! ** 2;
    }
    if (!(norm2 > 1e-24))
      reject(m, "weight " + weight + " normal " + i / 3 + ": undefined blend");
    const scale = 1 / Math.sqrt(norm2);
    for (let k = i; k < i + 3; k++) normal[k] = normal[k]! * scale;
  }
  inspectFaces(m, position, p.index, "weight " + weight, null);
  return { position, normal };
}

/** Revalidate an evaluated, mutable buffer payload, not arbitrary JSON or an
 * authenticity seal. Invalid layouts, endpoint normals or sampled poses fail.
 * This does not claim continuous-time contact, self-intersection or UV safety. */
export function assertPetal(p: Petal) {
  const m = p.metadata;
  const descriptor = describe(m, m);
  const fields = [
    "metadata",
    "position",
    "normal",
    "color",
    "uv",
    "foldedPosition",
    "foldedNormal",
    "index",
  ];
  if (
    Reflect.ownKeys(p).length !== fields.length ||
    !fields.every((k) => Object.hasOwn(p, k))
  )
    reject(m, "layout: expected only seven owned views plus metadata");
  checkDescriptor(m, m, descriptor, "metadata");
  checkStorage(p, m);
  checkEndpoint(p, false);
  checkEndpoint(p, true);
  for (const weight of [0.25, 0.5, 0.75]) blend(p, weight);
}

/** CPU comparison, not a render-loop primitive. Weight 0 = open, 1 = folded.
 * Weight endpoint directions before normalizing; never re-sample a new spline. */
export function evaluatePetalPose(p: Petal, weight: number) {
  if (!Number.isFinite(weight) || weight < 0 || weight > 1)
    reject(p.metadata, "weight outside [0,1]");
  assertPetal(p);
  return blend(p, weight);
}
