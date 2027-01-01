import { buildBorageOriginalCymeBracts } from "../first-cyme-bract/index.mjs";
import { extractBorageReferenceMatureHead } from "../reference-head/mature.mjs";
import { prepareBorageReferencePointedContour } from "../reference-head/pointed.mjs";
import { buildBorageReferenceYoungHead } from "../reference-head/young.mjs";
import { add, cross, mul, sub, type Vec } from "../rooted-fork/path.mjs";
import { graftBorageReferenceFoliage, verifyBorageReferenceFoliageContacts } from "./foliage.mjs";
import { buildBorageReferenceShoot } from "./index.mjs";
import { referenceBudLongitudinalScales, referencePedicels } from "./inflorescences.mjs";
import { buildBorageReferencePedicels } from "./pedicels.mjs";

const sides = 24;
const maturePrefix = "borage-original/cluster/1/";
type Carrier = ReturnType<typeof graftBorageReferenceFoliage>;
type Pedicel = Carrier["pedicels"][number];
type Young = ReturnType<typeof buildBorageReferenceYoungHead>;
type Precision = "float32" | "float64";
type Points = Float32Array | Float64Array;
type Indices = Uint16Array | Uint32Array;
type CarrierRole = "trunk" | "cyme" | "collar" | "pedicel" | "crop" | "axis-tip" | Carrier["foliage"][number]["role"];
type MatureRole = "calyx" | "corolla" | "faucal-scale" | "androecium" | "gynoecium";
type FaceRole = CarrierRole | MatureRole | Young["faceRoles"][number];

type Head = Pick<Pedicel, "id" | "cymeId" | "site" | "mount"> & {
  owner: string;
  stage: "mature" | "bud";
  contour?: "pointed";
  scale: number;
  vertexStart: number;
  vertexCount: number;
  faceStart: number;
  faceCount: number;
  sepalTips?: number[];
  corollaAperture?: number[];
};

function matureRole(owner: string): MatureRole {
  const relative = owner.slice(maturePrefix.length);
  if (relative === "calyx" || relative.startsWith("sepal/")) return "calyx";
  if (relative.startsWith("corolla/faucal-scale/")) return "faucal-scale";
  if (relative === "corolla" || relative.startsWith("corolla/")) return "corolla";
  if (relative === "gynoecium" || relative.startsWith("gynoecium/")) return "gynoecium";
  if (relative.startsWith("androecium/")) return "androecium";
  throw new Error(`Unknown original Borage head tissue: ${owner}`);
}

const nextCorner = (c: number) => c + (c % 3 === 2 ? -2 : 1);
const nextPin = (k: number) => (k + 1) % sides;

function checkDonorRim(index: Indices, rim: readonly number[]) {
  if (rim.length !== sides || !rim.every((v, k) => v === k))
    throw new Error("Reference Borage donor no longer starts with its 24 phase pins");
  const hits = new Uint8Array(sides);
  for (let c = 0; c < index.length; c++) {
    const a = index[c], b = index[nextCorner(c)];
    if (a >= sides || b >= sides) continue;
    if (b !== nextPin(a) || ++hits[a] !== 1)
      throw new Error("Reference Borage donor traverses a mount edge in the wrong direction");
  }
  if (hits.includes(0)) throw new Error("Incomplete reference Borage donor mount");
}

function provenance(donor: { vertexIds: string[]; faceIds: string[] }, rim: number[]) {
  return Object.freeze({
    vertexIds: Object.freeze(donor.vertexIds),
    faceIds: Object.freeze(donor.faceIds),
    rim: Object.freeze(rim),
  });
}

