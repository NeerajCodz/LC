import { buildBorageSecondMaturePerianth } from "../second-mature-perianth/index.mjs";
import type { Vec } from "../rooted-fork/path.mjs";
import { openSecondFloor } from "./transplant.mjs";

const ns = "borage-original/cluster/2/gynoecium";
const baseOwner = ns + "/gynobase",
  styleOwner = ns + "/style",
  stigmaOwner = ns + "/stigma";
const count = 48,
  per = 12,
  turn = Math.PI / 18;
const ordinal = (k: number) => Math.floor(((k + per / 2) % count) / per);
const lobeId = (k: number) => ns + "/ovary/lobe/" + k;
const sectorOwner = (k: number) => lobeId(ordinal(k));
type Owner = string | ((i: number) => string);

// A series of valleys/crests folds into the insertion basin. The four
// individual changes in reach, height and width are original and fixed.
const profile = [
  [0.369, 0.407, 0.302, 0.396],
  [0.389, 0.503, 0.328, 0.529],
  [0.417, 0.612, 0.274, 0.568],
  [0.442, 0.706, 0.238, 0.523],
  [0.458, 0.76, 0.201, 0.42],
  [0.463, 0.737, 0.176, 0.368],
  [0.468, 0.716, 0.154, 0.322],
  [0.471, 0.69, 0.137, 0.282],
  [0.473, 0.663, 0.124, 0.247],
  [0.474, 0.634, 0.115, 0.213],
  [0.475, 0.603, 0.105, 0.182],
  [0.477, 0.573, 0.097, 0.155],
  [0.478, 0.545, 0.091, 0.133],
  [0.479, 0.518, 0.083, 0.105],
  [0.476, 0.495, 0.075, 0.086],
];
const variation = [
  [-0.012, -0.015, 2.16],
  [0.029, 0.006, 1.84],
  [-0.031, -0.034, 2.52],
  [0.01, -0.003, 2.32],
];

/** The original second mature gynoecium occupies only the previously
 * empty center of the corolla. It does not cap the throat or add locules. */
