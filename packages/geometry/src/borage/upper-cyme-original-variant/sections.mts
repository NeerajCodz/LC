import {
  add,
  sub,
  mul,
  cross,
  reject,
  unit,
  cubic,
  type Vec,
} from "../rooted-fork/path.mjs";
import { pinnedCurve } from "../middle-cyme-branches/curves.mjs";
import type { openUpperInlet } from "./inlet.mjs";

type Inlet = ReturnType<typeof openUpperInlet>;
type Stem = Inlet["frames"]["pedicels"][number];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: Vec, b: Vec, angle: number) =>
  add(mul(a, Math.cos(angle)), mul(b, Math.sin(angle)));
export const sectors = Array.from({ length: 24 }, (_, k) => k);
const step = Math.PI / 12;
const side = (i: number, j: number) => ((i - j + 36) % 24) - 12;

// This is a new, head-local construction, not the unmodified thin-axis
// taper. Each collar joins the original linear law with C1 cosine ramps.
export function upperAxisRadius(t: number) {
  if (!(t >= 0.75 && t <= 1)) throw new RangeError("outside upper Borage axis");
  const background = 0.024 - 0.016 * t;
  for (const [a, b, c, d, target] of [
    [0.752, 0.778, 0.822, 0.853, 0.0148],
    [0.888, 0.908, 0.972, 0.994, 0.0146],
  ]) {
    if (t <= a || t >= d) continue;
    if (t >= b && t <= c) return target;
    const q = t < b ? (t - a) / (b - a) : (d - t) / (d - c);
    return (
      background + (target - background) * (0.5 - 0.5 * Math.cos(Math.PI * q))
    );
  }
  return background;
}

// Only the exposed suffix of each cubic belongs to a freestanding tube.
// The buried prefix (including its backwards guide) is not a second skin.
export function suffix(stem: Stem, u: number) {
  const [a, b, c, d] = stem.points,
    v = 1 - u;
  const tangent = unit(
    add(
      add(mul(sub(b, a), v * v), mul(sub(c, b), 2 * v * u)),
      mul(sub(d, c), u * u),
    ),
  );
  return { center: cubic(a, b, c, d, u), tangent };
}

// Rotate the transported frame at most half a sector. A cyclic renumbering
// then puts the first proof-port sample exactly along the cluster's +X.
export function pedicelSections(
  stem: Stem,
  entry: number,
  across: Vec,
  tip: Vec,
) {
  const end = suffix(stem, 1).tangent,
    unitX = unit(reject(across, end));
  const yaw = Math.atan2(dot(tip, cross(end, unitX)), dot(tip, unitX));
  const shift = Math.round(yaw / step);
  const count = 16;
  return Array.from({ length: count + 1 }, (_, i) => {
    const s = i / count,
      u = i === count ? 1 : entry + (1 - entry) * s;
    const { center, tangent } = suffix(stem, u);
    const x = unit(reject(across, tangent)),
      y = cross(tangent, x);
    const radius = stem.radius + (stem.endRadius - stem.radius) * s;
    const points = sectors.map((j) =>
      add(center, mul(mix(x, y, step * j + (yaw - shift * step) * s), radius)),
    );
    return { u, points, shift };
  });
}

// Twenty-four ordered edges on a six-by-six window become the boundary
// of an oval in the bent axis chart; its interior is omitted altogether.
const perimeter = sectors.map((k) => {
  let x = 3,
    y = ((k + 3) % 6) - 3;
  for (let turn = 0; turn < Math.floor((k + 3) / 6); turn++) [x, y] = [-y, x];
  return [x, y];
});

