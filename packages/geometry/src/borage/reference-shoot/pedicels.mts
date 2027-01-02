import { pointAt, verifyBractContacts } from "../first-cyme-bract/contacts.mjs";
import { chordLengths, pinnedCurve } from "../middle-cyme-branches/curves.mjs";
import { add, cross, cubic, mul, reject, sub, unit, type Vec } from "../rooted-fork/path.mjs";
import type { CymeId } from "./branches.mjs";
import type { buildBorageReferenceShoot } from "./index.mjs";

export type BorageReferencePedicelSite = {
  id: string;
  cymeId: CymeId;
  stage: "mature" | "bud";
  /** Fraction of the actual cyme section-center chord length; snaps to its nearest row. */
  station: number;
  /** World-space departure, projected across the cyme and snapped to its nearest sector. */
  outward: Vec;
  /** Absolute centers after the collar throat; the last is the exact head inlet. */
  controls: readonly [Vec, ...Vec[]];
  axis: Vec;
  radius: number;
};

type Shoot = ReturnType<typeof buildBorageReferenceShoot>;
type Ring = readonly number[];
type ChartPoint = readonly [sector: number, distance: number];
type Triangle = [number, number, number];
const sides = 24;
const phase = (2 * Math.PI) / sides;
const angles = Array.from({ length: sides }, (_, k) => [Math.cos(k * phase), Math.sin(k * phase)] as const);
const wrap = (k: number) => (k + sides) % sides;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const coreRoot = 0.0036;
const coreTip = 0.0027;
const collarReach = 0.006;
const collarBands = 5;
const maxStep = 0.003;

function cymeChart(shoot: Shoot, cyme: Shoot["cymes"][number]) {
  const { sections } = cyme;
  const point = (row: number, sector: number) => pointAt(shoot.referencePosition, sections[row][wrap(sector)]);
  const centers = sections.map((_, row) => {
    const sum: Vec = [0, 0, 0];
    for (let k = 0; k < sides; k++) {
      const p = point(row, k);
      for (let i = 0; i < 3; i++) sum[i] += p[i];
    }
    return mul(sum, 1 / sides);
  });
  const distances = chordLengths(centers);
  const landmark = sections.indexOf(cyme.landmark);
  function at(sector: number, distance: number) {
    const upper = distances.findIndex((d) => d >= distance);
    const lower = upper - 1;
    const k = Math.floor(sector);
    const s = sector - k;
    const h = (distance - distances[lower]) / (distances[upper] - distances[lower]);
    const a = point(lower, k);
    const c = point(upper, k + 1);
    // This is interpolation on the carrier's actual triangulated chart, not
    // a circular proxy. The cut follows the as-built taper and curvature.
    const b = s >= h ? point(lower, k + 1) : point(upper, k);
    return add(add(mul(a, 1 - Math.max(s, h)), mul(b, Math.abs(s - h))), mul(c, Math.min(s, h)));
  }
  return { cyme, centers, distances, landmark, point, at };
}

// Triangulate an intact chart rectangle around the new inner loop. Taking a
// shortest monotone path across the two cyclic boundaries avoids crossing
// diagonals and refuses any winding reversal in the flattened chart.
function annulus(outer: ChartPoint[], inner: ChartPoint[], fail: (reason: string) => never) {
  const n = outer.length, m = inner.length;
  const stride = m + 1;
  const cost = new Float64Array((n + 1) * stride).fill(Infinity);
  const move = new Uint8Array(cost.length);
  const area = (a: ChartPoint, b: ChartPoint, c: ChartPoint) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function advance(to: number, from: number, direction: number, a: ChartPoint, b: ChartPoint) {
    const next = cost[from] + (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
    if (next >= cost[to]) return;
    cost[to] = next;
    move[to] = direction;
  }
  cost[0] = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const at = i * stride + j;
    if (cost[at] === Infinity) continue;
    const a = outer[i % n], b = inner[j % m];
    const c = outer[(i + 1) % n], d = inner[(j + 1) % m];
    if (i < n && area(a, c, b) > 0) advance(at + stride, at, 1, c, b);
    if (j < m && area(a, d, b) > 0) advance(at + 1, at, 2, a, d);
  }
  if (!move[n * stride + m]) fail("the cyme wall does not contain a viable aperture annulus");
  const triangles = new Array<Triangle>(n + m);
  for (let i = n, j = m, f = triangles.length; f > 0;) {
    if (move[i * stride + j] === 1) {
      triangles[--f] = [(i - 1) % n, i % n, n + j % m];
      i--;
    } else {
      triangles[--f] = [i % n, n + j % m, n + (j - 1) % m];
      j--;
    }
  }
  return triangles;
}

