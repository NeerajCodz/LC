import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../rooted-fork/path.mjs";
import type { buildBorageFourthMatureAndroecium } from "../fourth-mature-androecium/index.mjs";
import { fourthStamenProfile } from "../fourth-mature-androecium/profiles.mjs";
import { tip as fourthTip } from "../fourth-mature-gynoecium/shape.mjs";

type FourthAndroecium = ReturnType<typeof buildBorageFourthMatureAndroecium>;
export type FourthFaucalInput = Pick<
  FourthAndroecium,
  | "index"
  | "position"
  | "referencePosition"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "fourthPerianth"
  | "fourthGynoecium"
  | "fourthAndroecium"
  | "upperCyme"
> &
  Partial<Pick<FourthAndroecium, "thirdFaucalScales">>;
const fourth = "borage-original/cluster/4/",
  third = "borage-original/cluster/3/";
const tube = fourth + "corolla/tube",
  petal = fourth + "corolla/petal/",
  stamen = fourth + "androecium/stamen/";
const stigma = fourth + "gynoecium/stigma",
  axisOwner = "borage-preview/stalk/0";
export const cupPrefix = fourth + "corolla/faucal-scale/";
export const addedVertices = 955;
const phase: Vec = [
  0.7593189305143975, 0.5146265818067299, 0.39823892710330705,
];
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
// Actual row-five disk diagonals and adjoining strip IDs can differ
// between apertures. The roof edges terminate on retained petal top/1.
const cuts = [
  [...leftA, ...rightA],
  [...leftA, ...rightA],
  [...leftA, ...rightA],
  [...leftB, ...rightB],
  [...leftA, ...rightB],
];
const sideOffset = [
  [-4, 2],
  [-3, 2],
  [-4, 2],
  [-3, 2],
  [-3, 3],
];

export function fourthFaucalFaceIds(k: number) {
  const phase = 14 + 32 * k;
  const leaf = petal + k;
  return {
    retired: Array.from(
      { length: 4 },
      (_, j) => tube + "/f/inner/5/" + (phase + j),
    ),
    retained: [
      { owner: tube, id: tube + "/f/inner/4/" + (phase + 1) },
      {
        owner: tube,
        id: tube + "/f/inner/5/" + (phase + 2 + sideOffset[k][0]),
      },
      { owner: leaf, id: leaf + "/f/top/1/4" },
      { owner: leaf, id: leaf + "/f/top/1/6" },
      {
        owner: tube,
        id: tube + "/f/inner/5/" + (phase + 2 + sideOffset[k][1]),
      },
      { owner: tube, id: tube + "/f/inner/4/" + (phase + 3) },
    ],
  };
}
function must(yes: boolean, detail: string): asserts yes {
  if (!yes) throw new Error("unexpected fourth faucal " + detail);
}

