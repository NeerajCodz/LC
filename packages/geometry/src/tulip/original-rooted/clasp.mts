import {
  add,
  cross,
  dot,
  mix,
  mul,
  norm,
  onFrame,
  row,
  sub,
  tau,
  type Frame,
  type Vec,
} from "./frame.mjs";
import { base, type CarrierWindow } from "./carrier.mjs";
import type { TulipSurface } from "./mesh.mjs";

type Sample = { side: 0 | 1 | 2 | 3; t: number };
function perimeter(w: number, arcs = 4): Sample[] {
  return [0, 1, 2, 3].flatMap((side) => {
    const n = side % 2 ? arcs : w;
    return row(n).map((i) => ({ side: side as Sample["side"], t: i / n }));
  });
}
const ease = (a: number) => a * a * (3 - 2 * a);
const growth = (t: number) => t - 0.075 * (1 - Math.exp(-t / 0.075));

/** Two separately specified rooted straps. Frames follow the slowly
 * rising lower reflex and the lifting upper blade, not a scaled clone. */
export function growClasp(m: TulipSurface, root: CarrierWindow) {
  const owner = base + "leaf/" + root.name;
  const up = root.name === "upper",
    a = root.angle,
    F = root.frame;
  const outward = norm(add(mul(F.u, Math.cos(a)), mul(F.v, Math.sin(a))));
  const side = norm(cross(F.n, outward));
  function center(t: number): Vec {
    const g = growth(t),
      h = up
        ? 1.58 * g + 0.12 * Math.sin(Math.PI * g)
        : 0.92 * Math.sin(Math.PI * 1.05 * g) + 0.36 * g + 0.17 * g * g;
    const r = up
      ? 0.105 + 0.99 * t + 0.25 * t * t
      : 0.105 + 2.29 * t + 0.025 * Math.sin(Math.PI * t);
    const curve = up
      ? -0.112 * t * t + 0.034 * t * Math.sin(tau * 0.78 * t)
      : 0.122 * t * t + 0.035 * t * Math.sin(Math.PI * t);
    return add(F.p, add(mul(outward, r), add(mul(F.n, h), mul(side, curve))));
  }
  const start = center(0);
  function local(t: number): Frame {
    const e = 1e-5;
    const n = norm(sub(center(t + e), center(t - e)));
    const u = norm(sub(side, mul(n, dot(side, n))));
    return { p: center(t), n, u, v: cross(n, u) };
  }
  function section(t: number, k: number, s: Sample) {
    const remain = 1 - t;
    const half = up
      ? (0.116 + 0.305 * Math.sin(Math.PI * t) ** 0.88) * remain ** 0.56
      : (0.126 + 0.56 * Math.sin(Math.PI * 0.85 * t) ** 1.07) * remain ** 0.69;
    // The flat sides meet actual circular rounded margins. Equal angle
    // sampling on a squashed ellipse leaves an acute angular hinge at
    // the edge and tiny cross chords near the tapered tip.
    const ball = Math.min(half * 0.78, (up ? 0.026 : 0.034) * remain ** 0.34);
    const straight = half - ball;
    const theta = (s.side === 1 ? -0.5 : 0.5) * Math.PI + Math.PI * s.t;
    const raw =
      s.side === 0
        ? straight * (2 * s.t - 1)
        : s.side === 2
          ? straight * (1 - 2 * s.t)
          : (s.side === 1 ? straight : -straight) + ball * Math.cos(theta);
    const y = s.side === 0 ? -1 : s.side === 2 ? 1 : Math.sin(theta);
    const x = raw / half;
    // A shallow concave channel, thick central rib and unequal edge wave.
    const fade = ease(Math.min(1, remain / 0.115));
    const mids = up
      ? 0.064 * Math.sin(Math.PI * 0.95 * t) * x * x * remain ** 0.24 * fade +
        0.008 * x * Math.sin(14 * t + 0.75) * fade
      : 0.106 * Math.sin(Math.PI * 0.91 * t) * x * x * remain ** 0.3 * fade -
        0.011 * x * Math.sin(9 * t + 0.31) * fade;
    const edgeWave =
      (up ? 0.009 : 0.015) *
      x *
      x *
      x *
      Math.sin((up ? 19 : 15) * t + 0.21) *
      remain ** 0.62;
    const thick =
      (up
        ? 0.026 + 0.017 * Math.exp(-5.7 * x * x)
        : 0.034 + 0.023 * Math.exp(-4.8 * x * x)) *
      remain ** 0.34;
    const F = local(t);
    const f = onFrame(F, raw, mids + y * thick + edgeWave);
    if (t >= 0.184) return f;
    const inherited = add(m.vertices[root.rim[k]], sub(F.p, start));
    return mix(inherited, f, ease(t / 0.184));
  }
  const A = perimeter(root.width);
  let previous = root.rim;
  const sections: Array<{ t: number; frame: Frame; ring: number[] }> = [];
  const times = [
    0.013,
    0.026,
    0.04,
    0.054,
    0.069,
    0.084,
    0.099,
    0.114,
    0.13,
    0.147,
    0.165,
    ...row(38).map((i) => 0.184 + 0.0187 * i),
    0.895,
    0.913,
    0.93,
    0.944,
    0.956,
    0.967,
    0.977,
    0.986,
    0.993,
  ];
  for (const [k, t] of times.entries()) {
    const F = local(t),
      p =
        t < 0.89
          ? A
          : t < 0.94
            ? perimeter(8, 4)
            : t < 0.965
              ? perimeter(5, 3)
              : t < 0.975
                ? perimeter(3, 3)
                : t < 0.985
                  ? perimeter(2, 3)
                  : perimeter(2, 2);
    const ring = p.map((a, j) =>
      m.vertex(owner, "blade/" + k + "/" + j, section(t, j, a)),
    );
    m.band(owner, "blade/" + k, previous, ring);
    previous = ring;
    sections.push({ t, frame: F, ring });
  }
  const end = center(1);
  const tip = m.vertex(owner, "rounded-tip", end);
  for (const [j, a] of previous.entries())
    m.face(
      owner,
      "rounded-tip/" + j,
      a,
      previous[(j + 1) % previous.length],
      tip,
    );
  return { owner, name: root.name, root, sections, tip };
}
