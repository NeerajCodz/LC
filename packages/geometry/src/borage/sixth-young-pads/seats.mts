import type { buildBorageFifthYoungIncludedCorolla } from "../fifth-young-included-corolla/index.mjs";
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
import { corollaSample, hollow } from "../sixth-young-bud/profiles.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";

export const base = "borage-original/cluster/6/";
export const padOwner = base + "immature-staminal-pad/";
const lined = base + "corolla";
const floorOwner = base + "receptacle";
const fifthFloor = "borage-original/cluster/5/receptacle/chamber-floor";
const stations = [4, 11, 18, 25, 32];
// The neighbors are independent checkerboards: the cut's diagonal does
// not prescribe a diagonal in a retained row. Pin each actual stable triple.
const reverse = [
  [
    ["11/4/b", "10/5", "11/5", "11/4"],
    ["12/5/a", "11/5", "11/6", "12/5"],
    ["13/4/a", "12/4", "12/5", "13/4"],
    ["13/3/a", "12/3", "12/4", "13/3"],
    ["12/2/b", "11/3", "12/3", "12/2"],
    ["11/3/b", "10/4", "11/4", "11/3"],
  ],
  [
    ["11/11/b", "10/12", "11/12", "11/11"],
    ["12/12/a", "11/12", "11/13", "12/12"],
    ["13/11/a", "12/11", "12/12", "13/11"],
    ["13/10/a", "12/10", "12/11", "13/10"],
    ["12/9/b", "11/10", "12/10", "12/9"],
    ["11/10/b", "10/11", "11/11", "11/10"],
  ],
  [
    ["11/18/b", "10/18", "11/19", "11/18"],
    ["12/19/b", "11/19", "12/20", "12/19"],
    ["13/18/a", "12/18", "12/19", "13/19"],
    ["13/17/a", "12/17", "12/18", "13/18"],
    ["12/16/a", "11/16", "11/17", "12/17"],
    ["11/17/b", "10/17", "11/18", "11/17"],
  ],
  [
    ["11/25/b", "10/25", "11/26", "11/25"],
    ["12/26/b", "11/26", "12/27", "12/26"],
    ["13/25/a", "12/25", "12/26", "13/26"],
    ["13/24/a", "12/24", "12/25", "13/25"],
    ["12/23/a", "11/23", "11/24", "12/24"],
    ["11/24/b", "10/24", "11/25", "11/24"],
  ],
  [
    ["11/32/b", "10/32", "11/33", "11/32"],
    ["12/33/b", "11/33", "12/34", "12/33"],
    ["13/32/a", "12/32", "12/33", "13/32"],
    ["13/31/a", "12/31", "12/32", "13/32"],
    ["12/30/a", "11/30", "11/31", "12/31"],
    ["11/31/b", "10/31", "11/32", "11/31"],
  ],
];
type Prior = ReturnType<typeof buildBorageFifthYoungIncludedCorolla>;
export type SixthPadInput = Prior;
export const added = 245;
const same = (a: ArrayLike<number> | undefined, b: readonly number[]) =>
  a?.length === b.length && b.every((x, i) => Object.is(x, a[i]));
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export type ChartPoint = [support: number, tangential: number, height: number];

