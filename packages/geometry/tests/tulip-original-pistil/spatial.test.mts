import assert from "node:assert/strict";
import { test } from "node:test";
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
  axes,
  arcEntrances,
  arcExits,
  envelope,
} from "../tulip-original-inner-whorl/fixture.mjs";
import {
  rayD,
  clipTriangle,
  area,
  below,
  above,
  radial,
} from "../tulip-original-inner-whorl/section.mjs";
import {
  build,
  donor,
  basis,
  own,
  cuts,
  frees,
  type Geometry,
} from "./fixture.mjs";
import { loops, minimumRadius, center } from "./slice.mjs";

const rad = Math.PI / 180,
  crests = [12, 132, 251].map((x) => x * rad);
const separation = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
function footprint(m: Geometry, p: P, donorPrecision: P) {
  const r = donor(),
    { local } = basis(m);
  const original = cuts.map((i) =>
    tri(r.index, i).map((j) => local(xyz(donorPrecision, j))),
  );
  const low: V[][] = [],
    report = { area: 0, residual: 0, overlap: 0, minProjection: Infinity };
  const rim: V[] = m.pistil.rim.map((i) => local(xyz(p, i))),
    collar = m.pistil.collar.map((i) => local(xyz(p, i)));
  assert.equal(collar.length, 32);
  assert.equal(rim.length, 32);
  assert.ok(original.every((poly) => area(poly) > 0));
  for (const [i, a] of rim.entries()) {
    const [x, y, h] = collar[i];
    assert.ok(
      Math.hypot(x - 0.9 * a[0], y - 0.9 * a[1]) < 1e-6 &&
        Math.abs(h - 0.109) < 1e-6,
      "invalid projected collar",
    );
    const b: V = rim[(i + 1) % 32];
    assert.ok(area([a, b, [0, 0, 0]]) > 0, "reversed original fan");
    assert.ok(
      area([collar[i], collar[(i + 1) % 32], [0, 0, 0]]) > 0,
      "reversed contracted fan",
    );
  }
  const approved = new Set([...m.pistil.rim, ...m.pistil.collar]);
  for (const [f, owner] of m.faceOwners.entries()) {
    if (owner !== own) continue;
    const ids = tri(m.index, f),
      q = below(
        ids.map((i) => local(xyz(p, i))),
        0.105,
      );
    if (!q.length) continue;
    assert.ok(
      ids.every((v) => approved.has(v)),
      "material below first collar row",
    );
    const signed = area(q);
    assert.ok(signed > 0, "wrong projected collar direction");
    for (const [j, a] of rim.entries()) {
      const b: V = rim[(j + 1) % 32],
        dx = b[0] - a[0],
        dy = b[1] - a[1];
      assert.ok(
        q.every((x) => dx * (x[1] - a[1]) - dy * (x[0] - a[0]) >= -1e-14),
        "collar leaves original rim",
      );
    }
    const covered = original.reduce((n, t) => n + area(clipTriangle(q, t)), 0);
    report.area += signed;
    report.minProjection = Math.min(report.minProjection, signed);
    report.residual = Math.max(report.residual, Math.abs(signed - covered));
    for (const b of low)
      report.overlap = Math.max(
        report.overlap,
        Math.abs(area(clipTriangle(q, b))),
      );
    low.push(q);
  }
  assert.equal(low.length, 64);
  assert.ok(
    report.residual <= 1e-12 && report.overlap <= 1e-12,
    "projected collar outside cap union",
  );
  return { ...report, faces: low.length };
}

