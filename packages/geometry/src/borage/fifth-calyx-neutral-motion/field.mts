import type { buildBorageFifthYoungAndroecium } from "../fifth-young-androecium/index.mjs";

export type FifthNeutralSource = ReturnType<
  typeof buildBorageFifthYoungAndroecium
>;
type V = [number, number, number];
export const calyx = "borage-original/cluster/5/calyx";
export const radiusUnit = 0.0085;
const O: V = [0.53, -0.04, 0.09],
  U: V = [0.1438703611927753, -0.32011205883432053, -0.936391792445402],
  N: V = [0.3201120588343208, -0.880308161794383, 0.350122564350038];
const V5: V = [
  N[1] * U[2] - N[2] * U[1],
  N[2] * U[0] - N[0] * U[2],
  N[0] * U[1] - N[1] * U[0],
];
const dot = (x: V, y: V) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
const peaks = [
  [-122.39, 24, 28, 0.033],
  [-58.35, 23, 29, 0.04],
  [4.37, 27, 29, 0.031],
  [78.49, 28, 31, 0.044],
  [158.83, 30, 23, 0.035],
] as const;
const rise = (v: number) => v * v * (3 - 2 * v);
const innerAmount = [0.82, 0.46, 0.16];
function check(ok: boolean, what: string): asserts ok {
  if (!ok) throw new Error("exact fifth neutral source " + what);
}
function exact(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    a instanceof Float64Array ||
    a instanceof Float32Array ||
    a instanceof Uint16Array
  ) {
    if (!(
      b instanceof Float64Array ||
      b instanceof Float32Array ||
      b instanceof Uint16Array
    ))
      return false;
    return (
      Object.getPrototypeOf(a) === Object.getPrototypeOf(b) &&
      a.length === b.length &&
      Object.keys(b).length === b.length &&
      a.every((v, k) => Object.is(v, b[k]))
    );
  }
  if (Array.isArray(a))
    return (
      Array.isArray(b) &&
      Object.getPrototypeOf(a) === Object.getPrototypeOf(b) &&
      a.length === b.length &&
      Object.keys(a).length === Object.keys(b).length &&
      a.every((v, k) => Object.hasOwn(b, k) && exact(v, b[k]))
    );
  if (
    a === null ||
    b === null ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)
  )
    return false;
  const keys = Object.keys(a) as (keyof typeof a)[];
  return (
    Object.keys(b).length === keys.length &&
    keys.every((k) => Object.hasOwn(b, k) && exact(a[k], b[k]))
  );
}
/** Use only the exact immutable authority as the input to the field.
 * An optional caller receipt is compared, never used as geometry. */
export function checkReceipt(
  authority: FifthNeutralSource,
  receipt: FifthNeutralSource,
) {
  check(
    exact(authority, receipt),
    "identity or held bytes differ from the accepted donor",
  );
}
function gain(theta: number) {
  let g = 0.004,
    visited = 0;
  for (const [center, left, right, A] of peaks) {
    const d = ((theta - center + 540) % 360) - 180,
      s = d / (d < 0 ? left : right);
    if (Math.abs(s) < 1) {
      g += A * (1 - s * s) ** 2;
      visited++;
    }
  }
  check(visited <= 1 && g >= 0.004 && g <= 0.048, "compact sectors");
  return g;
}
function endpoint(reference: Float64Array, i: number, w: number): V {
  const p: V = [reference[3 * i], reference[3 * i + 1], reference[3 * i + 2]];
  const d: V = [
      (p[0] - O[0]) / radiusUnit,
      (p[1] - O[1]) / radiusUnit,
      (p[2] - O[2]) / radiusUnit,
    ],
    x = dot(d, U),
    y = dot(d, V5),
    r = Math.hypot(x, y);
  check(r > 0.145 && Number.isFinite(r), "distal polar domain");
  const beta = (Math.atan2(y, x) * 180) / Math.PI;
  const length = radiusUnit * w * gain(beta);
  const at = (j: number) => p[j] + length * ((x * U[j] + y * V5[j]) / r);
  return [at(0), at(1), at(2)];
}
/** A single source-specific field. The two 48-point collars remain
 * material on the same indexed skin, not a restitched morph boundary. */
