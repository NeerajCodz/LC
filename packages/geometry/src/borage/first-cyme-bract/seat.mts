import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { add, cross, mul, path, reject, sub, unit } from "../rooted-fork/path.mjs";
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

function unsafeSeat(): never {
  throw new Error("No safe indexed Borage cyme wall seat for the first bract");
}

export function openFirstCymeBractSeat(m: Carrier) {
  const { axis, pedicels: [stem], bracts } = borageFrames();
  const [source, ...unmeshedBracts] = bracts;
  const [station] = source.points;
  const nv = m.vertexIds.length, nf = m.faceIds.length;
  if (
    m.root.axisT !== source.axisT ||
    station.some((x, k) => !Object.is(x, m.root.position[k])) ||
    m.vertexOwners.length !== nv || m.referencePosition.length !== 3 * nv ||
    m.position.length !== 3 * nv || m.faceOwners.length !== nf ||
    m.index.length !== 3 * nf
  ) unsafeSeat();

  // The first collar opens in sectors 9–15. This two-cell disk is centered
  // axially at .14 on the negative-Z flank, with an intact wall cell between
  // its sector-8 edge and the collar. It has no interior vertex to retire.
  const cells = [[11, 7], [11, 8], [12, 8], [13, 8], [13, 7], [12, 7]];
  const shaft = path(
    [axis.points[0], axis.points[1], station, axis.points[2]],
    [0, 0.125, source.axisT, 0.25],
  );
  const branchDirection = unit(sub(stem.points[1], station));
  const rim = cells.map(([row, sector]) => {
    const id = `${axis.id}/v/${row}/${sector}`;
    const i = m.vertexIds.indexOf(id);
    const t = source.axisT + (row - 12) * 0.004;
    const theta = (2 * Math.PI * (sector - 12)) / 24;
    const { center, tangent } = shaft(t);
    const radial = unit(reject(branchDirection, tangent));
    const side = cross(tangent, radial);
    const direction = add(mul(radial, Math.cos(theta)), mul(side, Math.sin(theta)));
    const expected = add(center, mul(direction, axis.radius + t * (axis.endRadius - axis.radius)));
    if (
      i < 0 || m.vertexIds.lastIndexOf(id) !== i || m.vertexOwners[i] !== axis.id ||
      m.mouth.includes(i) || m.throat.includes(i) ||
      expected.some((x, k) =>
        !Object.is(x, m.referencePosition[3 * i + k]) ||
        !Object.is(Math.fround(x), m.position[3 * i + k]),
      )
    ) unsafeSeat();
    return i;
  });
  const retired = [
    ["12/7/a", [0, 1, 2]],
    ["12/7/b", [0, 2, 5]],
    ["13/7/a", [5, 2, 3]],
    ["13/7/b", [5, 3, 4]],
  ] as const;
  const replacedSlots = retired.map(([tag, corners]) => {
    const id = `${axis.id}/f/wall/${tag}`;
    const f = m.faceIds.indexOf(id);
    if (
      f < 0 || m.faceIds.lastIndexOf(id) !== f || m.faceOwners[f] !== axis.id ||
      corners.some((i, k) => m.index[3 * f + k] !== rim[i])
    ) unsafeSeat();
    return f;
  });
  const mates = new Map(rim.map((v, i) => [rim[(i + 1) % rim.length], v]));
  const boundary = new Set(rim);
  for (let f = 0; f < nf; f++) {
    if (replacedSlots.includes(f)) continue;
    for (let j = 0; j < 3; j++) {
      const a = m.index[3 * f + j], b = m.index[3 * f + (j + 1) % 3];
      if (!boundary.has(a) || !boundary.has(b)) continue;
      if (mates.get(a) !== b || m.faceOwners[f] !== axis.id) unsafeSeat();
      mates.delete(a);
    }
  }
  if (mates.size) unsafeSeat();
  return { rim, replacedSlots, source, unmeshedBracts, axisOwner: axis.id };
}