export function fourthFaucalSites(m: FourthFaucalInput) {
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  if (nv + addedVertices > 65536)
    throw new RangeError("fourth faucal exceeds Uint16");
  must(
    m.index instanceof Uint16Array &&
      m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.index.length === nf * 3 &&
      m.position.length === nv * 3 &&
      m.referencePosition.length === nv * 3 &&
      m.vertexOwners.length === nv &&
      m.faceOwners.length === nf &&
      m.index.every((i) => i < nv) &&
      m.referencePosition.every(
        (v, i) =>
          Number.isFinite(v) &&
          Number.isFinite(m.position[i]) &&
          Object.is(Math.fround(v), m.position[i]),
      ),
    "buffers",
  );
  const verts = new Map(m.vertexIds.map((id, i) => [id, i]));
  const faces = new Map(m.faceIds.map((id, f) => [id, f]));
  must(
    verts.size === nv &&
      faces.size === nf &&
      [m.vertexIds, m.vertexOwners, m.faceIds, m.faceOwners].every(
        (xs) => !xs.some((id) => id.startsWith(cupPrefix)),
      ),
    "identity",
  );
  const upper = m.upperCyme.firstFace;
  must(
    faces.get(axisOwner + "/f/upper-original/1/0/a") === upper &&
      m.faceOwners[upper] === axisOwner,
    "stale upper anchor",
  );
  // The independent distal host has no third scales. If they are installed,
  // keep the original descriptor guard and reject untracked third tissue.
  const thirdCups = third + "corolla/faucal-scale/";
  must(
    "thirdFaucalScales" in m
      ? m.thirdFaucalScales?.length === 5 &&
          m.thirdFaucalScales.every((s, k) => {
            const owner = thirdCups + k,
              i = s.top.at(-1)?.[3];
            return (
              s.owner === owner &&
              i !== undefined &&
              m.vertexOwners[i] === owner &&
              m.vertexIds[i] === owner + "/v/top/10/3"
            );
          })
      : [m.vertexIds, m.vertexOwners, m.faceIds, m.faceOwners].every((xs) =>
          xs.every((id) => !id.startsWith(thirdCups)),
        ),
    "stale third throat composition",
  );

  const {
    clusters: [, , , , tip],
    pedicels: [, , , handle],
  } = borageFrames();
  const { frame, mountRim } = m.fourthPerianth;
  must(
    frame.clusterId === tip.id &&
      frame.kind === "mature" &&
      frame.sourceScale === tip.scale &&
      frame.sourceDelay === tip.delay &&
      frame.sourceNod === tip.nod &&
      mountRim.length === 24 &&
      !("proofFloor" in m.fourthPerianth),
    "frame",
  );
  const O = tip.position,
    n = unit(tip.basis[1]),
    v = cross(n, phase),
    R = handle.endRadius;
  const world = (h: number, x: number, y: number) =>
    add(O, mul(add(mul(n, h), add(mul(phase, x), mul(v, y))), R));
  const exact = (i: number, p: Vec) =>
    p.every((x, j) => Object.is(x, m.referencePosition[3 * i + j]));
  const point = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  for (const [j, i] of mountRim.entries()) {
    const theta = (2 * Math.PI * j) / 24;
    must(
      m.vertexIds[i] === handle.id + "/v/2/9/" + j &&
        m.vertexOwners[i] === handle.id &&
        Math.hypot(
          ...sub(point(i), world(0, Math.cos(theta), Math.sin(theta))),
        ) < 7e-14,
      "frame mount",
    );
  }
  const anchor = m.fourthGynoecium?.stigma?.tip;
  must(
    m.vertexIds[anchor] === stigma + "/v/tip" &&
      m.vertexOwners[anchor] === stigma &&
      exact(anchor, world(...fourthTip)),
    "stigma anchor",
  );

  const stamenRoots = new Set<number>();
  const stamens = m.fourthAndroecium?.stamens;
  must(stamens?.length === 5, "stamen stage");
  for (const [k, s] of stamens.entries()) {
    const j = k * 16,
      L = (j + 79) % 80,
      R = (j + 1) % 80,
      owner = stamen + k;
    const pins = [
      [2, j],
      [2, L],
      [3, L],
      [3, j],
      [3, R],
      [2, R],
    ].map(([r, k]) => verts.get(tube + "/v/inner/" + r + "/" + k));
    must(
      s.filamentOwner === owner + "/filament" &&
        s.antherOwner === owner + "/anther" &&
        s.rim.length === 6 &&
        pins.every((p, i) => p !== undefined && p === s.rim[i]) &&
        m.vertexIds[s.apex] === s.antherOwner + "/v/apex" &&
        m.vertexOwners[s.apex] === s.antherOwner &&
        exact(s.apex, world(...fourthStamenProfile(k).apex)),
      "stamen signature",
    );
    for (const i of s.rim) stamenRoots.add(i);
  }

  function ring(r: 4 | 5, j: number) {
    const i = verts.get(tube + "/v/inner/" + r + "/" + j),
      a = (2 * Math.PI * j) / 80,
      [h, d] = r === 4 ? [1.1, 0.743] : [1.222, 0.752];
    must(
      i !== undefined &&
        m.vertexOwners[i] === tube &&
        exact(i, world(h, d * Math.cos(a), d * Math.sin(a))),
      "rim",
    );
    return i;
  }
  const consumed = new Set<number>(),
    locations = new Map<number, number>(),
    opposite = new Map<number, { id: string; owner: string; seen: boolean }>();
  const sites = cuts.map((pattern, k) => {
    const j = 8 + 16 * k;
    const rim = [
      ring(4, j),
      ring(4, j - 1),
      ring(5, j - 1),
      ring(5, j),
      ring(5, j + 1),
      ring(4, j + 1),
    ];
    const { retired, retained } = fourthFaucalFaceIds(k);
    const replace = pattern.map((r, q) => {
      const f = faces.get(retired[q]);
      must(
        f !== undefined &&
          m.faceOwners[f] === tube &&
          !consumed.has(f) &&
          r.some((_, o) =>
            r.every((__, i) => m.index[3 * f + i] === rim[r[(o + i) % 3]]),
          ),
        "disk",
      );
      consumed.add(f);
      return f;
    });
    for (const [i, a] of rim.entries()) {
      must(!locations.has(a) && !stamenRoots.has(a), "overlapping apertures");
      locations.set(a, k);
      const { owner, id } = retained[i],
        b = rim[(i + 1) % 6];
      opposite.set(b * nv + a, { id, owner, seen: false });
    }
    return { rim, replace };
  });
  for (let f = 0; f < nf; f++) {
    if (consumed.has(f)) continue;
    for (let i = 0; i < 3; i++) {
      const a = m.index[3 * f + i],
        b = m.index[3 * f + ((i + 1) % 3)],
        tag = locations.get(a);
      if (tag === undefined || tag !== locations.get(b)) continue;
      const mate = opposite.get(a * nv + b);
      must(
        mate !== undefined &&
          !mate.seen &&
          m.faceIds[f] === mate.id &&
          m.faceOwners[f] === mate.owner,
        "retained rim mate",
      );
      mate.seen = true;
    }
  }
  must(
    opposite.size === 30 && [...opposite.values()].every((m) => m.seen),
    "missing retained rim mate",
  );
  const chart = (k: number) => {
    const a = (2 * Math.PI * (k + 0.5)) / 5,
      c = Math.cos(a),
      s = Math.sin(a);
    return ([x, y, h]: Vec) => world(h, c * x - s * y, s * x + c * y);
  };
  return { sites, chart };
}