function planSeat(chart: ReturnType<typeof cymeChart>, site: BorageReferencePedicelSite) {
  const fail = (reason: string): never => { throw new Error(`Unsuitable Borage pedicel seat ${site.id}: ${reason}`); };
  const { centers, distances, cyme, point, at, landmark } = chart;
  const last = centers.length - 1;
  if (!(site.station > 0 && site.station < 1)) fail("station must be inside the cyme");
  if (site.stage === "bud" ? site.radius !== 0.0036 : !(site.radius > coreRoot && Number.isFinite(site.radius)))
    fail("wrong radius for the head inlet");
  const target = site.station * distances[last];
  const right = distances.findIndex((d) => d >= target);
  const row = target - distances[right - 1] < distances[right] - target ? right - 1 : right;
  if (row < 2 || row > last - 2) fail("station reaches a carrier weld or proof cap");
  const tangent = unit(sub(centers[row + 1], centers[row - 1]));
  const outward = reject(site.outward, tangent);
  if (!(Math.hypot(...outward) > 1e-6)) fail("departure is parallel to the cyme");
  let sector = 0, best = -Infinity;
  for (let k = 0; k < sides; k++) {
    const direction = unit(reject(sub(point(row, k), centers[row]), tangent));
    const score = dot(direction, outward);
    if (score > best) { best = score; sector = k; }
  }
  const surface = point(row, sector);
  const radial = reject(sub(surface, centers[row]), tangent);
  const departure = unit(radial);
  const distance = distances[row];
  const halfHeight = 1.3 * coreRoot;
  const halfAngle = Math.asin(Math.min(0.84, (1.1 * coreRoot) / Math.hypot(...radial))) / phase;
  const halfSlots = Math.ceil(halfAngle + 0.75);
  let bottom = row - 1, top = row + 1;
  while (bottom > 0 && distance - distances[bottom] < 1.15 * halfHeight) bottom--;
  while (top < last && distances[top] - distance < 1.15 * halfHeight) top++;
  if (bottom === 0 || top === last || (bottom < landmark && landmark < top))
    fail("patch reaches a carrier weld, landmark or proof cap");

  const boundary: number[] = [];
  const exterior: ChartPoint[] = [];
  const addBoundary = (r: number, s: number) => {
    boundary.push(cyme.sections[r][wrap(sector + s)]);
    exterior.push([s / halfAngle, (distances[r] - distance) / halfHeight]);
  };
  for (let r = row; r < top; r++) addBoundary(r, halfSlots);
  for (let s = halfSlots; s > -halfSlots; s--) addBoundary(top, s);
  for (let r = top; r > bottom; r--) addBoundary(r, -halfSlots);
  for (let s = -halfSlots; s < halfSlots; s++) addBoundary(bottom, s);
  for (let r = bottom; r < row; r++) addBoundary(r, halfSlots);
  const triangles = annulus(exterior, angles, fail);
  const mouthPoints = angles.map(([c, s]) => at(sector + halfAngle * c, distance + halfHeight * s));
  const mouthHandles = angles.map(([c, s], k) => {
    const q = 1e-3;
    const inside = at(sector + (1 - q) * halfAngle * c, distance + (1 - q) * halfHeight * s);
    const toward = mul(sub(inside, mouthPoints[k]), 0.30 / q);
    return add(add(mouthPoints[k], toward), mul(departure, 0.12 * collarReach));
  });

  const center = site.controls[site.controls.length - 1];
  const axis = unit(site.axis);
  const flareLength = site.stage === "mature" ? 0.0105 : 0.0045;
  const flareStart = sub(center, mul(axis, flareLength));
  const throatCenter = add(surface, mul(departure, collarReach));
  const controls = [throatCenter, ...site.controls.slice(0, -1), flareStart];
  const knots = chordLengths(controls);
  if (knots.some((d, i) => i > 0 && !(d > knots[i - 1]))) fail("empty or nonfinite exposed run");
  const samples = knots.slice(1).map((d, i) => Math.ceil((d - knots[i]) / maxStep));
  const flareBands = Math.ceil(flareLength / maxStep);
  return {
    site, chart, bottom, top, sector, halfSlots, boundary, triangles, mouthPoints, mouthHandles,
    departure, center, axis, flareStart, throatCenter, knots, samples, flareBands,
    curve: pinnedCurve(controls, knots, departure, axis),
    initialU: cross(tangent, departure),
    bands: samples.reduce((sum, n) => sum + n, 0) + flareBands,
    fail,
  };
}