function req(value: unknown, reason: string): asserts value {
  if (!value) throw new Error("invalid sixth pad " + reason);
}
export function openSixthPadSeats(m: SixthPadInput) {
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  checkCapacity(nv + added);
  req(
    m.index instanceof Uint16Array &&
      m.referencePosition instanceof Float64Array &&
      m.position instanceof Float32Array &&
      m.index.length === 3 * nf &&
      m.faceOwners.length === nf &&
      m.vertexOwners.length === nv &&
      m.referencePosition.length === 3 * nv &&
      m.position.length === 3 * nv &&
      m.ports &&
      !("fifth" in m.ports) &&
      !("sixth" in m.ports) &&
      !("sixthYoungPads" in m),
    "layout",
  );
  const b = m.sixthYoungBud,
    f = m.fifthIncludedCorolla;
  req(
    f?.sourceClusterId === "borage-preview/cluster/5" &&
      f.outer.length === 9 &&
      f.inner.length === 9 &&
      f.lip.length === 7 &&
      m.youngBudFifth?.floor?.rim.length === 24,
    "fifth included precursor",
  );
  const { clusters, pedicels } = borageFrames();
  const tip = clusters[6],
    handle = pedicels[5];
  const branch = m.upperCyme?.branches[1];
  req(
    b?.frame?.clusterId === tip.id &&
      b.frame.kind === "young" &&
      b.frame.sourceScale === tip.scale &&
      b.frame.sourceDelay === tip.delay &&
      b.frame.sourceNod === tip.nod &&
      branch?.branchId === handle.id &&
      branch.tipClusterId === tip.id &&
      branch.tip.kind === tip.kind &&
      branch.tip.scale === tip.scale &&
      branch.tip.delay === tip.delay &&
      branch.tip.nod === tip.nod &&
      same(branch.tip.position, tip.position) &&
      branch.tip.basis.every((v, i) => same(v, tip.basis[i])) &&
      b.mountRim.length === 24 &&
      b.corolla.hollow.length === 21,
    "source frame or inner seat",
  );
  const vertices = new Map(m.vertexIds.map((id, i) => [id, i]));
  const faces = new Map(m.faceIds.map((id, i) => [id, i]));
  req(vertices.size === nv && faces.size === nf, "duplicate donor identifiers");
  req(
    m.faceIds[m.upperCyme.firstFace] ===
      "borage-preview/stalk/0/f/upper-original/1/0/a",
    "upper precursor anchor",
  );
  for (let j = 0; j < 3 * nv; j++)
    checkPoint(m.referencePosition[j], m.position[j]);
  const at = (i: number): Vec => [
    m.referencePosition[3 * i],
    m.referencePosition[3 * i + 1],
    m.referencePosition[3 * i + 2],
  ];
  const N = unit(tip.basis[1]),
    U = unit(reject(sub(at(b.mountRim[0]), tip.position), N)),
    V = cross(N, U),
    R = handle.endRadius;
  req(
    same(U, [-0.07949622520002136, 0.35998200134988717, 0.9295661939222389]),
    "origin phase pin",
  );
  const world = ([h, x, y]: Vec) =>
    add(tip.position, mul(add(mul(N, h), add(mul(U, x), mul(V, y))), R));
  function local(p: Vec): Vec {
    const q = sub(p, tip.position);
    return [dot(q, U) / R, dot(q, V) / R, dot(q, N) / R];
  }
  const floor = b.proofFloor.center;
  req(
    vertices.get(floorOwner + "/v/chamber-floor/center") === floor &&
      m.vertexOwners[floor] === floorOwner &&
      same(at(floor), world([0.854, 0.006, -0.005])) &&
      vertices.get(fifthFloor + "/v/center") === m.youngBudFifth.floor.center &&
      b.proofFloor.rim.length === 24 &&
      b.proofFloor.rim.every((v, i) => v === b.corolla.hollow[20][i]),
    "proof floor pin",
  );
  const floorFaces = new Set<number>();
  for (const [i, a] of b.proofFloor.rim.entries()) {
    const f = faces.get(floorOwner + "/f/chamber-floor/" + i);
    req(
      f !== undefined &&
        m.faceOwners[f] === floorOwner &&
        same(m.index.subarray(3 * f, 3 * f + 3), [
          floor,
          a,
          b.proofFloor.rim[(i + 1) % 24],
        ]),
      "proof floor fan",
    );
    floorFaces.add(f);
  }
  function sample(r: number, k: number) {
    const i = vertices.get(lined + "/v/hollow/" + r + "/" + k);
    req(
      i !== undefined &&
        m.vertexOwners[i] === lined &&
        i === b.corolla.hollow[r][k] &&
        same(at(i), world(corollaSample(hollow[r], k))),
      "physical phase pin",
    );
    return i;
  }
  function face(id: string, triple: number[], kind: string) {
    const f = faces.get(lined + "/f/hollow/" + id);
    req(
      f !== undefined &&
        m.faceOwners[f] === lined &&
        same(m.index.subarray(3 * f, 3 * f + 3), triple),
      kind + " " + id,
    );
    return f;
  }
  const used = new Map<number, number>(),
    cut = new Set<number>(),
    opp = new Map<number, { to: number; at: number }>();
  const seats = stations.map((j, k) => {
    const C = (i: number) => sample(11, i),
      D = (i: number) => sample(12, i);
    const B = k < 2;
    const c = C(j),
      c1 = C(j + 1),
      c0 = C(j - 1),
      d = D(j),
      d1 = D(j + 1),
      d0 = D(j - 1);
    const rim = [c, c1, d1, d, d0, c0];
    const slots = [];
    for (const i of [j - 1, j]) {
      const a = C(i),
        b = C(i + 1),
        c = D(i + 1),
        d = D(i);
      slots.push(face("12/" + i + "/a", B ? [a, b, d] : [a, b, c], "cut seat"));
      slots.push(face("12/" + i + "/b", B ? [b, c, d] : [a, c, d], "cut seat"));
    }
    const peers = reverse[k].map(([id, ...triple]) =>
      face(
        id,
        triple.map((v) => {
          const [r, j] = v.split("/").map(Number);
          return sample(r, j);
        }),
        "seat reverse mate",
      ),
    );
    for (const [i, a] of rim.entries()) {
      const b = rim[(i + 1) % 6];
      req(!used.has(a) && a !== floor, "aliased seat floor pin");
      used.set(a, k);
      opp.set(b, { to: a, at: peers[i] });
    }
    for (const f of slots) cut.add(f);
    const t = (j * Math.PI) / 18,
      ux = Math.cos(t),
      uy = Math.sin(t);
    function toChart(x: Vec): ChartPoint {
      const [a, b, h] = local(x),
        s = (h - 1.12) / 0.46;
      const q = a - (0.008 + 0.008 * s),
        r = b - (-0.006 - 0.008 * s);
      return [ux * q + uy * r, -uy * q + ux * r, h];
    }
    function fromChart([r, s, h]: ChartPoint): Vec {
      const a = (h - 1.12) / 0.46;
      return world([
        h,
        ux * r - uy * s + 0.008 + 0.008 * a,
        uy * r + ux * s - 0.006 - 0.008 * a,
      ]);
    }
    const footprint = rim.map((i) => toChart(at(i)));
    const trim = slots.map((f) =>
      Array.from(m.index.subarray(3 * f, 3 * f + 3), (i) => toChart(at(i))),
    );
    return { rim, slots, sector: j, toChart, fromChart, footprint, trim };
  });
  for (const [f, id] of m.faceIds.entries()) {
    if (cut.has(f)) continue;
    const q = m.index.subarray(3 * f, 3 * f + 3);
    req(
      q[0] !== q[1] && q[1] !== q[2] && q[0] !== q[2] && q.every((i) => i < nv),
      "retained buffer triangle",
    );
    if (q.includes(floor) || id.startsWith(floorOwner + "/f/chamber-floor/"))
      req(floorFaces.has(f), "retained floor use");
    for (const [k, a] of q.entries()) {
      const b = q[(k + 1) % 3];
      if (!used.has(a) || !used.has(b)) continue;
      const expected = opp.get(a);
      req(expected?.at === f && expected.to === b, "extra seat reverse mate");
      opp.delete(a);
    }
  }
  req(
    cut.size === 20 && used.size === 30 && opp.size === 0,
    "incomplete seat rim",
  );
  return { seats, at, local };
}
