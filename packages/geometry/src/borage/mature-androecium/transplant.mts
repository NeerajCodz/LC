import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageMatureOriginalCorolla } from "../mature-original-corolla/index.mjs";
import { add, cross, mul, reject, sub, unit } from "../rooted-fork/path.mjs";

type Corolla = ReturnType<typeof buildBorageMatureOriginalCorolla>;
const owner = "borage-original/cluster/1/corolla/tube";
const faceStart = 8964,
  vertices = 5914,
  faces = 11824;
const firstA = 4484,
  firstB = 4544,
  n = 60;

const disks = [
  [
    [0, 4484, 4544, 4485],
    [1, 4485, 4544, 4545],
    [118, 4543, 4544, 4484],
    [119, 4543, 4603, 4544],
  ],
  [
    [22, 4495, 4556, 4496],
    [23, 4495, 4555, 4556],
    [24, 4496, 4556, 4497],
    [25, 4497, 4556, 4557],
  ],
  [
    [46, 4507, 4567, 4508],
    [47, 4508, 4567, 4568],
    [48, 4508, 4569, 4509],
    [49, 4508, 4568, 4569],
  ],
  [
    [70, 4519, 4580, 4520],
    [71, 4519, 4579, 4580],
    [72, 4520, 4581, 4521],
    [73, 4520, 4580, 4581],
  ],
  [
    [94, 4531, 4591, 4532],
    [95, 4532, 4591, 4592],
    [96, 4532, 4593, 4533],
    [97, 4532, 4592, 4593],
  ],
];

function localFrame(m: Corolla) {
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
    throw new Error("unexpected corolla attachment frame");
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

/** Cut the five pinned four-triangle disks in a fresh index buffer. */
export function openFilamentSlots(m: Corolla) {
  if (
    m.referencePosition.length !== 3 * vertices ||
    m.position.length !== 3 * vertices ||
    m.vertexIds.length !== vertices ||
    m.vertexOwners.length !== vertices ||
    m.index.length !== 3 * faces ||
    m.faceIds.length !== faces ||
    m.faceOwners.length !== faces
  )
    throw new Error("unexpected corolla topology for androecium");
  const xyz = localFrame(m);
  const cut = new Set<number>();
  const wrap = (k: number) => (k + n) % n;
  const slots = disks.map((disk, k) => {
    const j = 12 * k;
    const rim = [
      firstA + j,
      firstA + wrap(j - 1),
      firstB + wrap(j - 1),
      firstB + j,
      firstB + wrap(j + 1),
      firstA + wrap(j + 1),
    ];
    for (const i of rim) {
      const upper = i >= firstB,
        sector = i - (upper ? firstB : firstA);
      const want = xyz(
        upper ? 1.2 : 1.035,
        upper ? 0.832 : 0.819,
        (2 * Math.PI * sector) / n,
      );
      if (
        m.vertexIds[i] !==
          owner + "/v/inner/" + (upper ? 6 : 5) + "/" + sector ||
        m.vertexOwners[i] !== owner ||
        m.corolla.innerTube[upper ? 7 : 6][sector] !== i ||
        want.some(
          (x, j) =>
            !Object.is(m.referencePosition[3 * i + j], x) ||
            !Object.is(m.position[3 * i + j], Math.fround(x)),
        )
      )
        throw new Error("unexpected filament rim vertex/coordinate");
    }
    for (const [suffix, a, b, c] of disk) {
      const f = faceStart + suffix;
      if (
        m.faceIds[f] !== owner + "/f/inner/6/" + suffix ||
        m.faceOwners[f] !== owner ||
        m.index[3 * f] !== a ||
        m.index[3 * f + 1] !== b ||
        m.index[3 * f + 2] !== c ||
        cut.has(f)
      )
        throw new Error("unexpected filament disk triangle");
      cut.add(f);
    }
    return rim;
  });
  if (new Set(slots.flat()).size !== 30 || cut.size !== 20)
    throw new Error("overlapping filament disk cuts");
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