/** Check exact contacts in both coordinate streams. A site's AABB culls the
 * unchanged carrier and earlier grafts before applying the existing exact
 * indexed seam guard; pairs of later grafts are checked when emitted. */
function verifyGrafts(
  reference: Float64Array, position: Float32Array, index: Uint16Array | Uint32Array,
  ids: string[], batches: readonly (readonly [number, number])[],
) {
  const bounds = new Float64Array(ids.length * 6);
  for (let f = 0; f < ids.length; f++) {
    const a = 3 * index[3 * f], b = 3 * index[3 * f + 1], c = 3 * index[3 * f + 2];
    for (let k = 0; k < 3; k++) {
      const lo = Math.min(reference[a + k], reference[b + k], reference[c + k]);
      const hi = Math.max(reference[a + k], reference[b + k], reference[c + k]);
      bounds[6 * f + k] = Math.min(lo, Math.fround(lo));
      bounds[6 * f + 3 + k] = Math.max(hi, Math.fround(hi));
    }
  }
  for (const [first, end] of batches) {
    const lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity];
    for (let f = first; f < end; f++) for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], bounds[6 * f + k]);
      hi[k] = Math.max(hi[k], bounds[6 * f + 3 + k]);
    }
    const near: number[] = [];
    for (let f = 0; f < first; f++) {
      const b = 6 * f;
      if (bounds[b] <= hi[0] && lo[0] <= bounds[b + 3] &&
          bounds[b + 1] <= hi[1] && lo[1] <= bounds[b + 4] &&
          bounds[b + 2] <= hi[2] && lo[2] <= bounds[b + 5]) near.push(f);
    }
    const fresh = end - first;
    const packed = index instanceof Uint16Array
      ? new Uint16Array(3 * (fresh + near.length)) : new Uint32Array(3 * (fresh + near.length));
    packed.set(index.subarray(3 * first, 3 * end));
    const faceIds = ids.slice(first, end);
    for (const [i, f] of near.entries()) {
      const to = 3 * (fresh + i), from = 3 * f;
      packed[to] = index[from];
      packed[to + 1] = index[from + 1];
      packed[to + 2] = index[from + 2];
      faceIds.push(ids[f]);
    }
    verifyBractContacts(reference, position, packed, faceIds, Array.from({ length: fresh }, (_, i) => i));
  }
}

/** Replace small disks of the normalized carrier with genuine indexed stalks.
 * Cyme sections are chart rows: retired interior slots are -1, just like the
 * trunk windows. Proof caps and the original trunk/cyme seams remain intact.
 * Pedicel mounts are open head inlets, not caps or overlapping proof tubes. */