export function buildBorageSecondMatureGynoecium() {
  const prior = buildBorageSecondMaturePerianth(),
    base = openSecondFloor(prior);
  const { xyz, faceIds, faceOwners } = base;
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  vertexIds[base.retired] = stigmaOwner + "/v/tip";
  vertexOwners[base.retired] = stigmaOwner;
  const end = xyz(1.249, 0.051, 0.71);
  const points: Vec[] = [],
    indices: number[] = [];
  const start = vertexIds.length;
  const p = (i: number): Vec =>
    i === base.retired
      ? end
      : i >= start
        ? points[i - start]
        : [
            prior.referencePosition[3 * i],
            prior.referencePosition[3 * i + 1],
            prior.referencePosition[3 * i + 2],
          ];
  function vertex(owner: string, key: string, pos: Vec) {
    points.push(pos);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    indices.push(a, b, c);
    faceOwners.push(owner);
    faceIds.push(owner + "/f/" + key);
  }
  function d2(a: number, b: number) {
    const A = p(a),
      B = p(b);
    return (A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2;
  }
  function band(owner: Owner, key: string, a: number[], b: number[]) {
    const m = a.length,
      n = b.length,
      A = (i: number) => a[i % m],
      B = (i: number) => b[i % n];
    if (m === n) {
      for (let i = 0; i < m; i++) {
        const o = typeof owner === "string" ? owner : owner(i),
          k = key + "/" + i;
        if (d2(A(i), B(i + 1)) <= d2(A(i + 1), B(i))) {
          face(o, k + "/a", A(i), A(i + 1), B(i + 1));
          face(o, k + "/b", A(i), B(i + 1), B(i));
        } else {
          face(o, k + "/a", A(i), A(i + 1), B(i));
          face(o, k + "/b", A(i + 1), B(i + 1), B(i));
        }
      }
      return;
    }
    if (typeof owner !== "string")
      throw new Error("incompatible second-mature lobe rings");
    let i = 0,
      j = 0,
      k = 0;
    while (i < m || j < n) {
      if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) {
        face(owner, key + "/" + k++, A(i), A(i + 1), B(j));
        i++;
      } else {
        face(owner, key + "/" + k++, A(i), B(j + 1), B(j));
        j++;
      }
    }
  }
  function ring(
    owner: string,
    key: string,
    h: number,
    r: number,
    n: number,
    angle = 0,
    lean = 0,
  ) {
    return Array.from({ length: n }, (_, i) => {
      const a = angle + (2 * Math.PI * i) / n;
      const u = r * Math.cos(a) + lean * Math.cos(0.71),
        v = r * Math.sin(a) + lean * Math.sin(0.71);
      return vertex(
        owner,
        key + "/" + i,
        xyz(h, Math.hypot(u, v), Math.atan2(v, u)),
      );
    });
  }

  const collar = ring(baseOwner, "neck", 0.302, 0.331, 24);
  const seat = ring(baseOwner, "seat", 0.336, 0.319, count, turn / 2);
  band(baseOwner, "neck", base.rim, collar);
  band(baseOwner, "seat", collar, seat);
  let prev = seat;
  const ovary = profile.map(([vH, pH, vR, pR], i) => {
    const next = Array.from({ length: count }, (_, k) => {
      const a = (2 * Math.PI * k) / count;
      const [height, reach, power] = variation[ordinal(k)];
      const w = ((1 + Math.cos(4 * a)) / 2) ** power;
      const z = vH + (pH - vH + (height * (pH - 0.37)) / 0.39) * w;
      const r = vR + (pR - vR + (reach * (pR - 0.1)) / 0.468) * w;
      return vertex(
        sectorOwner(k),
        "ovary/" + i + "/" + k,
        xyz(z, r, a + turn),
      );
    });
    band(sectorOwner, "ovary/" + i, prev, next);
    prev = next;
    return next;
  });
  const insertion = ring(styleOwner, "insertion", 0.473, 0.067, count, turn);
  band(sectorOwner, "basin", prev, insertion);
  const lobes = Array.from({ length: 4 }, (_, k) => {
    const line = (j: number) => ovary.map((r) => r[(j + count) % count]);
    return {
      owner: lobeId(k),
      crest: line(k * per),
      saddles: [line(k * per - per / 2), line(k * per + per / 2)],
    };
  });

  const neck = ring(styleOwner, "neck", 0.498, 0.064, 24, turn, 0.002);
  band(styleOwner, "neck", insertion, neck);
  prev = neck;
  const style = [insertion, neck];
  for (let i = 1; i <= 13; i++) {
    const t = i / 13;
    const tilt = 0.002 + 0.044 * t * t * (3 - 2 * t);
    const next = ring(
      styleOwner,
      "shaft/" + i,
      0.498 + 0.612 * t,
      0.064 - 0.016 * t,
      24,
      turn,
      tilt,
    );
    band(styleOwner, "shaft/" + i, prev, next);
    style.push(next);
    prev = next;
  }
  const stigmaRings = [
    [1.129, 0.059, 0.047],
    [1.151, 0.078, 0.048],
    [1.171, 0.09, 0.049],
    [1.192, 0.084, 0.05],
    [1.213, 0.064, 0.0505],
    [1.233, 0.038, 0.051],
  ].map(([h, r, shift], i) => {
    const next = ring(stigmaOwner, "head/" + i, h, r, 24, turn, shift);
    band(stigmaOwner, "head/" + i, prev, next);
    prev = next;
    return next;
  });
  for (const [k, i] of prev.entries())
    face(stigmaOwner, "tip/" + k, base.retired, i, prev[(k + 1) % prev.length]);

  if (vertexIds.length > 65536)
    throw new RangeError("Borage second mature gynoecium exceeds Uint16");
  const referencePosition = new Float64Array(vertexIds.length * 3),
    position = new Float32Array(vertexIds.length * 3);
  referencePosition.set(prior.referencePosition);
  position.set(prior.position);
  const append = points.flat();
  for (const p of [referencePosition, position]) {
    p.set(end, 3 * base.retired);
    p.set(append, 3 * start);
  }
  const index = new Uint16Array(base.index.length + indices.length);
  index.set(base.index);
  index.set(indices, base.index.length);
  const { mountRim, frame, calyx, corolla } = prior.secondPerianth;
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    secondPerianth: { mountRim, frame, calyx, corolla },
    secondGynoecium: {
      floorRim: base.rim,
      lobes,
      style,
      stigma: { rings: stigmaRings, tip: base.retired },
    },
  };
}
