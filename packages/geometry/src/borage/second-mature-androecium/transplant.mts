import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageSecondMatureGynoecium } from "../second-mature-gynoecium/index.mjs";
import { add, cross, mul, reject, sub, unit } from "../rooted-fork/path.mjs";

type Prior = ReturnType<typeof buildBorageSecondMatureGynoecium>;
const owner = "borage-original/cluster/2/corolla/tube";
const vertices = 15155,
  faces = 30306,
  first = 25282,
  startA = 12655,
  startB = 12715;

const disks = [
  [
    [0, 12655, 12715, 12656],
    [1, 12656, 12715, 12716],
    [118, 12714, 12715, 12655],
    [119, 12714, 12774, 12715],
  ],
  [
    [22, 12666, 12727, 12667],
    [23, 12666, 12726, 12727],
    [24, 12667, 12728, 12668],
    [25, 12667, 12727, 12728],
  ],
  [
    [46, 12678, 12738, 12679],
    [47, 12679, 12738, 12739],
    [48, 12679, 12740, 12680],
    [49, 12679, 12739, 12740],
  ],
  [
    [70, 12690, 12750, 12691],
    [71, 12691, 12750, 12751],
    [72, 12691, 12752, 12692],
    [73, 12691, 12751, 12752],
  ],
  [
    [94, 12702, 12763, 12703],
    [95, 12702, 12762, 12763],
    [96, 12703, 12764, 12704],
    [97, 12703, 12763, 12764],
  ],
];

/** Remove only five exact epipetalous disks. Each six-edge aperture
 * reuses the existing indexed vertices, not a copied geometric seam. */
export function openSecondFilamentSlots(m: Prior) {
  const {
    clusters: [, , tip],
    pedicels: [, stem],
  } = borageFrames();
  const j = m.secondPerianth.mountRim[0];
  if (
    tip.kind !== "mature" ||
    m.secondPerianth.frame.clusterId !== tip.id ||
    j !== 9318 ||
    m.vertexIds[j] !== stem.id + "/v/3/10/0" ||
    m.referencePosition.length !== 3 * vertices ||
    m.position.length !== 3 * vertices ||
    m.vertexIds.length !== vertices ||
    m.vertexOwners.length !== vertices ||
    m.index.length !== 3 * faces ||
    m.faceIds.length !== faces ||
    m.faceOwners.length !== faces
  )
    throw new Error("unexpected second filament base");
  const O = tip.position,
    n = unit(tip.basis[1]),
    R = stem.endRadius;
  const p: [number, number, number] = [
    m.referencePosition[3 * j],
    m.referencePosition[3 * j + 1],
    m.referencePosition[3 * j + 2],
  ];
  const u = unit(reject(sub(p, O), n)),
    v = cross(n, u);
  const xyz = (h: number, r: number, a: number) =>
    add(
      O,
      mul(
        add(mul(n, h), add(mul(u, r * Math.cos(a)), mul(v, r * Math.sin(a)))),
        R,
      ),
    );
  const cut = new Set<number>(),
    wrap = (i: number) => (i + 60) % 60;
  const slots = disks.map((disk, k) => {
    const j = 12 * k;
    const rim = [
      startA + j,
      startA + wrap(j - 1),
      startB + wrap(j - 1),
      startB + j,
      startB + wrap(j + 1),
      startA + wrap(j + 1),
    ];
    for (const i of rim) {
      const top = i >= startB,
        k = i - (top ? startB : startA);
      const expected = xyz(
        top ? 1.12 : 0.93,
        top ? 0.803 : 0.783,
        (2 * Math.PI * k) / 60,
      );
      if (
        m.vertexIds[i] !== owner + "/v/inner/" + (top ? 3 : 2) + "/" + k ||
        m.vertexOwners[i] !== owner ||
        expected.some(
          (x, j) =>
            !Object.is(x, m.referencePosition[3 * i + j]) ||
            !Object.is(Math.fround(x), m.position[3 * i + j]),
        )
      )
        throw new Error("unexpected second filament rim vertex/coordinate");
    }
    for (const [suffix, a, b, c] of disk) {
      const f = first + suffix;
      if (
        m.faceIds[f] !== owner + "/f/inner/3/" + suffix ||
        m.faceOwners[f] !== owner ||
        m.index[3 * f] !== a ||
        m.index[3 * f + 1] !== b ||
        m.index[3 * f + 2] !== c ||
        cut.has(f)
      )
        throw new Error("unexpected second filament disk triangle");
      cut.add(f);
    }
    return rim;
  });
  if (cut.size !== 20 || new Set(slots.flat()).size !== 30)
    throw new Error("second filament disks overlap");
  const index = new Uint16Array(3 * (faces - cut.size)),
    faceIds: string[] = [],
    faceOwners: string[] = [];
  for (let f = 0; f < faces; f++) {
    if (cut.has(f)) continue;
    index.set(m.index.subarray(3 * f, 3 * f + 3), 3 * faceIds.length);
    faceIds.push(m.faceIds[f]);
    faceOwners.push(m.faceOwners[f]);
  }
  return { xyz, slots, index, faceIds, faceOwners };
}
