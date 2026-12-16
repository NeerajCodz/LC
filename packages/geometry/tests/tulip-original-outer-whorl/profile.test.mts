import assert from "node:assert/strict";
import { test } from "node:test";
import {
  xyz,
  cross,
  tri,
  dot,
  sub,
  size,
  edge,
  winding,
  type P,
  type V,
} from "../tulip-original-rooted/audit.mjs";
import { build, axes, tepal, type Whorl } from "./fixture.mjs";

type Segment = [V, V];
const radians = Math.PI / 180;
const between = (a: V, b: V, t: number): V => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const cross2 = (a: V, b: V) => a[0] * b[1] - a[1] * b[0];
function clip(poly: V[], h: number, above: boolean) {
  const out: V[] = [];
  for (const [i, a] of poly.entries()) {
    const b = poly[(i + 1) % poly.length],
      left = above ? a[2] >= h : a[2] <= h,
      right = above ? b[2] >= h : b[2] <= h;
    if (left) out.push(a);
    if (left !== right) out.push(between(a, b, (h - a[2]) / (b[2] - a[2])));
  }
  return out;
}
function support(m: Whorl, p: P, slot: number) {
  const part = m.tepals[slot],
    { local, angle } = axes(m, p, slot);
  const windows = [
    [0.105, 0.19, 0.25],
    [0.19, 0.39, 0.34],
    [0.39, 0.6, 0.48],
    [0.6, 0.9, 0.62],
  ];
  const minima = windows.map(() => Infinity);
  const localPoint = (i: number) => local(xyz(p, i));
  let wedge = Infinity,
    inside = 0,
    high = 0,
    headRadius = 0;
  const ring = part.throat.map(localPoint);
  // Positive projected areas on all 16 facets, plus the inner fan
  // checked below, cover the original positively wound rim once.
  // No neighbor roof can be invaded by a folded collar.
  for (const [f, owner] of m.faceOwners.entries()) {
    const ids = tri(m.index, f),
      q = ids.map(localPoint);
    if (!owner.startsWith(tepal)) {
      for (const pt of q)
        assert.ok(
          pt[2] <
            (owner.includes("/leaf/")
              ? -3.37
              : owner.endsWith("/stem")
                ? -0.1799
                : 0.090001),
        );
      continue;
    }
    if (owner !== part.owner) continue;
    for (const [x, y, z] of q) {
      wedge = Math.min(
        wedge,
        x * Math.sin(43 * radians) - Math.abs(y) * Math.cos(43 * radians),
      );
      high = Math.max(high, z);
      headRadius = Math.max(headRadius, Math.hypot(x, y));
    }
    if (q.some((x) => x[2] <= 0.105)) {
      assert.ok(
        ids.every((i) => part.rim.includes(i) || part.throat.includes(i)),
      );
      assert.ok(
        cross2(sub(q[1], q[0]), sub(q[2], q[0])) > 0,
        "outside own root",
      );
      inside++;
    }
    for (const [k, [a, b]] of windows.entries()) {
      const points = clip(clip(q, a, true), b, false);
      for (const pt of points) minima[k] = Math.min(minima[k], pt[0]);
    }
  }
  assert.equal(inside, 16);
  assert.equal(ring.length, 8);
  for (const [i, pt] of ring.entries()) {
    const v = localPoint(part.rim[i]);
    assert.ok(pt[2] > 0.105 && pt[2] < 0.12 && pt[2] > v[2]);

    const r = part.rim.map(localPoint);
    const c = [0, 1, 2].map((j) => r.reduce((a, b) => a + b[j], 0) / 8) as V;
    assert.ok(cross2(sub(pt, c), sub(ring[(i + 1) % 8], c)) > 0);
    assert.ok(cross2(sub(r[(i + 1) % 8], v), sub(c, v)) > 0);
    const inner = between(c, v, 0.89);
    assert.ok(Math.hypot(inner[0] - pt[0], inner[1] - pt[1]) < 0.000001);
  }
  assert.ok(wedge > 0 && high < 0.9, "wedge or height");
  assert.ok(
    minima.every((x, i) => Number.isFinite(x) && x >= windows[i][2]),
    "reserved corridor " + JSON.stringify(minima),
  );
  return {
    minima,
    wedge,
    high,
    headRadius,
    phase: (angle / radians + 360) % 360,
  };
}

