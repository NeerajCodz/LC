import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageMatureAndroecium } from "../mature-androecium/index.mjs";
import { add, cross, mul, reject, sub, unit } from "../rooted-fork/path.mjs";

type Mature = ReturnType<typeof buildBorageMatureAndroecium>;
const owner = "borage-original/cluster/1/corolla/tube";
const faceStart = 9064,
  vertices = 6879,
  faces = 13754;
const firstA = 4544,
  firstB = 4604,
  n = 60;

const disks = [
  [
    [10, 4549, 4610, 4550],
    [11, 4549, 4609, 4610],
    [12, 4550, 4611, 4551],
    [13, 4550, 4610, 4611],
  ],
  [
    [34, 4561, 4622, 4562],
    [35, 4561, 4621, 4622],
    [36, 4562, 4622, 4563],
    [37, 4563, 4622, 4623],
  ],
  [
    [58, 4573, 4633, 4574],
    [59, 4574, 4633, 4634],
    [60, 4574, 4634, 4575],
    [61, 4575, 4634, 4635],
  ],
  [
    [82, 4585, 4645, 4586],
    [83, 4586, 4645, 4646],
    [84, 4586, 4646, 4587],
    [85, 4587, 4646, 4647],
  ],
  [
    [106, 4597, 4658, 4598],
    [107, 4597, 4657, 4658],
    [108, 4598, 4658, 4599],
    [109, 4599, 4658, 4659],
  ],
];

function localFrame(m: Mature) {
  const {
    clusters: [, tip],
    pedicels: [pedicel],
  } = borageFrames();
  const i = m.calyx.rim[0];
  if (
    tip.kind !== "mature" ||
    m.tipClusterId !== tip.id ||
    m.calyx.clusterId !== tip.id ||
    i !== 1871 ||
    m.vertexIds[i] !== pedicel.id + "/v/2/8/0"
  )
    throw new Error("unexpected Borage faucal frame");
  const [x, y, z] = m.referencePosition.subarray(3 * i, 3 * i + 3);
  const N = unit(tip.basis[1]),
    U = unit(reject(sub([x, y, z], tip.position), N)),
    V = cross(N, U);
  return (h: number, r: number, a: number) =>
    add(
      tip.position,
      mul(
        add(mul(N, h), add(mul(U, r * Math.cos(a)), mul(V, r * Math.sin(a)))),
        pedicel.endRadius,
      ),
    );
}

/** In a fresh index array remove only the reviewed four-face disks.
 * All original slots, neighboring petal edges and stamen roots survive. */
export function openScaleSlots(m: Mature) {
  if (
    m.referencePosition.length !== 3 * vertices ||
    m.position.length !== 3 * vertices ||
    m.vertexIds.length !== vertices ||
    m.vertexOwners.length !== vertices ||
    m.index.length !== 3 * faces ||
    m.faceIds.length !== faces ||
    m.faceOwners.length !== faces
  )
    throw new Error("unexpected Borage composite for faucal scales");
  const xyz = localFrame(m);
  const cut = new Set<number>(),
    stamenRims = new Set(m.androecium.stamens.flatMap((s) => s.rim));
  const slots = disks.map((disk, k) => {
    const j = 6 + 12 * k;
    const rim = [
      firstA + j,
      firstA + j - 1,
      firstB + j - 1,
      firstB + j,
      firstB + j + 1,
      firstA + j + 1,
    ];
    for (const i of rim) {
      const upper = i >= firstB,
        k = i - (upper ? firstB : firstA);
      const want = xyz(
        upper ? 1.34 : 1.2,
        upper ? 0.84 : 0.832,
        (2 * Math.PI * k) / n,
      );
      if (
        stamenRims.has(i) ||
        m.vertexIds[i] !== owner + "/v/inner/" + (upper ? 7 : 6) + "/" + k ||
        m.vertexOwners[i] !== owner ||
        m.corolla.innerTube[upper ? 8 : 7][k] !== i ||
        want.some(
          (x, j) =>
            !Object.is(m.referencePosition[3 * i + j], x) ||
            !Object.is(m.position[3 * i + j], Math.fround(x)),
        )
      )
        throw new Error("unexpected faucal rim vertex/coordinate");
    }
    for (const [suffix, a, b, c] of disk) {
      const f = faceStart + suffix;
      if (
        m.faceIds[f] !== owner + "/f/inner/7/" + suffix ||
        m.faceOwners[f] !== owner ||
        m.index[3 * f] !== a ||
        m.index[3 * f + 1] !== b ||
        m.index[3 * f + 2] !== c ||
        cut.has(f)
      )
        throw new Error("unexpected faucal disk triangle");
      cut.add(f);
    }
    return rim;
  });
  if (new Set(slots.flat()).size !== 30 || cut.size !== 20)
    throw new Error("overlapping faucal disk cuts");
  const index = new Uint16Array((faces - cut.size) * 3);
  const faceIds: string[] = [],
    faceOwners: string[] = [];
  for (let f = 0; f < faces; f++) {
    if (cut.has(f)) continue;
    index.set(m.index.subarray(3 * f, 3 * f + 3), 3 * faceIds.length);
    faceIds.push(m.faceIds[f]);
    faceOwners.push(m.faceOwners[f]);
  }
  return { xyz, slots, index, faceIds, faceOwners };
}
