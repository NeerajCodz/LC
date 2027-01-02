import { pointAt, verifyBractContacts } from "../first-cyme-bract/contacts.mjs";
import { chordLengths, pinnedCurve } from "../middle-cyme-branches/curves.mjs";
import { add, cross, mul, reject, sub, unit, type Vec } from "../rooted-fork/path.mjs";
import type { buildBorageReferencePedicels } from "./pedicels.mjs";

type Carrier = ReturnType<typeof buildBorageReferencePedicels>;
type Role = "cauline-leaf" | "terminal-bract";
type Site = {
  id: string;
  role: Role;
  rows: readonly [number, number];
  sector: number;
  mid: Vec;
  end: Vec;
  upper: Vec;
  width: number;
  bias: number;
};

// Relative to the actual six-pin wall seat in portrait space (+Y up, +Z front).
// The two cauline blades alternate across the bare trunk; the terminal pair
// fills separate gaps on the hook, not opposite sides of one whorl.
const sites: readonly Site[] = [
  {
    id: "lower-cauline", role: "cauline-leaf", rows: [58, 59], sector: 22,
    mid: [0.079, -0.009, 0.027], end: [0.165, -0.054, 0.040], upper: [0, 0.50, 1],
    width: 0.027, bias: 0.10,
  }, {
    id: "upper-cauline", role: "cauline-leaf", rows: [110, 111], sector: 13,
    mid: [-0.058, -0.013, 0.016], end: [-0.113, -0.059, 0.022], upper: [0, 0.75, 1],
    width: 0.022, bias: -0.13,
  }, {
    id: "larger-terminal", role: "terminal-bract", rows: [8, 9], sector: 13,
    mid: [-0.017, 0.001, -0.003], end: [-0.035, -0.008, -0.015], upper: [0, 0.70, 1],
    width: 0.0058, bias: 0.11,
  }, {
    id: "smaller-terminal", role: "terminal-bract", rows: [40, 41], sector: 20,
    mid: [0.012, -0.0045, 0.007], end: [0.023, -0.014, 0.008], upper: [0, 0.74, 1],
    width: 0.0035, bias: -0.10,
  },
];

// Chord station and half-width fraction. The first section uses the measured
// seat instead; then the winged petiole widens into a cambered, tapering blade.
const leafProfile = [
  [0, 0], [0.018, 0.11], [0.043, 0.095], [0.075, 0.09], [0.112, 0.092],
  [0.15, 0.11], [0.195, 0.17], [0.25, 0.44], [0.32, 0.78], [0.40, 0.98],
  [0.47, 1], [0.56, 0.93], [0.65, 0.79], [0.74, 0.61], [0.82, 0.43],
  [0.90, 0.26], [0.95, 0.14], [0.98, 0.055],
] as const;
const bractProfile = [
  [0, 0], [0.045, 0.34], [0.09, 0.32], [0.14, 0.33], [0.21, 0.50], [0.30, 0.78],
  [0.39, 1], [0.48, 0.96], [0.58, 0.81], [0.68, 0.63], [0.77, 0.45],
  [0.85, 0.30], [0.92, 0.17], [0.97, 0.065],
] as const;
const profileFor = (role: Role) => role === "cauline-leaf" ? leafProfile : bractProfile;
const sides = 12;
const pins = Array.from({ length: sides }, (_, j) => {
  const angle = ((j + 5) * Math.PI) / 6;
  return [Math.cos(angle), Math.sin(angle)] as const;
});
const turn = (j: number, n: number) => (j + 1) % n;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (p: Vec) => Math.hypot(...p);

type Cut = { id: string; parentOwner: string; corners: readonly [number, number, number]; slot: number };
type Mate = { owner: string; to: number; found: boolean };

