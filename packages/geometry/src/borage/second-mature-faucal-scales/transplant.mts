import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import type { buildBorageSecondMatureAndroecium } from "../second-mature-androecium/index.mjs";
import { add, cross, mul, reject, sub, unit } from "../rooted-fork/path.mjs";

type Prior = ReturnType<typeof buildBorageSecondMatureAndroecium>;
const tube = "borage-original/cluster/2/corolla/tube";
const nv = 16600,
  nf = 33196,
  first = 25382,
  a = 12715,
  b = 12775;
const disks = [
  [
    [10, 12720, 12781, 12721],
    [11, 12720, 12780, 12781],
    [12, 12721, 12781, 12722],
    [13, 12722, 12781, 12782],
  ],
  [
    [34, 12732, 12793, 12733],
    [35, 12732, 12792, 12793],
    [36, 12733, 12794, 12734],
    [37, 12733, 12793, 12794],
  ],
  [
    [58, 12744, 12804, 12745],
    [59, 12745, 12804, 12805],
    [60, 12745, 12806, 12746],
    [61, 12745, 12805, 12806],
  ],
  [
    [82, 12756, 12817, 12757],
    [83, 12756, 12816, 12817],
    [84, 12757, 12818, 12758],
    [85, 12757, 12817, 12818],
  ],
  [
    [106, 12768, 12828, 12769],
    [107, 12769, 12828, 12829],
    [108, 12769, 12830, 12770],
    [109, 12769, 12829, 12830],
  ],
];
const edge = (i: number, j: number) => i + ":" + j;

/** Cut the reserved tube disks only. Their five six-edge loops are actual
 * retained tube/petal indices, so no copied surfaces can disguise the joins. */
export function openSecondFaucalSlots(m: Prior) {
  const {
    clusters: [, , tip],
    pedicels: [, stem],
  } = borageFrames();
  const mount = m.secondPerianth.mountRim[0];
  if (
    tip.kind !== "mature" ||
    m.secondPerianth.frame.clusterId !== tip.id ||
    mount !== 9318 ||
    m.vertexIds[mount] !== stem.id + "/v/3/10/0" ||
    m.vertexIds.length !== nv ||
    m.vertexOwners.length !== nv ||
    m.position.length !== 3 * nv ||
    m.referencePosition.length !== 3 * nv ||
    m.faceIds.length !== nf ||
    m.faceOwners.length !== nf ||
    m.index.length !== 3 * nf
  )
    throw new Error("unexpected second faucal base");
  const O = tip.position,
    n = unit(tip.basis[1]),
    R = stem.endRadius;
  const p: [number, number, number] = [
    m.referencePosition[3 * mount],
    m.referencePosition[3 * mount + 1],
    m.referencePosition[3 * mount + 2],
  ];
  const u = unit(reject(sub(p, O), n)),
    v = cross(n, u);
  const xyz = (h: number, x: number, y: number) =>
    add(O, mul(add(mul(n, h), add(mul(u, x), mul(v, y))), R));
  const cut = new Set<number>();
  const holes = new Map<string, number>();
  const slots = disks.map((disk, k) => {
    const j = 6 + 12 * k;
    const rim = [a + j, a + j - 1, b + j - 1, b + j, b + j + 1, a + j + 1];
    for (const i of rim) {
      const upper = i >= b,
        d = i - (upper ? b : a),
        r = upper ? 0.82 : 0.803,
        phase = (2 * Math.PI * d) / 60;
      const expect = xyz(
        upper ? 1.33 : 1.12,
        r * Math.cos(phase),
        r * Math.sin(phase),
      );
      if (
        m.vertexIds[i] !== tube + "/v/inner/" + (upper ? 4 : 3) + "/" + d ||
        m.vertexOwners[i] !== tube ||
        expect.some(
          (x, j) =>
            !Object.is(x, m.referencePosition[3 * i + j]) ||
            !Object.is(Math.fround(x), m.position[3 * i + j]),
        )
      )
        throw new Error("unexpected second faucal rim vertex/coordinate");
    }
    for (const [suffix, i, j, k] of disk) {
      const f = first + suffix;
      if (
        m.faceIds[f] !== tube + "/f/inner/4/" + suffix ||
        m.faceOwners[f] !== tube ||
        m.index[3 * f] !== i ||
        m.index[3 * f + 1] !== j ||
        m.index[3 * f + 2] !== k ||
        cut.has(f)
      )
        throw new Error("unexpected second faucal disk triangle");
      cut.add(f);
    }
    for (const [j, i] of rim.entries())
      holes.set(edge(rim[(j + 1) % rim.length], i), 0);
    return rim;
  });
  const rimVertices = new Set(slots.flat());
  if (cut.size !== 20 || rimVertices.size !== 30 || holes.size !== 30)
    throw new Error("second faucal disks overlap");
  const index = new Uint16Array(3 * (nf - cut.size)),
    faceIds: string[] = [],
    faceOwners: string[] = [];
  for (let f = 0; f < nf; f++) {
    if (cut.has(f)) continue;
    const t = m.index.subarray(3 * f, 3 * f + 3);
    for (let j = 0; j < 3; j++) {
      const i = t[j],
        k = t[(j + 1) % 3];
      if (!rimVertices.has(i) || !rimVertices.has(k)) continue;
      const fw = edge(i, k);
      if (holes.has(fw)) holes.set(fw, holes.get(fw)! + 1);
      if (holes.has(edge(k, i)))
        throw new Error("wrong retained second faucal rim winding");
    }
    index.set(t, 3 * faceIds.length);
    faceIds.push(m.faceIds[f]);
    faceOwners.push(m.faceOwners[f]);
  }
  if (Array.from(holes.values()).some((m) => m !== 1))
    throw new Error("missing retained second faucal rim mate");
  return { slots, xyz, index, faceIds, faceOwners };
}