function buildTemplates() {
  const mature = extractBorageReferenceMatureHead(buildBorageOriginalCymeBracts());
  const young = buildBorageReferenceYoungHead();
  checkDonorRim(mature.index, mature.rim);
  checkDonorRim(young.index, young.mountRim);
  return {
    mature: { ...mature, radius: 0.0085, faceRoles: mature.faceOwners.map(matureRole) },
    pointedContour: prepareBorageReferencePointedContour(mature),
    bud: {
      referencePosition: young.referencePosition, index: young.index,
      vertexIds: young.vertexIds, vertexOwners: young.vertexOwners,
      faceIds: young.faceIds, faceOwners: young.faceOwners, faceRoles: young.faceRoles,
      sepalTips: young.sepalTips, corollaAperture: young.corollaAperture, radius: 0.0036,
    },
    matureDonor: provenance(mature, mature.rim),
    youngDonor: provenance(young, young.mountRim),
  };
}

let templates: ReturnType<typeof buildTemplates> | undefined;

function prepareCarrier(carrier: Carrier, faceRoles: FaceRole[]) {
  const { index, faceIds, faceOwners, pedicels, trunk, cymes, attachments, ports, foliage } = carrier;
  const owners = new Map<string, CarrierRole>([[trunk.owner, "trunk"]]);
  const caps = new Map(ports.map(({ id, owner }) => [owner, `${owner}/f/cap/${id}/`]));
  for (const { owner } of cymes) owners.set(owner, "cyme");
  for (const { collarOwner } of attachments) if (collarOwner) owners.set(collarOwner, "collar");
  for (const { owner, role } of foliage) owners.set(owner, role);

  const necks = pedicels.map((): number[] => []);
  const pedicelByOwner = new Map<string, number>();
  // Each vertex may belong to at most one pedicel outlet. A single pass
  // over carrier half-edges checks the 24 reverse boundary edges per outlet.
  const pins = new Int32Array(carrier.vertexIds.length).fill(-1);
  for (const [h, { owner, root, mount, id }] of pedicels.entries()) {
    owners.set(owner, "pedicel");
    owners.set(root.collarOwner, "collar");
    pedicelByOwner.set(owner, h);
    if (mount.rim.length !== sides) throw new Error(`Incomplete Borage outlet: ${id}`);
    for (const [k, vertex] of mount.rim.entries()) {
      if (pins[vertex] !== -1) throw new Error(`Invalid or repeated Borage outlet pin: ${id}/${k}`);
      pins[vertex] = h * sides + k;
    }
  }
  const hits = new Uint8Array(pedicels.length * sides);
  for (const [f, owner] of faceOwners.entries()) {
    const role = owners.get(owner);
    if (!role) throw new Error(`Unknown Borage carrier face owner: ${owner}`);
    const cap = caps.get(owner);
    faceRoles[f] = cap && faceIds[f].startsWith(cap) ? (role === "trunk" ? "crop" : "axis-tip") : role;
    const neck = pedicelByOwner.get(owner);
    if (neck !== undefined) necks[neck].push(f);
    for (let c = 3 * f; c < 3 * f + 3; c++) {
      const a = pins[index[c]], b = pins[index[nextCorner(c)]];
      if (a < 0 || b < 0) continue;
      const h = Math.floor(b / sides);
      if (neck !== h || a !== h * sides + nextPin(b % sides) || ++hits[b] !== 1)
        throw new Error(`Invalid reverse Borage outlet edge on ${faceIds[f]}`);
    }
  }
  if (hits.includes(0)) throw new Error("A Borage outlet is missing an uncapped reverse edge");
  return necks;
}

