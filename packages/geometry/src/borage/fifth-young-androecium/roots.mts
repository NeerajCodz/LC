import { buildBorageSixthYoungPads } from "../sixth-young-pads/index.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";
import type { Vec } from "../rooted-fork/path.mjs";

export type Host = ReturnType<typeof buildBorageSixthYoungPads>;
export const own = "borage-original/cluster/5/young-androecium/";
const wall = "borage-original/cluster/5/young-corolla/return";
export const growth = 5 * 103;
const starts = [0, 10, 20, 30, 39];

function requirePin(value: boolean, what: string): asserts value {
  if (!value) throw new Error("Wrong fifth stamen " + what);
}
// Compare nested lineage, ownership and placements without rounding numbers
// through text. Only the explicit face handles may follow re-ordered slots.
function equal(x: unknown, y: unknown): boolean {
  if (Object.is(x, y)) return true;
  if (
    !x ||
    !y ||
    typeof x !== "object" ||
    typeof y !== "object" ||
    Array.isArray(x) !== Array.isArray(y)
  )
    return false;
  if (Array.isArray(y) && (!Array.isArray(x) || x.length !== y.length))
    return false;
  const keys = Object.keys(y);
  return (
    keys.length === Object.keys(x).length &&
    keys.every(
      (k) =>
        Object.hasOwn(x, k) &&
        equal(x[k as keyof typeof x], y[k as keyof typeof y]),
    )
  );
}
function verifySource(m: Host, faces: Map<string, number>) {
  const source = buildBorageSixthYoungPads();
  requirePin(
    m.vertexIds.length === source.vertexIds.length &&
      m.faceIds.length === source.faceIds.length,
    "source size",
  );
  for (const [i, id] of source.vertexIds.entries()) {
    requirePin(
      m.vertexIds[i] === id && m.vertexOwners[i] === source.vertexOwners[i],
      "vertex ID or owner",
    );
    for (let k = 3 * i; k < 3 * i + 3; k++)
      requirePin(
        Object.is(m.referencePosition[k], source.referencePosition[k]),
        "point pin",
      );
  }
  for (const [i, id] of source.faceIds.entries()) {
    const f = faces.get(id);
    requirePin(
      f !== undefined && m.faceOwners[f] === source.faceOwners[i],
      "face ID or owner",
    );
    for (let k = 0; k < 3; k++)
      requirePin(
        m.index[3 * f + k] === source.index[3 * i + k],
        "ordered triangle",
      );
  }
  const mesh = new Set([
    "index",
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
    "position",
    "referencePosition",
  ]);
  const firstFace = faces.get(source.faceIds[source.upperCyme.firstFace]);
  requirePin(m.upperCyme.firstFace === firstFace, "upper anchor");
  const lineage = {
    ...m,
    upperCyme: { ...m.upperCyme, firstFace: source.upperCyme.firstFace },
  };
  requirePin(
    Object.keys(m).length === Object.keys(source).length,
    "unexpected metadata",
  );
  for (const key of Object.keys(source) as (keyof Host)[])
    if (!mesh.has(key))
      requirePin(equal(lineage[key], source[key]), "source lineage: " + key);
}

// Signed, six-edge cuts between the actual included folds. Never seat on
// the central proof floor, a calyx cap, or the other young head.
export function fifthRoots(input?: Host) {
  const m = input === undefined ? buildBorageSixthYoungPads() : input;
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  checkCapacity(nv + growth);
  requirePin(
    m.referencePosition instanceof Float64Array &&
      m.position instanceof Float32Array &&
      m.index instanceof Uint16Array &&
      m.referencePosition.length === 3 * nv &&
      m.position.length === 3 * nv &&
      m.vertexOwners.length === nv &&
      m.index.length === 3 * nf &&
      m.faceOwners.length === nf &&
      !("fifthYoungAndroecium" in m) &&
      !!m.ports &&
      m.sixthYoungPads?.pads?.length === 5 &&
      !("fifth" in m.ports) &&
      !("sixth" in m.ports) &&
      m.upperCyme?.branches?.[0]?.tip?.kind === "young" &&
      m.fifthIncludedCorolla?.sourceClusterId ===
        m.youngBudFifth?.sourceClusterId &&
      m.fifthIncludedCorolla?.inner?.length === 9,
    "layout or stage",
  );
  for (let i = 0; i < 3 * nv; i++)
    checkPoint(m.referencePosition[i], m.position[i]);
  const faces = new Map(m.faceIds.map((id, f) => [id, f]));
  requirePin(
    faces.size === nf && new Set(m.vertexIds).size === nv,
    "duplicate ID",
  );
  function pin(r: number, k: number) {
    const s = (k + 48) % 48,
      row = m.fifthIncludedCorolla.inner[r];
    requirePin(
      row?.length === 48 &&
        m.vertexIds[row[s]] === wall + "/v/row/" + r + "/" + s &&
        m.vertexOwners[row[s]] === wall,
      "return phase",
    );
    return row[s];
  }
  function exact(b: number, j: number, q: Vec) {
    const f = faces.get(wall + "/f/band/" + b + "/" + ((j + 96) % 96));
    requirePin(
      f !== undefined &&
        m.faceOwners[f] === wall &&
        q.every((x, k) => m.index[3 * f + k] === x),
      "return cut or reverse mate",
    );
    return f;
  }
  const sites = starts.map((j, k) => {
    const rim = [
      pin(7, j),
      pin(7, j + 1),
      pin(7, j + 2),
      pin(6, j + 2),
      pin(6, j + 1),
      pin(6, j),
    ];
    const [a, b, c, d, e, f] = rim,
      t = 2 * j;
    // Old diagonals differ at the third and fourth roots.
    const triangles: Vec[] = [
      [a, b, k === 3 ? e : f],
      [k === 3 ? a : b, e, f],
      [b, c, k === 2 ? e : d],
      [k === 2 ? c : b, d, e],
    ];
    const slots = triangles.map((q, i) => exact(6, t + i, q));
    exact(7, t + 1, [pin(8, j + (k === 3 ? 0 : 1)), b, a]);
    exact(7, t + 3, [pin(8, j + (k === 2 ? 2 : 1)), c, b]);
    exact(6, t + 5, [c, pin(6, j + 3), d]);
    exact(5, t + 2, [e, d, pin(5, j + 2)]);
    exact(5, t, [f, e, pin(5, j + (k === 2 || k === 3 ? 1 : 0))]);
    exact(6, t - 1, [a, f, pin(6, j - 1)]);
    return { rim, triangles, slots };
  });
  if (input !== undefined) verifySource(m, faces);
  return { m, sites };
}
