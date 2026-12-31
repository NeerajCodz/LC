import assert from "node:assert/strict";
import { test } from "node:test";
import {
  tri,
  xyz,
  sub,
  cross,
  size,
  type P,
  type V,
} from "../tulip-original-rooted/audit.mjs";
import {
  build,
  donor,
  axes,
  basis,
  inner,
  outer,
  cutOrdinals,
  arcEntrances,
  envelope,
  type Geometry,
} from "./fixture.mjs";
import {
  clipTriangle,
  below,
  above,
  area,
  mix,
  radial,
  profiles,
  pathways,
  rayD,
} from "./section.mjs";

function footprint(m: Geometry, p: P, s: number) {
  const prior = donor(),
    graft = m.innerTepals[s],
    { local } = axes(m, p, graft.rim);
  const pt = (i: number) => local(xyz(p, i)),
    rim = graft.rim.map(pt),
    throat = graft.throat.map(pt);
  const c = [0, 1, 2].map((j) => rim.reduce((n, b) => n + b[j], 0) / 8) as V;
  assert.equal(rim.length, 8);
  assert.equal(throat.length, 8);
  for (const [i, a] of throat.entries()) {
    const expected = mix(c, rim[i], 0.89),
      j = (i + 1) % 8;
    assert.ok(
      a[2] > 0.105 &&
        a[2] < 0.115 &&
        Math.hypot(expected[0] - a[0], expected[1] - a[1]) < 1e-6,
      "throat leaves its homothetic footprint",
    );
    assert.ok(
      area([rim[i], rim[j], c]) > 0 && area([a, throat[j], c]) > 0,
      "projected center fan",
    );
  }
  const old = cutOrdinals[s].map((f) => tri(prior.index, f).map(pt));
  assert.ok(old.every((t) => area(t) > 0));
  let n = 0,
    maxResidual = 0,
    minArea = Infinity;
  for (const [f, o] of m.faceOwners.entries()) {
    if (o !== graft.owner) continue;
    const ids = tri(m.index, f),
      v = ids.map(pt),
      low = below(v, 0.105);
    if (low.length === 0) continue;
    assert.ok(
      ids.every((i) => graft.rim.includes(i) || graft.throat.includes(i)),
    );
    const surface = area(low);
    assert.ok(surface > 0, "inverted collar projection");
    n++;
    minArea = Math.min(minArea, surface);
    const inside = old.reduce((sum, q) => sum + area(clipTriangle(low, q)), 0);
    maxResidual = Math.max(maxResidual, Math.abs(surface - inside));
    assert.ok(Math.abs(surface - inside) < 1e-12, "graft exits own footprint");
  }
  assert.equal(n, 16);
  return { closedCollarFacets: n, maxResidual, minArea };
}
const degrees = Math.PI / 180;
function bounds(m: Geometry, p: P) {
  const center = basis(m),
    rings = m.innerTepals.map((t) => axes(m, p, t.rim));
  const previous = m.tepals.map((t) => axes(m, p, t.rim));
  let oldX = Infinity,
    oldSlope = Infinity,
    oldCarrierHeight = -Infinity,
    maxOldFuture = 0;
  const innerBounds = rings.map(() => ({
    central: Infinity,
    minX: Infinity,
    maxRadialDelta: -Infinity,
    wedge: Infinity,
  }));
  for (const [f, o] of m.faceOwners.entries()) {
    const xyzs = tri(m.index, f).map((i) => xyz(p, i));
    if (o.startsWith(outer)) {
      for (const [x, , h] of xyzs.map(previous[Number(o.at(-1))].local)) {
        oldX = Math.min(oldX, x);
        oldSlope = Math.min(oldSlope, x - 0.72 * h);
      }
    } else if (o.startsWith(inner)) {
      const k = Number(o.at(-1)),
        a = xyzs.map(rings[k].local),
        stats = innerBounds[k];
      for (const b of [...below(a, 0.105), ...above(a, 0.105)]) {
        stats.maxRadialDelta = Math.max(
          stats.maxRadialDelta,
          radial(b) - envelope(b[2]),
        );
      }
      for (const [x, y, h] of a) {
        stats.central = Math.min(stats.central, x - 0.2 * h);
        stats.minX = Math.min(stats.minX, x);
        stats.wedge = Math.min(
          stats.wedge,
          x * Math.sin(46 * degrees) - Math.abs(y) * Math.cos(46 * degrees),
        );
      }
    } else {
      for (const q of xyzs.map(center.local)) {
        oldCarrierHeight = Math.max(oldCarrierHeight, q[2]);
        if (o.includes("/mount/stamen/") || o.includes("/mount/ovary/"))
          maxOldFuture = Math.max(maxOldFuture, radial(q));
      }
    }
  }
  assert.ok(oldCarrierHeight < 0.090001 && maxOldFuture < 0.142667);
  assert.ok(oldX > 0.248 && oldSlope > 0.171, "old outer support moved");
  const separation =
    Math.min(oldX - 0.224, oldSlope - 0.1484) / Math.hypot(1, 0.72);
  assert.ok(separation > 0.018);
  for (const b of innerBounds) {
    assert.ok(
      b.maxRadialDelta <= 0,
      "inner radial envelope overrun " + JSON.stringify(b),
    );
    assert.ok(
      b.central >= 0.143 && b.minX >= 0.162,
      "inner intrusion into central reserve " + JSON.stringify(b),
    );
    assert.ok(b.wedge > 0, "inner wedge violated " + JSON.stringify(b));
  }
  const phases = rings.map((x) => (x.phase / degrees + 360) % 360);
  const gaps = phases.map(
    (t, i) => ((phases[(i + 1) % 3] - t + 360) % 360) - 92,
  );
  assert.ok(Math.min(...gaps) > 20);
  return {
    oldX,
    oldSlope,
    separation,
    oldCarrierHeight,
    maxOldFuture,
    innerBounds,
    phases,
    gaps,
  };
}
function shape(m: Geometry, p: P, slot: number) {
  const t = m.innerTepals[slot],
    old = m.tepals[slot],
    { local } = axes(m, p, t.rim);
  const [x, y, h] = local(xyz(p, t.tip));
  const [r, up] = [
    [0.577, 0.935],
    [0.52, 0.985],
    [0.64, 0.89],
  ][slot];
  assert.ok(
    Math.abs(x - r) < 0.02 &&
      Math.abs(h - up) < 0.02 &&
      h > local(xyz(p, old.tip))[2],
    "wrong inner terminal",
  );
  const maxWidth = Math.max(
    ...t.sections.map((row) => {
      const values = row.map((i) => local(xyz(p, i))[1]);
      return Math.max(...values) - Math.min(...values);
    }),
  );
  assert.ok(
    maxWidth > 0.46 && maxWidth < 0.66,
    "wrong maximum width " + maxWidth,
  );
  return { h, x, y, maxWidth };
}
function handedness(m: Geometry, p: P, s: number) {
  const t = m.innerTepals[s],
    { local } = axes(m, p, t.rim);
  let back = Infinity,
    front = Infinity,
    end = Infinity,
    n = 0;
  for (const [f, o] of m.faceOwners.entries()) {
    if (o !== t.owner) continue;
    const [a, b, c] = tri(m.index, f).map((i) => local(xyz(p, i)));
    const v = cross(sub(b, a), sub(c, a)),
      l = size(v),
      id = m.faceIds[f];
    if (id.includes("/skin/back/")) back = Math.min(back, v[0] / l);
    if (id.includes("/skin/front/")) front = Math.min(front, -v[0] / l);
    if (id.includes("/tip/")) {
      end = Math.min(end, v[2] / l);
      n++;
    }
  }
  assert.ok(
    n > 2 && [back, front, end].every((q) => q > 0 && Number.isFinite(q)),
    "folded or reversed skin " + JSON.stringify({ s, back, front, end, n }),
  );
  return { back, front, end };
}
test("exact measured footprint, complete bounded triangles, distinct nested outlines and correct handedness", (t) => {
  const m = build();
  assert.equal(m.innerTepals.length, 3, "missing new inner tissue");
  for (const p of [m.referencePosition, m.position]) {
    const footprintProof = m.innerTepals.map((_, s) => footprint(m, p, s)),
      containment = bounds(m, p);
    const outline = m.innerTepals.map((_, i) => shape(m, p, i));
    assert.ok(
      outline[0].maxWidth - outline[1].maxWidth >= 0.018 &&
        outline[2].maxWidth - outline[0].maxWidth >= 0.018,
      "cloned shoulder widths",
    );
    const outward = m.innerTepals.map((_, i) => handedness(m, p, i));
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        footprintProof,
        containment,
        outline,
        outward,
      }),
    );
  }
});
test("six genuine closed tissue loops and three bent air routes past deliberately blocked straight exits", (t) => {
  const m = build();
  assert.equal(m.innerTepals.length, 3, "missing new inner tissue");
  for (const p of [m.referencePosition, m.position])
    for (const h of [0.44, 0.6]) {
      const newSections = m.innerTepals.map((x) =>
        profiles(m, p, h, x.owner, x.rim, true),
      );
      assert.equal(
        new Set(newSections.map((x) => x.width.toFixed(3))).size,
        3,
        "identical section widths",
      );
      const oldSections = m.tepals.map((x) =>
        profiles(m, p, h, x.owner, x.rim, false),
      );
      const routes = pathways(m, p, h, true);
      t.diagnostic(
        JSON.stringify({
          precision: p.constructor.name,
          h,
          newSections,
          oldSections,
          routes,
        }),
      );
    }
});
test("real malformed geometry violates footprint, finite separation, central room, wedge and tip orientation", () => {
  const m = build();
  assert.equal(m.innerTepals.length, 3, "missing new inner tissue");
  for (const p of [m.referencePosition, m.position]) {
    const b = m.innerTepals[0],
      { local, world } = axes(m, p, b.rim),
      q = p.slice();
    const j = b.throat[0],
      [x, y, h] = local(xyz(p, j));
    q.set(world(x + 0.035, y, h), 3 * j);
    assert.throws(
      () => footprint(m, q, 0),
      /throat leaves its homothetic footprint/,
    );
    const row = b.sections.find((t) => local(xyz(p, t[0]))[2] > 0.42)!;
    const k = row[Math.round(row.length / 4)],
      [, , z] = local(xyz(p, k));
    for (const [x, y, re] of [
      [0.62, 0, /radial envelope/],
      [0.175, 0, /central reserve/],
      [0.265, 0.3, /wedge violated/],
    ] as const) {
      const change = p.slice();
      change.set(world(x, y, z), k * 3);
      assert.throws(() => bounds(m, change), re);
    }
    const tip = p.slice(),
      [tx, ty, th] = local(xyz(p, b.tip));
    tip.set(world(tx + 0.09, ty, th), b.tip * 3);
    assert.throws(() => handedness(m, tip, 0), /folded or reversed skin/);
  }
});
test("real masks and nicks fail section/vent predicates, not a metadata toggle", () => {
  const m = build();
  assert.equal(m.innerTepals.length, 3, "missing new inner tissue");
  const b = m.innerTepals[0];
  for (const p of [m.referencePosition, m.position]) {
    const { local, world } = axes(m, p, b.rim);
    for (const pinch of [false, true]) {
      const changed = p.slice();
      for (const row of b.sections) {
        const z = local(xyz(p, row[0]))[2];
        if (z < 0.36 || z > 0.52) continue;
        const ys = row.map((i) => local(xyz(p, i))[1]),
          lo = Math.min(...ys),
          hi = Math.max(...ys);
        for (const [k, id] of row.entries()) {
          const u = (2 * ys[k] - lo - hi) / (hi - lo),
            owner = m.vertexIds[id];
          const match = owner.match(/\/rim\/(-?1)\/(-?1)$/);
          const dx = pinch
            ? 0.0001 * (local(xyz(p, id))[0] - 0.395)
            : owner.includes("/back/")
              ? 0.017
              : owner.includes("/front/")
                ? -0.017
                : match
                  ? 0.0085 * Number(match[1]) * Number(match[2])
                  : 0;
          changed.set(
            world(0.394 + dx - (pinch ? 0.07 * u * u : 0), ys[k], z),
            id * 3,
          );
        }
      }
      assert.throws(
        () => profiles(m, changed, 0.44, b.owner, b.rim, true),
        pinch ? /pinched radial wall/ : /flat cup/,
      );
    }
    const changed = p.slice(),
      pf = basis(m);
    const rows = b.sections.filter(
      (t) => Math.abs(pf.local(xyz(p, t[0]))[2] - 0.44) < 0.035,
    );
    assert.ok(rows.length >= 3);
    // Nick a true lateral rail across the old outer-heading entrance
    // while keeping each affected row's height fixed.
    for (const row of rows) {
      const j = row.find((i) => m.vertexIds[i].includes("/rim/-1/1"))!,
        h = pf.local(xyz(p, j))[2];
      const a = arcEntrances[0] - 0.065,
        r = 0.38;
      changed.set(pf.world(r * Math.cos(a), r * Math.sin(a), h), j * 3);
    }
    assert.throws(
      () => pathways(m, changed, 0.44, false),
      /inner entrance blocked/,
    );
  }
});

test("a positive ray cannot count a vertex tangency as clear air", () => {
  const a: V = [0.4, 0, 0.44],
    b: V = [0.46, 0.09, 0.44],
    c: V = [0.34, 0.05, 0.44];
  assert.deepEqual(
    rayD(
      [
        [
          [a, b],
          [b, c],
          [c, a],
        ],
      ],
      0,
    ),
    [0.4],
  );
});
