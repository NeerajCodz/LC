import { buildBorageSecondMatureFaucalScales } from "../second-mature-faucal-scales/index.mjs";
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
import { pinnedCurve, chordLengths } from "./curves.mjs";
import { openMiddleContinuation } from "./transplant.mjs";

const sides = 24,
  step = (2 * Math.PI) / sides,
  halfChart = 3;
const sectors = Array.from({ length: sides }, (_, k) => k);
const phase = (k: number) => k * step;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sideOf = (j: number, bearing: number) =>
  ((j - bearing + 36) % sides) - 12;
const smooth = (t: number) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};

// Boundaries of six-by-six charts become oval openings on the actual
// shaft wall. The redistributed angular sectors accommodate a thick branch
// on a narrower stem without borrowing triangles from either neighbor.
const window = sectors.map((k) => {
  let x = halfChart,
    y = ((k + halfChart) % (2 * halfChart)) - halfChart;
  for (let i = 0; i < Math.floor((k + halfChart) / (2 * halfChart)); i++)
    [x, y] = [-y, x];
  return [x, y];
});

export function buildBorageMiddleCymeBranches() {
  const prior = buildBorageSecondMatureFaucalScales(),
    base = openMiddleContinuation(prior);
  const { axis, pedicels, clusters } = base.frames,
    stems = pedicels.slice(2, 4),
    tips = clusters.slice(3, 5);
  if (
    stems.length !== 2 ||
    stems[0].axisT !== 0.46 ||
    stems[1].axisT !== 0.63 ||
    tips.some((t, k) => t.kind !== "mature" || t.id !== stems[k].tipClusterId)
  )
    throw new Error("unexpected middle Borage branches");
  const knots = [0.375, 0.46, 0.5, 0.625, 0.63, 0.75],
    distal = axis.points[6];
  const shaft = pinnedCurve(
    [
      base.origin,
      stems[0].points[0],
      axis.points[4],
      axis.points[5],
      stems[1].points[0],
      distal,
    ],
    knots,
    base.tangent,
  );
  const axisR = (t: number) => axis.radius + t * (axis.endRadius - axis.radius);
  function basis(t: number) {
    const { center, tangent } = shaft.at(t),
      radial = unit(reject(base.startRadial, tangent));
    return { center, tangent, radial, side: cross(tangent, radial) };
  }
  const defs = stems.map((stem, k) => {
    const T = stem.axisT,
      d = unit(sub(stem.points[1], stem.points[0])),
      raw = basis(T);
    const outward = unit(reject(d, raw.tangent));
    const yaw = Math.atan2(dot(outward, raw.side), dot(outward, raw.radial));
    const bearing = Math.round(yaw / step),
      roll = yaw - phase(bearing);
    return {
      T,
      d,
      bearing,
      roll,
      yaw,
      half: k === 0 ? 1.055 : 1.185,
      axialHalf: k === 0 ? 0.024 : 0.018,
      guide: k === 0 ? 0.0075 : 0.0062,
      collarId: "borage-fork/collar/0-" + (k + 3),
      mouth: [] as number[],
      normals: [] as Vec[],
    };
  });
  const positions: Vec[] = [],
    added: number[] = [],
    vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  const { faceIds, faceOwners } = base,
    offset = vertexIds.length;
  vertexIds[base.retired] = axis.id + "/v/cap/middle-continuation";
  function get(i: number): Vec {
    if (i >= offset) return positions[i - offset];
    if (i === base.retired) return distal;
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function vertex(owner: string, key: string, p: Vec) {
    positions.push(p);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    if (Math.min(a, b, c) < 0)
      throw new Error("face inside middle branch aperture");
    faceIds.push(owner + "/f/" + key);
    faceOwners.push(owner);
    added.push(a, b, c);
  }
  function quality(i: number, j: number, k: number) {
    const a = get(i),
      b = get(j),
      c = get(k);
    const x = sub(b, a),
      y = sub(c, b),
      z = sub(a, c),
      u = cross(x, y);
    const l = dot(x, x),
      m = dot(y, y),
      n = dot(z, z);
    return dot(u, u) / Math.max(l * m, m * n, l * n);
  }
  function ringBand(
    owner: string,
    key: string,
    a: number[],
    b: number[],
    missing?: (j: number) => boolean,
  ) {
    for (const j of sectors) {
      if (missing?.(j)) continue;
      const k = (j + 1) % sides,
        A = a[j],
        B = a[k],
        C = b[k],
        D = b[j];
      if (Math.min(A, B, C, D) < 0)
        throw new Error("band found an omitted middle vertex");
      const diagonal =
        Math.min(quality(A, B, C), quality(A, C, D)) >=
        Math.min(quality(A, B, D), quality(B, C, D));
      face(owner, key + "/" + j + "/a", A, B, diagonal ? C : D);
      face(owner, key + "/" + j + "/b", diagonal ? A : B, C, D);
    }
  }
  function cap(owner: string, tag: string, center: number, rim: number[]) {
    for (const j of sectors)
      face(owner, "cap/" + tag + "/" + j, center, rim[j], rim[(j + 1) % sides]);
    return { center, rim };
  }
  const windows = defs.map((d) =>
    Array.from(
      { length: 2 * halfChart + 1 },
      (_, i) => d.T + (d.axialHalf * (i - halfChart)) / halfChart,
    ),
  );
  const groups = [
    [0.375, 0.382, 0.39, 0.398, 0.406, 0.414, 0.422, 0.43],
    [
      0.491, 0.5, 0.508, 0.516, 0.524, 0.532, 0.54, 0.548, 0.556, 0.564, 0.572,
      0.58, 0.588, 0.596, 0.604,
    ],
    [
      0.653, 0.661, 0.669, 0.677, 0.685, 0.693, 0.701, 0.71, 0.72, 0.73, 0.74,
      0.75,
    ],
  ];
  // Pinned public q=.625 must be represented exactly rather than by an
  // arithmetic reconstruction of the adjacent .63 aperture row.
  windows[1][2] = 0.625;
  const stations = [
    ...groups[0],
    ...windows[0],
    ...groups[1],
    ...windows[1],
    ...groups[2],
  ];
  const centers = [
    groups[0].length + halfChart,
    groups[0].length + windows[0].length + groups[1].length + halfChart,
  ];
  function angle(t: number, j: number) {
    let a = phase(j);
    for (const d of defs) {
      const side = sideOf(j, d.bearing),
        s = Math.abs(side);
      const warp =
        Math.sign(side) *
        (s <= halfChart
          ? (d.half * s) / halfChart
          : d.half + ((Math.PI - d.half) * (s - halfChart)) / (12 - halfChart));
      const q = smooth((d.axialHalf + 0.028 - Math.abs(t - d.T)) / 0.028);
      a += q * (d.roll + warp - phase(side));
    }
    return a;
  }
  function shaftPoint(t: number, a: number) {
    const f = basis(t),
      out = add(mul(f.radial, Math.cos(a)), mul(f.side, Math.sin(a)));
    return { point: add(f.center, mul(out, axisR(t))), out };
  }
  const axisRings = stations.map((t, i) => {
    if (i === 0) return base.rim;
    const which = centers.findIndex((r) => Math.abs(i - r) <= halfChart);
    const name = "middle/" + i + "/";
    return sectors.map((j) => {
      const d = defs[which],
        jSide = d ? sideOf(j, d.bearing) : Infinity,
        row = d ? i - centers[which] : Infinity;
      if (Math.abs(jSide) < halfChart && Math.abs(row) < halfChart) return -1;
      const k = window.findIndex(([x, y]) => x === jSide && y === row);
      const s = k < 0 ? t : d.T + d.axialHalf * Math.sin(phase(k));
      const a = k < 0 ? angle(s, j) : d.yaw + d.half * Math.cos(phase(k));
      const { point, out } = shaftPoint(s, a),
        id = vertex(axis.id, name + j, point);
      if (k >= 0) {
        d.mouth[k] = id;
        d.normals[k] = out;
      }
      return id;
    });
  });
  for (let i = 1; i < axisRings.length; i++) {
    const k = centers.findIndex((r) => i > r - halfChart && i <= r + halfChart),
      d = defs[k];
    ringBand(
      axis.id,
      "middle/" + i,
      axisRings[i - 1],
      axisRings[i],
      d
        ? (j) =>
            sideOf(j, d.bearing) >= -halfChart &&
            sideOf(j, d.bearing) < halfChart
        : undefined,
    );
  }
  const proofPorts: ReturnType<typeof cap>[] = [];
  const branches = stems.map((stem, k) => {
    const tip = tips[k],
      def = defs[k],
      { mouth, normals, collarId, d } = def;
    if (
      mouth.length !== sides ||
      normals.length !== sides ||
      new Set(mouth).size !== sides
    )
      throw new Error("incomplete middle branch aperture");
    const [root, p1, p2, end] = stem.points,
      start = add(root, mul(d, 0.06)),
      controls = [start, p1, p2, end],
      knots = chordLengths(controls),
      curve = pinnedCurve(controls, knots, d, unit(tip.basis[1]));
    const f = basis(stem.axisT);
    const departure = add(
      mul(f.radial, Math.cos(def.yaw)),
      mul(f.side, Math.sin(def.yaw)),
    );
    let across = cross(f.tangent, departure);
    function section(s: number, label: string) {
      const { center, tangent } = curve.at(s);
      across = unit(reject(across, tangent));
      const up = cross(tangent, across),
        r = stem.radius + ((stem.endRadius - stem.radius) * s) / knots[3];
      return sectors.map((j) =>
        vertex(
          stem.id,
          label + "/" + j,
          add(
            center,
            mul(
              add(mul(across, Math.cos(phase(j))), mul(up, Math.sin(phase(j)))),
              r,
            ),
          ),
        ),
      );
    }
    const throat = section(0, "throat"),
      rings: { ring: number[]; distance: number }[] = [],
      landmarks: number[][] = [];
    let previous = throat;
    for (let i = 0; i < 3; i++) {
      const count = Math.ceil((knots[i + 1] - knots[i]) / 0.0063);
      for (let j = 1; j <= count; j++) {
        const distance =
            j === count
              ? knots[i + 1]
              : knots[i] + ((knots[i + 1] - knots[i]) * j) / count,
          key = i + "/" + j;
        const ring = section(distance, key);
        ringBand(stem.id, "wall/" + key, previous, ring);
        rings.push({ ring, distance });
        previous = ring;
      }
      if (i !== 2) landmarks.push(previous);
    }
    let entry = mouth;
    for (let i = 1; i <= 8; i++) {
      const next =
        i === 8
          ? throat
          : sectors.map((j) => {
              const a = get(mouth[j]),
                e = get(throat[j]),
                theta = phase(j);
              // An oblique downstream target can be outside the aperture.
              // Ease inward in the inherited wall tangent plane first, then
              // turn out along the new branch instead of folding at the lip.
              const inner = shaftPoint(
                def.T + 0.58 * def.axialHalf * Math.sin(theta),
                def.yaw + 0.58 * def.half * Math.cos(theta),
              ).point;
              const enter = unit(reject(sub(inner, a), normals[j]));
              const b = add(
                a,
                add(mul(enter, def.guide), mul(normals[j], 0.004)),
              );
              const c = sub(e, mul(d, 0.014));
              return vertex(
                collarId,
                "wall/" + i + "/" + j,
                cubic(a, b, c, e, i / 8),
              );
            });
      ringBand(collarId, "wall/" + i, entry, next);
      entry = next;
    }
    proofPorts.push(
      cap(stem.id, "mature", vertex(stem.id, "cap/mature", end), previous),
    );
    return {
      branchId: stem.id,
      collarId,
      tipClusterId: tip.id,
      root: { axisT: stem.axisT, position: root },
      publicPoints: stem.points,
      spans: curve.spans,
      mouth,
      throat,
      landmarks,
      rings,
    };
  });
  const continuation = cap(
    axis.id,
    "middle-continuation",
    base.retired,
    axisRings[axisRings.length - 1],
  );
  if (vertexIds.length > 65536)
    throw new RangeError("middle Borage geometry exceeds Uint16");
  const referencePosition = new Float64Array(3 * vertexIds.length),
    position = new Float32Array(referencePosition.length);
  referencePosition.set(prior.referencePosition);
  position.set(prior.position);
  const append = positions.flat();
  for (const p of [referencePosition, position]) {
    p.set(distal, 3 * base.retired);
    p.set(append, 3 * offset);
  }
  const index = new Uint16Array(base.index.length + added.length);
  index.set(base.index);
  index.set(added, base.index.length);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    ports: {
      ...prior.ports,
      continuation,
      third: proofPorts[0],
      fourth: proofPorts[1],
    },
    middleCyme: {
      proximalRim: base.rim,
      firstAxisRing: axisRings[1],
      shaft: {
        knots,
        spans: shaft.spans,
        rings: stations.map((t, i) => ({ t, ring: axisRings[i] })),
      },
      branches,
    },
  };
}
