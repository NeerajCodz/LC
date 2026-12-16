import {
  add,
  sub,
  mul,
  cross,
  dot,
  length,
  norm,
  onFrame,
  row,
  type Frame,
} from "../original-rooted/frame.mjs";
import type { TulipSurface } from "../original-rooted/mesh.mjs";
import type { Port } from "./carrier.mjs";
import { profiles, crowns, sections } from "./profiles.mjs";

// Keep both side rolls orthogonal to the stitching problem: an outer
// rail may refine, but cannot jump to the opposite skin at a shoulder.
function bridge(
  m: TulipSurface,
  owner: string,
  id: string,
  a: number[],
  b: number[],
) {
  const n = a.length - 1,
    k = b.length - 1;
  if (n === k) {
    for (let i = 0; i < n; i++)
      m.quad(owner, id + "/" + i, a[i], a[i + 1], b[i + 1], b[i]);
    return;
  }
  const rank = (x: number, y: number, z: number) => {
    const p = sub(m.vertices[x], m.vertices[y]),
      q = sub(m.vertices[x], m.vertices[z]),
      r = sub(q, p);
    const l = length(p),
      w = length(q),
      d = length(r);
    return length(cross(p, q)) / Math.max(l * w, l * d, d * w);
  };
  // Maximize the minimum sine of any face angle over monotone paths,
  // limiting angular drift when one rail gains or loses samples.
  const value = row(n + 1).map(() => new Float64Array(k + 1).fill(-1));
  const step = row(n + 1).map(() => new Uint8Array(k + 1));
  value[n][k] = 1;
  for (let i = n; i >= 0; i--)
    for (let j = k; j >= 0; j--) {
      if (i === n && j === k) continue;
      if (Math.abs(i / n - j / k) > 1.5 / Math.min(n, k)) continue;
      const u =
        i < n ? Math.min(rank(a[i], a[i + 1], b[j]), value[i + 1][j]) : -1;
      const v =
        j < k ? Math.min(rank(a[i], b[j + 1], b[j]), value[i][j + 1]) : -1;
      value[i][j] = Math.max(u, v);
      step[i][j] = u >= v ? 1 : 0;
    }
  if (value[0][0] <= 0) throw new Error("Tulip rail cannot be joined");
  let i = 0,
    j = 0,
    index = 0;
  while (i < n || j < k) {
    if (step[i][j] === 1) {
      m.face(owner, id + "/" + index++, a[i], a[i + 1], b[j]);
      i++;
    } else {
      m.face(owner, id + "/" + index++, a[i], b[j + 1], b[j]);
      j++;
    }
  }
}
type Rails = {
  back: number[];
  front: number[];
  left: number[];
  right: number[];
};
function cycle(r: Rails) {
  return [r.back, r.right, r.front, r.left].flatMap((a) => a.slice(0, -1));
}
export function grow(m: TulipSurface, frame: Frame, port: Port) {
  const { slot, rim } = port;
  const owner = "tulip-original/tepal/outer/" + slot;
  const center = mul(
    rim.map((i) => sub(m.vertices[i], frame.p)).reduce(add),
    1 / rim.length,
  );
  const u = norm(sub(center, mul(frame.n, dot(frame.n, center))));
  const v = cross(frame.n, u),
    f = { ...frame, u, v };
  const throat = rim.map((i, j) => {
    const d = sub(m.vertices[i], frame.p);
    return m.vertex(
      owner,
      "throat/" + j,
      onFrame(
        f,
        0.89 * dot(d, u) + 0.11 * dot(center, u),
        0.89 * dot(d, v) + 0.11 * dot(center, v),
        0.11,
      ),
    );
  });
  m.band(owner, "throat", rim, throat);
  // The wrapped zero slot starts at plate column 0 rather than 31.
  const j = slot === 0 ? [throat[7], ...throat.slice(0, 7)] : throat;
  let previous: Rails = {
    back: j.slice(0, 4),
    right: [j[3], j[4]],
    front: j.slice(4),
    left: [j[7], j[0]],
  };
  const hand = [0.083, -0.073, 0.126][slot];
  const rows = sections(profiles[slot]);
  const rings = rows.map(([h, x, y, w, cup, d], i) => {
    const n = Math.max(2, Math.round(w / (h > 0.65 ? 0.019 : 0.024)));
    const mid = (a: number) =>
      x - cup * a * a * (1 + hand * a) + hand * cup * 0.5 * a;
    const half = (a: number) => d * (1 - 0.13 * a * a + 0.028 * hand * a);
    const point = (part: string, a: number, b: number) =>
      m.vertex(owner, "blade/" + i + "/" + part, onFrame(f, a, b, h));
    function rail(side: number) {
      return row(n + 1).map((k) => {
        const a = side * ((2 * k) / n - 1);
        return point(
          (side === 1 ? "back/" : "front/") + k,
          mid(a) + side * half(a),
          y + w * a,
        );
      });
    }
    const back = rail(1),
      front = rail(-1);
    function roll(side: number, first: number, last: number) {
      const r = half(side);
      const [a, b] = [
        rows[Math.max(0, i - 1)],
        rows[Math.min(rows.length - 1, i + 1)],
      ];
      const dx =
        (b[1] - a[1] - (b[4] - a[4]) * (1 + 0.5 * hand * side)) / (b[0] - a[0]);
      const dy = (b[2] - a[2] + side * (b[3] - a[3])) / (b[0] - a[0]);
      // Project the horizontal roll across a moving margin. Without
      // tangential compensation the rapid distal taper forms a crease.
      // Blend the transverse projection with the authored cup tangent.
      const advance =
        0.72 * r * Math.min(2, (1 + dy * dy) / Math.hypot(1, dx, dy));
      const reach =
        mid(side) +
        advance *
          ((0.75 * side * dx * dy) / (1 + dy * dy) -
            (0.25 * cup * (2 + 2.5 * hand * side)) / w);
      return [
        first,
        ...[1, -1].map((k) =>
          point(
            "rim/" + side + "/" + k,
            reach + side * k * 0.49 * r,
            y + side * (w + advance),
          ),
        ),
        last,
      ];
    }
    const r: Rails = {
      back,
      front,
      right: roll(1, back[n], front[0]),
      left: roll(-1, front[n], back[0]),
    };
    for (const part of ["back", "front", "left", "right"] as const)
      bridge(
        m,
        owner,
        (part === "left" || part === "right" ? "rim/" : "skin/") +
          part +
          "/" +
          i,
        previous[part],
        r[part],
      );
    previous = r;
    return cycle(r);
  });
  const [h, x, y] = crowns[slot],
    tip = m.vertex(owner, "tip", onFrame(f, x, y, h));
  const last = rings.at(-1)!;
  for (const [i, a] of last.entries())
    m.face(owner, "tip/" + i, a, last[(i + 1) % last.length], tip);
  return {
    owner,
    slot,
    retired: port.faces.slice(),
    rim: rim.slice(),
    throat,
    sections: rings,
    tip,
  };
}