function openDisks(carrier: Carrier) {
  const { trunk, cymes, vertexIds, vertexOwners, faceIds, faceOwners, index, referencePosition, position } = carrier;
  const terminal = cymes.find(({ id }) => id === "terminal");
  if (!terminal) throw new Error("Missing Borage foliage terminal axis");
  const cuts = new Map<string, Cut>();
  const mates = new Map<number, Mate>();
  const seats = sites.map(({ rows, sector, ...site }) => {
    const parent = site.role === "cauline-leaf" ? trunk : terminal;
    const owner = `borage-reference-shoot/foliage/${site.id}`;
    const [mid, top] = rows, bottom = mid - 1, next = turn(sector, 24);
    const slots = [[bottom, sector], [bottom, next], [mid, next], [top, next], [top, sector], [mid, sector]];
    const rim = slots.map(([row, k]) => {
      const v = parent.sections[row]?.[k];
      const id = `${parent.owner}/v/${row}/${k}`;
      if (v === undefined || v < 0 || vertexIds[v] !== id || vertexOwners[v] !== parent.owner ||
          pointAt(referencePosition, v).some((x, j) => !Number.isFinite(x) || !Object.is(Math.fround(x), position[3 * v + j])))
        throw new Error(`Wrong Borage foliage seat pin: ${id}`);
      return v;
    });
    for (const [j, v] of rim.entries()) {
      if (mates.has(v)) throw new Error(`Repeated Borage foliage seat pin: ${vertexIds[v]}`);
      mates.set(v, { owner: parent.owner, to: rim[(j + rim.length - 1) % rim.length], found: false });
    }
    function retire(key: string, corners: Cut["corners"]) {
      const id = `${parent.owner}/f/wall/${key}`;
      const cut = { id, parentOwner: parent.owner, corners, slot: -1 };
      cuts.set(id, cut);
      return cut;
    }
    const disk = [
      retire(`${mid}/${sector}/a`, [rim[0], rim[1], rim[2]]),
      retire(`${mid}/${sector}/b`, [rim[0], rim[2], rim[5]]),
      retire(`${top}/${sector}/a`, [rim[5], rim[2], rim[3]]),
      retire(`${top}/${sector}/b`, [rim[5], rim[3], rim[4]]),
    ];
    return { ...site, rows, sector, owner, parentOwner: parent.owner, rim, disk };
  });

  // Insist on the literal two-cell wall disk and one reversed retained mate
  // on each rim edge. In particular, a prior collar may not share a pin.
  for (const [f, id] of faceIds.entries()) {
    const offset = 3 * f;
    const cut = cuts.get(id);
    if (cut) {
      if (cut.slot !== -1 || faceOwners[f] !== cut.parentOwner ||
          cut.corners.some((v, j) => index[offset + j] !== v))
        throw new Error(`Wrong Borage foliage cut triangle: ${id}`);
      cut.slot = f;
      continue;
    }
    for (let j = 0; j < 3; j++) {
      const a = index[offset + j], mate = mates.get(a);
      if (!mate) continue;
      if (faceOwners[f] !== mate.owner) throw new Error(`Non-axis Borage foliage seat neighbor: ${id}`);
      const b = index[offset + turn(j, 3)];
      if (!mates.has(b)) continue;
      if (b !== mate.to || mate.found) throw new Error(`Unexpected Borage foliage wall mate: ${id}`);
      mate.found = true;
    }
  }
  for (const { id, slot } of cuts.values()) if (slot === -1) throw new Error(`Missing Borage foliage cut triangle: ${id}`);
  for (const [v, { found }] of mates) if (!found) throw new Error(`Missing Borage foliage wall mate: ${vertexIds[v]}`);
  return seats;
}

