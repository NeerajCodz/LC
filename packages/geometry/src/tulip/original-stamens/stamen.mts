import {
  add,
  sub,
  mul,
  norm,
  dot,
  cross,
  onFrame,
  row,
  tau,
  type Frame,
} from "../original-rooted/frame.mjs";
import type { TulipSurface } from "../original-rooted/mesh.mjs";
import type { Seat } from "./carrier.mjs";
import { crown, design, outline } from "./profiles.mjs";

export function growStamen(m: TulipSurface, base: Frame, port: Seat) {
  const { slot, rim } = port,
    owner = "tulip-original/stamen/" + slot;
  const offsets = rim.map((i) => sub(m.vertices[i], base.p)),
    c = mul(offsets.reduce(add), 1 / offsets.length);
  const u = norm(sub(c, mul(base.n, dot(c, base.n)))),
    v = cross(base.n, u),
    frame = { ...base, u, v };
  const cent = dot(c, u),
    first = sub(offsets[0], c),
    phase = Math.atan2(dot(first, v), dot(first, u));
  // Smoothly ease the angular sampling, not the site axis, from its real
  // physical first corner to the radius/tangent orientation of its anther.
  const rest = (Math.round(phase / (tau / 16)) * tau) / 16;
  const point = (id: string, x: number, y: number, h: number) =>
    m.vertex(owner, id, onFrame(frame, x, y, h));
  const contract = (id: string, scale: number, h: number) =>
    offsets.map((p, i) => {
      const q = add(mul(p, scale), mul(c, 1 - scale));
      return point(id + "/" + i, dot(q, u), dot(q, v), h);
    });
  const collar = contract("collar", 0.76, 0.102),
    throat = contract("throat", 0.57, 0.11);
  m.band(owner, "collar", rim, collar);
  m.band(owner, "throat", collar, throat);
  let last = throat;
  const { sections, form } = design(slot, cent);
  const filament: number[][] = [],
    neck: number[][] = [];
  for (const [i, [h, x, y, a, b, w]] of sections.entries()) {
    const s = Math.min(1, Math.max(0, (h - 0.124) / 0.057));
    const shift = phase + (rest - phase) * s * s * (3 - 2 * s),
      n = b > 0.0136 ? 16 : 12,
      part = h < form.start ? "filament" : "anther/neck";
    const next = row(n).map((j) => {
      const q = outline(shift + (tau * j) / n, a, b, w, form.shear);
      return point(part + "/" + i + "/" + j, x + q[0], y + q[1], h);
    });
    m.band(owner, part + "/" + i, last, next);
    last = next;
    (h < form.start ? filament : neck).push(next);
  }
  // A true banded cap uses the left and right boundary of each
  // lateral level, with three interior samples on the two lobes' roof.
  // The top projection is positively parameterized strip by strip.
  const lateral = [-1, -0.89, -0.72, -0.5, -0.24, 0, 0.24, 0.5, 0.72, 0.89, 1];
  const crosswise = [-1, -0.5, 0, 0.5, 1];
  const grid = lateral.map((s, i) =>
    (Math.abs(s) === 1 ? [0] : crosswise).map((q, j) =>
      point("anther/cap/" + i + "/" + j, ...crown(form, s, q)),
    ),
  );
  const ends = grid.slice(1, -1),
    boundary = [
      grid[0][0],
      ...ends.map((a) => a.at(-1)!),
      grid.at(-1)![0],
      ...ends
        .slice()
        .reverse()
        .map((a) => a[0]),
    ];
  let startAt = 0,
    score = Infinity;
  for (const [i, v] of boundary.entries()) {
    const p = sub(m.vertices[v], base.p);
    const phase = Math.atan2(
      dot(p, frame.v) - form.endY,
      dot(p, frame.u) - form.end,
    );
    const distance = Math.abs(
      Math.atan2(Math.sin(phase - rest), Math.cos(phase - rest)),
    );
    if (distance < score) {
      score = distance;
      startAt = i;
    }
  }
  const capRim = [...boundary.slice(startAt), ...boundary.slice(0, startAt)];
  m.band(owner, "anther/roll", last, capRim);
  for (let i = 0; i + 1 < grid.length; i++) {
    const a = grid[i],
      b = grid[i + 1];
    for (let j = 0; j < 4; j++) {
      const id = "anther/cap/strip/" + i + "/" + j;
      if (a.length === 1) m.face(owner, id, a[0], b[j + 1], b[j]);
      else if (b.length === 1) m.face(owner, id, a[j], a[j + 1], b[0]);
      else m.quad(owner, id, a[j], a[j + 1], b[j + 1], b[j]);
    }
  }
  const hub = grid[5][2],
    capRows = ends.map((row) => row.slice(1, 4));
  return {
    slot,
    owner,
    rim: rim.slice(),
    retiredFaceIds: port.faces.slice(),
    collar,
    throat,
    filament: { rows: filament },
    anther: { neckRows: neck, rim: capRim, capRows, center: hub },
  };
}
