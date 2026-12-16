import {
  around,
  axialFrames,
  phase,
  radial,
  ringCount,
  row,
  type Frame,
} from "./frame.mjs";
import type { TulipSurface } from "./mesh.mjs";

export const base = "tulip-original/",
  stem = base + "stem",
  receptacle = base + "receptacle";
const ground = base + "planting-cut";
type Name = "lower" | "upper";
const windows: {
  name: Name;
  first: number;
  count: number;
  heights: number[];
}[] = [
  {
    name: "lower",
    first: 28,
    count: 12,
    heights: [0.49, 0.58, 0.67, 0.76, 0.85],
  },
  {
    name: "upper",
    first: 12,
    count: 11,
    heights: [1, 1.085, 1.17, 1.255, 1.34],
  },
];
export interface CarrierWindow {
  name: Name;
  heights: number[];
  cells: number[];
  frame: Frame;
  angle: number;
  width: number;
  rim: number[];
  retired: string[];
}
type Role = "ovary" | "stamen" | "inner" | "outer";
interface Patch {
  role: Role;
  slot: number;
  owner: string;
  faces: number[];
}
function radius(y: number) {
  const stops = [
    [0, 0.135],
    [0.49, 0.131],
    [1.34, 0.115],
    [2.14, 0.103],
    [3.78, 0.088],
    [5.0, 0.077],
    [5.82, 0.073],
  ];
  for (let i = 1; i < stops.length; i++) {
    const [a, b] = stops[i - 1],
      [c, d] = stops[i];
    if (y <= c) return b + ((d - b) * (y - a)) / (c - a);
  }
  throw new Error("incomplete Tulip carrier");
}
const softOval = (a: number) =>
  1 + 0.019 * Math.cos(2 * a + 0.22) + 0.011 * Math.sin(3 * a - 0.29);
