import { buildBorageMatureFaucalScales } from "../mature-faucal-scales/index.mjs";
import {
  add,
  cross,
  cubic,
  mul,
  path,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";
import { openContinuation } from "./transplant.mjs";

const sides = 24,
  halfCut = 3,
  step = (2 * Math.PI) / sides;
const slots = Array.from({ length: sides }, (_, i) => i);
const phase = (k: number) => step * k;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const collar = "borage-fork/collar/0-2";
const windowRim = slots.map((k) => {
  let x = halfCut,
    y = ((k + halfCut) % (2 * halfCut)) - halfCut;
  for (let j = 0; j < Math.floor((k + halfCut) / (2 * halfCut)); j++)
    [x, y] = [-y, x];
  return [x, y];
});

// Use exact public samples, but inherit the actual old port direction.
// This is an authored short C1 interpolation, not a claim of V1 parity.
function distalAxis(a: Vec, b: Vec, c: Vec, entrance: Vec, split: number) {
  const x = split - 0.25,
    y = 0.375 - split,
    v = sub(b, a),
    w = sub(c, b);
  const left = mul(entrance, Math.hypot(...v) / x);
  const joint = mul(add(mul(v, y / x), mul(w, x / y)), 1 / (x + y));
  const right = mul(w, 1 / y);
  return (t: number) => {
    const before = t <= split;
    const low = before ? a : b,
      high = before ? b : c;
    const length = before ? x : y,
      u = (t - (before ? 0.25 : split)) / length,
      s = 1 - u;
    const p = add(low, mul(before ? left : joint, length / 3));
    const q = sub(high, mul(before ? joint : right, length / 3));
    return {
      center: cubic(low, p, q, high, u),
      tangent: unit(
        add(
          add(mul(sub(p, low), s * s), mul(sub(q, p), 2 * s * u)),
          mul(sub(high, q), u * u),
        ),
      ),
    };
  };
}

/** Build the original second mature pedicel and proximal continuation.
 * No second flower organs are added. Both exposed ports retain proof caps. */
export function buildBorageSecondPedicel() {
  const prior = buildBorageMatureFaucalScales(),
    base = openContinuation(prior);
  const {
    axis,
    pedicels: [, stem],
    clusters: [, , tip],
  } = base.frames;
  if (
    stem.axisT !== 0.3 ||
    tip.kind !== "mature" ||
    stem.tipClusterId !== tip.id
  )
    throw new Error("unexpected second Borage attachment");
  const [root, p1, p2, end] = stem.points,
    distal = axis.points[3];
  const direction = unit(sub(p1, root));
  const shaft = distalAxis(base.origin, root, distal, base.tangent, stem.axisT);
  function rawFrame(t: number) {
    const { center, tangent } = shaft(t);
    const u = unit(reject(base.startRadial, tangent)),
      v = cross(tangent, u);
    return { center, tangent, u, v };
  }
  const rootFrame = rawFrame(stem.axisT),
    d = unit(reject(direction, rootFrame.tangent));
  const angle = Math.atan2(dot(d, rootFrame.v), dot(d, rootFrame.u));
  const bearing = Math.round(angle / step),
    roll = angle - phase(bearing);
  function basis(t: number) {
    const { center, tangent, u, v } = rawFrame(t);
    const q = Math.min(1, Math.max(0, (t - 0.25) / 0.038));
    const turn = roll * q * q * (3 - 2 * q);
    const radial = add(mul(u, Math.cos(turn)), mul(v, Math.sin(turn)));
    return { center, radial, side: cross(tangent, radial) };
  }
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  vertexIds[base.retired] = axis.id + "/v/cap/distal-continuation";
  const { faceIds, faceOwners } = base;
  const newPoints: Vec[] = [],
    newIndex: number[] = [];
  const limit = vertexIds.length;
  function get(i: number): Vec {
    if (i >= limit) return newPoints[i - limit];
    if (i === base.retired) return distal;
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function vertex(owner: string, key: string, v: Vec) {
    vertexOwners.push(owner);
    newPoints.push(v);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    if (Math.min(a, b, c) < 0)
      throw new Error("face inside second fork aperture");
    faceOwners.push(owner);
    faceIds.push(owner + "/f/" + key);
    newIndex.push(a, b, c);
  }
  const sideOf = (j: number) => ((j - bearing + 36) % sides) - 12;
  function ringBand(
    owner: string,
    key: string,
    a: number[],
    b: number[],
    cut = false,
  ) {
    for (const i of slots) {
      if (cut && sideOf(i) >= -halfCut && sideOf(i) < halfCut) continue;
      const j = (i + 1) % sides;
      if (len2(sub(get(a[i]), get(b[j]))) <= len2(sub(get(a[j]), get(b[i])))) {
        face(owner, key + "/" + i + "/a", a[i], a[j], b[j]);
        face(owner, key + "/" + i + "/b", a[i], b[j], b[i]);
      } else {
        face(owner, key + "/" + i + "/a", a[i], a[j], b[i]);
        face(owner, key + "/" + i + "/b", a[j], b[j], b[i]);
      }
    }
  }
  function len2(a: Vec) {
    return dot(a, a);
  }
  function cap(owner: string, key: string, center: number, rim: number[]) {
    for (const k of slots)
      face(owner, "cap/" + key + "/" + k, center, rim[k], rim[(k + 1) % sides]);
    return { center, rim };
  }

  const mouth: number[] = [],
    outward: Vec[] = [];
  const priorStations = [0.25, 0.258, 0.266, 0.274, 0.281];
  const rootRow = priorStations.length + halfCut;
  const stations = [
    ...priorStations,
    ...Array.from(
      { length: 2 * halfCut + 1 },
      (_, i) => stem.axisT + (i - halfCut) * 0.004,
    ),
    0.319,
    0.326,
    0.333,
    0.34,
    0.347,
    0.354,
    0.361,
    0.368,
    0.375,
  ];
  const axisRings = stations.map((t, i) => {
    if (i === 0) return base.rim;
    return slots.map((j) => {
      const row = i - rootRow,
        side = sideOf(j);
      if (Math.abs(row) < halfCut && Math.abs(side) < halfCut) return -1;
      const k = windowRim.findIndex(([x, y]) => x === side && y === row);
      const s = k < 0 ? t : stem.axisT + 0.012 * Math.sin(phase(k));
      const theta =
        phase(bearing) +
        (k < 0 ? phase(side) : (Math.PI / 4) * Math.cos(phase(k)));
      const frame = basis(s);
      const normal = add(
        mul(frame.radial, Math.cos(theta)),
        mul(frame.side, Math.sin(theta)),
      );
      const radius = axis.radius + s * (axis.endRadius - axis.radius);
      const id = vertex(
        axis.id,
        "distal/" + i + "/" + j,
        add(frame.center, mul(normal, radius)),
      );
      if (k >= 0) {
        mouth[k] = id;
        outward[k] = normal;
      }
      return id;
    });
  });
  for (let i = 1; i < axisRings.length; i++)
    ringBand(
      axis.id,
      "distal/" + i,
      axisRings[i - 1],
      axisRings[i],
      i > rootRow - halfCut && i <= rootRow + halfCut,
    );

  const start = add(root, mul(direction, 0.04));
  const controls = [start, p1, mul(add(p1, p2), 0.5), p2, end];
  const lengths = [0];
  for (let i = 1; i < controls.length; i++)
    lengths.push(
      lengths[i - 1] + Math.hypot(...sub(controls[i], controls[i - 1])),
    );
  const curve = path(controls, lengths, unit(tip.basis[1]));
  const b = basis(stem.axisT);
  const toward = add(
    mul(b.radial, Math.cos(phase(bearing))),
    mul(b.side, Math.sin(phase(bearing))),
  );
  let side = cross(rootFrame.tangent, toward);
  function section(distance: number, key: string) {
    const { center, tangent } = curve(distance);
    side = unit(reject(side, tangent));
    const up = cross(tangent, side);
    const r =
      stem.radius + ((stem.endRadius - stem.radius) * distance) / lengths[4];
    return slots.map((j) =>
      vertex(
        stem.id,
        key + "/" + j,
        add(
          center,
          mul(
            add(mul(side, Math.cos(phase(j))), mul(up, Math.sin(phase(j)))),
            r,
          ),
        ),
      ),
    );
  }
  const throat = section(0, "throat"),
    landmarks: number[][] = [];
  let last = throat;
  for (const [i, count] of [18, 18, 20, 10].entries()) {
    for (let j = 1; j <= count; j++) {
      const key = i + "/" + j;
      const distance =
        j === count
          ? lengths[i + 1]
          : lengths[i] + ((lengths[i + 1] - lengths[i]) * j) / count;
      const ring = section(distance, key);
      ringBand(stem.id, "wall/" + key, last, ring);
      last = ring;
    }
    if (i < 3) landmarks.push(last);
  }
  let previous = mouth;
  for (let i = 1; i <= 5; i++) {
    const next =
      i === 5
        ? throat
        : slots.map((j) => {
            const a = get(mouth[j]),
              d = get(throat[j]);
            const b = add(a, mul(reject(sub(d, a), outward[j]), 0.4));
            const c = sub(d, mul(direction, 0.006));
            return vertex(collar, i + "/" + j, cubic(a, b, c, d, i / 5));
          });
    ringBand(collar, "wall/" + i, previous, next);
    previous = next;
  }
  const continuation = cap(
    axis.id,
    "distal-continuation",
    base.retired,
    axisRings[axisRings.length - 1],
  );
  const second = cap(
    stem.id,
    "mature",
    vertex(stem.id, "cap/mature", end),
    last,
  );
  if (vertexIds.length > 65536)
    throw new RangeError("second Borage pedicel exceeds Uint16");
  const referencePosition = new Float64Array(vertexIds.length * 3);
  const position = new Float32Array(referencePosition.length);
  referencePosition.set(prior.referencePosition);
  position.set(prior.position);
  const appended = newPoints.flat();
  for (const p of [referencePosition, position]) {
    p.set(distal, 3 * base.retired);
    p.set(appended, 3 * limit);
  }
  const index = new Uint16Array(base.index.length + newIndex.length);
  index.set(base.index);
  index.set(newIndex, base.index.length);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    ports: { base: prior.ports.base, continuation, second },
    secondFork: {
      proximalRim: base.rim,
      firstAxisRing: axisRings[1],
      axisRange: [0.25, 0.375],
      root: { axisT: stem.axisT, position: root },
      mouth,
      throat,
      landmarks,
      tipClusterId: tip.id,
    },
  };
}
