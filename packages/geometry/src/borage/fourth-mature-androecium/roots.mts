import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { add, cross, mul, unit, type Vec } from "../rooted-fork/path.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";
import type { buildBorageFourthMatureGynoecium } from "../fourth-mature-gynoecium/index.mjs";

type Source = ReturnType<typeof buildBorageFourthMatureGynoecium>;
export type FourthStamenInput = Pick<
  Source,
  | "position"
  | "referencePosition"
  | "index"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "fourthPerianth"
  | "fourthGynoecium"
  | "upperCyme"
>;
const fourth = "borage-original/cluster/4/";
const tube = fourth + "corolla/tube";
const tipOwner = fourth + "gynoecium/stigma";
const axisId = "borage-preview/stalk/0";
export const idPrefix = fourth + "androecium/stamen/";
const proofPhase: Vec = [
  0.7593189305143975, 0.5146265818067299, 0.39823892710330705,
];
// Indices below describe each exact, positively oriented old disk in the
// six ordered rim addresses. Several walls use a different diagonal.
const left = [
  [
    [1, 2, 0],
    [0, 2, 3],
  ],
  [
    [1, 3, 0],
    [1, 2, 3],
  ],
];
const right = [
  [
    [0, 4, 5],
    [0, 3, 4],
  ],
  [
    [0, 3, 5],
    [5, 3, 4],
  ],
];
const pattern = [
  [0, 1],
  [1, 0],
  [1, 0],
  [1, 1],
  [1, 0],
];
const wrap = (i: number) => (i + 80) % 80;
function require(ok: boolean, message: string): asserts ok {
  if (!ok) throw new Error("Fourth stamen " + message);
}

export function fourthStamenRoots(prior: FourthStamenInput) {
  const {
    clusters: [, , , , tip],
    pedicels: [, , , stem],
  } = borageFrames();
  const nv = prior.vertexIds.length,
    nf = prior.faceIds.length;
  checkCapacity(nv);
  require(!("fourthAndroecium" in prior) &&
    [
      prior.vertexIds,
      prior.vertexOwners,
      prior.faceIds,
      prior.faceOwners,
    ].every((a) =>
      a.every((x) => !x.startsWith(idPrefix)),
    ), "input already contains the fourth anther branches");
  const { frame, mountRim } = prior.fourthPerianth;
  require(prior.referencePosition instanceof Float64Array &&
    prior.position instanceof Float32Array &&
    prior.index instanceof Uint16Array &&
    prior.index.length === nf * 3 &&
    prior.referencePosition.length === nv * 3 &&
    prior.position.length === nv * 3 &&
    prior.vertexOwners.length === nv &&
    prior.faceOwners.length === nf &&
    !("proofFloor" in prior.fourthPerianth) &&
    frame.kind === "mature" &&
    frame.clusterId === tip.id &&
    frame.sourceScale === tip.scale &&
    frame.sourceDelay === tip.delay &&
    frame.sourceNod === tip.nod &&
    stem.tipClusterId === tip.id &&
    mountRim.length === 24, "inlet buffers or mounted frame do not match");
  for (let i = 0; i < 3 * nv; i++)
    checkPoint(prior.referencePosition[i], prior.position[i]);
  const vertices = new Map(prior.vertexIds.map((id, i) => [id, i])),
    faces = new Map(prior.faceIds.map((id, i) => [id, i]));
  require(vertices.size === nv &&
    faces.size === nf, "duplicate stable vertex or face ID");
  require(faces.get(axisId + "/f/upper-original/1/0/a") ===
    prior.upperCyme.firstFace &&
    prior.faceOwners[prior.upperCyme.firstFace] ===
      axisId, "stale upper anchor");
  const axial = unit(tip.basis[1]),
    lateral = cross(axial, proofPhase);
  const world = (h: number, x: number, y: number) =>
    add(
      tip.position,
      mul(
        add(mul(axial, h), add(mul(proofPhase, x), mul(lateral, y))),
        stem.endRadius,
      ),
    );
  function exact(i: number, q: Vec) {
    return q.every((v, k) => Object.is(v, prior.referencePosition[3 * i + k]));
  }
  for (const [k, i] of mountRim.entries()) {
    const a = (k * 2 * Math.PI) / 24,
      owner = stem.id;
    require(vertices.get(owner + "/v/2/9/" + k) === i &&
      prior.vertexOwners[i] === owner &&
      world(0, Math.cos(a), Math.sin(a)).every(
        (v, k) => Math.abs(v - prior.referencePosition[i * 3 + k]) < 7e-14,
      ), "misphased original mount rim");
  }
  const stigma = prior.fourthGynoecium.stigma.tip;
  require(vertices.get(tipOwner + "/v/tip") === stigma &&
    prior.vertexOwners[stigma] === tipOwner &&
    exact(
      stigma,
      world(1.129, 0.022, -0.021),
    ), "included fourth stigma anchor is absent");
  function inner(row: 2 | 3, k: number) {
    const j = wrap(k),
      r = row === 2 ? 0.702 : 0.717,
      h = row === 2 ? 0.84 : 0.975,
      a = (2 * Math.PI * j) / 80;
    const i = vertices.get(tube + "/v/inner/" + row + "/" + j);
    require(i !== undefined &&
      prior.vertexOwners[i] === tube &&
      exact(
        i,
        world(h, r * Math.cos(a), r * Math.sin(a)),
      ), "wrong fourth root rim coordinate or owner");
    return i;
  }
  const used = new Set<number>(),
    grouping = new Map<number, number>(),
    opposing = new Map<number, number>();
  const key = (i: number, j: number) => i * nv + j;
  const sites = pattern.map(([l, r], k) => {
    const j = 16 * k;
    const rim = [
      inner(2, j),
      inner(2, j - 1),
      inner(3, j - 1),
      inner(3, j),
      inner(3, j + 1),
      inner(2, j + 1),
    ];
    const replace = [...left[l], ...right[r]].map((corner, i) => {
      const id = tube + "/f/inner/3/" + ((2 * j + 158 + i) % 160),
        f = faces.get(id);
      require(f !== undefined &&
        prior.faceOwners[f] === tube &&
        !used.has(f) &&
        corner.some((_, rotation) =>
          corner.every(
            (_, k) =>
              prior.index[3 * f + k] === rim[corner[(k + rotation) % 3]],
          ),
        ), "membrane face differs from its stable directed triangle");
      used.add(f);
      return f;
    });
    for (const [e, i] of rim.entries()) {
      require(!grouping.has(i), "root rims overlap");
      grouping.set(i, k);
      opposing.set(key(rim[(e + 1) % 6], i), 0);
    }
    return { rim, replace };
  });
  for (let f = 0; f < nf; f++) {
    if (used.has(f)) continue;
    for (let k = 0; k < 3; k++) {
      const i = prior.index[3 * f + k],
        j = prior.index[3 * f + ((k + 1) % 3)];
      require(i < nv, "out-of-bounds donor index");
      const root = grouping.get(i);
      if (root === undefined || root !== grouping.get(j)) continue;
      const e = key(i, j);
      require(opposing.get(e) === 0 &&
        prior.faceOwners[f] === tube &&
        prior.faceIds[f].startsWith(
          tube + "/f/inner/",
        ), "wrong opposing fourth root face");
      opposing.set(e, 1);
    }
  }
  require(used.size === 20 &&
    opposing.size === 30 &&
    Array.from(opposing.values()).every(
      (n) => n === 1,
    ), "incomplete opposing fourth root faces");
  return { sites, world };
}