function at(p: Points, i: number): Vec {
  return [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
}

function normal(p: Points, a: number, b: number, c: number): Vec {
  a *= 3; b *= 3; c *= 3;
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
  const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

function dot(a: Vec, b: Vec) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function makeNormals(reference: Float64Array, render: Float32Array, index: Indices, precision: Precision) {
  const sums = new Float64Array(reference.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    const n = normal(reference, a, b, c);
    if (!(dot(n, normal(render, a, b, c)) > 0))
      throw new Error(`Borage portrait face collapsed or flipped in its position stream: ${i / 3}`);
    for (let j = 0; j < 3; j++) {
      sums[3 * a + j] += n[j];
      sums[3 * b + j] += n[j];
      sums[3 * c + j] += n[j];
    }
  }
  for (let i = 0; i < sums.length; i += 3) {
    const length = Math.hypot(sums[i], sums[i + 1], sums[i + 2]);
    if (!(length > 0)) throw new Error(`Undefined Borage portrait vertex normal: ${i / 3}`);
    sums[i] /= length;
    sums[i + 1] /= length;
    sums[i + 2] /= length;
  }
  return precision === "float64" ? sums : new Float32Array(sums);
}

// Triangle AABBs include both the authored and emitted coordinates, so one
// BVH per head/shaft can safely prune both static nearest-distance searches.
// Leaf distances are triangle distances, not center or vertex-only proxies.
type Box = [number, number, number, number, number, number];
type Node = { box: Box; first: number; end: number; children?: [Node, Node] };
type Chart = { id: string; faces: Uint32Array; root: Node };

function tree(id: string, faces: Uint32Array, bounds: Float64Array): Chart {
  function visit(first: number, end: number): Node {
    const box: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = first; i < end; i++) {
      const j = 6 * faces[i];
      for (let k = 0; k < 3; k++) {
        box[k] = Math.min(box[k], bounds[j + k]);
        box[k + 3] = Math.max(box[k + 3], bounds[j + k + 3]);
      }
    }
    if (end - first <= 8) return { box, first, end };
    let axis = 0;
    for (let k = 1; k < 3; k++) if (box[k + 3] - box[k] > box[axis + 3] - box[axis]) axis = k;
    faces.subarray(first, end).sort((a, b) =>
      bounds[6 * a + axis] + bounds[6 * a + axis + 3] -
      bounds[6 * b + axis] - bounds[6 * b + axis + 3]);
    const mid = (first + end) >>> 1;
    return { box, first, end, children: [visit(first, mid), visit(mid, end)] };
  }
  return { id, faces, root: visit(0, faces.length) };
}

function gap(a: Box, b: Box) {
  const x = Math.max(0, a[0] - b[3], b[0] - a[3]);
  const y = Math.max(0, a[1] - b[4], b[1] - a[4]);
  const z = Math.max(0, a[2] - b[5], b[2] - a[5]);
  return x * x + y * y + z * z;
}

type Triangle = [Vec, Vec, Vec];
const clamp01 = (s: number) => Math.max(0, Math.min(1, s));
const norm2 = (x: number, y: number, z: number) => x * x + y * y + z * z;

function side(p: Vec, a: Vec, b: Vec, n: Vec) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = p[0] - a[0], vy = p[1] - a[1], vz = p[2] - a[2];
  return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
}

function projectedInside(p: Vec, a: Vec, b: Vec, c: Vec, n: Vec) {
  return side(p, a, b, n) >= 0 && side(p, b, c, n) >= 0 && side(p, c, a, n) >= 0;
}

function segmentGap(a: Vec, b: Vec, c: Vec, d: Vec) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
  const wx = a[0] - c[0], wy = a[1] - c[1], wz = a[2] - c[2];
  const vw = vx * wx + vy * wy + vz * wz, uv = ux * vx + uy * vy + uz * vz;
  const vv = norm2(vx, vy, vz);
  // Cross products avoid subtracting nearly equal dot-product products
  // when the two supporting lines are nearly parallel.
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const denom = norm2(nx, ny, nz);
  const sNumerator = (vy * wz - vz * wy) * nx + (vz * wx - vx * wz) * ny + (vx * wy - vy * wx) * nz;
  let s = denom > 0 ? clamp01(sNumerator / denom) : 0;
  let t = (uv * s + vw) / vv;
  if (t < 0 || t > 1) {
    t = clamp01(t);
    s = clamp01((t * uv - ux * wx - uy * wy - uz * wz) / norm2(ux, uy, uz));
  }
  return norm2(wx + s * ux - t * vx, wy + s * uy - t * vy, wz + s * uz - t * vz);
}

