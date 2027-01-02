import { referenceBristleCarrier, type Carrier } from "./carriers.mjs";

type Mesh = {
  referencePosition: Float64Array;
  position: Float32Array;
  index: Uint16Array | Uint32Array;
  faceIds: readonly string[];
  faceOwners: readonly string[];
};

export type BristleCarrier = Carrier & {
  style: Carrier["style"] & { radiusScale?: number };
};

type Group = {
  seed: string;
  style: BristleCarrier["style"];
  first: number;
  last: number;
  area: number;
  count: number;
};

type Band = { extrema: number[]; width: number };
type Source = {
  carrier: BristleCarrier;
  prefix: string;
  groups: Map<string, Group>;
  bands: Map<string, number>;
};

function normal(
  positions: Float32Array | Float64Array,
  a: number,
  b: number,
  c: number,
  out: Float64Array,
) {
  const ux = positions[b] - positions[a];
  const uy = positions[b + 1] - positions[a + 1];
  const uz = positions[b + 2] - positions[a + 2];
  const vx = positions[c] - positions[a];
  const vy = positions[c + 1] - positions[a + 1];
  const vz = positions[c + 2] - positions[a + 2];
  out[0] = uy * vz - uz * vy;
  out[1] = uz * vx - ux * vz;
  out[2] = ux * vy - uy * vx;
}

function extend(band: Band, p: Float32Array, vertex: number) {
  const e = band.extrema;
  for (let k = 0; k < 3; k++) {
    if (p[vertex + k] < p[e[k] + k]) e[k] = vertex;
    if (p[vertex + k] > p[e[k + 3] + k]) e[k + 3] = vertex;
  }
}

// Use a measured chord of the baked transverse band (a whole ring, or the
// width of a blade/sepal strip), not triangle size or nominal plant units.
function span(band: Band, p: Float32Array) {
  const e = band.extrema;
  let width2 = 0;
  for (let i = 0; i < e.length; i++) {
    const a = e[i];
    for (let j = 0; j < i; j++) {
      const b = e[j];
      const x = p[a] - p[b];
      const y = p[a + 1] - p[b + 1];
      const z = p[a + 2] - p[b + 2];
      width2 = Math.max(width2, x * x + y * y + z * z);
    }
  }
  return Math.sqrt(width2);
}

function randomFor(key: string) {
  let state = 2166136261;
  for (let i = 0; i < key.length; i++)
    state = Math.imul(state ^ key.charCodeAt(i), 16777619);
  state |= 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) + 0.5) / 0x100000000;
  };
}

const weightUnits = 0x400000;

/** Static, renderer-neutral paths on the original Borage all-bract mesh.
 * `faceIndices` are triangle ordinals; barycentrics follow each triangle's
 * original index order. `radii` hold the root radius, to be tapered along
 * each path by the consumer. All distances are in uncalibrated mesh units.
 */
export function buildBorageReferenceBristles(mesh: Mesh) {
  return sampleBorageBristles(mesh, referenceBristleCarrier);
}