export function graftBorageReferenceFoliage(base: Carrier) {
  const seats = openDisks(base);
  const added = seats.reduce((n, { role }) => n + sides * profileFor(role).length + 1, 0);
  const vertexCount = base.vertexIds.length + added;
  const faceCount = base.faceIds.length + 2 * added;
  const referencePosition = new Float64Array(3 * vertexCount);
  const position = new Float32Array(referencePosition.length);
  const index = vertexCount <= 0x10000 ? new Uint16Array(3 * faceCount) : new Uint32Array(3 * faceCount);
  referencePosition.set(base.referencePosition);
  position.set(base.position);
  index.set(base.index);
  const vertexIds = base.vertexIds.slice(), vertexOwners = base.vertexOwners.slice();
  const faceIds = base.faceIds.slice(), faceOwners = base.faceOwners.slice();

  const foliage = seats.map(({ id, owner, role, parentOwner, rows, sector, rim, disk, mid, end, upper, width, bias }) => {
    const replacedSlots = disk.map(({ slot }) => slot);
    const retiredFaceIds = disk.map(({ id }) => id);
    const faces: number[] = [];
    function vertex(key: string, p: Vec) {
      const v = vertexIds.length;
      vertexIds.push(`${owner}/v/${key}`);
      vertexOwners.push(owner);
      referencePosition.set(p, 3 * v);
      position.set(p, 3 * v);
      return v;
    }
    function face(key: string, a: number, b: number, c: number) {
      const f = replacedSlots[faces.length] ?? faceIds.length;
      faceIds[f] = `${owner}/f/${key}`;
      faceOwners[f] = owner;
      index[3 * f] = a;
      index[3 * f + 1] = b;
      index[3 * f + 2] = c;
      faces.push(f);
    }

    const [a, b, c, d, e, f] = rim.map((v) => pointAt(referencePosition, v));
    const origin = mul(add(c, f), 0.5);
    const height = mul(sub(add(d, e), add(a, b)), 0.5);
    const breadth = sub(c, f);
    const seed = unit(height);
    const departure = unit(cross(breadth, seed));
    const leaf = role === "cauline-leaf";
    // Lift the first ring on the wall normal before turning the free blade.
    // Every remaining section is measured in the pin-oriented local frame.
    const tipPoint = add(origin, end);
    const controls = [add(origin, mul(departure, leaf ? 0.0028 : 0.0019)), add(origin, mul(mid, 0.44)), add(origin, mid), tipPoint];
    const knots = chordLengths(controls);
    const spine = pinnedCurve(controls, knots, departure);
    const run = knots[knots.length - 1];
    const sections = profileFor(role).map(([t, envelope], row) => {
      const { center, tangent } = spine.at(t * run);
      const u = unit(reject(seed, tangent));
      const v = cross(tangent, u);
      const desired = unit(cross(upper, tangent));
      const roll = Math.min(1, t / (leaf ? 0.28 : 0.36));
      const theta = roll * roll * (3 - 2 * roll) * Math.atan2(dot(v, desired), dot(u, desired));
      const along = add(mul(u, Math.cos(theta)), mul(v, Math.sin(theta)));
      const normal = cross(tangent, along);
      const halfWidth = row === 0 ? 0.38 * length(height) : width * envelope;
      const petiole = Math.max(0, 1 - t / 0.25);
      const halfThickness = row === 0 ? 0.42 * length(breadth) : halfWidth * (0.047 + 0.21 * petiole);
      const swell = Math.sin(Math.PI * t);
      return pins.map(([x, y], j) => {
        const panel = halfWidth * x * (1 + bias * swell * x);
        const arch = 0.15 * halfWidth * swell * (1 - x * x);
        return vertex(`${row}/${j}`, add(center, add(mul(along, panel), mul(normal, halfThickness * y + arch))));
      });
    });
    const tip = vertex("tip", tipPoint);

    // The two triangles of each wall cell disappear. The 6-to-12 annulus
    // follows their old boundary directions, reusing the actual six indices.
    const first = sections[0];
    for (const [j, a] of rim.entries()) {
      const k = turn(j, rim.length);
      const b = rim[k], x = first[2 * j], y = first[2 * j + 1], z = first[2 * k];
      face(`neck/${j}/a`, a, y, x);
      face(`neck/${j}/b`, a, b, y);
      face(`neck/${j}/c`, b, z, y);
    }
    for (let row = 1; row < sections.length; row++) {
      const a = sections[row - 1], b = sections[row];
      for (let j = 0; j < sides; j++) {
        const k = turn(j, sides);
        face(`blade/${row}/${j}/a`, a[j], a[k], b[k]);
        face(`blade/${row}/${j}/b`, a[j], b[k], b[j]);
      }
    }
    const last = sections[sections.length - 1];
    for (const [j, a] of last.entries()) face(`tip/${j}`, a, last[turn(j, sides)], tip);
    return { id, owner, role, parentOwner, rows, sector, rim, sections, tip, retiredFaceIds, replacedSlots, faces };
  });

  return { ...base, referencePosition, position, index, vertexIds, vertexOwners, faceIds, faceOwners, foliage };
}

/** Check each patch (including itself) against the completed portrait. A
 * separate broad phase per patch keeps their disjoint bounds useful. The
 * shared oracle permits only true incident edge/vertex contact in both streams. */
export function verifyBorageReferenceFoliageContacts(
  { referencePosition, position, index, faceIds }: Pick<Carrier, "referencePosition" | "position" | "index" | "faceIds">,
  foliage: ReturnType<typeof graftBorageReferenceFoliage>["foliage"],
) {
  for (const { faces } of foliage) verifyBractContacts(referencePosition, position, index, faceIds, faces);
}