export function compileFifthNeutralField(m: FifthNeutralSource) {
  const t = m.upperCyme.branches[0]?.tip,
    stage = m.youngBudFifth,
    included = m.fifthIncludedCorolla;
  check(
    t?.id === "borage-preview/cluster/5" &&
      t.kind === "young" &&
      t.scale === 0.48 &&
      t.delay === 0.12 &&
      t.nod === 0.014 &&
      stage.sourceClusterId === t.id &&
      stage.sourceStalkId === "borage-preview/stalk/5" &&
      included.sourceClusterId === t.id &&
      included.mount.outer.length === 24 &&
      included.mount.inner.length === 24 &&
      stage.floor.center === 25352 &&
      m.sixthYoungBud.proofFloor.center === 25929 &&
      m.fifthYoungAndroecium?.sourceClusterId === t.id &&
      m.fifthYoungAndroecium?.stamens.length === 5 &&
      m.sixthYoungPads?.pads.length === 5 &&
      !("fifth" in m.ports) &&
      !("sixth" in m.ports),
    "stage, floor or absent young graft",
  );
  check(
    m.index instanceof Uint16Array &&
      m.referencePosition instanceof Float64Array &&
      m.position instanceof Float32Array &&
      m.faceIds.length === 93980 &&
      m.vertexIds.length === 46992 &&
      m.index.length === 3 * m.faceIds.length &&
      m.faceOwners.length === m.faceIds.length &&
      m.position.length === 3 * m.vertexIds.length &&
      m.referencePosition.length === m.position.length &&
      m.vertexOwners.length === m.vertexIds.length &&
      m.referencePosition.every(
        (v, j) =>
          Number.isFinite(v) &&
          Math.abs(v) < 0.671 &&
          Object.is(Math.fround(v), m.position[j]),
      ),
    "numeric frame",
  );
  const lookup = new Map(m.vertexIds.map((id, i) => [id, i])),
    selected = new Map<number, V>(),
    pins = new Set<number>();
  check(
    lookup.size === m.vertexIds.length &&
      new Set(m.faceIds).size === m.faceIds.length,
    "duplicate identity",
  );
  for (const [name, rows, indices, anchor] of [
    ["outer", stage.outer, [11, 12, 13, 14, 15, 16, 17], 10],
    ["inner", stage.inner, [0, 1, 2], 3],
  ] as const) {
    for (const k of [anchor, ...indices]) {
      const ring = rows[k];
      check(ring?.length === 48 && new Set(ring).size === 48, "row identity");
      for (const [j, i] of ring.entries()) {
        check(
          lookup.get(calyx + "/v/" + name + "/" + k + "/" + j) === i &&
            m.vertexOwners[i] === calyx &&
            !selected.has(i) &&
            !pins.has(i),
          "owner or collar identity",
        );
        if (k === anchor) {
          pins.add(i);
          continue;
        }
        const w = name === "outer" ? rise((k - 10) / 7) : innerAmount[k];
        const p = endpoint(m.referencePosition, i, w);
        check(
          p.every((v) => Number.isFinite(v) && Math.abs(v) < 0.671),
          "endpoint bound",
        );
        selected.set(i, p);
      }
    }
  }
  let active = 0;
  const joined = new Set<number>();
  for (const [f, id] of m.faceIds.entries()) {
    const q = m.index.subarray(3 * f, 3 * f + 3);
    if (!q.some((i) => selected.has(i))) continue;
    check(
      m.faceOwners[f] === calyx && id.startsWith(calyx + "/f/"),
      "foreign affected face",
    );
    active++;
    for (const i of q)
      if (!selected.has(i)) {
        check(pins.has(i), "unselected neighbor");
        joined.add(i);
      }
  }
  check(
    active === 1056 &&
      selected.size === 480 &&
      pins.size === 96 &&
      joined.size === 96,
    "distal support or stationary collars",
  );
  return selected;
}