function support(m: Geometry, p: P) {
  const { local } = basis(m),
    inner = m.innerTepals.map((t) => axes(m, p, t.rim)),
    outer = m.tepals.map((t) => axes(m, p, t.rim));
  let maxR = 0,
    maxH = -Infinity,
    minInner = Infinity,
    minInnerSlope = Infinity,
    minOuter = Infinity,
    roofH = -Infinity,
    stamenR = Infinity,
    stamenSupport = Infinity,
    annulus = false;
  for (const [f, o] of m.faceOwners.entries()) {
    const matrix = tri(m.index, f).map((i) => xyz(p, i)),
      q = matrix.map(local);
    if (o === own)
      for (const x of q) {
        maxR = Math.max(maxR, radial(x));
        maxH = Math.max(maxH, x[2]);
      }
    else if (o.startsWith("tulip-original/tepal/inner/")) {
      for (const [x, , h] of matrix.map(inner[Number(o.at(-1))].local)) {
        minInner = Math.min(minInner, x);
        minInnerSlope = Math.min(minInnerSlope, x - 0.2 * h);
      }
    } else if (o.startsWith("tulip-original/tepal/outer/")) {
      for (const [x] of matrix.map(outer[Number(o.at(-1))].local))
        minOuter = Math.min(minOuter, x);
    } else {
      roofH = Math.max(roofH, ...q.map((x) => x[2]));
      if (o.startsWith("tulip-original/mount/stamen/")) {
        // Every triangle is outside a support plane at its own bisector.
        const v = center(q),
          r = radial(v),
          u = v[0] / r,
          w = v[1] / r;
        for (const [i, a] of q.entries()) {
          stamenSupport = Math.min(stamenSupport, u * a[0] + w * a[1]);
          stamenR = Math.min(stamenR, minimumRadius([a, q[(i + 1) % 3]]));
        }
      }
    }
    const clip = below(above(q, 0.112), 0.65);
    if (clip.length && o === own) {
      annulus = true;
      assert.ok(
        clip.every((v) => radial(v) <= 0.092),
        "pistil invades future floral annulus",
      );
    }
  }
  assert.ok(annulus && maxR <= 0.092, "pistil exceeds protected radius");
  assert.ok(maxH >= 0.568 && maxH <= 0.583, "stigma axial envelope");
  assert.ok(
    minInner > 0.164894 &&
      minInnerSlope > 0.145469 &&
      minOuter > 0.248469 &&
      roofH < 0.090001 &&
      stamenSupport > 0.105 &&
      stamenR > 0.1058,
    "retained support moved",
  );
  const gaps = [
    minInner - maxR,
    minOuter - maxR,
    0.108 - maxR,
    minInner - 0.148,
  ];
  assert.ok(
    gaps[0] > 0.0728 &&
      gaps[1] > 0.1564 &&
      gaps[2] >= 0.016 &&
      gaps[3] > 0.01689,
  );
  const shortest =
    Math.min(...m.innerTepals.map((t) => local(xyz(p, t.tip))[2])) - maxH;
  assert.ok(shortest >= 0.307);
  return {
    maxR,
    maxH,
    minInner,
    minInnerSlope,
    minOuter,
    roofH,
    stamenR,
    stamenSupport,
    gaps,
    shortest,
  };
}
function singleRadial(m: Geometry, p: P, h: number) {
  const { local, world } = basis(m),
    cuts = loops(m, p, h, own, local);
  assert.equal(cuts.length, 1, "missing single actual central section");
  assert.ok(
    Math.abs(winding(m, p, world(0, 0, h)) - 1) < 1e-7,
    "missing axial tissue",
  );
  const a = cuts[0],
    dist = a.points.map(radial),
    range = [Math.min(...a.lines.map(minimumRadius)), Math.max(...dist)];
  assert.ok(a.lines.length > 16 && range[0] > 0 && range[1] <= 0.092);
  for (const azimuth of crests) {
    const ds = rayD([a.lines], azimuth);
    assert.equal(ds.length, 1);
    const r = ds[0] + 0.002;
    assert.ok(
      Math.abs(
        winding(m, p, world(r * Math.cos(azimuth), r * Math.sin(azimuth), h)),
      ) < 1e-7,
      "missing exterior witness",
    );
  }
  if (h === 0.2167) {
    assert.ok(
      range[0] > 0.064 && range[1] < 0.092,
      "wrong ovary radial support",
    );
    const high = crests.map((a0) => rayD([a.lines], a0)[0]);
    const low = crests.map((a0, i) => {
      const next = crests[(i + 1) % 3] + (i === 2 ? 2 * Math.PI : 0);
      return rayD([a.lines], (a0 + next) / 2)[0];
    });
    assert.ok(
      high.every((d, i) => d - Math.max(low[(i + 2) % 3], low[i]) >= 0.008),
      "missing broad ovary swell",
    );
    return { h, range, high, low, segments: a.lines.length };
  }
  if (h === 0.4113 || h === 0.44)
    assert.ok(range[0] > 0.012 && range[1] < 0.055, "unresolved narrow style");
  return { h, range, segments: a.lines.length };
}
function crownGraph(m: Geometry, p: P) {
  const { local } = basis(m);
  let projected = Infinity;
  for (const [f, id] of m.faceIds.entries()) {
    if (!id.startsWith(own + "/f/stigma/cap/")) continue;
    const [a, b, c] = tri(m.index, f).map((i) => local(xyz(p, i)));
    const n = cross(sub(b, a), sub(c, a));
    projected = Math.min(projected, n[2] / size(n));
  }
  assert.ok(
    Number.isFinite(projected) && projected > 0,
    "inside-out stigma top graph",
  );
  return projected;
}
function crownShape(m: Geometry, p: P) {
  const { local, world } = basis(m),
    islands = loops(m, p, 0.5602, own, local);
  assert.equal(islands.length, 3, "not three real stigma islands");
  const position = islands
    .map((a) => center(a.points))
    .sort((a, b) => a0(a) - a0(b));
  function a0(x: V) {
    return (Math.atan2(x[1], x[0]) + 2 * Math.PI) % (2 * Math.PI);
  }
  for (const [i, a] of position.entries()) {
    assert.ok(separation(a0(a), crests[i]) < 16 * rad);
    assert.ok(
      Math.abs(winding(m, p, world(...a)) - 1) < 1e-7,
      "empty stigma lobe",
    );
  }
  for (const [i, a] of position.entries()) {
    const b = position[(i + 1) % 3],
      x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2;
    assert.ok(
      Math.abs(winding(m, p, world(x, y, 0.5602))) < 1e-7,
      "solid saddle instead of clear break",
    );
  }
  assert.ok(
    Math.abs(winding(m, p, world(0, 0, 0.5602))) < 1e-7,
    "flattened or filled center saddle",
  );
  const neighbors = new Map<number, Set<number>>(),
    sec = new Map<number, V>();
  const projected = crownGraph(m, p);
  for (const [f, id] of m.faceIds.entries()) {
    if (!id.startsWith(own + "/f/stigma/cap/")) continue;
    const ids = tri(m.index, f),
      q = ids.map((i) => local(xyz(p, i)));
    for (const [j, i] of ids.entries()) {
      sec.set(i, q[j]);
      const edge = neighbors.get(i) ?? new Set<number>();
      edge.add(ids[(j + 1) % 3]);
      edge.add(ids[(j + 2) % 3]);
      neighbors.set(i, edge);
    }
  }
  const peaks = [...sec]
    .filter(([i, a]) =>
      [...neighbors.get(i)!].every((j) => a[2] > sec.get(j)![2]),
    )
    .map(([, a]) => a)
    .sort((a, b) => a0(a) - a0(b));
  assert.equal(peaks.length, 3, "wrong number of positive graph maxima");
  for (const [i, x] of peaks.entries())
    assert.ok(separation(a0(x), crests[i]) < 16 * rad && x[2] >= 0.568);
  const hs = peaks.map((x) => x[2]).sort((a, b) => a - b);
  assert.ok(
    hs[1] - hs[0] >= 0.002 && hs[2] - hs[1] >= 0.002,
    "shape repeats identical lobes",
  );
  const hub = local(xyz(p, m.pistil.stigma.center));
  assert.ok(hub[2] >= 0.548 && hub[2] <= 0.552);
  return {
    peakHeights: peaks.map((x) => x[2]),
    peakAzimuths: peaks.map((x) => a0(x) / rad),
    islandNodes: islands.map((x) => x.points.length),
    projected,
    hub,
  };
}
function paths(m: Geometry, p: P, h: number, checkWinding: boolean) {
  const { local, world } = basis(m);
  const root = loops(m, p, h, own, local);
  const inner = m.innerTepals.map((x) => loops(m, p, h, x.owner, local));
  const outer = m.tepals.map((x) => loops(m, p, h, x.owner, local));
  const low = h < 0.5,
    begin = low ? 0.112 : 0,
    radius = envelope(h) + 0.011;
  assert.ok(
    inner.every((x) => x.length === 1) && outer.every((x) => x.length === 1),
  );
  assert.equal(root.length, low ? 1 : 0, "wrong axial section count");
  const innerBoundary = inner.flat().map((a) => a.lines),
    outerBoundary = outer.flat().map((a) => a.lines),
    rootBoundary = root.map((a) => a.lines);
  const rIn = Math.max(...inner.flat().flatMap((x) => x.points.map(radial)));
  const rOut = Math.min(...outerBoundary.flat().map(minimumRadius));
  const cMax = Math.max(0, ...root.flatMap((x) => x.points.map(radial)));
  const travel = (a: number, r: number) =>
    winding(m, p, world(r * Math.cos(a), r * Math.sin(a), h));
  const walls = [];
  for (const [i, a] of arcEntrances.entries()) {
    assert.ok(
      rayD(innerBoundary, a).every((r) => r < begin || r > radius),
      "retained petal crosses entry leg",
    );
    assert.ok(
      rayD(rootBoundary, a).every((r) => r < begin || r > radius),
      "new central material crosses entry leg",
    );
    assert.ok(rayD(outerBoundary, a).every((r) => r > radius));
    const b = arcExits[i];
    assert.deepEqual(rayD(outerBoundary, b), []);
    const exits = rayD(innerBoundary, b);
    assert.equal(exits.length, 2);
    assert.ok(exits[0] > Math.max(0.34495, begin) && exits[1] < radius);
    assert.ok(rayD(rootBoundary, b).every((r) => r < radius));
    walls.push(exits[1] - exits[0]);
    if (checkWinding) {
      assert.ok(Math.abs(travel(a, 0) - Number(low)) < 1e-7);
      assert.ok(Math.abs(travel(b, (exits[0] + exits[1]) / 2) - 1) < 1e-7);
      for (const [q, r] of [
        [a, begin],
        [a, radius],
        [a, (begin + radius) / 2],
        [(a + b) / 2, radius],
        [b, radius],
        [b, 1.1],
        [b, 0.112],
        [b, exits[1] + 0.002],
      ])
        assert.ok(
          Math.abs(travel(q, r)) < 1e-7,
          "claimed air sample enters real tissue",
        );
    }
  }
  assert.ok(
    rIn + 0.011 < radius && rOut - 0.011 > radius && cMax < radius,
    "crossover circle obstructed",
  );
  if (low) assert.ok(cMax <= 0.092 && begin >= cMax + 0.02 - 1e-12);
  return {
    h,
    sections: 6 + root.length,
    begin,
    radius,
    cMax,
    innerClear: radius - rIn,
    outerClear: rOut - radius,
    walls,
  };
}
test("whole retained-frame support and true axial body with three genuine crown islands", (t) => {
  const m = build(),
    r = donor();
  assert.ok(m.pistil, "R2 has no real axial body");
  for (const enc of ["referencePosition", "position"] as const) {
    const p = m[enc],
      root = footprint(m, p, r[enc]),
      limits = support(m, p);
    const axial = [
      0.0935, 0.1264, 0.2167, 0.3067, 0.4113, 0.44, 0.5097, 0.5207, 0.5441,
    ].map((h) => singleRadial(m, p, h));
    const crown = crownShape(m, p);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        root,
        limits,
        axial,
        crown,
      }),
    );
  }
});
test("actual seven low and six high section loops preserve the paired bent routes only over the entitled range", (t) => {
  const m = build();
  assert.ok(m.pistil);
  for (const p of [m.referencePosition, m.position]) {
    for (const h of [0.4371, 0.44, 0.5873, 0.6])
      t.diagnostic(
        JSON.stringify({
          precision: p.constructor.name,
          ...paths(m, p, h, true),
        }),
      );
  }
});
test("real extended geometry, a masked crown, and actual blade and central entry obstacles are rejected", () => {
  const m = build(),
    before = donor();
  assert.ok(m.pistil);
  for (const enc of ["referencePosition", "position"] as const) {
    const p = m[enc],
      { local, world } = basis(m);
    const mount = p.slice(),
      q = m.pistil.collar[0],
      [a, b, h] = local(xyz(p, q));
    mount.set(world(a + 0.017, b, h), 3 * q);
    assert.throws(
      () => footprint(m, mount, before[enc]),
      /invalid projected collar/,
    );
    const spine = p.slice(),
      base = m.pistil.ovary.rows[4][0],
      [x, y, z] = local(xyz(p, base));
    spine.set(world(x + 0.091, y, z), base * 3);
    assert.throws(() => support(m, spine), /annulus|protected radius/);
    const flat = p.slice(),
      dome = [...m.pistil.stigma.capRows.flat(), m.pistil.stigma.center];
    for (const i of dome) {
      const [x, y] = local(xyz(p, i));
      flat.set(world(x, y, 0.5501), i * 3);
    }
    assert.throws(() => crownShape(m, flat), /not three real stigma islands/);
    const angle = arcEntrances[0],
      leg = p.slice();
    const affected = m.pistil.style.rows.filter(
      (row) => Math.abs(local(xyz(p, row[0]))[2] - 0.44) < 0.02,
    );
    assert.ok(affected.length >= 2);
    for (const row of affected)
      for (const [k, i] of row.slice(0, 2).entries()) {
        const h = local(xyz(p, i))[2],
          a = angle + (k ? 1 : -1) * 0.02;
        leg.set(world(0.169 * Math.cos(a), 0.169 * Math.sin(a), h), i * 3);
      }
    assert.throws(
      () => paths(m, leg, 0.44, false),
      /new central material crosses entry leg/,
    );
    const oldWing = p.slice(),
      slot = m.innerTepals[0];
    for (const row of slot.sections.filter(
      (row) => Math.abs(local(xyz(p, row[0]))[2] - 0.44) < 0.035,
    )) {
      const i = row.find((k) => m.vertexIds[k].includes("/rim/-1/1"))!,
        h = local(xyz(p, i))[2],
        az = angle - 0.065;
      oldWing.set(world(0.38 * Math.cos(az), 0.38 * Math.sin(az), h), i * 3);
    }
    assert.throws(
      () => paths(m, oldWing, 0.44, false),
      /retained petal crosses entry leg/,
    );
  }
});