function triangleGap(a: Triangle, b: Triangle) {
  let best = Infinity;
  for (let pass = 0; pass < 2; pass++) {
    const [d, e, f] = b;
    const n = cross(sub(e, d), sub(f, d)), nn = dot(n, n);
    const h0 = dot(sub(a[0], d), n), h1 = dot(sub(a[1], d), n), h2 = dot(sub(a[2], d), n);
    for (let k = 0; k < 3; k++) {
      const p = a[k], r = a[(k + 1) % 3];
      const h = k === 0 ? h0 : k === 1 ? h1 : h2;
      const g = k === 0 ? h1 : k === 1 ? h2 : h0;
      if ((h < 0 && g > 0) || (h > 0 && g < 0)) {
        const crossing = add(p, mul(sub(r, p), h / (h - g)));
        if (projectedInside(crossing, d, e, f, n)) return 0;
      }
      // These oriented side tests ignore the normal component, i.e. they
      // classify the orthogonal projection of p without first rounding it.
      const planeGap = h * h / nn;
      if (planeGap < best && projectedInside(p, d, e, f, n)) best = planeGap;
      if (pass === 0) for (let j = 0; j < 3; j++)
        best = Math.min(best, segmentGap(p, r, b[j], b[(j + 1) % 3]));
    }
    if (best === 0) return 0;
    [a, b] = [b, a];
  }
  return best;
}

type Pair = { a: Chart; b: Chart; lower: number };
type Closest = { head: string; other: string; headFace: number; otherFace: number; distance: number };

function faceGap(boxes: Float64Array, a: number, b: number) {
  a *= 6; b *= 6;
  const x = Math.max(0, boxes[a] - boxes[b + 3], boxes[b] - boxes[a + 3]);
  const y = Math.max(0, boxes[a + 1] - boxes[b + 4], boxes[b + 1] - boxes[a + 4]);
  const z = Math.max(0, boxes[a + 2] - boxes[b + 5], boxes[b + 2] - boxes[a + 5]);
  return norm2(x, y, z);
}

function closest(
  p: Points, index: Indices, bounds: Float64Array, pairs: readonly Pair[], ignoreShared: boolean,
): Closest | undefined {
  let best = Infinity;
  let result: Omit<Closest, "distance"> | undefined;
  const read = (f: number): Triangle => [at(p, index[3 * f]), at(p, index[3 * f + 1]), at(p, index[3 * f + 2])];
  for (const { a, b, lower } of pairs) {
    if (lower >= best) break; // input pairs are ordered by their lower bound
    function visit(x: Node, y: Node, lower: number) {
      if (lower >= best) return;
      if (x.children || y.children) {
        const splitX = x.children && (!y.children || x.end - x.first >= y.end - y.first);
        const [first, second] = (splitX ? x.children : y.children)!;
        const d = gap(first.box, (splitX ? y : x).box), e = gap(second.box, (splitX ? y : x).box);
        const near = d < e ? first : second, far = d < e ? second : first;
        if (splitX) {
          visit(near, y, Math.min(d, e));
          visit(far, y, Math.max(d, e));
        } else {
          visit(x, near, Math.min(d, e));
          visit(x, far, Math.max(d, e));
        }
        return;
      }
      for (let i = x.first; i < x.end && best > 0; i++) {
        const headFace = a.faces[i], u = headFace * 3;
        let triangle: Triangle | undefined;
        for (let j = y.first; j < y.end && best > 0; j++) {
          const otherFace = b.faces[j], v = otherFace * 3;
          if (faceGap(bounds, headFace, otherFace) >= best) continue;
          if (ignoreShared && (
            index[u] === index[v] || index[u] === index[v + 1] || index[u] === index[v + 2] ||
            index[u + 1] === index[v] || index[u + 1] === index[v + 1] || index[u + 1] === index[v + 2] ||
            index[u + 2] === index[v] || index[u + 2] === index[v + 1] || index[u + 2] === index[v + 2]
          )) continue;
          const distance = triangleGap(triangle ??= read(headFace), read(otherFace));
          if (distance < best) {
            best = distance;
            result = { head: a.id, other: b.id, headFace, otherFace };
          }
        }
      }
    }
    visit(a.root, b.root, lower);
  }
  return result && { ...result, distance: Math.sqrt(best) };
}