function section(m: Whorl, p: P, slot: number, h: number) {
  const { local } = axes(m, p, slot);
  const segments: Segment[] = [],
    graph = new Map<number, number[]>();
  function push(u: number, v: number) {
    const a = graph.get(u) ?? [];
    a.push(v);
    graph.set(u, a);
  }
  for (const [f, o] of m.faceOwners.entries()) {
    if (o !== tepal + slot) continue;
    const v = tri(m.index, f),
      q = v.map((i) => local(xyz(p, i)));
    const cut: V[] = [],
      keys: number[] = [];
    for (const [k, a] of q.entries()) {
      const j = (k + 1) % 3,
        b = q[j];
      assert.notEqual(a[2], h);
      if (a[2] < h === b[2] < h) continue;
      cut.push(between(a, b, (h - a[2]) / (b[2] - a[2])));
      keys.push(edge(v[k], v[j]));
    }
    if (cut.length) {
      assert.equal(cut.length, 2);
      segments.push([cut[0], cut[1]]);
      push(keys[0], keys[1]);
      push(keys[1], keys[0]);
    }
  }
  assert.ok(segments.length > 20);
  const visited = new Set([graph.keys().next().value!]);
  for (const i of visited) {
    const out = graph.get(i)!;
    assert.equal(out.length, 2);
    for (const j of out) visited.add(j);
  }
  assert.equal(visited.size, graph.size, "not one closed tissue loop");
  return segments;
}
function sectionProfile(m: Whorl, p: P, s: number, h: number) {
  const { global } = axes(m, p, s),
    segments = section(m, p, s, h),
    ys = segments.flat().map((a) => a[1]);
  const lo = Math.min(...ys),
    hi = Math.max(...ys),
    width = hi - lo;
  assert.ok(width > 0.48, "missing shoulder width " + width);
  const stations = [-0.8, 0, 0.8].map((t) => {
    const y = (lo + hi + t * width) * 0.5;
    const xs = segments
      .flatMap(([a, b]) =>
        a[1] < y !== b[1] < y
          ? [between(a, b, (y - a[1]) / (b[1] - a[1]))[0]]
          : [],
      )
      .sort((a, b) => a - b);
    assert.equal(xs.length, 2);
    return { x: (xs[0] + xs[1]) / 2, y, wall: xs[1] - xs[0] };
  });
  const sag = stations[1].x - (stations[0].x + stations[2].x) / 2,
    walls = stations.map((a) => a.wall);
  assert.ok(sag > 0.035, "flat cup " + sag);
  assert.ok(
    walls.every((d) => d > 0.014 && d < 0.065),
    "lost radial wall " + JSON.stringify(walls),
  );
  for (const { x, y, wall } of stations) {
    assert.ok(
      Math.abs(winding(m, p, global(x, y, h)) - 1) < 1e-7,
      "empty skin",
    );
    for (const side of [-1, 1])
      assert.ok(
        Math.abs(winding(m, p, global(x + wall * side, y, h))) < 1e-7,
        "blocked skin",
      );
  }
  return { width, sag, walls, offset: (lo + hi) / 2, segments };
}
function clearRay(segments: Segment[], theta: number) {
  const d: V = [Math.cos(theta), Math.sin(theta), 0];
  for (const [a, b] of segments) {
    const u = cross2(d, a),
      v = cross2(d, b);
    if (u * v > 0) continue;
    if (u === v) {
      assert.ok(Math.max(dot(a, d), dot(b, d)) < 0);
      continue;
    }
    assert.ok(dot(between(a, b, u / (u - v)), d) < 0, "blocked air ray");
  }
}
test("finite contracted root, entire support bands, non-clone trajectories and free wedges", (t) => {
  const m = build();
  for (const p of [m.referencePosition, m.position]) {
    const profiles = m.tepals.map((b, s) => {
      const limits = support(m, p, s),
        { local, c } = axes(m, p, s);
      const tip = xyz(p, b.tip),
        [x, , h] = local(tip);
      const [r, z] = [
        [0.86, 0.76],
        [0.82, 0.85],
        [0.92, 0.73],
      ][s];
      assert.ok(Math.abs(x - r) < 0.025 && Math.abs(h - z) < 0.025);
      const chord = size(sub(tip, c));
      const rings = [b.throat, ...b.sections];
      const centers = [
        c,
        ...rings.map(
          (r) =>
            [0, 1, 2].map(
              (k) => r.reduce((n, i) => n + p[3 * i + k], 0) / r.length,
            ) as V,
        ),
        tip,
      ];
      const length = centers
        .slice(1)
        .reduce((n, b, i) => n + size(sub(b, centers[i])), 0);
      const width = Math.max(
        ...rings.map((r) => {
          const y = r.map((i) => local(xyz(p, i))[1]);
          return Math.max(...y) - Math.min(...y);
        }),
      );
      assert.ok(
        chord > 0.84 &&
          length > 0.85 &&
          length < 1.2 &&
          width > 0.62 &&
          width < 0.82,
        JSON.stringify({ s, chord, length, width }),
      );
      return { ...limits, chord, length, width };
    });
    assert.ok(
      profiles[1].width < profiles[0].width &&
        profiles[0].width < profiles[2].width,
    );
    const gaps = profiles.map(
      (b, i) => ((profiles[(i + 1) % 3].phase - b.phase + 360) % 360) - 86,
    );
    assert.ok(Math.min(...gaps) > 26);
    const points = m.vertexOwners.flatMap((o, i) =>
      o.startsWith(tepal) ? [sub(xyz(p, i), m.head.frame.p)] : [],
    );
    let span = 0;
    for (const [i, a] of points.entries())
      for (let j = 0; j < i; j++) {
        const u = sub(a, points[j]);
        span = Math.max(span, dot(u, u) - dot(u, m.head.frame.n) ** 2);
      }
    span = Math.sqrt(span);
    assert.ok(span > 1.4 && span < 1.8, "span " + span);
    t.diagnostic(
      JSON.stringify({ precision: p.constructor.name, profiles, gaps, span }),
    );
  }
});
test("two actual sections per wing, distinct profiles, solid skins, clear radial vents", (t) => {
  const m = build();
  for (const p of [m.referencePosition, m.position])
    for (const h of [0.44, 0.6]) {
      const rows = m.tepals.map((_, i) => {
        const { segments, ...metrics } = sectionProfile(m, p, i, h);
        const { angle, global } = axes(m, p, i);
        assert.ok(Math.abs(winding(m, p, global(0, 0, h))) < 1e-7);
        assert.throws(() => clearRay(segments, 0), /blocked air ray/);
        for (const azimuth of [67.58, 191.35, 309.39])
          clearRay(segments, azimuth * radians - angle);
        return { ...metrics, segments: segments.length };
      });
      assert.ok(new Set(rows.map((r) => r.width.toFixed(2))).size === 3);
      t.diagnostic(JSON.stringify({ precision: p.constructor.name, h, rows }));
    }
});
test("real shape controls: intrusion into reserved finite corridor, uncupped blade and pinched tissue", () => {
  const m = build();
  for (const p of [m.referencePosition, m.position]) {
    const { local, global } = axes(m, p, 0);
    const row = m.tepals[0].sections.find(
      (r) => local(xyz(p, r[0]))[2] > 0.43,
    )!;
    const corrupted = p.slice(),
      [, , z] = local(xyz(p, row[0]));
    corrupted.set(global(0.4, 0, z), 3 * row[0]);
    assert.throws(() => support(m, corrupted, 0), /reserved corridor/);
    corrupted.set(global(0.61, 0.69, z), 3 * row[0]);
    assert.throws(() => support(m, corrupted, 0), /wedge/);
    for (const pinch of [false, true]) {
      const q = p.slice();
      for (const line of m.tepals[0].sections) {
        const h = local(xyz(p, line[0]))[2];
        if (h < 0.36 || h > 0.52) continue;
        const ys = line.map((i) => local(xyz(p, i))[1]);
        const hi = Math.max(...ys),
          lo = Math.min(...ys);

        for (const [k, i] of line.entries()) {
          const y = ys[k],
            t = (2 * y - lo - hi) / (hi - lo);
          q.set(
            global(
              pinch
                ? 0.68 - 0.08 * t * t
                : 0.68 +
                    (m.vertexIds[i].includes("/back/")
                      ? 0.017
                      : m.vertexIds[i].includes("/front/")
                        ? -0.017
                        : 0),
              y,
              h,
            ),
            i * 3,
          );
        }
      }
      assert.throws(
        () => sectionProfile(m, q, 0, 0.44),
        pinch ? /lost radial wall/ : /flat cup/,
      );
    }
  }
});
test("every skin face has correct radial handedness and the final crown never folds back under itself", (t) => {
  const m = build();
  for (const p of [m.position, m.referencePosition]) {
    const limits = m.tepals.map((b, s) => {
      const { local } = axes(m, p, s);
      let back = Infinity,
        front = Infinity,
        tip = Infinity;
      for (const [f, o] of m.faceOwners.entries()) {
        if (o !== b.owner) continue;
        const [a, c, d] = tri(m.index, f).map((i) => local(xyz(p, i)));
        const n = cross(sub(c, a), sub(d, a)),
          length = size(n),
          id = m.faceIds[f];
        if (id.includes("/skin/back/")) back = Math.min(back, n[0] / length);
        if (id.includes("/skin/front/"))
          front = Math.min(front, -n[0] / length);
        if (id.includes("/tip/")) tip = Math.min(tip, n[2] / length);
      }
      assert.ok(
        [back, front, tip].every((x) => x > 0 && Number.isFinite(x)),
        "wrong orientation " + JSON.stringify({ s, back, front, tip }),
      );
      return { back, front, tip };
    });
    t.diagnostic(
      JSON.stringify({ precision: p.constructor.name, minimumCosine: limits }),
    );
  }
});
