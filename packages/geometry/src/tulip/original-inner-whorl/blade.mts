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
import { design } from "./profiles.mjs";

type Rails = {
  back: number[];
  front: number[];
  left: number[];
  right: number[];
};
const parts = ["back", "right", "front", "left"] as const;
const perimeter = (r: Rails) => parts.flatMap((k) => r[k].slice(0, -1));

// Two rails meet only at their corresponding edges. The changing sample
// density picks the strongest valid triangulation without jumping margins.
function join(
  m: TulipSurface,
  owner: string,
  id: string,
  lo: number[],
  hi: number[],
) {
  const a = lo.length - 1,
    b = hi.length - 1;
  if (a === b) {
    for (let i = 0; i < a; i++)
      m.quad(owner, id + "/" + i, lo[i], lo[i + 1], hi[i + 1], hi[i]);
    return;
  }
  function grade(x: number, y: number, z: number) {
    const p = sub(m.vertices[y], m.vertices[x]),
      q = sub(m.vertices[z], m.vertices[x]),
      r = sub(p, q);
    const l = length(p),
      h = length(q),
      k = length(r);
    return length(cross(p, q)) / Math.max(l * h, l * k, h * k);
  }
  const score = row(a + 1).map(() => new Float64Array(b + 1).fill(-1));
  const advance = row(a + 1).map(() => new Uint8Array(b + 1));
  score[a][b] = 1;
  for (let i = a; i >= 0; i--)
    for (let j = b; j >= 0; j--) {
      if (i === a && j === b) continue;
      if (Math.abs(i / a - j / b) > 1.5 / Math.min(a, b)) continue;
      const x =
        i < a ? Math.min(grade(lo[i], lo[i + 1], hi[j]), score[i + 1][j]) : -1;
      const y =
        j < b ? Math.min(grade(lo[i], hi[j + 1], hi[j]), score[i][j + 1]) : -1;
      score[i][j] = Math.max(x, y);
      advance[i][j] = x >= y ? 1 : 0;
    }
  if (!(score[0][0] > 0)) throw new Error("No drawable Tulip inner rail");
  let i = 0,
    j = 0,
    k = 0;
  while (i < a || j < b)
    if (advance[i][j]) {
      m.face(owner, id + "/" + k++, lo[i], lo[i + 1], hi[j]);
      i++;
    } else {
      m.face(owner, id + "/" + k++, lo[i], hi[j + 1], hi[j]);
      j++;
    }
}

export function growInnerTepal(m: TulipSurface, f: Frame, port: Port) {
  const { slot, rim } = port,
    owner = "tulip-original/tepal/inner/" + slot;
  const relative = rim.map((i) => sub(m.vertices[i], f.p));
  const mean = mul(relative.reduce(add), 1 / relative.length);
  const u = norm(sub(mean, mul(f.n, dot(mean, f.n)))),
    v = cross(f.n, u),
    frame = { ...f, u, v };
  const throat = relative.map((q, i) => {
    const step = add(mul(q, 0.89), mul(mean, 0.11));
    return m.vertex(
      owner,
      "throat/" + i,
      onFrame(frame, dot(step, u), dot(step, v), 0.11),
    );
  });
  m.band(owner, "throat", rim, throat);
  // Positive phase is fixed at the exact first plate-3 corner, then
  // proceeds around the measured four-out/four-in rows unwrapped.
  let prev: Rails = {
    back: throat.slice(0, 4),
    right: throat.slice(3, 5),
    front: throat.slice(4),
    left: [throat[7], throat[0]],
  };
  const { rows, crown, skew } = design(slot);
  const sections = rows.map(([h, x, y, w, cup, d], i) => {
    const n = Math.max(2, Math.round(w / (h > 0.74 ? 0.017 : 0.022)));
    const mid = (a: number) =>
      x - cup * a * a * (1 + skew * a) + 0.5 * skew * cup * a;
    const half = (a: number) => d * (1 - 0.12 * a * a + 0.025 * skew * a);
    const point = (id: string, r: number, t: number) =>
      m.vertex(owner, "blade/" + i + "/" + id, onFrame(frame, r, t, h));
    const trace = (name: string, side: number) =>
      row(n + 1).map((j) => {
        const a = side * ((2 * j) / n - 1);
        return point(name + "/" + j, mid(a) + side * half(a), y + w * a);
      });
    const back = trace("back", 1),
      front = trace("front", -1);
    function roll(s: number, first: number, last: number) {
      const [a, b] = [
        rows[Math.max(0, i - 1)],
        rows[Math.min(rows.length - 1, i + 1)],
      ];
      const dh = b[0] - a[0];
      const dx = (b[1] - a[1] - (b[4] - a[4]) * (1 + 0.5 * skew * s)) / dh;
      const dy = (b[2] - a[2] + s * (b[3] - a[3])) / dh;
      // A fixed horizontal bevel creases where the blade narrows. Lean
      // the shell roll along the evolving margin and cross-cup tangent.
      const t = half(s),
        advance = 0.72 * t * Math.min(2, (1 + dy * dy) / Math.hypot(1, dx, dy));
      const r =
        mid(s) +
        advance *
          ((0.75 * s * dx * dy) / (1 + dy * dy) -
            (0.25 * cup * (2 + 2.5 * skew * s)) / w);
      return [
        first,
        ...[1, -1].map((k) =>
          point(
            "rim/" + s + "/" + k,
            r + s * k * 0.49 * t,
            y + s * (w + advance),
          ),
        ),
        last,
      ];
    }
    const current: Rails = {
      back,
      front,
      right: roll(1, back[n], front[0]),
      left: roll(-1, front[n], back[0]),
    };
    for (const k of parts)
      join(
        m,
        owner,
        (k === "back" || k === "front" ? "skin/" : "rim/") + k + "/" + i,
        prev[k],
        current[k],
      );
    prev = current;
    return perimeter(current);
  });
  const [h, x, y] = crown,
    tip = m.vertex(owner, "tip", onFrame(frame, x, y, h)),
    last = sections.at(-1)!;
  for (const [i, a] of last.entries())
    m.face(owner, "tip/" + i, a, last[(i + 1) % last.length], tip);
  return {
    slot,
    owner,
    retired: port.faces.slice(),
    rim: rim.slice(),
    throat,
    sections,
    tip,
  };
}