function measureClearance(reference: Float64Array, render: Float32Array, index: Indices, heads: Head[], necks: number[][]) {
  const bounds = new Float64Array(2 * index.length);
  for (const head of heads) {
    for (let f = head.faceStart; f < head.faceStart + head.faceCount; f++) bound(f);
  }
  for (const neck of necks) for (const f of neck) bound(f);
  function bound(f: number) {
    const a = 3 * index[3 * f], b = 3 * index[3 * f + 1], c = 3 * index[3 * f + 2];
    for (let k = 0; k < 3; k++) {
      const u = a + k, v = b + k, w = c + k;
      bounds[6 * f + k] = Math.min(reference[u], reference[v], reference[w], render[u], render[v], render[w]);
      bounds[6 * f + k + 3] = Math.max(reference[u], reference[v], reference[w], render[u], render[v], render[w]);
    }
  }
  const stars = heads.map(({ id, faceStart, faceCount }) => {
    const faces = new Uint32Array(faceCount);
    for (let i = 0; i < faceCount; i++) faces[i] = faceStart + i;
    return tree(id, faces, bounds);
  });
  const shafts = necks.map((faces, h) => tree(heads[h].id, Uint32Array.from(faces), bounds));
  const pair = (a: Chart, b: Chart): Pair => ({ a, b, lower: gap(a.root.box, b.root.box) });
  const ownNecks = stars.map((a, h) => [pair(a, shafts[h])]);
  const foreignNecks: Pair[] = [], crossHeads: Pair[] = [];
  for (let h = 0; h < stars.length; h++) {
    for (let j = 0; j < stars.length; j++) {
      if (h !== j) foreignNecks.push(pair(stars[h], shafts[j]));
      if (h < j) crossHeads.push(pair(stars[h], stars[j]));
    }
  }
  foreignNecks.sort((a, b) => a.lower - b.lower);
  crossHeads.sort((a, b) => a.lower - b.lower);
  const report = (p: Points) => ({
    ownNecks: ownNecks.map((pairs) => closest(p, index, bounds, pairs, true)),
    foreignNeck: closest(p, index, bounds, foreignNecks, false),
    crossHead: closest(p, index, bounds, crossHeads, false),
  });
  return { float64: report(reference), float32: report(render) };
}

/** Static normalized scene, not a growth or motion model. The nearest-pair
 * report covers head/head and head/pedicel-shaft surfaces in either stream,
 * excluding incident triangles on the true shared rims. The separate exact
 * foliage gate covers the new patches against the entire finished surface.
 */
