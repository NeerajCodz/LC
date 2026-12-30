import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { add, cross, mul, path, reject, sub, unit, type Vec } from "../rooted-fork/path.mjs";
import type { buildBorageSixthYoungPads } from "../sixth-young-pads/index.mjs";

export type Carrier = Pick<
  ReturnType<typeof buildBorageSixthYoungPads>,
  | "root"
  | "mouth"
  | "throat"
  | "vertexIds"
  | "vertexOwners"
  | "faceIds"
  | "faceOwners"
  | "referencePosition"
  | "position"
  | "index"
>;

export const bractOwner = "borage-original/cyme/bract/0";

type Source = ReturnType<typeof borageFrames>["bracts"][number];
type Window = {
  vertices: readonly (readonly [tag: string, point: Vec])[];
  faces: readonly (readonly [tag: string, corners: readonly [number, number, number]])[];
  mates?: readonly string[];
};
export type BractSeat = {
  owner: string;
  axisOwner: string;
  source: Source;
  rim: number[];
  replacedSlots: number[];
};

function unsafeSeat(source: Source, detail: string): never {
  const label = source.sourceStalkOrdinal === 7 ? "the first bract" : source.id;
  throw new Error(`No safe indexed Borage cyme wall seat for ${label}: ${detail}`);
}

function requireRoot(m: Carrier, root: Carrier["root"], source: Source, axisT: number) {
  const nv = m.vertexIds.length, nf = m.faceIds.length;
  if (
    source.axisT !== axisT || root.axisT !== axisT ||
    source.points[0].some((x, k) => !Object.is(x, root.position[k])) ||
    m.vertexOwners.length !== nv || m.referencePosition.length !== 3 * nv ||
    m.position.length !== 3 * nv || m.faceOwners.length !== nf ||
    m.index.length !== 3 * nf
  ) unsafeSeat(source, "wrong authored root or carrier streams");
}

function openWallDisk(
  m: Carrier, axisOwner: string, source: Source, owner: string,
  { vertices, faces, mates }: Window, blocked: ReadonlySet<number>,
): BractSeat {
  const rim = vertices.map(([tag, expected]) => {
    const id = `${axisOwner}/v/${tag}`;
    const i = m.vertexIds.indexOf(id);
    if (
      i < 0 || m.vertexIds.lastIndexOf(id) !== i || m.vertexOwners[i] !== axisOwner ||
      blocked.has(i) ||
      expected.some((x, k) =>
        !Object.is(x, m.referencePosition[3 * i + k]) ||
        !Object.is(Math.fround(x), m.position[3 * i + k]),
      )
    ) unsafeSeat(source, `wrong wall vertex ${id}`);
    return i;
  });
  const replacedSlots = faces.map(([tag, corners]) => {
    const id = `${axisOwner}/f/${tag}`;
    const f = m.faceIds.indexOf(id);
    if (
      f < 0 || m.faceIds.lastIndexOf(id) !== f || m.faceOwners[f] !== axisOwner ||
      corners.some((i, k) => m.index[3 * f + k] !== rim[i])
    ) unsafeSeat(source, `wrong cut triangle ${id}`);
    return f;
  });
  const reverse = new Map(rim.map((_, i) => [rim[(i + 1) % rim.length], i]));
  const boundary = new Set(rim);
  for (let f = 0; f < m.faceIds.length; f++) {
    if (replacedSlots.includes(f)) continue;
    for (let j = 0; j < 3; j++) {
      const a = m.index[3 * f + j], b = m.index[3 * f + (j + 1) % 3];
      if (!boundary.has(a)) continue;
      if (m.faceOwners[f] !== axisOwner) unsafeSeat(source, `non-axis incident face ${m.faceIds[f]}`);
      if (!boundary.has(b)) continue;
      const i = reverse.get(a);
      if (i === undefined || b !== rim[i] || (mates && m.faceIds[f] !== `${axisOwner}/f/${mates[i]}`))
        unsafeSeat(source, `unexpected wall mate ${m.faceIds[f]}`);
      reverse.delete(a);
    }
  }
  if (reverse.size) unsafeSeat(source, "missing reversed wall mates");
  return { owner, axisOwner, source, rim, replacedSlots };
}