// Select only owned exterior charts, keeping source triangle ordinals.
export function sampleBorageBristles(
  mesh: Mesh,
  carrierFor: (owner: string) => BristleCarrier | undefined,
) {
  const { position, referencePosition, index, faceOwners, faceIds } = mesh;
  const faceCount = faceIds.length;
  if (
    index.length !== 3 * faceCount ||
    faceOwners.length !== faceCount ||
    position.length !== referencePosition.length ||
    position.length % 3 !== 0
  )
    throw new RangeError("Inconsistent Borage bristle carrier streams");

  const sources = new Map<string, Source | null>();
  const groups: Group[] = [];
  const bands: Band[] = [];
  const sharedHoodBands = new Map<string, number>();
  const endArea = new Float64Array(faceCount);
  const nextFace = new Uint32Array(faceCount);
  const faceBands = new Uint32Array(faceCount);
  const n = new Float64Array(3);
  const ref = new Float64Array(3);

  for (let face = 0; face < faceCount; face++) {
    const owner = faceOwners[face];
    let source = sources.get(owner);
    if (source === undefined) {
      const carrier = carrierFor(owner);
      source = carrier
        ? {
            carrier,
            prefix: owner + "/f/",
            groups: new Map(),
            bands: carrier.sharedHood ? sharedHoodBands : new Map(),
          }
        : null;
      sources.set(owner, source);
    }
    if (source === null) continue;
    const id = faceIds[face];
    if (!id.startsWith(source.prefix)) continue;
    const start = source.prefix.length;
    const chartEnd = id.indexOf("/", start);
    if (chartEnd < 0) continue;
    const chart = id.slice(start, chartEnd);
    const { carrier } = source;
    if (!carrier.charts.includes(chart)) continue;
    let bandKey = chart;
    if (!carrier.singleBand?.includes(chart)) {
      let end = id.indexOf("/", chartEnd + 1);
      if (carrier.segmentedWall && end >= 0) end = id.indexOf("/", end + 1);
      if (end < 0) continue;
      bandKey = id.slice(start, end);
    }

    const j = 3 * face;
    const a = 3 * index[j];
    const b = 3 * index[j + 1];
    const c = 3 * index[j + 2];
    normal(position, a, b, c, n);
    const area = 0.5 * Math.hypot(n[0], n[1], n[2]);
    if (!(area > 0 && Number.isFinite(area))) continue;
    normal(referencePosition, a, b, c, ref);
    // The original snapshot was wound outward. Do not seed a triangle that
    // lost its orientation in the rounded stream.
    if (!(n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] > 0)) continue;

    let group = source.groups.get(chart);
    if (!group) {
      group = {
        seed: owner + "/" + chart,
        style: carrier.style,
        first: face,
        last: face,
        area: 0,
        count: 0,
      };
      source.groups.set(chart, group);
      groups.push(group);
    } else {
      nextFace[group.last] = face;
      group.last = face;
    }
    group.area += area;
    endArea[face] = group.area;

    let bandIndex = source.bands.get(bandKey);
    if (bandIndex === undefined) {
      bandIndex = bands.length;
      bands.push({ extrema: [a, a, a, a, a, a], width: 0 });
      source.bands.set(bandKey, bandIndex);
    }
    const band = bands[bandIndex];
    extend(band, position, a);
    extend(band, position, b);
    extend(band, position, c);
    faceBands[face] = bandIndex;
  }

  let count = 0;
  for (const group of groups) {
    group.count = Math.max(1, Math.round(group.area * group.style.density));
    count += group.count;
  }
  const roots = new Float32Array(3 * count);
  const bends = new Float32Array(3 * count);
  const tips = new Float32Array(3 * count);
  const radii = new Float32Array(count);
  const faceIndices = new Uint32Array(count);
  const barycentric = new Float32Array(3 * count);
  const regions = new Array<string>(count);
  let hair = 0;
  for (const { seed, style, first, area, count: samples } of groups) {
    const random = randomFor(seed);
    const lengthRange = style.maxLength - style.minLength;
    const radiusScale = style.radiusScale ?? 1;
    let face = first;
    let previousFace = -1;
    let a = 0, b = 0, c = 0;
    let nx = 0, ny = 0, nz = 0, tx = 0, ty = 0, tz = 0;
    let sx = 0, sy = 0, sz = 0, width = 0;
    for (let i = 0; i < samples; i++, hair++) {
      const target = ((i + random()) / samples) * area;
      // One jittered sample per equal cumulative-area stratum; face cuts
      // within each stratum retain their actual physical area weight.
      while (target > endArea[face]) face = nextFace[face];
      if (face !== previousFace) {
        const j = 3 * face;
        a = 3 * index[j];
        b = 3 * index[j + 1];
        c = 3 * index[j + 2];
        normal(position, a, b, c, n);
        const inv = 1 / Math.hypot(n[0], n[1], n[2]);
        nx = n[0] * inv;
        ny = n[1] * inv;
        nz = n[2] * inv;
        if (Math.abs(ny) < 0.8) {
          const norm = Math.hypot(nx, nz);
          tx = nz / norm;
          ty = 0;
          tz = -nx / norm;
        } else {
          const norm = Math.hypot(nx, ny);
          tx = -ny / norm;
          ty = nx / norm;
          tz = 0;
        }
        sx = ny * tz - nz * ty;
        sy = nz * tx - nx * tz;
        sz = nx * ty - ny * tx;
        const band = bands[faceBands[face]];
        width = band.width ||= span(band, position);
        previousFace = face;
      }

      // Uniform interior triangle points. Quantize all three weights to
      // positive dyadic values that still sum exactly to one in Float32.
      const t = Math.sqrt(random());
      const p = Math.min(
        weightUnits - 2,
        Math.max(1, Math.round(weightUnits * (1 - t))),
      );
      const q = Math.min(
        weightUnits - p - 1,
        Math.max(1, Math.round(weightUnits * t * random())),
      );
      const wa = p / weightUnits;
      const wb = q / weightUnits;
      const wc = (weightUnits - p - q) / weightUnits;
      const x = Math.fround(wa * position[a] + wb * position[b] + wc * position[c]);
      const y = Math.fround(wa * position[a + 1] + wb * position[b + 1] + wc * position[c + 1]);
      const z = Math.fround(wa * position[a + 2] + wb * position[b + 2] + wc * position[c + 2]);

      const length = width * (style.minLength + lengthRange * random());
      const azimuth = 2 * Math.PI * random();
      const slope = 0.12 + 0.31 * random();
      const kick = slope + 0.10 + 0.19 * random();
      const twist = azimuth + 0.28 * (random() - 0.5);
      const j = 3 * hair;
      faceIndices[hair] = face;
      regions[hair] = style.region;
      radii[hair] = length * (0.032 + 0.012 * random()) * radiusScale;
      barycentric[j] = wa;
      barycentric[j + 1] = wb;
      barycentric[j + 2] = wc;
      roots[j] = x;
      roots[j + 1] = y;
      roots[j + 2] = z;
      const h0 = 0.44 * length * Math.cos(slope);
      const u0 = 0.44 * length * Math.sin(slope) * Math.cos(azimuth);
      const v0 = 0.44 * length * Math.sin(slope) * Math.sin(azimuth);
      bends[j] = x + h0 * nx + u0 * tx + v0 * sx;
      bends[j + 1] = y + h0 * ny + u0 * ty + v0 * sy;
      bends[j + 2] = z + h0 * nz + u0 * tz + v0 * sz;
      const h1 = 0.56 * length * Math.cos(kick);
      const u1 = 0.56 * length * Math.sin(kick) * Math.cos(twist);
      const v1 = 0.56 * length * Math.sin(kick) * Math.sin(twist);
      tips[j] = bends[j] + h1 * nx + u1 * tx + v1 * sx;
      tips[j + 1] = bends[j + 1] + h1 * ny + u1 * ty + v1 * sy;
      tips[j + 2] = bends[j + 2] + h1 * nz + u1 * tz + v1 * sz;
    }
  }
  return {
    roots,
    bends,
    tips,
    radii,
    faceIndices,
    barycentric,
    regions: regions as readonly string[],
  };
}
