import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import {
  add,
  cross,
  mul,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";
import type { buildBorageFourthMatureGynoecium } from "../fourth-mature-gynoecium/index.mjs";
import { tip as fourthStigma } from "../fourth-mature-gynoecium/shape.mjs";
import { thirdStamenProfile } from "../third-mature-androecium/profiles.mjs";

export type ThirdFaucalInput = Pick<
  ReturnType<typeof buildBorageFourthMatureGynoecium>,
  | "index"
  | "position"
  | "referencePosition"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "thirdPerianth"
  | "thirdGynoecium"
  | "thirdAndroecium"
  | "fourthPerianth"
  | "fourthGynoecium"
>;

const base = "borage-original/cluster/3/";
const tube = base + "corolla/tube";
const petals = base + "corolla/petal/";
const sideMate = [
  [-3, 3],
  [-3, 2],
  [-4, 2],
  [-4, 3],
  [-3, 2],
];
const stigma = base + "gynoecium/stigma";
const fourth = "borage-original/cluster/4/";
const fourthReceptacle = fourth + "receptacle";
const fourthCollar = fourth + "gynoecium/collar";
const fourthStigmaOwner = fourth + "gynoecium/stigma";
const stem = base + "androecium/stamen/";
export const faucalPrefix = base + "corolla/faucal-scale/";
export const newFaucalVertices = 825;
const phaseWitness: Vec = [
  -0.665635355754274, -0.6697585672595123, 0.3291702215455802,
];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Literal orientation in the six-point rim, not a reconstructed quad
// diagonal. All twenty faces are checked on the actual prior tube.
const leftA = [
    [1, 2, 0],
    [0, 2, 3],
  ],
  leftB = [
    [1, 3, 0],
    [1, 2, 3],
  ];
const rightA = [
    [0, 4, 5],
    [0, 3, 4],
  ],
  rightB = [
    [0, 3, 5],
    [5, 3, 4],
  ];
const disks = [
  [...leftA, ...rightA],
  [...leftA, ...rightA],
  [...leftA, ...rightB],
  [...leftB, ...rightB],
  [...leftB, ...rightA],
];
function insist(ok: boolean, note: string): asserts ok {
  if (!ok) throw new Error("unexpected third faucal " + note);
}

export function thirdFaucalSites(m: ThirdFaucalInput) {
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  if (nv + newFaucalVertices > 65536)
    throw new RangeError("third faucal graft exceeds Uint16");
  insist(
    m.index instanceof Uint16Array &&
      m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.vertexOwners.length === nv &&
      m.faceOwners.length === nf &&
      m.index.length === 3 * nf &&
      m.position.length === 3 * nv &&
      m.referencePosition.length === 3 * nv &&
      m.index.every((i) => i < nv) &&
      m.referencePosition.every(
        (x, i) =>
          Number.isFinite(x) &&
          Number.isFinite(m.position[i]) &&
          Object.is(Math.fround(x), m.position[i]),
      ),
    "buffers",
  );
  const vmap = new Map(m.vertexIds.map((id, i) => [id, i]));
  const fmap = new Map(m.faceIds.map((id, i) => [id, i]));
  insist(
    vmap.size === nv &&
      fmap.size === nf &&
      [m.vertexIds, m.vertexOwners, m.faceIds, m.faceOwners].every(
        (xs) => !xs.some((id) => id.startsWith(faucalPrefix)),
      ),
    "identity",
  );
  const {
    clusters: [, , , tip, fourthTip],
    pedicels: [, , pedicel, fourthPedicel],
  } = borageFrames();
  const { frame, mountRim } = m.thirdPerianth;
  insist(
    frame.clusterId === tip.id &&
      frame.kind === "mature" &&
      frame.sourceScale === tip.scale &&
      frame.sourceDelay === tip.delay &&
      frame.sourceNod === tip.nod &&
      mountRim.length === 24 &&
      m.vertexIds[mountRim[0]] === pedicel.id + "/v/2/9/0" &&
      m.vertexOwners[mountRim[0]] === pedicel.id,
    "frame",
  );
  const O = tip.position,
    n = unit(tip.basis[1]),
    R = pedicel.endRadius;
  const get = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const u = unit(reject(sub(get(mountRim[0]), O), n)),
    v = cross(n, u);
  insist(Math.hypot(...sub(u, phaseWitness)) < 1e-13, "frame phase");
  const world = (h: number, x: number, y: number) =>
    add(O, mul(add(mul(n, h), add(mul(u, x), mul(v, y))), R));
  const same = (i: number, p: Vec) =>
    p.every((x, j) => Object.is(x, m.referencePosition[3 * i + j]));
  const end = m.thirdGynoecium?.stigma?.tip;
  insist(
    m.vertexIds[end] === stigma + "/v/tip" &&
      m.vertexOwners[end] === stigma &&
      same(end, world(1.247, 0.026 * Math.cos(1.165), 0.026 * Math.sin(1.165))),
    "stigma anchor",
  );

  const oriented = (f: number, a: number[]) =>
    a.some((_, offset) =>
      a.every((_, j) => m.index[3 * f + j] === a[(j + offset) % 3]),
    );
  // The current composition must already include the real fourth
  // reproductive surface. A stale proof floor must not masquerade as
  // that stage merely because a descriptor was copied into the object.
  const g4 = m.fourthGynoecium,
    p4 = m.fourthPerianth;
  insist(
    g4 !== undefined &&
      p4 !== undefined &&
      !("proofFloor" in p4) &&
      !vmap.has(fourthReceptacle + "/v/proof-floor-center") &&
      !m.faceIds.some((id) =>
        id.startsWith(fourthReceptacle + "/f/proof-floor/"),
      ),
    "stale fourth proof-floor",
  );
  const n4 = unit(fourthTip.basis[1]);
  const x4: Vec = [0.7593189305143975, 0.5146265818067299, 0.39823892710330705];
  const y4 = cross(n4, x4);
  const w4 = (h: number, x: number, y: number): Vec =>
    add(
      fourthTip.position,
      mul(
        add(mul(n4, h), add(mul(x4, x), mul(y4, y))),
        fourthPedicel.endRadius,
      ),
    );
  const end4 = g4.stigma?.tip;
  insist(
    p4.frame.clusterId === fourthTip.id &&
      p4.frame.kind === "mature" &&
      m.vertexIds[end4] === fourthStigmaOwner + "/v/tip" &&
      m.vertexOwners[end4] === fourthStigmaOwner &&
      same(end4, w4(...fourthStigma)),
    "fourth stigma anchor",
  );
  const rim4 = g4.floorRim,
    foot4 = g4.collar?.[0];
  insist(
    rim4?.length === 24 && foot4?.length === 24 && !rim4.includes(end4),
    "fourth seam",
  );
  for (const [j, i] of rim4.entries()) {
    const k = (j + 1) % 24,
      a = (2 * Math.PI * j) / 24;
    const f = fmap.get(fourthCollar + "/f/seam/" + j),
      v = foot4[j];
    insist(
      m.vertexIds[i] === fourthReceptacle + "/v/proof-floor-rim/" + j &&
        m.vertexOwners[i] === fourthReceptacle &&
        same(i, w4(0.266, 0.318 * Math.cos(a), 0.318 * Math.sin(a))) &&
        m.vertexIds[v] === fourthCollar + "/v/footing/0/" + j &&
        m.vertexOwners[v] === fourthCollar &&
        f !== undefined &&
        m.faceOwners[f] === fourthCollar &&
        oriented(f, [i, rim4[k], v]),
      "fourth seam",
    );
  }

  function ring(row: 3 | 4, j: number) {
    const i = vmap.get(tube + "/v/inner/" + row + "/" + j),
      t = (2 * Math.PI * j) / 60;
    const [h, r] = row === 3 ? [1.08, 0.791] : [1.32, 0.818];
    insist(
      i !== undefined &&
        m.vertexOwners[i] === tube &&
        same(i, world(h, r * Math.cos(t), r * Math.sin(t))),
      "rim",
    );
    return i;
  }
  const priorStamens = m.thirdAndroecium?.stamens;
  insist(priorStamens?.length === 5, "stamen stage");
  const stamenRoot = new Set<number>();
  for (const [k, s] of priorStamens.entries()) {
    const j = 12 * k,
      jm = (j + 59) % 60,
      jp = (j + 1) % 60;
    const rim = [
      [2, j],
      [2, jm],
      [3, jm],
      [3, j],
      [3, jp],
      [2, jp],
    ].map(([row, n]) => vmap.get(tube + "/v/inner/" + row + "/" + n));
    const owner = stem + k,
      [h, x, y] = thirdStamenProfile(k).apex;
    insist(
      s.filamentOwner === owner + "/filament" &&
        s.antherOwner === owner + "/anther" &&
        m.vertexIds[s.apex] === s.antherOwner + "/v/apex" &&
        m.vertexOwners[s.apex] === s.antherOwner &&
        same(s.apex, world(h, x, y)) &&
        s.rim.length === 6 &&
        rim.every((i, x) => i !== undefined && s.rim[x] === i),
      "stamen anchor",
    );
    for (const i of s.rim) stamenRoot.add(i);
  }
  const cut = new Set<number>(),
    marked = new Map<number, number>(),
    mates = new Map<number, { owner: string; id: string; seen: boolean }>();
  const apertures = disks.map((literal, k) => {
    const j = 12 * k + 6;
    const rim = [
      ring(3, j),
      ring(3, j - 1),
      ring(4, j - 1),
      ring(4, j),
      ring(4, j + 1),
      ring(3, j + 1),
    ];
    const replace = literal.map((t, r) => {
      const f = fmap.get(tube + "/f/inner/4/" + (2 * j - 2 + r));
      insist(
        f !== undefined &&
          m.faceOwners[f] === tube &&
          !cut.has(f) &&
          oriented(
            f,
            t.map((i) => rim[i]),
          ),
        "disk",
      );
      cut.add(f);
      return f;
    });
    const petal = petals + k;
    const lateral = (offset: number) => tube + "/f/inner/4/" + (2 * j + offset);
    // The two upper edges end on the existing petal top, not another
    // tube row. All ten petal-top mates are pinned and survive untouched.
    const neighbors = [
      [tube, tube + "/f/inner/3/" + (2 * j - 1)],
      [tube, lateral(sideMate[k][0])],
      [petal, petal + "/f/top/0/2"],
      [petal, petal + "/f/top/0/4"],
      [tube, lateral(sideMate[k][1])],
      [tube, tube + "/f/inner/3/" + (2 * j + 1)],
    ];
    for (const [i, a] of rim.entries()) {
      const b = rim[(i + 1) % rim.length];
      insist(!marked.has(a) && !stamenRoot.has(a), "overlapping rims");
      marked.set(a, k);
      const [owner, id] = neighbors[i];
      mates.set(b * nv + a, { owner, id, seen: false });
    }
    return { rim, replace };
  });
  for (let f = 0; f < nf; f++) {
    if (cut.has(f)) continue;
    for (let i = 0; i < 3; i++) {
      const a = m.index[3 * f + i],
        b = m.index[3 * f + ((i + 1) % 3)],
        owner = marked.get(a);
      if (owner === undefined || owner !== marked.get(b)) continue;
      const expected = mates.get(a * nv + b);
      insist(
        expected !== undefined &&
          !expected.seen &&
          m.faceOwners[f] === expected.owner &&
          m.faceIds[f] === expected.id,
        "retained rim mate",
      );
      expected.seen = true;
    }
  }
  insist(
    mates.size === 30 && Array.from(mates.values()).every((x) => x.seen),
    "missing retained rim mate",
  );

  // Local Cartesian chart of one flap: radial direction, crosswise axis,
  // then height. The inverse projects the literal curved old root rails.
  const chart = (k: number) => {
    const a = (2 * Math.PI * (k + 0.5)) / 5,
      c = Math.cos(a),
      s = Math.sin(a);
    return {
      xyz: ([x, y, h]: Vec) => world(h, c * x - s * y, s * x + c * y),
      local: (i: number): Vec => {
        const q = mul(sub(get(i), O), 1 / R),
          x = dot(q, u),
          y = dot(q, v);
        return [c * x + s * y, -s * x + c * y, dot(q, n)];
      },
    };
  };
  return { apertures, chart };
}
