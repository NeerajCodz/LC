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
import type { buildBorageThirdMatureGynoecium } from "../third-mature-gynoecium/index.mjs";

export type ThirdStamenInput = Pick<
  ReturnType<typeof buildBorageThirdMatureGynoecium>,
  | "index"
  | "position"
  | "referencePosition"
  | "faceOwners"
  | "vertexOwners"
  | "faceIds"
  | "vertexIds"
  | "thirdGynoecium"
  | "thirdPerianth"
>;

const cluster = "borage-original/cluster/3/";
const tube = cluster + "corolla/tube",
  stigma = cluster + "gynoecium/stigma";
export const stamenId = cluster + "androecium/stamen/";
const phase: Vec = [
  -0.665635355754274, -0.6697585672595123, 0.3291702215455802,
];

// Each of the two consecutive cells can have a different diagonal.
// The literal triples are offsets into a positively ordered six-point rim.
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
const cells = [
  [leftA, rightA],
  [leftA, rightA],
  [leftB, rightA],
  [leftA, rightB],
  [leftA, rightB],
];

function requireSite(ok: boolean, detail: string): asserts ok {
  if (!ok) throw new Error("unexpected third filament " + detail);
}

/** Resolve the four triangles of each wall disk by stable identity. Only a
 * single retained mate on the opposite side of each root edge is valid. */
export function thirdFilamentSlots(m: ThirdStamenInput) {
  const {
    clusters: [, , , tip],
    pedicels: [, , stem],
  } = borageFrames();
  const { frame, mountRim } = m.thirdPerianth;
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  requireSite(
    nv <= 65536 &&
      m.index instanceof Uint16Array &&
      m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.vertexOwners.length === nv &&
      m.position.length === nv * 3 &&
      m.referencePosition.length === nv * 3 &&
      m.faceOwners.length === nf &&
      m.index.length === nf * 3 &&
      m.index.every((i) => i < nv) &&
      m.referencePosition.every(
        (x, i) =>
          Number.isFinite(x) &&
          Number.isFinite(m.position[i]) &&
          Object.is(m.position[i], Math.fround(x)),
      ),
    "buffers",
  );
  const vertices = new Map(m.vertexIds.map((id, i) => [id, i]));
  const faces = new Map(m.faceIds.map((id, f) => [id, f]));
  requireSite(
    vertices.size === nv &&
      faces.size === nf &&
      [m.vertexIds, m.faceIds, m.vertexOwners, m.faceOwners].every(
        (ids) => !ids.some((id) => id.startsWith(stamenId)),
      ),
    "identity",
  );
  requireSite(
    frame.clusterId === tip.id &&
      frame.kind === "mature" &&
      frame.sourceScale === tip.scale &&
      frame.sourceDelay === tip.delay &&
      frame.sourceNod === tip.nod &&
      mountRim.length === 24 &&
      m.vertexIds[mountRim[0]] === stem.id + "/v/2/9/0" &&
      m.vertexOwners[mountRim[0]] === stem.id,
    "frame",
  );
  const O = tip.position,
    n = unit(tip.basis[1]),
    R = stem.endRadius;
  const get = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const u = unit(reject(sub(get(mountRim[0]), O), n)),
    v = cross(n, u);
  requireSite(Math.hypot(...sub(u, phase)) < 1e-13, "mount phase");
  const world = (h: number, x: number, y: number): Vec =>
    add(O, mul(add(mul(n, h), add(mul(u, x), mul(v, y))), R));
  const exact = (i: number, p: Vec) =>
    p.every((x, k) => Object.is(x, m.referencePosition[3 * i + k]));
  const end = m.thirdGynoecium.stigma.tip;
  requireSite(
    m.vertexIds[end] === stigma + "/v/tip" &&
      m.vertexOwners[end] === stigma &&
      exact(
        end,
        world(1.247, 0.026 * Math.cos(1.165), 0.026 * Math.sin(1.165)),
      ),
    "stigma anchor",
  );
  const mates = new Map<number, number>();
  const cut = new Set<number>();
  const rimSites = new Map<number, number>();
  function ring(row: 2 | 3, j: number) {
    const k = (j + 60) % 60,
      i = vertices.get(tube + "/v/inner/" + row + "/" + k);
    const angle = (2 * Math.PI * k) / 60,
      r = row === 2 ? 0.766 : 0.791;
    requireSite(
      i !== undefined &&
        m.vertexOwners[i] === tube &&
        exact(
          i,
          world(
            row === 2 ? 0.88 : 1.08,
            r * Math.cos(angle),
            r * Math.sin(angle),
          ),
        ),
      "rim",
    );
    return i;
  }
  const slots = cells.map((site, k) => {
    const j = 12 * k;
    const rim = [
      ring(2, j),
      ring(2, j - 1),
      ring(3, j - 1),
      ring(3, j),
      ring(3, j + 1),
      ring(2, j + 1),
    ];
    const replace = site.flat().map((corners, q) => {
      const suffix = (2 * j + 118 + q) % 120;
      const f = faces.get(tube + "/f/inner/3/" + suffix);
      requireSite(
        f !== undefined &&
          m.faceOwners[f] === tube &&
          !cut.has(f) &&
          // A cyclic corner rotation retains the same oriented triangle.
          // The opposite winding or a different disk diagonal does not.
          corners.some((_, offset) =>
            corners.every(
              (_, i) => m.index[3 * f + i] === rim[corners[(i + offset) % 3]],
            ),
          ),
        "disk",
      );
      cut.add(f);
      return f;
    });
    for (const [p, x] of rim.entries()) {
      const y = rim[(p + 1) % 6];
      requireSite(!rimSites.has(x), "overlapping roots");
      rimSites.set(x, k);
      mates.set(y * nv + x, 0);
    }
    return { rim, replace };
  });
  for (let f = 0; f < nf; f++) {
    if (cut.has(f)) continue;
    for (let i = 0; i < 3; i++) {
      const a = m.index[3 * f + i],
        b = m.index[3 * f + ((i + 1) % 3)];
      const site = rimSites.get(a);
      if (site === undefined || site !== rimSites.get(b)) continue;
      const key = a * nv + b;
      requireSite(
        mates.get(key) === 0 && m.faceOwners[f] === tube,
        "retained rim mate",
      );
      mates.set(key, 1);
    }
  }
  requireSite(
    mates.size === 30 && Array.from(mates.values()).every((n) => n === 1),
    "missing retained rim mate",
  );
  return { slots, world };
}
