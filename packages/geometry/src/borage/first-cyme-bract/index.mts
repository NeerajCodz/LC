import { add, cross, mul, path, reject, sub, unit } from "../rooted-fork/path.mjs";
import { buildBorageSixthYoungPads } from "../sixth-young-pads/index.mjs";
import { checkCapacity } from "../upper-cyme-original-variant/inlet.mjs";
import { pointAt, verifyBractContacts } from "./contacts.mjs";
import { openFirstCymeBractSeat, openRemainingCymeBractSeats, type BractSeat, type Carrier } from "./seat.mjs";

// The blade has a short neck, widening shoulders and a drawn-out tip. The
// envelopes are authored unitless fractions of the retained width and taper.
const profile = [
  [0.042, 0.16], [0.085, 0.23], [0.14, 0.41], [0.20, 0.64],
  [0.27, 0.89], [0.35, 1], [0.45, 0.93], [0.56, 0.76],
  [0.67, 0.57], [0.78, 0.36], [0.88, 0.19], [0.94, 0.07], [0.97, 0],
] as const;
const sections = 12;

function graftBracts(prior: Carrier, seats: readonly BractSeat[]) {
  const nv = prior.vertexIds.length, nf = prior.faceIds.length;
  const addedVertices = seats.length * (profile.length * sections + 1);
  const faceCount = nf + 2 * addedVertices;
  checkCapacity(nv + addedVertices);
  const referencePosition = new Float64Array(3 * (nv + addedVertices));
  referencePosition.set(prior.referencePosition);
  const position = new Float32Array(referencePosition.length);
  position.set(prior.position);
  const index = new Uint16Array(3 * faceCount);
  index.set(prior.index);
  const vertexIds = prior.vertexIds.slice(), vertexOwners = prior.vertexOwners.slice();
  const faceIds = prior.faceIds.slice(), faceOwners = prior.faceOwners.slice();
  const addedFaces: number[] = [];

  const bracts = seats.map(({ owner, axisOwner, source, rim, replacedSlots }) => {
    let cut = 0;
    function vertex(key: string, point: [number, number, number]) {
      const v = vertexIds.length;
      vertexIds.push(`${owner}/v/${key}`);
      vertexOwners.push(owner);
      referencePosition.set(point, 3 * v);
      position.set(point, 3 * v);
      return v;
    }
    function face(key: string, a: number, b: number, c: number) {
      const f = cut < replacedSlots.length ? replacedSlots[cut++] : faceIds.length;
      faceIds[f] = `${owner}/f/${key}`;
      faceOwners[f] = owner;
      index[3 * f] = a;
      index[3 * f + 1] = b;
      index[3 * f + 2] = c;
      addedFaces.push(f);
    }

    const seat = rim.map((v) => pointAt(prior.referencePosition, v));
    const attach = mul(add(seat[2], seat[5]), 0.5);
    const widthSeed = sub(add(seat[3], seat[4]), add(seat[0], seat[1]));
    const carry = sub(attach, source.points[0]);
    const curve = path(source.points, [0, 0.51, 1]);
    const rings = profile.map(([t, envelope], r) => {
      const { center, tangent } = curve(t);
      // Carry the real wall offset into the neck and let it fade toward the
      // retained tip; the source path inside the axis is not rendered.
      const spine = add(center, mul(carry, (1 - t) ** 2));
      const width = unit(reject(widthSeed, tangent)), normal = cross(tangent, width);
      const radius = source.endRadius + (source.radius - source.endRadius) * envelope;
      const halfThickness = source.flatten * radius + 0.0012 * Math.max(0, 1 - t / 0.14) ** 2;
      return Array.from({ length: sections }, (_, j) => {
        // Phase the blade's twelve samples to the six literal seam vertices.
        const angle = ((j + 5) * Math.PI) / 6;
        const x = Math.cos(angle), y = Math.sin(angle);
        const camber = 0.07 * radius * Math.sin(Math.PI * t) * x * x;
        return vertex(`${r}/${j}`, add(spine, add(mul(width, radius * x), mul(normal, halfThickness * y + camber))));
      });
    });
    const tip = vertex("tip", source.points[2]);
    const first = rings[0];
    for (const [j, a] of rim.entries()) {
      const next = (j + 1) % rim.length;
      const b = rim[next], x = first[2 * j], y = first[2 * j + 1], z = first[2 * next];
      face(`neck/${j}/a`, a, y, x);
      face(`neck/${j}/b`, a, b, y);
      face(`neck/${j}/c`, b, z, y);
    }
    for (let r = 1; r < rings.length; r++) {
      const a = rings[r - 1], b = rings[r];
      for (let j = 0; j < sections; j++) {
        const next = (j + 1) % sections;
        face(`blade/${r}/${j}/a`, a[j], a[next], b[next]);
        face(`blade/${r}/${j}/b`, a[j], b[next], b[j]);
      }
    }
    const last = rings[rings.length - 1];
    for (const [j, a] of last.entries()) face(`tip/${j}`, a, last[(j + 1) % sections], tip);
    return { owner, axisOwner, source, rim, rings, tip, retiredFaceIds: replacedSlots.map((f) => prior.faceIds[f]) };
  });
  // Includes contacts within each patch, between both new patches, and with
  // retained tissue (including all collars and the first bract), in both streams.
  verifyBractContacts(referencePosition, position, index, faceIds, addedFaces);
  return { mesh: { vertexIds, vertexOwners, faceIds, faceOwners, referencePosition, position, index }, bracts };
}

/** Opt-in static first bract on the authored proximal cyme wall. No runtime
 * wiring, measured dimensions, movement or correspondence with legacy faces. */
export function graftBorageFirstCymeBract<M extends Carrier>(prior: M) {
  const { seat, unmeshedBracts } = openFirstCymeBractSeat(prior);
  const { mesh, bracts: [{ owner, axisOwner, source, rim, rings, tip, retiredFaceIds }] } = graftBracts(prior, [seat]);
  return {
    ...prior, ...mesh,
    firstCymeBract: { owner, axisOwner, source, unmeshedBracts, rim, rings, tip, retiredFaceIds },
  };
}

export function buildBorageFirstCymeBract() {
  return graftBorageFirstCymeBract(buildBorageSixthYoungPads());
}

export function graftBorageRemainingCymeBracts<M extends ReturnType<typeof buildBorageFirstCymeBract>>(prior: M) {
  const { mesh, bracts: [second, third] } = graftBracts(prior, openRemainingCymeBractSeats(prior));
  return { ...prior, ...mesh, remainingCymeBracts: [second, third] as const };
}

/** All three authored bracts on the original cyme; static and opt-in. */
export function buildBorageOriginalCymeBracts() {
  return graftBorageRemainingCymeBracts(buildBorageFirstCymeBract());
}
