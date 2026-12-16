import { buildBorageBasalLeaf } from "../basal-leaf/index.mjs";
import type { Vec } from "../rooted-fork/path.mjs";
import { openMatureEnd } from "./transplant.mjs";

const ns = "borage-original/cluster/2/";
const receptacle = ns + "receptacle",
  calyxOwner = ns + "calyx",
  tube = ns + "corolla/tube";
const sectors = 60,
  pitch = 12,
  half = 2;
const phase = (i: number) => (2 * Math.PI * i) / sectors;
const wrap = (i: number) => (i + sectors) % sectors;

// Individual original distal profiles, not derivatives of cluster/1.
// Crown height, radial flare and axial/tangential variation for each sepal.
const sepals = [
  [3.27, 0.57, 0.29, -0.5],
  [3.72, 0.42, 0.24, 0.53],
  [3.46, 0.61, 0.22, -0.22],
  [3.81, 0.51, 0.27, 0.42],
  [3.51, 0.46, 0.2, -0.36],
];
// Reach, rim taper, lift, tip drop, crown camber, and signed skew.
const petals = [
  [4.19, 0.72, 0.18, 0.18, 0.06, -0.53],
  [4.48, 0.81, 0.09, 0.17, 0.15, 0.36],
  [4.34, 0.76, 0.24, 0.19, 0.035, -0.27],
  [4.57, 0.79, 0.11, 0.13, 0.18, 0.54],
  [4.25, 0.68, 0.16, 0.22, 0.105, -0.35],
];
const sepalStations = [
  0.09, 0.18, 0.27, 0.36, 0.45, 0.54, 0.63, 0.72, 0.8, 0.87, 0.925, 0.96, 0.984,
  1,
];
const petalStations = [
  0.055, 0.11, 0.165, 0.22, 0.275, 0.33, 0.385, 0.44, 0.495, 0.55, 0.61, 0.67,
  0.73, 0.79, 0.845, 0.895, 0.935, 0.96, 0.98, 1,
];

type Coordinates = (ordinal: number, t: number, across: number) => [Vec, Vec];

/** Static original mature perianth at cluster 2, not a staged clone.
 * The floor is a recessed tissue proof boundary for later insertions. */