export function buildBorageReferencePortrait({ precision = "float32" }: { precision?: Precision } = {}) {
  const base = graftBorageReferenceFoliage(buildBorageReferencePedicels(buildBorageReferenceShoot(), referencePedicels));
  const { mature, pointedContour, bud, matureDonor, youngDonor } = templates ??= buildTemplates();
  const { coordinateSpace, units, viewDirection, viewUp, trunk, cymes, attachments, ports, pedicels, foliage } = base;
  const carrier = {
    coordinateSpace, units, viewDirection, viewUp, trunk, cymes, attachments, ports, pedicels, foliage,
    vertexCount: base.vertexIds.length, faceCount: base.faceIds.length,
  };
  let vertexCount = carrier.vertexCount, faceCount = carrier.faceCount;
  const heads = pedicels.map(({ id, cymeId, site, mount, owner }): Head => {
    const stage = site.stage;
    const donor = stage === "mature" ? mature : bud;
    const head: Head = {
      id, cymeId, site, mount, owner: `${owner}/head`, stage, scale: mount.radius / donor.radius,
      vertexStart: vertexCount, vertexCount: donor.vertexIds.length - sides,
      faceStart: faceCount, faceCount: donor.faceIds.length,
    };
    if (stage === "mature") head.contour = "pointed";
    vertexCount += head.vertexCount;
    faceCount += head.faceCount;
    return head;
  });

  const referencePosition = new Float64Array(3 * vertexCount);
  referencePosition.set(base.referencePosition);
  const index = vertexCount <= 0x10000 ? new Uint16Array(3 * faceCount) : new Uint32Array(3 * faceCount);
  index.set(base.index);
  const vertexIds = new Array<string>(vertexCount), vertexOwners = new Array<string>(vertexCount);
  const faceIds = new Array<string>(faceCount), faceOwners = new Array<string>(faceCount);
  const faceRoles = new Array<FaceRole>(faceCount);
  for (let v = 0; v < carrier.vertexCount; v++) {
    vertexIds[v] = base.vertexIds[v];
    vertexOwners[v] = base.vertexOwners[v];
  }
  for (let f = 0; f < carrier.faceCount; f++) {
    faceIds[f] = base.faceIds[f];
    faceOwners[f] = base.faceOwners[f];
  }
  const necks = prepareCarrier(base, faceRoles);
  for (const head of heads) {
    const { id, owner, stage, contour, scale, vertexStart, faceStart, mount } = head;
    const { center, axis, u, v, rim } = mount;
    const donor = stage === "mature" ? mature : bud;
    const axialScale = scale * (stage === "bud" ? referenceBudLongitudinalScales.get(id) ?? 1 : 1);
    const offsets = contour === "pointed" ? pointedContour(id) : undefined;
    const source = donor.referencePosition;
    const map = (j: number) => j < sides ? rim[j] : vertexStart + j - sides;
    for (let j = 0; j < donor.vertexIds.length; j++) {
      const p = 3 * j, i = map(j);
      const offset = offsets?.get(j);
      const x = scale * (offset ? source[p] + offset[0] : source[p]);
      // Donor +Y is the signed inlet-to-tip axis. Scaling about y = 0
      // preserves the transverse section and keeps the indexed inlet fixed.
      const y = axialScale * source[p + 1];
      const z = scale * (offset ? source[p + 2] + offset[1] : source[p + 2]);
      for (let k = 0; k < 3; k++) {
        const projected = center[k] + x * u[k] + y * axis[k] - z * v[k];
        const offset = 3 * i + k;
        if (j < sides) {
          // Do not fix a rotated, reversed, or radially mismatched socket by
          // overwriting coordinates: the unmodified donor has to land on it.
          if (Math.abs(referencePosition[offset] - projected) > 2e-13 ||
              base.position[offset] !== Math.fround(projected) ||
              base.position[offset] !== Math.fround(referencePosition[offset]))
            throw new Error(`Borage ${stage} inlet does not match ${id} pin ${j} coordinate ${k}`);
        } else referencePosition[offset] = projected;
      }
      if (j >= sides) {
        vertexIds[i] = `${owner}/${donor.vertexIds[j]}`;
        vertexOwners[i] = `${owner}/${donor.vertexOwners[j]}`;
      }
    }
    for (let j = 0; j < donor.index.length; j++) index[3 * faceStart + j] = map(donor.index[j]);
    for (let j = 0; j < donor.faceIds.length; j++) {
      const f = faceStart + j;
      faceIds[f] = `${owner}/${donor.faceIds[j]}`;
      faceOwners[f] = `${owner}/${donor.faceOwners[j]}`;
      faceRoles[f] = donor.faceRoles[j];
    }
    if (stage === "bud") {
      head.sepalTips = bud.sepalTips.map(map);
      head.corollaAperture = bud.corollaAperture.map(map);
    }
  }
  const position = new Float32Array(referencePosition);
  verifyBorageReferenceFoliageContacts({ referencePosition, position, index, faceIds }, foliage);
  const normals = makeNormals(referencePosition, position, index, precision);
  return {
    coordinateSpace, units, viewDirection, viewUp, precision,
    referencePosition, position, index, positions: precision === "float64" ? referencePosition : position,
    indices: index, normals, vertexIds, vertexOwners, faceIds, faceOwners, faceRoles,
    carrier, heads, matureDonor, youngDonor,
    clearance: measureClearance(referencePosition, position, index, heads, necks),
  };
}
