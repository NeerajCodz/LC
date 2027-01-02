import { cross, sub, type Vec } from "../rooted-fork/path.mjs";

type Points = Float64Array | Float32Array;
type Int = [bigint, bigint, bigint];
type Triangle = [number, number, number];
type Box = { lo: Vec; hi: Vec };
const subI = (a: Int, b: Int): Int => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dotI = (a: Int, b: Int) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossI = (a: Int, b: Int): Int => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function exactFace(vertices: Triangle, point: (v: number) => Int) {
  const p = vertices.map(point);
  const n = crossI(subI(p[1], p[0]), subI(p[2], p[0]));
  if (dotI(n, n) === 0n) throw new Error("Collapsed Borage bract contact candidate");
  const sides = p.map((a, i) => crossI(n, subI(p[(i + 1) % 3], a)));
  return {
    vertices,
    p,
    halfspaces(q: Int) {
      const h = dotI(n, subI(q, p[0]));
      return [h, -h, ...sides.map((s, i) => dotI(s, subI(q, p[i])))];
    },
  };
}

type ExactFace = ReturnType<typeof exactFace>;
function reaches(a: ExactFace, b: ExactFace) {
  // Clip each edge to the other triangle's plane and three side halfspaces,
  // with exact rational endpoints. Even coplanar overlap is forbidden outside
  // the actual shared vertex or edge (never a coordinate-only coincidence).
  const h = a.p.map(b.halfspaces);
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    const startShared = b.vertices.includes(a.vertices[i]);
    const endShared = b.vertices.includes(a.vertices[j]);
    if (startShared && endShared) continue;
    let lo = 0n, ld = 1n, hi = 1n, hd = 1n;
    for (let k = 0; k < 5; k++) {
      const g = h[i][k], f = h[j][k];
      if (g < 0n && f < 0n) {
        lo = 2n;
        ld = 1n;
        break;
      }
      if (g < 0n && -g * ld > lo * (f - g)) {
        lo = -g;
        ld = f - g;
      }
      if (f < 0n && g * hd < hi * (g - f)) {
        hi = g;
        hd = g - f;
      }
    }
    if (lo * hd > hi * ld || (startShared && hi === 0n) || (endShared && lo === ld)) continue;
    return true;
  }
  return false;
}

export function pointAt(p: Points, v: number): Vec {
  return [p[3 * v], p[3 * v + 1], p[3 * v + 2]];
}

export function verifyBractContacts(
  reference: Float64Array,
  emitted: Float32Array,
  index: Uint16Array | Uint32Array,
  faceIds: readonly string[],
  added: readonly number[],
) {
  const tri = (f: number): Triangle => [index[3 * f], index[3 * f + 1], index[3 * f + 2]];
  for (const f of added) {
    const [a, b, c] = tri(f);
    const normal = (p: Points) => cross(sub(pointAt(p, b), pointAt(p, a)), sub(pointAt(p, c), pointAt(p, a)));
    const x = normal(reference), y = normal(emitted);
    if (!(x[0] * y[0] + x[1] * y[1] + x[2] * y[2] > 0))
      throw new Error(`Collapsed or flipped Borage bract face: ${faceIds[f]}`);
  }

  const addedSet = new Set(added);
  for (const p of [reference, emitted]) {
    const points = new Map<number, Int>();
    const point = (v: number) => {
      let q = points.get(v);
      if (!q) {
        // Exact common dyadic lattice for the authored coordinate range. The
        // conversion refuses an off-lattice value rather than rounding it.
        const [x, y, z] = pointAt(p, v);
        q = [BigInt(x * 2 ** 128), BigInt(y * 2 ** 128), BigInt(z * 2 ** 128)];
        points.set(v, q);
      }
      return q;
    };
    function setBounds(f: number, { lo, hi }: Box) {
      const a = 3 * index[3 * f], b = 3 * index[3 * f + 1], c = 3 * index[3 * f + 2];
      for (let k = 0; k < 3; k++) {
        const u = p[a + k], v = p[b + k], w = p[c + k];
        lo[k] = Math.min(u, v, w);
        hi[k] = Math.max(u, v, w);
      }
    }
    const overlaps = (a: Box, b: Box) =>
      a.lo.every((x, k) => x <= b.hi[k] && b.lo[k] <= a.hi[k]);
    const patchBounds: Box = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
    const patch = added.map((f) => {
      const box: Box = { lo: [0, 0, 0], hi: [0, 0, 0] };
      setBounds(f, box);
      for (let k = 0; k < 3; k++) {
        patchBounds.lo[k] = Math.min(patchBounds.lo[k], box.lo[k]);
        patchBounds.hi[k] = Math.max(patchBounds.hi[k], box.hi[k]);
      }
      return { f, box, exact: exactFace(tri(f), point) };
    });
    function pair(a: (typeof patch)[number], f: number, b: ExactFace) {
      if (a.exact.vertices.every((v) => b.vertices.includes(v)) || reaches(a.exact, b) || reaches(b, a.exact))
        throw new Error(`Forbidden Borage bract contact (${p.constructor.name}): ${faceIds[a.f]} / ${faceIds[f]}`);
    }
    for (const [i, a] of patch.entries()) {
      for (let j = i + 1; j < patch.length; j++) {
        const b = patch[j];
        if (overlaps(a.box, b.box)) pair(a, b.f, b.exact);
      }
    }
    // Inherited/inherited pairs are unchanged. Every possible contact with the
    // graft (even an unrelated blossom) is admitted to the same narrow phase.
    const box: Box = { lo: [0, 0, 0], hi: [0, 0, 0] };
    for (let f = 0; f < faceIds.length; f++) {
      if (addedSet.has(f)) continue;
      setBounds(f, box);
      if (!overlaps(patchBounds, box)) continue;
      let exact: ExactFace | undefined;
      for (const a of patch) {
        if (overlaps(a.box, box)) pair(a, f, exact ??= exactFace(tri(f), point));
      }
    }
  }
}