export function buildBorageSecondMaturePerianth() {
  const prior = buildBorageBasalLeaf(),
    splice = openMatureEnd(prior);
  const { xyz, faceIds, faceOwners } = splice;
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  vertexIds[splice.retired] = receptacle + "/v/proof-floor-center";
  vertexOwners[splice.retired] = receptacle;
  const floorPosition = xyz(0.262, 0, 0),
    offset = vertexIds.length;
  const points: Vec[] = [],
    indices: number[] = [];
  function p(i: number): Vec {
    if (i === splice.retired) return floorPosition;
    if (i >= offset) return points[i - offset];
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function vertex(owner: string, key: string, p: Vec) {
    points.push(p);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, i: number, j: number, k: number) {
    indices.push(i, j, k);
    faceOwners.push(owner);
    faceIds.push(owner + "/f/" + key);
  }
  function d2(a: number, b: number) {
    const x = p(a),
      y = p(b);
    return (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2;
  }
  function band(
    owner: string,
    key: string,
    a: number[],
    b: number[],
    closed: boolean,
    reverse = false,
  ) {
    const m = a.length - (closed ? 0 : 1),
      n = b.length - (closed ? 0 : 1);
    const at = (k: number) => a[k % a.length],
      bt = (k: number) => b[k % b.length];
    let f = 0;
    const out = (x: number, y: number, z: number) =>
      face(owner, key + "/" + f++, x, reverse ? z : y, reverse ? y : z);
    if (m === n) {
      for (let i = 0; i < m; i++) {
        if (d2(at(i), bt(i + 1)) <= d2(at(i + 1), bt(i))) {
          out(at(i), at(i + 1), bt(i + 1));
          out(at(i), bt(i + 1), bt(i));
        } else {
          out(at(i), at(i + 1), bt(i));
          out(at(i + 1), bt(i + 1), bt(i));
        }
      }
      return;
    }
    let i = 0,
      j = 0;
    while (i < m || j < n) {
      if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) {
        out(at(i), at(i + 1), bt(j));
        i++;
      } else {
        out(at(i), bt(j + 1), bt(j));
        j++;
      }
    }
  }
  function ring(owner: string, key: string, h: number, r: number, n: number) {
    return Array.from({ length: n }, (_, k) =>
      vertex(owner, key + "/" + k, xyz(h, r, (2 * Math.PI * k) / n)),
    );
  }
  function wall(
    owner: string,
    key: string,
    from: number[],
    rows: [number, number, number][],
    reverse = false,
  ) {
    let a = from;
    for (const [i, [h, r, n]] of rows.entries()) {
      const next = ring(owner, key + "/" + i, h, r, n);
      band(owner, key + "/" + i, a, next, true, reverse);
      a = next;
    }
    return a;
  }

  // The whorl is a single solid skin folded over every free edge. The
  // valleys continue to the adjoining wall instead of capping a tube.
  function whorl(
    owner: string,
    prefix: string,
    at: number,
    outer: number[],
    inner: number[],
    stamps: number[],
    evaluate: Coordinates,
    names: [string, string],
  ) {
    return Array.from({ length: 5 }, (_, k) => {
      const id = prefix + k,
        mid = at + pitch * k;
      const foot = Array.from({ length: 2 * half + 1 }, (_, i) =>
        wrap(mid + i - half),
      );
      const outside = [foot.map((i) => outer[i])],
        inside = [foot.map((i) => inner[i])];
      for (const [i, t] of stamps.entries()) {
        const a: number[] = [],
          b: number[] = [];
        for (let j = 0; j <= 4; j++) {
          const [x, y] = evaluate(k, t, j / 2 - 1);
          a.push(vertex(id, names[0] + "/" + i + "/" + j, x));
          b.push(vertex(id, names[1] + "/" + i + "/" + j, y));
        }
        band(id, names[0] + "/" + i, outside[i], a, false);
        band(id, names[1] + "/" + i, inside[i], b, false, true);
        outside.push(a);
        inside.push(b);
      }
      const left = (r: number[][]) => r.map((q) => q[0]),
        right = (r: number[][]) => r.map((q) => q[q.length - 1]);
      band(id, "edge/left", left(outside), left(inside), false);
      band(id, "edge/right", right(outside), right(inside), false, true);
      band(
        id,
        "edge/tip",
        outside[outside.length - 1],
        inside[inside.length - 1],
        false,
      );
      const valley = Array.from({ length: pitch - 2 * half + 1 }, (_, i) =>
        wrap(mid + i + half),
      );
      band(
        owner,
        "valley/" + k,
        valley.map((i) => outer[i]),
        valley.map((i) => inner[i]),
        false,
      );
      return { owner: id, outside, inside };
    });
  }

  const neck = wall(receptacle, "neck", splice.rim, [[0.19, 1.1, 36]]);
  const calyxOutside = wall(calyxOwner, "outer", neck, [
    [0.37, 1.25, 48],
    [0.55, 1.42, 60],
    [0.78, 1.51, 60],
  ]);
  const shoulder = ring(calyxOwner, "inner-shoulder", 0.56, 1.1, 60);
  const calyxInside = wall(
    calyxOwner,
    "inner",
    shoulder,
    [
      [0.66, 1.225, 60],
      [0.78, 1.33, 60],
    ],
    true,
  );
  const sepalParts = whorl(
    calyxOwner,
    ns + "sepal/",
    0,
    calyxOutside,
    calyxInside,
    sepalStations,
    (k, t, q) => {
      const [crest, flare, narrow, skew] = sepals[k];
      const a =
        phase(pitch * k) +
        phase(half) * (1 - (0.79 + narrow * 0.25) * t * t) * q +
        ((skew * Math.PI) / 180) * t * t;
      const h =
        0.78 +
        (crest - 0.78) * t +
        0.028 * Math.sin(Math.PI * t) * (1 - q * q) -
        0.045 * t * t * q * q;
      const r =
        1.51 +
        flare * t +
        0.155 * t * t +
        0.046 * Math.sin(Math.PI * t) * (1 - q * q);
      const depth = 0.18 - 0.07 * t;
      return [xyz(h, r, a), xyz(h, r - depth, a)];
    },
    ["outer", "inner"],
  ).map(({ owner, outside, inside }) => ({
    owner,
    outer: outside,
    inner: inside,
  }));

  const outerRim = wall(tube, "outer", shoulder, [
    [0.72, 1.02, 60],
    [0.88, 0.984, 60],
    [1.04, 0.948, 60],
    [1.2, 0.918, 60],
  ]);
  const floor = ring(receptacle, "proof-floor-rim", 0.283, 0.34, 24);
  for (const [k, i] of floor.entries())
    face(
      receptacle,
      "proof-floor/" + k,
      splice.retired,
      i,
      floor[(k + 1) % floor.length],
    );
  const throatBase = wall(
    receptacle,
    "bowl",
    floor,
    [
      [0.31, 0.51, 36],
      [0.355, 0.684, 60],
    ],
    true,
  );
  const innerRim = wall(
    tube,
    "inner",
    throatBase,
    [
      [0.54, 0.733, 60],
      [0.74, 0.759, 60],
      [0.93, 0.783, 60],
      [1.12, 0.803, 60],
      [1.33, 0.82, 60],
    ],
    true,
  );
  const petalParts = whorl(
    tube,
    ns + "corolla/petal/",
    pitch / 2,
    outerRim,
    innerRim,
    petalStations,
    (k, t, q) => {
      const [reach, taper, rise, drop, camber, skew] = petals[k];
      const a =
        phase(pitch * k + pitch / 2) +
        phase(half) * (1 - taper * t ** 4) * q +
        ((skew * Math.PI) / 180) * t * t;
      const z =
        1.265 +
        rise * t -
        drop * t * t +
        camber * Math.sin(Math.PI * t) * (1 - q * q) +
        0.03 * t * t * q * q;
      const depth = 0.13 - 0.045 * t,
        rounding = (0.075 + 0.012 * k) * t ** 4 * q * q;
      return [
        xyz(z - depth / 2, 0.918 + (reach - 0.918) * t - rounding, a),
        xyz(z + depth / 2, 0.82 + (reach - 0.82) * t - rounding, a),
      ];
    },
    ["back", "top"],
  ).map(({ owner, outside, inside }) => ({
    owner,
    back: outside,
    top: inside,
  }));

  if (vertexIds.length > 65536)
    throw new RangeError("Borage second perianth exceeds Uint16");
  const referencePosition = new Float64Array(vertexIds.length * 3),
    position = new Float32Array(vertexIds.length * 3);
  referencePosition.set(prior.referencePosition);
  position.set(prior.position);
  const append = points.flat();
  for (const p of [referencePosition, position]) {
    p.set(floorPosition, 3 * splice.retired);
    p.set(append, 3 * offset);
  }
  const index = new Uint16Array(splice.index.length + indices.length);
  index.set(splice.index);
  index.set(indices, splice.index.length);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    ports: { base: prior.ports.base, continuation: prior.ports.continuation },
    secondPerianth: {
      mountRim: splice.rim,
      frame: splice.frame,
      calyx: { sepals: sepalParts },
      corolla: { petals: petalParts, outerRim, innerRim },
      proofFloor: { center: splice.retired, rim: floor },
    },
  };
}
