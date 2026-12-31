import assert from "node:assert/strict";
import {
  tri,
  xyz,
  sub,
  cross,
  size,
  winding,
  type V,
  type P,
} from "../tulip-original-rooted/audit.mjs";
import {
  area,
  below,
  above,
  clipTriangle,
  mix,
  radial,
  rayD,
} from "../tulip-original-inner-whorl/section.mjs";
import {
  loops,
  center,
  minimumRadius,
} from "../tulip-original-pistil/slice.mjs";
import {
  axes,
  basis,
  stem,
  seats,
  table,
  arcEntrances,
  arcExits,
  envelope,
  type Geometry,
  type R3,
} from "./fixture.mjs";

const deg = Math.PI / 180;
function ccw(a: V[]) {
  return area(a) < 0 ? a.slice().reverse() : a;
}
export function footprint(m: Geometry, old: R3, p: P, prior: P, s: number) {
  const part = m.stamens[s],
    { local, centerR } = axes(m, p, part.rim),
    rim = part.rim.map((i) => local(xyz(p, i)));
  const existing = seats[s].map((f) =>
    tri(old.index, f).map((i) => local(xyz(prior, i))),
  );
  const collar = part.collar.map((i) => local(xyz(p, i))),
    c0 = center(rim),
    priorRing = new Set([...part.rim, ...part.collar]);
  assert.equal(rim.length, 6);
  assert.equal(collar.length, 6);
  let minKernel = Infinity,
    concave = 0;
  for (const [i, a] of rim.entries()) {
    const b = rim[(i + 1) % 6],
      c = rim[(i + 2) % 6],
      w = collar[i];
    if (area([a, b, c]) < 0) concave++;
    const u = mix(c0, a, 0.76);
    assert.ok(
      Math.hypot(u[0] - w[0], u[1] - w[1]) < 1e-6 &&
        Math.abs(w[2] - 0.102) < 1e-6,
      "collar phase or contraction changed",
    );
    minKernel = Math.min(
      minKernel,
      (2 * area([a, b, c0])) / Math.hypot(b[0] - a[0], b[1] - a[1]),
    );
  }
  assert.equal(concave, 1);
  assert.ok(minKernel > 0.01316);
  assert.ok(existing.every((a) => area(a) > 0));
  const patches: V[][] = [];
  let maxResidual = 0,
    maxOverlap = 0,
    belowRoof = 0;
  for (const [f, owner] of m.faceOwners.entries()) {
    if (owner !== part.owner) continue;
    const ids = tri(m.index, f),
      t = ids.map((i) => local(xyz(p, i)));
    const normal = below(t, 0.096),
      early = below(t, 0.112);
    if (normal.length) {
      assert.ok(ids.every((x) => priorRing.has(x)));
      assert.ok(area(normal) > 0, "inverted collar projection");
      for (const a of patches)
        maxOverlap = Math.max(
          maxOverlap,
          Math.abs(area(clipTriangle(a, normal))),
        );
      patches.push(normal);
    }
    if (early.length) {
      const inside = ccw(early),
        signed = area(inside);
      const covered = existing.reduce(
        (n, a) => n + area(clipTriangle(inside, a)),
        0,
      );
      maxResidual = Math.max(maxResidual, Math.abs(signed - covered));
      belowRoof++;
      // No old convex-hull substitution: this is the actual concave four-triangle union.
      assert.ok(
        Math.abs(signed - covered) <= 1e-12,
        "new graft extends outside its true footprint",
      );
    }
  }
  assert.equal(patches.length, 12);
  assert.ok(maxOverlap <= 1e-12);
  return {
    phase: (axes(m, p, part.rim).phase / deg + 360) % 360,
    centerR,
    concave,
    minKernel,
    maxResidual,
    maxOverlap,
    belowRoof,
  };
}
export function support(m: Geometry, p: P) {
  const newAxes = m.stamens.map((s) => axes(m, p, s.rim)),
    inner = m.innerTepals.map((s) => axes(m, p, s.rim)),
    outer = m.tepals.map((s) => axes(m, p, s.rim));
  const by = newAxes.map(() => ({
    minX: Infinity,
    minOver: Infinity,
    maxR: 0,
    wedge: Infinity,
    minClippedRadius: Infinity,
  }));
  const { local } = basis(m);
  let oldC = 0,
    oldI = Infinity,
    oldO = Infinity,
    maxRoof = -Infinity;
  for (const [f, o] of m.faceOwners.entries()) {
    const points = tri(m.index, f).map((i) => xyz(p, i));
    if (o.startsWith(stem)) {
      const s = Number(o.at(-1)),
        t = points.map(newAxes[s].local),
        r = by[s];
      for (const [x, y] of t) {
        r.minX = Math.min(r.minX, x);
        r.maxR = Math.max(r.maxR, Math.hypot(x, y));
        r.wedge = Math.min(r.wedge, x * Math.tan(16 * deg) - Math.abs(y));
      }
      for (const v of above(t, 0.112)) r.minOver = Math.min(r.minOver, v[0]);
      const corridor = below(above(t, 0.112), 0.65);
      for (const v of corridor)
        r.minClippedRadius = Math.min(r.minClippedRadius, v[0]);
    } else if (o === "tulip-original/pistil")
      for (const x of points.map(local)) oldC = Math.max(oldC, radial(x));
    else if (o.startsWith("tulip-original/tepal/inner/"))
      for (const [x] of points.map(inner[Number(o.at(-1))].local))
        oldI = Math.min(oldI, x);
    else if (o.startsWith("tulip-original/tepal/outer/"))
      for (const [x] of points.map(outer[Number(o.at(-1))].local))
        oldO = Math.min(oldO, x);
    else
      for (const [, , h] of points.map(local)) maxRoof = Math.max(maxRoof, h);
  }
  for (const q of by) {
    assert.ok(
      q.minClippedRadius >= 0.108,
      "material violates protected inner annulus",
    );
    assert.ok(
      q.minX >= 0.1035 && q.minOver >= 0.108 && q.wedge >= 0 && q.maxR <= 0.148,
      "stamen exceeds fixed radial or angular envelope " + JSON.stringify(q),
    );
  }
  assert.ok(
    oldC < 0.087135 && oldI > 0.164894 && oldO > 0.248469 && maxRoof < 0.090001,
  );
  const phases = newAxes.map((x) => (x.phase / deg + 360) % 360);
  const gaps = phases.map(
    (a, i) => ((phases[(i + 1) % 6] - a + 360) % 360) - 32,
  );
  const clear = 0.1035 * 2 * Math.sin((Math.min(...gaps) * deg) / 2);
  assert.ok(
    0.1035 - oldC > 0.01636 &&
      oldI - 0.148 > 0.01689 &&
      oldO - 0.148 > 0.10046 &&
      clear > 0.043,
  );
  return { by, phases, gaps, clear, oldC, oldI, oldO, maxRoof };
}
function hitsX(q: ReturnType<typeof loops>[number], y: number) {
  const hits = q.lines
    .flatMap(([a, b]) =>
      a[1] < y !== b[1] < y ? [mix(a, b, (y - a[1]) / (b[1] - a[1]))[0]] : [],
    )
    .sort((a, b) => a - b);
  assert.equal(hits.length, 2, "solid section needs two radial bounds");
  return hits;
}
export function body(m: Geometry, p: P, s: number) {
  const part = m.stamens[s],
    { local, world } = axes(m, p, part.rim);
  const h = table[s][0],
    full = [0.2161, h].map((z, k) => {
      const skin = loops(m, p, z, part.owner, local);
      assert.equal(skin.length, 1, "missing connected section " + z);
      const q = skin[0],
        bounds = q.points.map((v) => v[1]),
        lo = Math.min(...bounds),
        hi = Math.max(...bounds),
        width = hi - lo,
        mid = (hi + lo) / 2;
      const rays = (k ? [-0.68, 0, 0.68] : [0]).map((u) => {
        const y = mid + 0.5 * width * u,
          [left, right] = hitsX(q, y),
          d = right - left,
          center = (left + right) / 2;
        return { left, right, y, d, center };
      });
      if (!k) {
        assert.ok(
          width >= 0.013 &&
            width <= 0.027 &&
            rays[0].d >= 0.013 &&
            rays[0].d <= 0.027,
          "empty or oversized filament",
        );
        assert.ok(
          Math.sign(mid) === [1, -1, 1, -1, 1, 1][s] && Math.abs(mid) > 0.0025,
          "lost signed stalk bend",
        );
      } else {
        const [a, b, c] = rays;
        assert.ok(width >= 0.03 && width <= 0.047, "anther breadth " + width);
        assert.ok(
          b.d >= 0.01 &&
            [a, c].every(
              (z) => z.d > b.d + 0.004 && z.left < b.left && z.right > b.right,
            ),
          "missing fused anther groove",
        );
      }
      for (const { left, right, center, y } of rays) {
        assert.ok(Math.abs(winding(m, p, world(center, y, z)) - 1) < 1e-7);
        for (const x of [left - 0.0015, right + 0.0015])
          assert.ok(
            Math.abs(winding(m, p, world(x, y, z))) < 1e-7,
            "blocked anther exterior",
          );
      }
      return {
        width,
        mid,
        radial: rays.map((a) => a.d),
        segments: q.lines.length,
      };
    });
  assert.ok(
    Math.abs(full[1].mid - full[0].mid) > 0.003,
    "missing differentiated upper bend",
  );
  return { filament: full[0], mid: full[1] };
}
export function head(m: Geometry, p: P, s: number) {
  const part = m.stamens[s],
    [, h, target] = table[s],
    { local, world } = axes(m, p, part.rim);
  const crowns = loops(m, p, h, part.owner, local);
  assert.equal(crowns.length, 2, "missing two real distal anther islands");
  const centroids = crowns
    .map((a) => center(a.points))
    .sort((a, b) => a[1] - b[1]);
  for (const q of centroids)
    assert.ok(
      Math.abs(winding(m, p, world(...q)) - 1) < 1e-7,
      "empty crown patch",
    );
  const mid = mix(centroids[0], centroids[1], 0.5);
  assert.ok(
    Math.abs(winding(m, p, world(...mid))) < 1e-7,
    "filled inter-lobe saddle",
  );
  const points = new Map<number, V>(),
    links = new Map<number, Set<number>>();
  let minUp = Infinity,
    max = -Infinity;
  for (const [f, id] of m.faceIds.entries()) {
    if (m.faceOwners[f] !== part.owner) continue;
    const ids = tri(m.index, f),
      v = ids.map((i) => local(xyz(p, i)));
    max = Math.max(max, ...v.map((q) => q[2]));
    if (!id.includes("/anther/cap/")) continue;
    const n = cross(sub(v[1], v[0]), sub(v[2], v[0]));
    minUp = Math.min(minUp, n[2] / size(n));
    for (const [j, i] of ids.entries()) {
      points.set(i, v[j]);
      const next = links.get(i) ?? new Set<number>();
      next.add(ids[(j + 1) % 3]);
      next.add(ids[(j + 2) % 3]);
      links.set(i, next);
    }
  }
  assert.ok(minUp > 0, "no valid positively directed rounded cap");
  const maxima = [...points]
    .filter(([i, q]) =>
      [...links.get(i)!].every((j) => q[2] > points.get(j)![2]),
    )
    .map(([, q]) => q)
    .sort((a, b) => b[2] - a[2]);
  assert.equal(maxima.length, 2, "no two local anther extrema");
  const [hi, lo] = maxima,
    delta = hi[2] - lo[2];
  assert.ok(
    Math.abs(max - target) < 0.004 &&
      delta >= 0.003 &&
      delta <= 0.009 &&
      lo[2] > h &&
      Math.abs(hi[1] - lo[1]) > 0.01,
    "invalid paired apex " + JSON.stringify({ max, delta, maxima }),
  );
  assert.ok(max < (s % 2 ? 0.511 : 0.425), "wrong alternating height window");
  return {
    h,
    max,
    maxima,
    delta,
    minUp,
    islandEdges: crowns.map((x) => x.lines.length),
  };
}
export function gapRoutes(m: Geometry, p: P, h: number, witness: boolean) {
  const { local, world } = basis(m),
    angles = m.stamens.map((a) => axes(m, p, a.rim).phase);
  const parts = m.stamens.map((a) => loops(m, p, h, a.owner, local)),
    pistil = loops(m, p, h, m.pistil.owner, local),
    inner = m.innerTepals.flatMap((a) => loops(m, p, h, a.owner, local)),
    outer = m.tepals.flatMap((a) => loops(m, p, h, a.owner, local));
  const actual = [...parts.flat(), ...pistil, ...inner, ...outer].map(
    (s) => s.lines,
  );
  const gaps = angles.map((a, i) => {
    const width = (angles[(i + 1) % 6] - a + 2 * Math.PI) % (2 * Math.PI);
    return a + 0.5 * width;
  });
  for (const a of gaps) {
    assert.ok(
      rayD(actual, a).every((r) => r < 0.095 || r > 0.156),
      "true between-stamen gap blocked",
    );
    if (witness)
      for (const r of [0.095, 0.121, 0.156])
        assert.ok(
          Math.abs(winding(m, p, world(r * Math.cos(a), r * Math.sin(a), h))) <
            1e-7,
        );
  }
  return { h, phases: gaps.map((a) => (a / deg + 360) % 360), gaps: 6 };
}
export function oldRoutes(m: Geometry, p: P, h: number, witness: boolean) {
  const { local, world } = basis(m),
    low = h < 0.5,
    start = low ? 0.112 : 0,
    arc = envelope(h) + 0.011;
  const stamens = m.stamens.map((a) => loops(m, p, h, a.owner, local)),
    pistil = loops(m, p, h, m.pistil.owner, local);
  const inner = m.innerTepals.map((a) => loops(m, p, h, a.owner, local)),
    outer = m.tepals.map((a) => loops(m, p, h, a.owner, local));
  assert.ok(
    inner.every((a) => a.length === 1) && outer.every((a) => a.length === 1),
  );
  assert.equal(pistil.length, low ? 1 : 0);
  assert.deepEqual(
    stamens.map((a) => a.length),
    low ? [0, 1, 0, 1, 0, 1] : [0, 0, 0, 0, 0, 0],
    "short/tall sections not as planned",
  );
  const lines = stamens.flat().map((a) => a.lines),
    innerLines = inner.flat().map((a) => a.lines),
    outerLines = outer.flat().map((a) => a.lines),
    pistilLines = pistil.map((a) => a.lines);
  const allNew = [...lines, ...pistilLines];
  const maxNew = Math.max(0, ...allNew.flat().flat().map(radial));
  const innerMax = Math.max(...innerLines.flat().flat().map(radial));
  const outerMin = Math.min(...outerLines.flat().map(minimumRadius));
  const w = (a: number, r: number) =>
    winding(m, p, world(r * Math.cos(a), r * Math.sin(a), h));
  const inward = [];
  let clearance = Infinity;
  for (const [i, a] of arcEntrances.entries()) {
    assert.ok(
      rayD(lines, a).every((r) => r < start || r > arc),
      "new stamen obstructs actual old entry leg",
    );
    assert.ok(
      rayD([...innerLines, ...outerLines, ...pistilLines], a).every(
        (r) => r < start || r > arc,
      ),
      "inherited tissue obstructs actual old entry leg",
    );
    if (low)
      for (const k of [1, 3, 5]) {
        const d = axes(m, p, m.stamens[k].rim).phase;
        clearance = Math.min(
          clearance,
          Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d))) / deg - 16,
        );
      }
    const exit = arcExits[i],
      innerHits = rayD(innerLines, exit),
      newHits = rayD(allNew, exit);
    assert.ok(
      innerHits.length === 2 && innerHits[0] > 0.156 && innerHits[1] < arc,
      "wrong inherited inner layer crossings",
    );
    assert.deepEqual(rayD(outerLines, exit), []);
    assert.ok(
      newHits.every((r) => r < arc),
      "new tissue enters travelled outer exit",
    );
    inward.push(newHits);
    if (witness) {
      assert.ok(
        Math.abs(w(a, 0) - Number(low)) < 1e-7,
        "wrong old axial tissue state",
      );
      for (const [b, r] of [
        [a, start],
        [a, (start + arc) / 2],
        [(a + exit) / 2, arc],
        [exit, arc],
        [exit, 1.1],
      ])
        assert.ok(Math.abs(w(b, r)) < 1e-7, "bad travelled air witness");
      assert.ok(
        Math.abs(w(exit, (innerHits[0] + innerHits[1]) / 2) - 1) < 1e-7,
      );
    }
  }
  assert.ok(
    maxNew < arc && arc - innerMax > 0.011 && outerMin - arc > 0.011,
    "blocked/radius collapsed full old arc",
  );
  if (low) {
    assert.ok(clearance > 23.35);
    for (const k of [1, 3, 5]) {
      const { local: ownLocal } = axes(m, p, m.stamens[k].rim);
      assert.ok(
        stamens[k][0].points.every((a) => ownLocal(world(...a))[0] > 0.114),
        "new low head reaches inward too far",
      );
      if (witness)
        assert.ok(
          Math.abs(winding(m, p, world(...center(stamens[k][0].points))) - 1) <
            1e-7,
        );
    }
  }
  return {
    h,
    loops: 6 + pistil.length + stamens.flat().length,
    start,
    arc,
    clearance: low ? clearance : null,
    maxNew,
    innerClear: arc - innerMax,
    outerClear: outerMin - arc,
    inward,
  };
}