export function buildCarrier(m: TulipSurface) {
  const heights = [
    0,
    0.065,
    0.16,
    0.26,
    0.37,
    ...windows[0].heights,
    0.928,
    ...windows[1].heights,
    ...row(44).map((i) => 1.34 + ((5.82 - 1.34) * (i + 1)) / 44),
  ];
  heights[heights.length - 1] = 5.82;
  const frames = axialFrames([...heights, 6]);
  const terminal = frames.at(-1)!;
  const axis = heights.map((y, i) => ({
    y,
    radius: radius(y),
    frame: frames[i],
  }));
  const cache = new Map<number, number>();
  function at(i: number, k: number) {
    const j = around(k),
      key = i * ringCount + j,
      known = cache.get(key);
    if (known !== undefined) return known;
    const a = phase(j),
      x = axis[i];
    const v = m.vertex(
      stem,
      "wall/" + i + "/" + j,
      radial(x.frame, a, x.radius * softOval(a)),
    );
    cache.set(key, v);
    return v;
  }
  const inlets = windows.map((x) => ({
    ...x,
    lo: heights.indexOf(x.heights[0]),
    hi: heights.indexOf(x.heights[4]),
    cells: row(x.count).map((k) => around(k + x.first)),
    retired: [] as string[],
  }));
  for (let i = 0; i < heights.length - 1; i++)
    for (let j = 0; j < ringCount; j++) {
      const id = "wall/" + i + "/" + j;
      const opening = inlets.find(
        (x) => i >= x.lo && i < x.hi && x.cells.includes(j),
      );
      if (opening) {
        opening.retired.push(
          stem + "/f/" + id + "/a",
          stem + "/f/" + id + "/b",
        );
        continue;
      }
      m.quad(stem, id, at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
    }
  const anchor = m.vertex(ground, "center", [0, 0, 0]);
  let floor = row(ringCount).map((j) => at(0, j));
  for (const [i, r] of [0.097, 0.057, 0.026].entries()) {
    const a = row(ringCount).map((j) =>
      m.vertex(ground, "row/" + i + "/" + j, radial(frames[0], phase(j), r)),
    );
    m.band(ground, "growth-cut/" + i, floor, a, true);
    floor = a;
  }
  for (const [j, a] of floor.entries())
    m.face(ground, "cut/" + j, a, floor[(j + 1) % floor.length], anchor, true);
  const leaves: CarrierWindow[] = inlets.map((x) => {
    const j = x.first,
      w = x.count,
      rim = [
        ...row(w).map((k) => at(x.lo, j + k)),
        ...row(4).map((k) => at(x.lo + k, j + w)),
        ...row(w).map((k) => at(x.hi, j + w - k)),
        ...row(4).map((k) => at(x.hi - k, j)),
      ];
    if (rim.length !== 2 * w + 8 || new Set(rim).size !== rim.length)
      throw new Error("incomplete Tulip root opening");
    return {
      name: x.name,
      heights: x.heights,
      cells: x.cells,
      frame: frames[x.lo + 2],
      angle: phase(around(j + w / 2)),
      width: w,
      rim,
      retired: x.retired,
    };
  });
  const crown = buildReceptacle(
    m,
    terminal,
    row(ringCount).map((j) => at(heights.length - 1, j)),
  );
  return { axis, anchor, leaves, crown };
}
function buildReceptacle(m: TulipSurface, f: Frame, previous: number[]) {
  const ring = (i: string, r: number, h: number) =>
    row(ringCount).map((j) => {
      const a = phase(j),
        d = 1 + 0.021 * Math.cos(2 * a + 0.32) + 0.008 * Math.sin(3 * a - 0.71);
      const curl =
        ((0.0031 * Math.sin(a - 0.28) + 0.0026 * Math.cos(3 * a + 0.5)) * r) /
        0.328;
      return m.vertex(receptacle, i + "/" + j, radial(f, a, r * d, h + curl));
    });
  let p = previous;
  for (const [i, [h, r]] of [
    [-0.156, 0.077],
    [-0.133, 0.082],
    [-0.107, 0.097],
    [-0.08, 0.118],
    [-0.058, 0.154],
    [-0.039, 0.199],
    [-0.02, 0.245],
    [-0.003, 0.285],
    [0.006, 0.3],
    [0.015, 0.313],
    [0.026, 0.324],
    [0.037, 0.328],
  ].entries()) {
    const q = ring("shoulder/" + i, r, h);
    m.band(receptacle, "shoulder/" + i, p, q);
    p = q;
  }
  const shoulder = p;
  // A physical rolled shoulder distributes the change from the tapered
  // wall to the roof across two rows instead of folding at one edge.
  for (const [k, [r, h]] of [
    [0.324, 0.046],
    [0.315, 0.053],
  ].entries()) {
    const q = ring("margin/" + k, r, h);
    m.band(receptacle, "margin/" + k, p, q);
    p = q;
  }
  const patches: Patch[] = [];
  function reserve(role: Role, slot: number) {
    const v: Patch = {
      role,
      slot,
      owner: base + "mount/" + role + "/" + slot,
      faces: [],
    };
    patches.push(v);
    return v;
  }
  const outer = [31, 10, 21].map((j, i) => ({
    j,
    n: 3,
    p: reserve("outer", i),
  }));
  const inner = [5, 15, 26].map((j, i) => ({
    j,
    n: 3,
    p: reserve("inner", i),
  }));
  const stamens = [1, 6, 12, 17, 22, 28].map((j, i) => ({
    j,
    n: 2,
    p: reserve("stamen", i),
  }));
  const ovary = reserve("ovary", 0);
  for (const [k, [r, h]] of [
    [0.302, 0.056],
    [0.265, 0.06],
    [0.242, 0.064],
    [0.216, 0.067],
    [0.177, 0.071],
    [0.158, 0.074],
    [0.139, 0.077],
    [0.109, 0.08],
    [0.091, 0.082],
    [0.062, 0.084],
    [0.042, 0.086],
    [0.022, 0.088],
  ].entries()) {
    const q = ring("plate/" + k, r, h);
    for (let j = 0; j < ringCount; j++) {
      const groups = k === 1 ? outer : k === 4 ? inner : k === 7 ? stamens : [];
      const patch =
        k >= 10 ? ovary : groups.find((x) => around(j - x.j) < x.n)?.p;
      const next = (j + 1) % ringCount;
      const faces = m.quad(
        patch?.owner ?? receptacle,
        "plate/" + k + "/" + j,
        p[j],
        p[next],
        q[next],
        q[j],
      );
      if (patch) patch.faces.push(...faces);
    }
    p = q;
  }
  const peak = m.vertex(ovary.owner, "closure-center", radial(f, 0, 0, 0.09));
  for (const [j, a] of p.entries())
    ovary.faces.push(
      m.face(ovary.owner, "closure/" + j, a, p[(j + 1) % p.length], peak),
    );
  return { frame: f, shoulder, patches };
}