function axisInterval(m: Geometry, p: P) {
  const { local, world } = basis(m),
    start = 0.087,
    hits: { h: number; id: string; positive: boolean }[] = [];
  const cross2 = (a: V, b: V) => a[0] * b[1] - a[1] * b[0];
  for (const [f, id] of m.faceIds.entries()) {
    const q = tri(m.index, f).map((i) => local(xyz(p, i)));
    if (q.every((a) => a[2] < start)) continue;
    const w = q.map((_, i) => cross2(q[(i + 1) % 3], q[(i + 2) % 3])),
      sum = w.reduce((a, b) => a + b);
    if (sum === 0) {
      // A vertical projected segment through the axis would be an ambiguous
      // overlap, never an omitted or counted-as-air hit.
      assert.ok(
        q.every((a, i) => minimumRadius([a, q[(i + 1) % 3]]) > 0),
        "axis coincides with projected edge",
      );
      continue;
    }
    const b = w.map((x) => x / sum);
    if (b.some((x) => x < 0)) continue;
    const h = b.reduce((a, x, i) => a + x * q[i][2], 0);
    if (h < start) continue;
    assert.ok(
      b.every((x) => x > 0),
      "axis hits a projected vertex or edge",
    );
    hits.push({ h, id, positive: sum > 0 });
  }
  assert.equal(
    hits.length,
    1,
    "extra axial boundary (possibly a hidden old cap)",
  );
  const [hit] = hits;
  assert.ok(
    hit.h > 0.5441 &&
      hit.h < 0.5602 &&
      hit.positive &&
      hit.id.startsWith(own + "/f/stigma/cap/"),
    "wrong axial exterior crossing",
  );
  assert.ok(
    Math.abs(winding(m, p, world(0, 0, start)) - 1) < 1e-7,
    "axial start is not tissue",
  );
  assert.ok(
    Math.abs(winding(m, p, world(0, 0, 0.5602))) < 1e-7,
    "axial exit still inside",
  );
  return { start, end: hit.h, facet: hit.id };
}
test("one uninterrupted axial tissue interval from roof to crown and no hidden closure", (t) => {
  const m = build(),
    old = donor();
  for (const enc of ["referencePosition", "position"] as const) {
    const p = m[enc];
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        axis: axisInterval(m, p),
      }),
    );
    const bug = structuredClone(m),
      from = old[enc],
      V = p.length / 3;
    const buffer = new (
      p instanceof Float32Array ? Float32Array : Float64Array
    )(p.length + frees.length * 3);
    buffer.set(p);
    const translated = new Map(frees.map((i, k) => [i, V + k]));
    for (const [i, j] of translated) buffer.set(xyz(from, i), j * 3);
    bug.index = Uint16Array.from([
      ...m.index,
      ...cuts.flatMap((f) =>
        tri(old.index, f).map((i) => translated.get(i) ?? i),
      ),
    ]);
    bug.faceIds.push(...cuts.map((i) => old.faceIds[i]));
    assert.throws(() => axisInterval(bug, buffer), /axial boundary|axis hits/);
  }
});
test("a fused dome, extended spike and reversed real crown facet each fail a different guard", () => {
  const m = build();
  for (const p of [m.referencePosition, m.position]) {
    const { local, world } = basis(m),
      fused = p.slice(),
      spike = p.slice();
    for (const i of [
      ...m.pistil.stigma.capRows.flat(),
      m.pistil.stigma.center,
    ]) {
      const [x, y] = local(xyz(p, i));
      fused.set(world(x, y, 0.571), i * 3);
    }
    assert.throws(() => crownShape(m, fused), /not three real stigma islands/);
    const j = m.pistil.stigma.center,
      [x, y] = local(xyz(p, j));
    spike.set(world(x, y, 0.604), j * 3);
    assert.throws(() => support(m, spike), /stigma axial envelope/);
    const flipped = structuredClone(m);
    const f = m.faceIds.findIndex((id) =>
      id.startsWith(own + "/f/stigma/cap/"),
    );
    const [a, b, c] = tri(m.index, f);
    flipped.index.set([c, b, a], 3 * f);
    assert.throws(() => crownGraph(flipped, p), /inside-out stigma top graph/);
  }
});