export function buildBorageReferencePedicels(shoot: Shoot, sites: readonly BorageReferencePedicelSite[]) {
  const charts = new Map(shoot.cymes.map((cyme) => [cyme.id, cymeChart(shoot, cyme)]));
  const oldFaces = new Map(shoot.faceIds.map((id, f) => [id, f]));
  const cuts = new Set<number>();
  const reserved = new Set<number>();
  const retired = new Set<number>();
  const seen = new Set<string>();
  let addedVertices = 0, addedFaces = 0;
  const plans = sites.map((site) => {
    const chart = charts.get(site.cymeId);
    if (!chart || seen.has(site.id)) throw new Error(`Invalid or repeated Borage pedicel site ${site.id}`);
    seen.add(site.id);
    const plan = planSeat(chart, site);
    const { bottom, top, sector, halfSlots, bands } = plan;
    const chartVertices = chart.cyme.sections;
    const retiredFaceIds: string[] = [];
    for (let r = bottom; r <= top; r++) for (let s = -halfSlots; s <= halfSlots; s++) {
      const k = wrap(sector + s), j = wrap(k + 1);
      const v = chartVertices[r][k];
      if (v < 0 || reserved.has(v)) plan.fail("patch overlaps another seat or an open chart");
      reserved.add(v);
      if (r > bottom && r < top && Math.abs(s) < halfSlots) retired.add(v);
      if (r === bottom || s === halfSlots) continue;
      const a = chartVertices[r - 1], b = chartVertices[r];
      const wall = `${chart.cyme.owner}/f/wall/${r}/${k}`;
      for (const [suffix, corners] of [["a", [a[k], a[j], b[j]]], ["b", [a[k], b[j], b[k]]]] as const) {
        const id = `${wall}/${suffix}`, f = oldFaces.get(id);
        if (f === undefined || corners.some((corner, i) => shoot.index[3 * f + i] !== corner))
          plan.fail("patch is not an intact cyme wall disk");
        cuts.add(f!);
        retiredFaceIds.push(id);
      }
    }
    addedVertices += sides * (1 + collarBands + bands);
    addedFaces += plan.triangles.length + 2 * sides * (collarBands + bands);
    return { ...plan, retiredFaceIds };
  });

  const vertexCount = shoot.vertexIds.length - retired.size + addedVertices;
  const faceCount = shoot.faceIds.length - cuts.size + addedFaces;
  const referencePosition = new Float64Array(3 * vertexCount);
  const index = vertexCount <= 0x10000 ? new Uint16Array(3 * faceCount) : new Uint32Array(3 * faceCount);
  const vertexIds = new Array<string>(vertexCount), vertexOwners = new Array<string>(vertexCount);
  const faceIds = new Array<string>(faceCount), faceOwners = new Array<string>(faceCount);
  const remap = new Int32Array(shoot.vertexIds.length).fill(-1);
  let vertexCursor = 0, faceCursor = 0;
  function vertex(owner: string, id: string, point: Vec) {
    const v = vertexCursor++;
    vertexIds[v] = id;
    vertexOwners[v] = owner;
    referencePosition.set(point, 3 * v);
    return v;
  }
  function face(owner: string, id: string, a: number, b: number, c: number) {
    const f = faceCursor++;
    faceIds[f] = id;
    faceOwners[f] = owner;
    index[3 * f] = a;
    index[3 * f + 1] = b;
    index[3 * f + 2] = c;
  }
  for (let v = 0; v < shoot.vertexIds.length; v++) if (!retired.has(v)) {
    const to = vertexCursor++;
    remap[v] = to;
    vertexIds[to] = shoot.vertexIds[v];
    vertexOwners[to] = shoot.vertexOwners[v];
    for (let k = 0; k < 3; k++) referencePosition[3 * to + k] = shoot.referencePosition[3 * v + k];
  }
  for (let f = 0; f < shoot.faceIds.length; f++) if (!cuts.has(f)) {
    face(shoot.faceOwners[f], shoot.faceIds[f], remap[shoot.index[3 * f]], remap[shoot.index[3 * f + 1]], remap[shoot.index[3 * f + 2]]);
  }
  const mapRing = (ring: Ring) => ring.map((v) => v === -1 ? -1 : remap[v]);
  function join(owner: string, row: number, a: Ring, b: Ring) {
    for (let k = 0; k < sides; k++) {
      const j = wrap(k + 1), id = `${owner}/f/wall/${row}/${k}`;
      face(owner, `${id}/a`, a[k], a[j], b[j]);
      face(owner, `${id}/b`, a[k], b[j], b[k]);
    }
  }

  const batches: [number, number][] = [];
  const pedicels = plans.map((plan) => {
    const {
      site, chart, mouthPoints, mouthHandles, triangles, boundary, retiredFaceIds, throatCenter,
      departure, center, axis, flareStart, flareBands, curve, knots, samples,
    } = plan;
    const parentOwner = chart.cyme.owner;
    const owner = `borage-reference-shoot/pedicel/${site.id}`;
    const collarOwner = `borage-reference-shoot/pedicel-collar/${site.id}`;
    const first = faceCursor;
    let u = plan.initialU, v = cross(departure, u);
    const ringPoints = (p: Vec, r: number) => angles.map(([c, s]) => add(p, add(mul(u, r * c), mul(v, r * s))));
    const ring = (organ: string, key: string, points: Vec[]) => points.map((p, k) => vertex(organ, `${key}/${k}`, p));
    const mouth = ring(parentOwner, `${parentOwner}/v/pedicel-seat/${site.id}`, mouthPoints);
    const rimIndices = [...mapRing(boundary), ...mouth];
    for (const [f, [a, b, c]] of triangles.entries()) {
      face(parentOwner, `${parentOwner}/f/pedicel-seat/${site.id}/${f}`, rimIndices[a], rimIndices[b], rimIndices[c]);
    }
    const throatPoints = ringPoints(throatCenter, coreRoot);
    let prior = mouth;
    for (let row = 1; row < collarBands; row++) {
      const next = ring(collarOwner, `${collarOwner}/v/${row}`, mouthPoints.map((p, k) => {
        const d = throatPoints[k];
        return cubic(p, mouthHandles[k], sub(d, mul(departure, 0.30 * collarReach)), d, row / collarBands);
      }));
      join(collarOwner, row, prior, next);
      prior = next;
    }
    const throat = ring(owner, `${owner}/v/0`, throatPoints);
    join(collarOwner, collarBands, prior, throat);
    const sections = [throat];
    function section(p: Vec, tangent: Vec, radius: number) {
      u = unit(reject(u, tangent));
      v = cross(tangent, u);
      const row = sections.length;
      const next = ring(owner, `${owner}/v/${row}`, ringPoints(p, radius));
      join(owner, row, sections[row - 1], next);
      sections.push(next);
    }
    const length = knots[knots.length - 1];
    for (const [i, n] of samples.entries()) for (let j = 1; j <= n; j++) {
      const d = j === n ? knots[i + 1] : knots[i] + (knots[i + 1] - knots[i]) * j / n;
      const frame = curve.at(d);
      section(d === length ? flareStart : frame.center, d === length ? axis : frame.tangent, coreRoot + (coreTip - coreRoot) * d / length);
    }
    for (let i = 1; i < flareBands; i++) {
      const t = i / flareBands;
      const r = coreTip + (site.radius - coreTip) * t * t * (3 - 2 * t);
      section(add(flareStart, mul(sub(center, flareStart), t)), axis, r);
    }
    section(center, axis, site.radius);
    const rim = sections[sections.length - 1];
    batches.push([first, faceCursor]);
    return {
      site, id: site.id, cymeId: site.cymeId, owner, sections,
      root: { parentOwner, collarOwner, mouth, throat, retiredFaceIds },
      // Local +X is u, +Y is axis, and -Z is v. This knot order exposes
      // k+1 -> k on the stalk, leaving k -> k+1 for the incoming head.
      mount: { center, axis, u, v, radius: site.radius, rim },
    };
  });

  const position = new Float32Array(referencePosition);
  verifyGrafts(referencePosition, position, index, faceIds, batches);
  return {
    ...shoot,
    trunk: { ...shoot.trunk, sections: shoot.trunk.sections.map(mapRing) },
    cymes: shoot.cymes.map((cyme) => ({ ...cyme, sections: cyme.sections.map(mapRing), landmark: mapRing(cyme.landmark) })),
    attachments: shoot.attachments.map((a) => ({ ...a, mouth: mapRing(a.mouth), throat: mapRing(a.throat) })),
    ports: shoot.ports.map((p) => ({ ...p, rim: mapRing(p.rim), center: remap[p.center] })),
    vertexIds, vertexOwners, faceIds, faceOwners, referencePosition, position, index, pedicels,
  };
}
