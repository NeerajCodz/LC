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
import { checkCapacity } from "../upper-cyme-original-variant/inlet.mjs";
import {
  pedicelSections,
  suffix,
} from "../upper-cyme-original-variant/sections.mjs";
import type { buildBorageFifthYoungCalyx } from "../young-fifth-calyx/index.mjs";
import { fifthYoungOwners } from "../young-fifth-calyx/profiles.mjs";

type Prior = ReturnType<typeof buildBorageFifthYoungCalyx>;
type Port = Prior["ports"]["sixth"];
export type SixthYoungInput = Pick<
  Prior,
  | "index"
  | "position"
  | "referencePosition"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "upperCyme"
  | "fourthFaucalScales"
  | "youngBudFifth"
> & { ports: { sixth: Port } & Record<string, Port> };
const stemID = "borage-preview/stalk/6",
  shaft = "borage-preview/stalk/0",
  cap = stemID + "/f/cap/young/";
export const sixthID = "borage-original/cluster/6/";
function requireSixth(yes: boolean, name: string): asserts yes {
  if (!yes) throw new Error("unexpected sixth bud " + name);
}

/** Resolve the literal young cap and exact opposing half-edges. Positions
 * come from the approved shaft/section formula, not displaced ordinals. */
export function admitSixthYoungMount(m: SixthYoungInput) {
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  checkCapacity(nv);
  requireSixth(
    m.index instanceof Uint16Array &&
      m.referencePosition instanceof Float64Array &&
      m.position instanceof Float32Array &&
      m.vertexOwners.length === nv &&
      m.faceOwners.length === nf &&
      m.index.length === 3 * nf &&
      m.referencePosition.length === 3 * nv &&
      m.position.length === 3 * nv &&
      m.index.every((x) => x < nv) &&
      m.referencePosition.every(
        (v, i) =>
          Number.isFinite(v) &&
          Number.isFinite(m.position[i]) &&
          Object.is(Math.fround(v), m.position[i]),
      ),
    "buffers",
  );
  const V = new Map(m.vertexIds.map((x, i) => [x, i])),
    F = new Map(m.faceIds.map((x, j) => [x, j]));
  requireSixth(
    V.size === nv &&
      F.size === nf &&
      [m.vertexIds, m.vertexOwners, m.faceIds, m.faceOwners].every(
        (x) => !x.some((id) => id.startsWith(sixthID)),
      ),
    "identity",
  );
  const cyc = (face: number, v: number[]) =>
    v.some((_, a) =>
      v.every((_, b) => m.index[3 * face + b] === v[(a + b) % 3]),
    );
  // The fifth has already replaced its proof stub. Check actual floor
  // custody and the stable positively ordered fan without restaging it.
  const fifth = m.youngBudFifth,
    fifthStem = "borage-preview/stalk/5",
    floorOwner = fifthYoungOwners.floor;
  requireSixth(
    fifth?.sourceClusterId === "borage-preview/cluster/5" &&
      fifth.sourceStalkId === fifthStem &&
      !("fifth" in m.ports) &&
      !V.has(fifthStem + "/v/cap/young") &&
      !m.faceIds.some((id) => id.startsWith(fifthStem + "/f/cap/young/")),
    "missing or obsolete fifth precursor",
  );
  const floor = fifth.floor,
    lipReturn = fifth.inner.at(-1);
  requireSixth(
    V.get(floorOwner + "/v/center") === floor.center &&
      m.vertexOwners[floor.center] === floorOwner &&
      floor.rim.length === 24 &&
      new Set(floor.rim).size === 24 &&
      !floor.rim.includes(floor.center) &&
      lipReturn?.length === 24 &&
      floor.rim.every((i, k) => i === lipReturn[k]),
    "fifth floor custody",
  );
  for (const [k, i] of floor.rim.entries()) {
    const f = F.get(floorOwner + "/f/fan/" + k),
      j = floor.rim[(k + 1) % 24];
    requireSixth(
      f !== undefined &&
        m.faceOwners[f] === floorOwner &&
        m.vertexOwners[i] === fifthYoungOwners.lining &&
        cyc(f, [floor.center, i, j]),
      "fifth floor fan winding",
    );
  }
  const anchor = m.upperCyme.firstFace;
  requireSixth(
    F.get(shaft + "/f/upper-original/1/0/a") === anchor &&
      m.faceOwners[anchor] === shaft,
    "upper anchor",
  );
  requireSixth(
    m.fourthFaucalScales?.length === 5,
    "missing fourth faucal precursor",
  );
  const frames = borageFrames(),
    tip = frames.clusters[6],
    handle = frames.pedicels[5];
  const branch = m.upperCyme.branches[1],
    port = m.ports.sixth;
  requireSixth(
    port !== undefined &&
      handle.id === stemID &&
      tip.kind === "young" &&
      handle.tipClusterId === tip.id &&
      branch?.branchId === stemID &&
      branch.tipClusterId === tip.id &&
      branch.tip.kind === "young" &&
      branch.tip.scale === tip.scale &&
      branch.tip.delay === tip.delay &&
      branch.tip.nod === tip.nod &&
      branch.coefficients.length === handle.points.length &&
      handle.points.every((v, i) =>
        v.every((q, k) => Object.is(q, branch.coefficients[i][k])),
      ),
    "young carrier frame",
  );
  const { center, rim } = port;
  const get = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const exact = (i: number, p: Vec) =>
    p.every((a, j) => Object.is(a, m.referencePosition[3 * i + j]));
  requireSixth(
    m.vertexIds[center] === stemID + "/v/cap/young" &&
      m.vertexOwners[center] === stemID &&
      exact(center, tip.position) &&
      rim.length === 24 &&
      new Set(rim).size === 24 &&
      !rim.includes(center),
    "cap center",
  );
  for (const [k, other] of Object.entries(m.ports))
    if (k !== "sixth")
      requireSixth(
        other.center !== center && !other.rim.includes(center),
        "aliased cap center",
      );

  // At the .94 pinned shaft knot the prior interval's terminal tangent
  // is exactly D-C. Recover its transport and the last two stalk rows.
  const chart = m.upperCyme.shaft,
    knot = chart.knots.indexOf(handle.axisT),
    span = chart.spans[knot - 1];
  requireSixth(
    knot > 0 &&
      span !== undefined &&
      span[3].every((a, i) => Object.is(a, handle.points[0][i])),
    "shaft chart",
  );
  const tangent = unit(sub(span[3], span[2])),
    entry = 0.625;
  const ahead = unit(sub(suffix(handle, entry).center, handle.points[0]));
  const transported = cross(tangent, unit(reject(ahead, tangent)));
  const row = pedicelSections(handle, entry, transported, unit(tip.basis[0]));
  const shift = row[0].shift;
  requireSixth(
    shift === -1 &&
      branch.rings.length === 17 &&
      branch.rings[16].ring.length === 24 &&
      branch.rings[15].ring.length === 24,
    "rim frame",
  );
  const cut = new Set<number>(),
    edges = new Map<number, { face: number; seen: boolean }>();
  const slots = rim.map((i, k) => {
    const j = (k + 24 + shift) % 24,
      b = rim[(k + 1) % 24];
    const q = branch.rings[15].ring[k],
      f = F.get(cap + k),
      g = F.get(stemID + "/f/wall/16/" + j + "/b");
    requireSixth(
      m.vertexIds[i] === stemID + "/v/upper/16/" + j &&
        m.vertexOwners[i] === stemID &&
        branch.rings[16].ring[k] === i &&
        exact(i, row[16].points[j]),
      "rim coordinate",
    );
    requireSixth(
      f !== undefined && m.faceOwners[f] === stemID && cyc(f, [center, i, b]),
      "cap winding or identity",
    );
    requireSixth(
      g !== undefined &&
        m.faceOwners[g] === stemID &&
        m.vertexIds[q] === stemID + "/v/upper/15/" + k &&
        m.vertexOwners[q] === stemID &&
        exact(q, row[15].points[k]) &&
        cyc(g, [q, b, i]),
      "retained mate",
    );
    cut.add(f);
    edges.set(b * nv + i, { face: g, seen: false });
    return f;
  });
  const boundary = new Set(rim);
  for (const [f, id] of m.faceIds.entries()) {
    if (cut.has(f)) continue;
    requireSixth(!id.startsWith(cap), "surviving cap winding");
    for (let k = 0; k < 3; k++) {
      const a = m.index[3 * f + k],
        b = m.index[3 * f + ((k + 1) % 3)];
      requireSixth(a !== center, "surviving reference to cap center");
      if (!boundary.has(a) || !boundary.has(b)) continue;
      const e = edges.get(a * nv + b);
      requireSixth(
        e !== undefined && e.face === f && !e.seen,
        "duplicate or foreign mate",
      );
      e.seen = true;
    }
  }
  requireSixth(
    cut.size === 24 &&
      edges.size === 24 &&
      [...edges.values()].every((e) => e.seen),
    "missing rim mate",
  );
  const n = unit(tip.basis[1]),
    u = unit(reject(sub(get(rim[0]), tip.position), n)),
    v = cross(n, u);
  const xyz = ([h, x, y]: Vec): Vec =>
    add(
      tip.position,
      mul(add(mul(n, h), add(mul(u, x), mul(v, y))), handle.endRadius),
    );
  return {
    center,
    rim: rim.slice(),
    slots,
    xyz,
    frame: {
      clusterId: tip.id,
      kind: tip.kind,
      sourceScale: tip.scale,
      sourceDelay: tip.delay,
      sourceNod: tip.nod,
    },
  };
}
