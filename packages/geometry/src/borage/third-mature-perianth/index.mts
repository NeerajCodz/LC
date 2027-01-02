import { buildBorageMiddleCymeBranches } from "../middle-cyme-branches/index.mjs";
import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import { compactPetal, evertedSepal } from "./profiles.mjs";
import { openThirdMatureEnd } from "./transplant.mjs";

const ns = "borage-original/cluster/3/",
  receptacle = ns + "receptacle",
  calyx = ns + "calyx",
  tube = ns + "corolla/tube";
const sectors = 60,
  pitch = 12,
  half = 2;
const wrap = (i: number) => (i + sectors) % sectors;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sepalStations = [
  0.08, 0.16, 0.25, 0.34, 0.43, 0.51, 0.6, 0.69, 0.77, 0.84, 0.89, 0.924, 0.952,
  0.976, 1,
];
const petalStations = [
  0.058, 0.116, 0.174, 0.232, 0.29, 0.35, 0.41, 0.47, 0.534, 0.599, 0.66, 0.72,
  0.78, 0.836, 0.885, 0.927, 0.958, 0.981, 1,
];

/** Direct third-mature calyx/corolla transplant. One hollow perianth with
 * a small recessed floor to be replaced by a later reproductive insertion. */
export function buildBorageThirdMaturePerianth() {
  const prior = buildBorageMiddleCymeBranches(),
    join = openThirdMatureEnd(prior);
  const { xyz, faceIds, faceOwners } = join,
    vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  const floorPosition = xyz(0.254, 0, 0),
    base = vertexIds.length;
  vertexIds[join.retired] = receptacle + "/v/proof-floor-center";
  vertexOwners[join.retired] = receptacle;
  const appended: Vec[] = [],
    facets: number[] = [];
  function pt(i: number): Vec {
    if (i === join.retired) return floorPosition;
    if (i >= base) return appended[i - base];
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function vertex(owner: string, label: string, p: Vec) {
    appended.push(p);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + label) - 1;
  }
  function face(owner: string, label: string, a: number, b: number, c: number) {
    facets.push(a, b, c);
    faceOwners.push(owner);
    faceIds.push(owner + "/f/" + label);
  }
  function quality(i: number, j: number, k: number) {
    const p = pt(i),
      q = pt(j),
      r = pt(k),
      a = sub(q, p),
      b = sub(r, q),
      c = sub(p, r),
      t = cross(a, b);
    const u = dot(a, a),
      v = dot(b, b),
      w = dot(c, c);
    return dot(t, t) / Math.max(u * v, v * w, w * u);
  }
  function strip(
    owner: string,
    label: string,
    a: number[],
    b: number[],
    closed = false,
    reversed = false,
  ) {
    const m = a.length - (closed ? 0 : 1),
      n = b.length - (closed ? 0 : 1);
    const A = (i: number) => a[i % a.length],
      B = (i: number) => b[i % b.length];
    let j = 0;
    const out = (x: number, y: number, z: number) =>
      face(owner, label + "/" + j++, x, reversed ? z : y, reversed ? y : z);
    if (m === n) {
      for (let i = 0; i < m; i++) {
        const x = A(i),
          y = A(i + 1),
          v = B(i + 1),
          w = B(i);
        if (
          Math.min(quality(x, y, v), quality(x, v, w)) >=
          Math.min(quality(x, y, w), quality(y, v, w))
        ) {
          out(x, y, v);
          out(x, v, w);
        } else {
          out(x, y, w);
          out(y, v, w);
        }
      }
      return;
    }
    let i = 0,
      k = 0;
    // Circumferential zipper preserves ordered seams between the 24, 36,
    // 48 and 60 sample meridians without moving the inherited rim.
    while (i < m || k < n) {
      if (k === n || (i < m && (i + 1) * n <= (k + 1) * m)) {
        out(A(i), A(i + 1), B(k));
        i++;
      } else {
        out(A(i), B(k + 1), B(k));
        k++;
      }
    }
  }
  const ring = (owner: string, key: string, h: number, r: number, n: number) =>
    Array.from({ length: n }, (_, k) =>
      vertex(owner, key + "/" + k, xyz(h, r, (2 * Math.PI * k) / n)),
    );
  function wall(
    owner: string,
    key: string,
    first: number[],
    rows: [number, number, number][],
    rev = false,
  ) {
    let previous = first;
    for (const [k, [h, r, n]] of rows.entries()) {
      const next = ring(owner, key + "/" + k, h, r, n);
      strip(owner, key + "/" + k, previous, next, true, rev);
      previous = next;
    }
    return previous;
  }

  function whorl(
    collarOwner: string,
    prefix: string,
    phase: number,
    outer: number[],
    inner: number[],
    stations: number[],
    evaluate: typeof compactPetal,
    names: [string, string],
  ) {
    return Array.from({ length: 5 }, (_, k) => {
      const center = phase + pitch * k,
        owner = prefix + k;
      const root = Array.from({ length: 2 * half + 1 }, (_, j) =>
        wrap(center + j - half),
      );
      const outside = [root.map((i) => outer[i])],
        inside = [root.map((i) => inner[i])];
      for (const [i, t] of stations.entries()) {
        const a: number[] = [],
          b: number[] = [];
        for (let j = 0; j < root.length; j++) {
          const p = evaluate(k, t, j / half - 1);
          a.push(vertex(owner, names[0] + "/" + i + "/" + j, xyz(...p[0])));
          b.push(vertex(owner, names[1] + "/" + i + "/" + j, xyz(...p[1])));
        }
        strip(owner, names[0] + "/" + i, outside[i], a);
        strip(owner, names[1] + "/" + i, inside[i], b, false, true);
        outside.push(a);
        inside.push(b);
      }
      const left = (a: number[][]) => a.map((r) => r[0]),
        right = (a: number[][]) => a.map((r) => r[r.length - 1]);
      strip(owner, "edge/left", left(outside), left(inside));
      strip(owner, "edge/right", right(outside), right(inside), false, true);
      strip(
        owner,
        "edge/rounded-tip",
        outside[outside.length - 1],
        inside[inside.length - 1],
      );
      const valley = Array.from({ length: pitch - 2 * half + 1 }, (_, j) =>
        wrap(center + j + half),
      );
      strip(
        collarOwner,
        "valley/" + k,
        valley.map((i) => outer[i]),
        valley.map((i) => inner[i]),
      );
      return { owner, outside, inside };
    });
  }
  const neck = wall(receptacle, "neck", join.rim, [
    [0.16, 1.09, 36],
    [0.34, 1.27, 48],
  ]);
  const calyxOuter = wall(calyx, "outer", neck, [
    [0.49, 1.4, 60],
    [0.73, 1.48, 60],
  ]);
  const shoulder = ring(calyx, "inner-shoulder", 0.49, 1.1, 60);
  const calyxInner = wall(
    calyx,
    "inner",
    shoulder,
    [
      [0.61, 1.225, 60],
      [0.73, 1.32, 60],
    ],
    true,
  );
  const sepals = whorl(
    calyx,
    ns + "sepal/",
    0,
    calyxOuter,
    calyxInner,
    sepalStations,
    evertedSepal,
    ["outer", "inner"],
  ).map(({ owner, outside, inside }) => ({
    owner,
    outer: outside,
    inner: inside,
  }));
  const outerRim = wall(tube, "outer", shoulder, [
    [0.65, 1.015, 60],
    [0.84, 0.994, 60],
    [1.02, 0.93, 60],
    [1.18, 0.886, 60],
  ]);
  const floor = ring(receptacle, "proof-floor-rim", 0.279, 0.355, 24);
  for (const [j, i] of floor.entries())
    face(
      receptacle,
      "proof-floor/" + j,
      join.retired,
      i,
      floor[(j + 1) % floor.length],
    );
  const bowl = wall(
    receptacle,
    "bowl",
    floor,
    [
      [0.317, 0.53, 36],
      [0.372, 0.676, 60],
    ],
    true,
  );
  const innerRim = wall(
    tube,
    "inner",
    bowl,
    [
      [0.52, 0.725, 60],
      [0.7, 0.744, 60],
      [0.88, 0.766, 60],
      [1.08, 0.791, 60],
      [1.32, 0.818, 60],
    ],
    true,
  );
  const petals = whorl(
    tube,
    ns + "corolla/petal/",
    pitch / 2,
    outerRim,
    innerRim,
    petalStations,
    compactPetal,
    ["back", "top"],
  ).map(({ owner, outside, inside }) => ({
    owner,
    back: outside,
    top: inside,
  }));
  if (vertexIds.length > 65536)
    throw new RangeError("third mature perianth exceeds Uint16");
  const referencePosition = new Float64Array(3 * vertexIds.length),
    position = new Float32Array(referencePosition.length);
  referencePosition.set(prior.referencePosition);
  position.set(prior.position);
  const tail = appended.flat();
  for (const p of [referencePosition, position]) {
    p.set(floorPosition, 3 * join.retired);
    p.set(tail, 3 * base);
  }
  const index = new Uint16Array(join.index.length + facets.length);
  index.set(join.index);
  index.set(facets, join.index.length);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    ports: {
      base: prior.ports.base,
      continuation: prior.ports.continuation,
      fourth: prior.ports.fourth,
    },
    thirdPerianth: {
      mountRim: join.rim,
      frame: join.frame,
      calyx: { sepals },
      corolla: { petals, outerRim, innerRim },
      proofFloor: { center: join.retired, rim: floor },
    },
  };
}