export function openFirstCymeBractSeat(m: Carrier) {
  const { axis, pedicels: [stem], bracts } = borageFrames();
  const [source, ...unmeshedBracts] = bracts;
  const [station] = source.points;
  requireRoot(m, m.root, source, 0.14);

  // The first collar opens in sectors 9–15. This two-cell disk is centered
  // axially at .14 on the negative-Z flank, with an intact wall cell between
  // its sector-8 edge and the collar. It has no interior vertex to retire.
  const cells = [[11, 7], [11, 8], [12, 8], [13, 8], [13, 7], [12, 7]];
  const shaft = path(
    [axis.points[0], axis.points[1], station, axis.points[2]],
    [0, 0.125, source.axisT, 0.25],
  );
  const branchDirection = unit(sub(stem.points[1], station));
  const vertices = cells.map(([row, sector]) => {
    const t = source.axisT + (row - 12) * 0.004;
    const theta = (2 * Math.PI * (sector - 12)) / 24;
    const { center, tangent } = shaft(t);
    const radial = unit(reject(branchDirection, tangent));
    const side = cross(tangent, radial);
    const direction = add(mul(radial, Math.cos(theta)), mul(side, Math.sin(theta)));
    return [`${row}/${sector}`, add(center, mul(direction, axis.radius + t * (axis.endRadius - axis.radius)))] as const;
  });
  const faces = [
    ["wall/12/7/a", [0, 1, 2]],
    ["wall/12/7/b", [0, 2, 5]],
    ["wall/13/7/a", [5, 2, 3]],
    ["wall/13/7/b", [5, 3, 4]],
  ] as const;
  const seat = openWallDisk(m, axis.id, source, bractOwner, { vertices, faces }, new Set([...m.mouth, ...m.throat]));
  return { seat, unmeshedBracts };
}

type LaterCarrier = Carrier & Pick<ReturnType<typeof buildBorageSixthYoungPads>, "secondFork" | "middleCyme"> & {
  firstCymeBract: Pick<BractSeat, "rim">;
};

// Exact local samples from the retained #605 wall, not recalculated through
// the distal and middle shaft charts. The .46 departure ray's own cell uses
// a collar-mouth vertex; the neighboring sector-7 disk does not.
const distalWindow: Window = {
  vertices: [
    ["distal/9/6", [0.20061813140504198, 0.35815317151797504, 0.030391241275495275]],
    ["distal/9/7", [0.19907395400848177, 0.3611294844241879, 0.03409422415458967]],
    ["distal/10/7", [0.2041693099454068, 0.3631779700352934, 0.03466942664080757]],
    ["distal/11/7", [0.20927290684711033, 0.36505016939388446, 0.035227513542859794]],
    ["distal/11/6", [0.21059123320996523, 0.36207203770125146, 0.031483849281639234]],
    ["distal/10/6", [0.20559564058781676, 0.3601973019175576, 0.03094524095138395]],
  ],
  faces: [
    ["distal/10/6/a", [0, 1, 5]],
    ["distal/10/6/b", [1, 2, 5]],
    ["distal/11/6/a", [5, 2, 4]],
    ["distal/11/6/b", [2, 3, 4]],
  ],
  mates: ["distal/9/6/b", "distal/10/7/a", "distal/11/7/a", "distal/12/6/a", "distal/11/5/b", "distal/10/5/b"],
};
const middleWindow: Window = {
  vertices: [
    ["middle/9/7", [0.3757429161978819, 0.3734590140817357, 0.04239320541948162]],
    ["middle/9/8", [0.3763544688790361, 0.37576689448950823, 0.04548767976693233]],
    ["middle/10/8", [0.3857231880327375, 0.3728199632053608, 0.04587059580548418]],
    ["middle/11/8", [0.39472212540451057, 0.36976368111286617, 0.046205091284165965]],
    ["middle/11/7", [0.39403118655270425, 0.36756241938593615, 0.043123902253296896]],
    ["middle/10/7", [0.3850637592190487, 0.37057033100964887, 0.042780319161603526]],
  ],
  faces: [
    ["middle/10/7/a", [0, 1, 5]],
    ["middle/10/7/b", [1, 2, 5]],
    ["middle/11/7/a", [5, 2, 4]],
    ["middle/11/7/b", [2, 3, 4]],
  ],
  mates: ["middle/9/7/b", "middle/10/8/a", "middle/11/8/a", "middle/12/7/a", "middle/11/6/b", "middle/10/6/b"],
};

export function openRemainingCymeBractSeats(m: LaterCarrier) {
  const { axis, bracts: [, second, third] } = borageFrames();
  const branch = m.middleCyme.branches[0];
  requireRoot(m, m.secondFork.root, second, 0.30);
  requireRoot(m, branch.root, third, 0.46);
  if (second.id !== "borage-preview/stalk/8") unsafeSeat(second, "wrong authored source");
  if (third.id !== "borage-preview/stalk/9") unsafeSeat(third, "wrong authored source");
  const blocked = new Set([
    ...m.firstCymeBract.rim, ...m.mouth, ...m.throat,
    ...m.secondFork.mouth, ...m.secondFork.throat, ...branch.mouth, ...branch.throat,
  ]);
  const distal = openWallDisk(m, axis.id, second, "borage-original/cyme/bract/1", distalWindow, blocked);
  for (const v of distal.rim) blocked.add(v);
  return [distal, openWallDisk(m, axis.id, third, "borage-original/cyme/bract/2", middleWindow, blocked)] as const;
}
