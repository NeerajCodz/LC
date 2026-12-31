import {
  onFrame,
  phase,
  row,
  type Frame,
  type Vec,
} from "../original-rooted/frame.mjs";
import type { TulipSurface } from "../original-rooted/mesh.mjs";
import { owner } from "./carrier.mjs";
import {
  meridian,
  tissueRadius,
  crown,
  crownCenter,
  crownCenterHeight,
} from "./profiles.mjs";

export function growPistil(m: TulipSurface, frame: Frame, rim: number[]) {
  const stems = meridian(),
    end = stems.at(-1)!,
    [cx, cy] = crownCenter();
  const point = (
    id: string,
    a: number,
    radius: number,
    h: number,
    x = 0,
    y = 0,
  ) =>
    m.vertex(
      owner,
      id,
      onFrame(frame, x + radius * Math.cos(a), y + radius * Math.sin(a), h),
    );
  const axial = (v: Vec, d: Vec) =>
    (v[0] - frame.p[0]) * d[0] +
    (v[1] - frame.p[1]) * d[1] +
    (v[2] - frame.p[2]) * d[2];
  const collar = rim.map((id, i) => {
    const p = m.vertices[id];
    return m.vertex(
      owner,
      "collar/" + i,
      onFrame(frame, 0.9 * axial(p, frame.u), 0.9 * axial(p, frame.v), 0.109),
    );
  });
  // Exact existing seam order, no center-azimuth inference from noise.
  m.band(owner, "collar", rim, collar);
  let prior = collar;
  const ovaryRows: number[][] = [],
    styleRows: number[][] = [];
  for (const [i, st] of stems.entries()) {
    const [h, , , x, y] = st,
      part = h <= 0.336 ? "ovary" : "style";
    const next = row(32).map((j) =>
      point(
        part + "/" + i + "/" + j,
        phase(j),
        tissueRadius(phase(j), st),
        h,
        x,
        y,
      ),
    );
    m.band(owner, part + "/" + i, prior, next);
    (part === "ovary" ? ovaryRows : styleRows).push(next);
    prior = next;
  }
  const shoulderRows: number[][] = [];
  // Turn the flared side back before the dome to maintain a rounded rolled edge.
  for (const [i, [share, taper, overflow]] of [
    [0.3, 0.52, 0],
    [0.62, 0.9, 0],
    [0.84, 1, 0.0022],
    [1, 1, 0],
  ].entries()) {
    const next = row(32).map((j) => {
      const a = phase(j),
        [R, H] = crown(a, 1),
        r = tissueRadius(a, end);
      return point(
        "stigma/shoulder/" + i + "/" + j,
        a,
        r + (R - r) * taper + overflow,
        end[0] + share * (H - end[0]),
        cx,
        cy,
      );
    });
    m.band(owner, "stigma/shoulder/" + i, prior, next);
    shoulderRows.push(next);
    prior = next;
  }
  const capRim = prior,
    capRows: number[][] = [];
  const dome = [
    [0.9, 32],
    [0.79, 32],
    [0.68, 32],
    [0.58, 32],
    [0.51, 32],
    [0.44, 32],
    [0.36, 32],
    [0.28, 32],
    [0.21, 24],
    [0.145, 16],
    [0.087, 10],
  ];
  for (const [i, [t, n]] of dome.entries()) {
    const next = row(n).map((j) => {
      const a = (2 * Math.PI * j) / n,
        [R, H] = crown(a, t);
      return point("stigma/cap/" + i + "/" + j, a, R, H, cx, cy);
    });
    // Concentric projected rings keep the graph one-sided while reducing
    // tessellation near its saddle center.
    m.band(owner, "stigma/cap/" + i, prior, next);
    capRows.push(next);
    prior = next;
  }
  const center = m.vertex(
    owner,
    "stigma/center",
    onFrame(frame, cx, cy, crownCenterHeight),
  );
  for (const [i, a] of prior.entries())
    m.face(
      owner,
      "stigma/cap/hub/" + i,
      a,
      prior[(i + 1) % prior.length],
      center,
    );
  return {
    collar,
    ovaryRows,
    styleRows,
    shoulderRows,
    capRim,
    capRows,
    center,
  };
}
