import { buildBorageSecondPedicel } from "../second-pedicel/index.mjs";
import {
  add,
  cross,
  cubic,
  mul,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";
import { openBaseCap } from "./transplant.mjs";

const shoot = "borage-original/subtending-shoot/stem";
const node = "borage-original/subtending-shoot/leaf-node";
const petiole = "borage-original/lower-leaf/0/petiole";
const blade = "borage-original/lower-leaf/0/blade";
const count = 24,
  half = 3,
  slots = Array.from({ length: count }, (_, i) => i);
const phi = (k: number, n = count) => (2 * Math.PI * k) / n;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const boundary = slots.map((k) => {
  let side = half,
    row = ((k + half) % (2 * half)) - half;
  for (let i = 0; i < Math.floor((k + half) / (2 * half)); i++)
    [side, row] = [-row, side];
  return [side, row];
});

// Authored blade station, half-width, central half-thickness, and ring
// sampling. The last few rings converge on a rounded tip with less width.
const lamina = [
  [0.012, 0.302, 0.12, 24],
  [0.025, 0.372, 0.119, 24],
  [0.04, 0.445, 0.118, 24],
  [0.058, 0.563, 0.115, 24],
  [0.08, 0.715, 0.112, 24],
  [0.102, 0.879, 0.108, 24],
  [0.125, 1.045, 0.105, 24],
  [0.172, 1.36, 0.1, 24],
  [0.22, 1.66, 0.096, 24],
  [0.27, 1.918, 0.091, 24],
  [0.32, 2.105, 0.087, 24],
  [0.37, 2.233, 0.085, 24],
  [0.42, 2.3, 0.085, 24],
  [0.47, 2.3, 0.084, 24],
  [0.525, 2.237, 0.082, 24],
  [0.58, 2.107, 0.08, 24],
  [0.635, 1.921, 0.076, 24],
  [0.69, 1.684, 0.072, 24],
  [0.745, 1.42, 0.068, 24],
  [0.798, 1.121, 0.064, 24],
  [0.846, 0.823, 0.06, 24],
  [0.887, 0.592, 0.056, 24],
  [0.92, 0.402, 0.049, 24],
  [0.945, 0.278, 0.044, 16],
  [0.966, 0.175, 0.036, 12],
  [0.981, 0.104, 0.027, 8],
  [0.992, 0.051, 0.018, 8],
];

/** New, authored tissue below the earliest public cyme knot. The shoot and
 * the attached leaf are one wall; no frozen lower leaf or measured dimensions
 * are implied. One proof cap remains at the lowermost exposed port. */
export function buildBorageBasalLeaf() {
  const prior = buildBorageSecondPedicel(),
    cut = openBaseCap(prior);
  const { n, u, v, r: R, origin, faceIds, faceOwners } = cut;
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  vertexIds[cut.retired] = shoot + "/v/cap/proximal";
  vertexOwners[cut.retired] = shoot;
  const limit = vertexIds.length,
    points: Vec[] = [],
    newIndex: number[] = [];
  const coord = (x: number, h: number, z: number): Vec =>
    add(origin, mul(add(mul(u, x), add(mul(n, h), mul(v, z))), R));
  const bend = (s: number) => 0.12 * (s / 9) ** 2;
  const end = coord(bend(9), -9, 0);
  function get(i: number): Vec {
    if (i === cut.retired) return end;
    if (i >= limit) return points[i - limit];
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function vertex(owner: string, key: string, pos: Vec) {
    points.push(pos);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    if (Math.min(a, b, c) < 0)
      throw new Error("new face enters leaf node aperture");
    newIndex.push(a, b, c);
    faceOwners.push(owner);
    faceIds.push(owner + "/f/" + key);
  }
  function band(
    owner: string,
    key: string,
    a: number[],
    b: number[],
    omit = false,
  ) {
    const m = a.length,
      n = b.length;
    const at = (i: number) => a[i % m],
      bt = (i: number) => b[i % n];
    const halfSide = (k: number) => ((k + 12) % count) - 12;
    const d2 = (a: number, b: number) => {
      const w = sub(get(a), get(b));
      return dot(w, w);
    };
    if (m === n) {
      for (let i = 0; i < m; i++) {
        if (omit && halfSide(i) >= -half && halfSide(i) < half) continue;
        if (d2(at(i), bt(i + 1)) <= d2(at(i + 1), bt(i))) {
          face(owner, key + "/" + i + "/a", at(i), at(i + 1), bt(i + 1));
          face(owner, key + "/" + i + "/b", at(i), bt(i + 1), bt(i));
        } else {
          face(owner, key + "/" + i + "/a", at(i), at(i + 1), bt(i));
          face(owner, key + "/" + i + "/b", at(i + 1), bt(i + 1), bt(i));
        }
      }
      return;
    }
    let i = 0,
      j = 0,
      k = 0;
    while (i < m || j < n) {
      if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) {
        face(owner, key + "/" + k++, at(i), at(i + 1), bt(j));
        i++;
      } else {
        face(owner, key + "/" + k++, at(i), bt(j + 1), bt(j));
        j++;
      }
    }
  }
  function cap(owner: string, key: string, center: number, rim: number[]) {
    for (const [k, i] of rim.entries())
      face(owner, key + "/" + k, center, i, rim[(k + 1) % rim.length]);
    return { center, rim };
  }

  const level = 6.25,
    offset = 0.5;
  const lead = [
    0, 0.36, 0.72, 1.08, 1.44, 1.8, 2.16, 2.52, 2.88, 3.24, 3.6, 3.96, 4.32,
    4.68, 5.04, 5.39,
  ];
  const rootRow = lead.length + half;
  const stations = [
    ...lead,
    ...Array.from(
      { length: 7 },
      (_, i) => level + ((i - half) * offset) / half,
    ),
    7.1,
    7.46,
    7.84,
    8.22,
    8.6,
    9,
  ];
  const nodeRim: number[] = [],
    normalAt: Vec[] = [];
  const shaft = stations.map((s, i) => {
    if (i === 0) return slots.map((k) => cut.rim[(count - k) % count]);
    return slots.map((k) => {
      const row = i - rootRow,
        j = ((k + 12) % count) - 12;
      if (Math.abs(row) < half && Math.abs(j) < half) return -1;
      const b = boundary.findIndex(([x, y]) => x === j && y === row);
      const t = b < 0 ? s : level + offset * Math.sin(phi(b));
      const angle = b < 0 ? phi(j) : (Math.PI / 4) * Math.cos(phi(b));
      const tangent = unit(add(mul(u, (0.24 * t) / (9 * 9)), mul(n, -1)));
      const e = unit(reject(u, tangent)),
        f = cross(tangent, e);
      const radial = add(mul(e, Math.cos(angle)), mul(f, Math.sin(angle)));
      const radius =
        1 + (0.13 * t) / 9 + 0.055 * Math.exp(-(((t - level) / 0.63) ** 2));
      const idx = vertex(
        shoot,
        "wall/" + i + "/" + k,
        add(coord(bend(t), -t, 0), mul(radial, R * radius)),
      );
      if (b >= 0) {
        nodeRim[b] = idx;
        normalAt[b] = radial;
      }
      return idx;
    });
  });
  for (let i = 1; i < shaft.length; i++)
    band(
      shoot,
      "wall/" + i,
      shaft[i - 1],
      shaft[i],
      i > rootRow - half && i <= rootRow + half,
    );
  const base = cap(shoot, "cap/proximal", cut.retired, shaft[shaft.length - 1]);

  const shift = bend(level);
  const section = (
    x: number,
    h: number,
    z: number,
    w: number,
    d: number,
    key: string,
  ) =>
    slots.map((i) =>
      vertex(
        petiole,
        key + "/" + i,
        coord(x, h - d * Math.sin(phi(i)), z - w * Math.cos(phi(i))),
      ),
    );
  const petioleControls = [
    [1.6, -6.226, 0, 0.318, 0.213],
    [1.88, -6.206, 0.006, 0.296, 0.199],
    [2.15, -6.179, 0.014, 0.267, 0.177],
    [2.42, -6.143, 0.024, 0.241, 0.155],
    [2.69, -6.098, 0.037, 0.223, 0.136],
    [2.98, -6.043, 0.051, 0.226, 0.127],
    [3.28, -5.99, 0.066, 0.242, 0.121],
  ];
  // Half stations near the slim neck keep the finite lamina thickness
  // from stranding long, nearly collinear facets at the petiole margin.
  const petioleRings = petioleControls.flatMap((a, i) => {
    const b = petioleControls[i + 1];
    const ring = (q: number[], key: string) =>
      section(shift + q[0], q[1], q[2], q[3], q[4], key);
    return b
      ? [
          ring(a, "station/" + i),
          ring(
            a.map((x, j) => (x + b[j]) * 0.5),
            "between/" + i,
          ),
        ]
      : [ring(a, "neck")];
  });
  const throat = petioleRings[0];
  let last = nodeRim;
  for (let i = 1; i <= 5; i++) {
    const next =
      i === 5
        ? throat
        : slots.map((k) => {
            const a = get(nodeRim[k]),
              d = get(throat[k]);
            const b = add(a, mul(reject(sub(d, a), normalAt[k]), 0.44));
            const c = sub(d, mul(u, 0.15 * R));
            return vertex(
              node,
              "collar/" + i + "/" + k,
              cubic(a, b, c, d, i / 5),
            );
          });
    band(node, "collar/" + i, last, next);
    last = next;
  }
  for (let i = 1; i < petioleRings.length; i++)
    band(petiole, "shaft/" + i, petioleRings[i - 1], petioleRings[i]);
  last = petioleRings[petioleRings.length - 1];
  const bladeRings = [last];
  for (const [i, [t, w, d, m]] of lamina.entries()) {
    const sweep = 0.23 * Math.sin(Math.PI * t) - 0.35 * t * t;
    const curve = Math.sin(Math.PI * t);
    const level = -5.99 + sweep;
    const across = 0.066 + 0.08 * curve + 0.28 * t * t;
    const mix = Math.min(1, t / 0.16);
    const next = Array.from({ length: m }, (_, k) => {
      const a = phi(k, m);
      // Uniform across-blade samples away from the narrower elliptical
      // neck avoid tangential crowding at the two thin shared edges.
      const linear = k <= m / 2 ? 1 - (4 * k) / m : (4 * k) / m - 3;
      const q = (1 - mix) * Math.cos(a) + mix * linear;
      const depth = (k < m / 2 ? -1 : 1) * Math.sqrt(Math.max(0, 1 - q * q));
      const camber = -0.1 * curve * q * q;
      const margin = 0.033 * Math.sin(6 * Math.PI * t + q) * q ** 4 * curve;
      const rib = k > m / 2 ? 0.125 * curve * Math.exp(-((q / 0.185) ** 2)) : 0;
      const asymmetry = 1 + 0.035 * curve * q;
      return vertex(
        blade,
        "station/" + i + "/" + k,
        coord(
          shift + 3.28 + 9 * t,
          level + d * depth + camber + margin + rib,
          across - w * q * asymmetry,
        ),
      );
    });
    band(blade, "lamina/" + i, last, next);
    bladeRings.push(next);
    last = next;
  }
  const bladeTip = vertex(blade, "tip", coord(shift + 12.28, -6.34, 0.346));
  cap(blade, "rounded-tip", bladeTip, last);
  if (vertexIds.length > 65536)
    throw new RangeError("Borage basal leaf exceeds Uint16");
  const referencePosition = new Float64Array(vertexIds.length * 3),
    position = new Float32Array(vertexIds.length * 3);
  referencePosition.set(prior.referencePosition);
  position.set(prior.position);
  const append = points.flat();
  for (const p of [referencePosition, position]) {
    p.set(end, 3 * cut.retired);
    p.set(append, 3 * limit);
  }
  const index = new Uint16Array(cut.index.length + newIndex.length);
  index.set(cut.index);
  index.set(newIndex, cut.index.length);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    ports: { ...prior.ports, base },
    basalLeaf: {
      cymeRim: cut.rim,
      firstShootRing: shaft[1],
      nodeCenter: coord(bend(level), -level, 0),
      nodeRim,
      throat,
      petioleRings,
      bladeRings,
      bladeTip,
    },
  };
}