export function upperSections(base: Inlet) {
  const { axis, pedicels, clusters } = base.frames,
    stems = pedicels.slice(4, 6);
  const knots = [0.75, 0.8, 0.875, 0.94, 1];
  const shaft = pinnedCurve(
    [
      base.origin,
      stems[0].points[0],
      axis.points[7],
      stems[1].points[0],
      axis.points[8],
    ],
    knots,
    base.tangent,
  );
  function frame(t: number) {
    const { center, tangent } = shaft.at(t),
      radial = unit(reject(base.startRadial, tangent));
    return { center, tangent, radial, side: cross(tangent, radial) };
  }
  function wall(t: number, angle: number) {
    const a = frame(t),
      out = mix(a.radial, a.side, angle);
    return { point: add(a.center, mul(out, upperAxisRadius(t))), out };
  }
  const defs = stems.map((stem, k) => {
    const tip = clusters[5 + k],
      T = stem.axisT;
    if (
      T !== knots[1 + 2 * k] ||
      tip.kind !== "young" ||
      tip.id !== stem.tipClusterId
    )
      throw new Error("unexpected upper Borage frames");
    const entry = k === 0 ? 0.6 : 0.625,
      start = suffix(stem, entry).center;
    const d = unit(sub(start, stem.points[0])),
      f = frame(T),
      radial = unit(reject(d, f.tangent));
    const yaw = Math.atan2(dot(radial, f.side), dot(radial, f.radial));
    // Transport the node's outward radial to each row of its own oval.
    // A constant azimuth in the inlet frame would twist the bent opening.
    function aperture(t: number, a: number) {
      const { center, tangent } = shaft.at(t),
        u = unit(reject(radial, tangent));
      const out = mix(u, cross(tangent, u), a);
      return { point: add(center, mul(out, upperAxisRadius(t))), out };
    }
    return {
      stem,
      tip,
      T,
      entry,
      d,
      yaw,
      aperture,
      bearing: Math.round(yaw / step),
      across: cross(f.tangent, radial),
      half: k === 0 ? 1.2 : 1.24,
      dt: k === 0 ? 0.019 : 0.028,
      collarId: "borage-fork/collar/0-" + (5 + k),
      mouth: [] as number[],
      normals: [] as Vec[],
    };
  });
  const windows = defs.map(({ T, dt }) =>
    Array.from({ length: 7 }, (_, k) => T + (dt * (k - 3)) / 3),
  );
  const start = [0.75, 0.752, 0.756, 0.761, 0.766, 0.771, 0.776];
  const mid = [
    0.824, 0.83, 0.836, 0.842, 0.848, 0.854, 0.861, 0.868, 0.875, 0.882, 0.888,
    0.894, 0.9, 0.906,
  ];
  const stations = [
    ...start,
    ...windows[0],
    ...mid,
    ...windows[1],
    0.973,
    0.978,
    0.982,
    0.986,
    0.99,
    0.994,
    0.997,
    1,
  ];
  const rows = [start.length + 3, start.length + 7 + mid.length + 3];

  function angle(t: number, j: number) {
    let a = step * j;
    for (const { T, dt, bearing, half, yaw } of defs) {
      const k = side(j, bearing),
        s = Math.abs(k);
      const spread =
        s <= 3 ? (half * s) / 3 : half + ((Math.PI - half) * (s - 3)) / 9;
      const q = Math.max(
        0,
        Math.min(1, (dt + 0.028 - Math.abs(t - T)) / 0.028),
      );
      a +=
        q *
        q *
        (3 - 2 * q) *
        (yaw - step * bearing + Math.sign(k) * spread - step * k);
    }
    return a;
  }
  function axisSample(row: number, j: number) {
    const t = stations[row],
      r = rows.findIndex((i) => Math.abs(row - i) <= 3);
    if (r >= 0) {
      const def = defs[r],
        x = side(j, def.bearing),
        y = row - rows[r];
      if (Math.abs(x) < 3 && Math.abs(y) < 3) return null;
      const k = perimeter.findIndex(([a, b]) => x === a && y === b);
      if (k >= 0) {
        const s = def.T + def.dt * Math.sin(k * step);
        const { point, out } = def.aperture(s, def.half * Math.cos(k * step));
        def.normals[k] = out;
        return { point, def, k };
      }
    }
    return { point: wall(t, angle(t, j)).point };
  }
  function isWindow(row: number, j: number) {
    return rows.some(
      (r, k) =>
        row > r - 3 &&
        row <= r + 3 &&
        side(j, defs[k].bearing) >= -3 &&
        side(j, defs[k].bearing) < 3,
    );
  }

  function collar(k: number, j: number, a: Vec, e: Vec, s: number) {
    const { T, aperture, dt, half, normals, d } = defs[k],
      normal = normals[j];
    // First approach the open disk in the wall tangent plane, before
    // turning outward toward the first unobstructed circular section.
    const inner = aperture(
      T + 0.58 * dt * Math.sin(j * step),
      0.58 * half * Math.cos(j * step),
    ).point;
    const into = unit(reject(sub(inner, a), normal));
    const b = add(a, add(mul(into, 0.006), mul(normal, 0.004)));
    return cubic(a, b, sub(e, mul(d, 0.012)), e, s);
  }
  return {
    knots,
    spans: shaft.spans,
    defs,
    stations,
    axisSample,
    isWindow,
    collar,
  };
}
