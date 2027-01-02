import { buildBorageSecondMatureAndroecium } from "../second-mature-androecium/index.mjs";
import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import { openSecondFaucalSlots } from "./transplant.mjs";

const prefix = "borage-original/cluster/2/corolla/faucal-scale/";
// Inward edge support, lip height bias, half width, transverse sweep,
// backing thickness bias, and signed cant. These are authored, not measurements.
const lips = [
  [0.635, 0.005, 0.103, -0.008, 0.004, 0.008],
  [0.624, -0.008, 0.088, 0.009, -0.005, -0.006],
  [0.649, 0.016, 0.095, -0.012, 0.007, 0.011],
  [0.631, -0.017, 0.112, 0.004, -0.002, -0.01],
  [0.641, 0.013, 0.091, 0.012, 0.003, 0.014],
];
// Stations of the compact Cartesian cradle: directional support, width,
// roof-bed elevation, lateral arch, backing thickness and distal blending.
const cradle = [
  [0.782, 0.071, 1.307, 0.025, 0.166, 0],
  [0.757, 0.086, 1.283, 0.047, 0.101, 0.05],
  [0.731, 0.099, 1.262, 0.072, 0.041, 0.2],
  [0.703, 0.104, 1.283, 0.061, 0.056, 0.4],
  [0.675, 0.106, 1.325, 0.06, 0.054, 0.6],
  [0, 0.103, 1.366, 0.069, 0.047, 0.82],
  [0, 0.098, 1.403, 0.071, 0.045, 1],
];
const crossSection = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/**
 * The second mature corolla's compact, asymmetric, thick throat hoods.
 * Each hood leaves the center open: a low joining back, recessed roof and
 * a raised indented edge return to one indexed aperture in the tube.
 */
export function buildBorageSecondMatureFaucalScales() {
  const prior = buildBorageSecondMatureAndroecium(),
    base = openSecondFaucalSlots(prior);
  const { xyz, faceIds, faceOwners } = base;
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  const points: Vec[] = [],
    facets: number[] = [];
  const start = vertexIds.length;
  const p = (i: number): Vec =>
    i >= start
      ? points[i - start]
      : [
          prior.referencePosition[3 * i],
          prior.referencePosition[3 * i + 1],
          prior.referencePosition[3 * i + 2],
        ];
  function vertex(owner: string, k: string, p: Vec) {
    points.push(p);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + k) - 1;
  }
  function quality(i: number, j: number, k: number) {
    const x = p(i),
      y = p(j),
      z = p(k);
    const a = sub(y, x),
      b = sub(z, y),
      c = sub(x, z),
      v = cross(a, b);
    const [l, m, n] = [dot(a, a), dot(b, b), dot(c, c)];
    return dot(v, v) / Math.max(l * m, m * n, n * l);
  }
  function strip(
    owner: string,
    label: string,
    a: number[],
    b: number[],
    rev = false,
  ) {
    let count = 0;
    const out = (i: number, j: number, k: number) => {
      facets.push(i, rev ? k : j, rev ? j : k);
      faceIds.push(owner + "/f/" + label + "/" + count++);
      faceOwners.push(owner);
    };
    const m = a.length - 1,
      n = b.length - 1;
    if (m === n) {
      for (let j = 0; j < m; j++) {
        const [i, h, k, l] = [a[j], a[j + 1], b[j + 1], b[j]];
        if (
          Math.min(quality(i, h, k), quality(i, k, l)) >=
          Math.min(quality(i, h, l), quality(h, k, l))
        ) {
          out(i, h, k);
          out(i, k, l);
        } else {
          out(i, h, l);
          out(h, k, l);
        }
      }
      return;
    }
    // When the actual three-point root meets a seven-point profile, find the
    // monotone zipper with the best worst angle rather than pinching a fan.
    const memo = Array.from({ length: m + 1 }, () => new Float64Array(n + 1));
    const advanceA = Array.from({ length: m + 1 }, () => new Uint8Array(n + 1));
    for (let i = m; i >= 0; i--)
      for (let j = n; j >= 0; j--) {
        if (i === m && j === n) {
          memo[i][j] = Infinity;
          continue;
        }
        const l =
          i < m ? Math.min(quality(a[i], a[i + 1], b[j]), memo[i + 1][j]) : -1;
        const r =
          j < n ? Math.min(quality(a[i], b[j + 1], b[j]), memo[i][j + 1]) : -1;
        memo[i][j] = Math.max(l, r);
        advanceA[i][j] = l >= r ? 1 : 0;
      }
    let i = 0,
      j = 0;
    while (i < m || j < n) {
      if (advanceA[i][j]) {
        out(a[i], a[i + 1], b[j]);
        i++;
      } else {
        out(a[i], b[j + 1], b[j]);
        j++;
      }
    }
  }
  const secondFaucalScales = base.slots.map((rim, k) => {
    const owner = prefix + k,
      bearing = ((2 * k + 1) * Math.PI) / 5,
      C = Math.cos(bearing),
      S = Math.sin(bearing);
    const [reach, lift, span, skew, depth, cant] = lips[k];
    const top = [rim.slice(2, 5)],
      back = [[rim[1], rim[0], rim[5]]];
    for (const [
      i,
      [station, width, height, arch, thickness, t],
    ] of cradle.entries()) {
      const r =
        i < 5 ? station : i === 5 ? 0.675 + (reach - 0.675) * 0.58 : reach;
      const T: number[] = [],
        B: number[] = [];
      for (const [j, q] of crossSection.entries()) {
        const q2 = q * q;
        const d = r + 0.002 * q2 + 0.17 * skew * q * t;
        const s = (width + (span - 0.098) * t) * q + skew * t * (1 - 0.24 * q2);
        const h =
          height + t * lift + arch * (2.8 * q2 * (1 - 0.7 * q2)) + cant * t * q;
        const lower = h - (thickness + depth * t) * (1 - 0.23 * q2);
        const position = (h: number) => xyz(h, d * C - s * S, d * S + s * C);
        T.push(vertex(owner, "roof/" + i + "/" + j, position(h)));
        B.push(vertex(owner, "back/" + i + "/" + j, position(lower)));
      }
      strip(owner, "roof/" + i, top[i], T);
      strip(owner, "back/" + i, back[i], B, true);
      top.push(T);
      back.push(B);
    }
    const left = (rows: number[][]) => rows.map((r) => r[0]);
    const right = (rows: number[][]) => rows.map((r) => r[r.length - 1]);
    strip(owner, "edge/left", left(top), left(back));
    strip(owner, "edge/right", right(top), right(back), true);
    strip(owner, "edge/lip", top[top.length - 1], back[back.length - 1]);
    return { owner, rim, top, back };
  });
  if (vertexIds.length > 65536)
    throw new RangeError("second Borage faucal scales exceed Uint16");
  const index = new Uint16Array(base.index.length + facets.length);
  index.set(base.index);
  index.set(facets, base.index.length);
  const referencePosition = new Float64Array(3 * vertexIds.length),
    position = new Float32Array(referencePosition.length);
  const append = points.flat();
  referencePosition.set(prior.referencePosition);
  referencePosition.set(append, 3 * start);
  position.set(prior.position);
  position.set(append, 3 * start);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    secondFaucalScales,
  };
}
