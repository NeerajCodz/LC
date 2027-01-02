import { buildBorageSecondMatureGynoecium } from "../second-mature-gynoecium/index.mjs";
import type { Vec } from "../rooted-fork/path.mjs";
import { openSecondFilamentSlots } from "./transplant.mjs";

const ns = "borage-original/cluster/2/androecium/stamen/";
// Radius, axial height, transverse half-width, meridional half-depth,
// and the turn of the cross-section plane as each short filament bends.
const lead = [
  [0.738, 1.024, 0.064, 0.068, 0.12, 6],
  [0.719, 1.048, 0.05, 0.04, 0.42, 6],
  [0.705, 1.081, 0.043, 0.032, 0.87, 12],
  [0.697, 1.122, 0.038, 0.028, 1.19, 12],
  [0.693, 1.168, 0.037, 0.026, 1.37, 12],
  [0.691, 1.212, 0.04, 0.029, 1.5, 12],
];
// Apex height and radius, width gain, phase drift, and root-rise variation.
const lobes = [
  [2.04, 0.627, 0.98, -0.49, -0.003],
  [2.12, 0.65, 1.12, 0.62, 0.004],
  [1.98, 0.633, 0.89, -0.38, -0.007],
  [2.14, 0.658, 1.07, 0.73, 0.006],
  [2.07, 0.642, 0.94, -0.28, 0.001],
];
const section = [
  [0, 0.044, 0.034],
  [0.055, 0.052, 0.037],
  [0.112, 0.061, 0.04],
  [0.175, 0.067, 0.043],
  [0.24, 0.073, 0.044],
  [0.31, 0.074, 0.043],
  [0.38, 0.073, 0.041],
  [0.45, 0.07, 0.038],
  [0.52, 0.066, 0.035],
  [0.59, 0.061, 0.032],
  [0.66, 0.054, 0.028],
  [0.73, 0.046, 0.024],
  [0.8, 0.038, 0.02],
  [0.833, 0.034, 0.0185],
  [0.865, 0.03, 0.017],
  [0.893, 0.027, 0.0155],
  [0.92, 0.024, 0.014],
  [0.955, 0.02, 0.012],
  [0.98, 0.017, 0.0115],
];

/** Original static epipetalous androecium in the second mature flower.
 * The individualized anthers remain peripheral to the certified air ring. */
export function buildBorageSecondMatureAndroecium() {
  const prior = buildBorageSecondMatureGynoecium(),
    base = openSecondFilamentSlots(prior);
  const { xyz, faceIds, faceOwners } = base;
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  const points: Vec[] = [],
    indices: number[] = [],
    start = vertexIds.length;
  function p(i: number): Vec {
    if (i >= start) return points[i - start];
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function vertex(owner: string, key: string, p: Vec) {
    points.push(p);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    faceIds.push(owner + "/f/" + key);
    faceOwners.push(owner);
    indices.push(a, b, c);
  }
  function d2(a: number, b: number) {
    const x = p(a),
      y = p(b);
    return (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2;
  }
  function band(owner: string, key: string, a: number[], b: number[]) {
    const m = a.length,
      n = b.length,
      A = (k: number) => a[k % m],
      B = (k: number) => b[k % n];
    let f = 0;
    const out = (a: number, b: number, c: number) =>
      face(owner, key + "/" + f++, a, b, c);
    if (m === n) {
      for (let i = 0; i < m; i++) {
        if (d2(A(i), B(i + 1)) <= d2(A(i + 1), B(i))) {
          out(A(i), A(i + 1), B(i + 1));
          out(A(i), B(i + 1), B(i));
        } else {
          out(A(i), A(i + 1), B(i));
          out(A(i + 1), B(i + 1), B(i));
        }
      }
      return;
    }
    let i = 0,
      j = 0;
    while (i < m || j < n) {
      if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) {
        out(A(i), A(i + 1), B(j));
        i++;
      } else {
        out(A(i), B(j + 1), B(j));
        j++;
      }
    }
  }
  const stamens = base.slots.map((rim, k) => {
    const bearing = (2 * Math.PI * k) / 5;
    const [height, reach, width, skew, rise] = lobes[k];
    const filamentOwner = ns + k + "/filament",
      antherOwner = ns + k + "/anther";
    let prev = rim;
    function ellipse(
      owner: string,
      key: string,
      h: number,
      r: number,
      w: number,
      depth: number,
      tilt: number,
      phase: number,
      n: number,
    ) {
      return Array.from({ length: n }, (_, i) => {
        const a = (2 * Math.PI * i) / n,
          tangent = -w * Math.sin(a),
          normal = -depth * Math.cos(a);
        const rr = r + normal * Math.sin(tilt),
          hh = h + normal * Math.cos(tilt);
        return vertex(
          owner,
          key + "/" + i,
          xyz(hh, Math.hypot(rr, tangent), phase + Math.atan2(tangent, rr)),
        );
      });
    }
    const filament = lead.map(([r, h, w, d, tilt, n], i) => {
      const next = ellipse(
        filamentOwner,
        "root/" + i,
        h + (rise * i) / (lead.length - 1),
        r,
        w,
        d,
        tilt,
        bearing,
        n,
      );
      band(filamentOwner, "root/" + i, prev, next);
      prev = next;
      return next;
    });
    const startH = 1.256 + rise,
      r0 = 0.69;
    const anther = section.map(([t, w, d], i) => {
      const q = t * t * (3 - 2 * t);
      const r = r0 + (reach - r0) * q,
        h = startH + (height - startH) * t;
      const drift = ((skew * Math.PI) / 180) * t * t;
      const tilt = Math.atan2(height - startH, (r0 - reach) * 6 * t * (1 - t));
      const next = ellipse(
        antherOwner,
        "section/" + i,
        h,
        r,
        w * width,
        d,
        tilt,
        bearing + drift,
        12,
      );
      band(antherOwner, "section/" + i, prev, next);
      prev = next;
      return next;
    });
    const apex = vertex(
      antherOwner,
      "apex",
      xyz(height, reach, bearing + (skew * Math.PI) / 180),
    );
    for (const [k, i] of prev.entries())
      face(antherOwner, "apex/" + k, apex, i, prev[(k + 1) % prev.length]);
    return { rim, filamentOwner, antherOwner, filament, anther, apex };
  });
  if (vertexIds.length > 65536)
    throw new RangeError("Borage second mature androecium exceeds Uint16");
  const referencePosition = new Float64Array(vertexIds.length * 3),
    position = new Float32Array(vertexIds.length * 3);
  referencePosition.set(prior.referencePosition);
  position.set(prior.position);
  const append = points.flat();
  referencePosition.set(append, 3 * start);
  position.set(append, 3 * start);
  const index = new Uint16Array(base.index.length + indices.length);
  index.set(base.index);
  index.set(indices, base.index.length);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    secondAndroecium: { stamens },
  };
}
