import assert from "node:assert/strict";
import { test } from "node:test";
import { xyz, tri, winding } from "../tulip-original-rooted/audit.mjs";
import { loops } from "../tulip-original-pistil/slice.mjs";
import { build, donor, axes, basis, arcEntrances, table } from "./fixture.mjs";
import {
  footprint,
  support,
  body,
  head,
  gapRoutes,
  oldRoutes,
} from "./shape.mjs";

test("six measured concave roots, continuous bent filaments, true groove and distinct paired peaks", (t) => {
  const m = build(),
    r = donor();
  assert.equal(m.stamens.length, 6, "R3 lacks raised male tissue");
  for (const enc of ["referencePosition", "position"] as const) {
    const p = m[enc],
      bounds = support(m, p);
    const organs = m.stamens.map((_, s) => ({
      root: footprint(m, r, p, r[enc], s),
      body: body(m, p, s),
      head: head(m, p, s),
    }));
    assert.equal(new Set(organs.map((a) => a.head.max.toFixed(3))).size, 6);
    assert.equal(
      new Set(organs.map((a) => a.body.mid.radial[1].toFixed(5))).size,
      6,
    );
    t.diagnostic(
      JSON.stringify({ precision: p.constructor.name, bounds, organs }),
    );
  }
});
test("true protected stamen-gap passages and correct low and high original routes", (t) => {
  const m = build();
  assert.equal(m.stamens.length, 6, "R3 lacks raised male tissue");
  for (const p of [m.referencePosition, m.position]) {
    const gaps = [0.2161, 0.3662, 0.4371, 0.4781].map((h) =>
      gapRoutes(m, p, h, true),
    );
    const old = [0.4364, 0.4371, 0.44, 0.5873, 0.5907, 0.6].map((h) =>
      oldRoutes(m, p, h, true),
    );
    const { local, world } = basis(m),
      pistil = loops(m, p, 0.5602, m.pistil.owner, local);
    assert.equal(pistil.length, 3);
    assert.ok(Math.abs(winding(m, p, world(0, 0, 0.5602))) < 1e-7);
    assert.ok(
      m.stamens.every((s) => loops(m, p, 0.5602, s.owner, local).length === 0),
    );
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        gaps,
        old,
        pistilIslands: pistil.map((a) => a.lines.length),
      }),
    );
  }
});
test("false root swell, invading annulus, merged dome, thin spike and pinched lower wall are rejected by geometry", () => {
  const m = build(),
    r = donor();
  assert.equal(m.stamens.length, 6);
  for (const enc of ["referencePosition", "position"] as const) {
    const p = m[enc],
      s = m.stamens[1],
      { local, world } = axes(m, p, s.rim);
    const collar = p.slice(),
      j = s.collar[0],
      [x, y, z] = local(xyz(p, j));
    collar.set(world(x - 0.02, y, z), 3 * j);
    assert.throws(
      () => footprint(m, r, collar, r[enc], 1),
      /collar phase or contraction/,
    );
    const thin = p.slice(),
      v = s.filament.rows.find((q) => local(xyz(p, q[0]))[2] > 0.208)!;
    const [, , h] = local(xyz(p, v[0]));
    thin.set(world(0.096, 0.0002, h), 3 * v[0]);
    assert.throws(() => support(m, thin), /protected inner annulus/);
    const noPair = p.slice(),
      ids = [...s.anther.capRows.flat(), s.anther.center];
    for (const i of ids) {
      const [x, y] = local(xyz(p, i));
      noPair.set(world(x, y, table[1][2] - 0.002), 3 * i);
    }
    assert.throws(
      () => head(m, noPair, 1),
      /missing two real distal anther islands/,
    );
    const spike = p.slice(),
      j0 = s.anther.center,
      [a, b] = local(xyz(p, j0));
    spike.set(world(a, b, 0.532), 3 * j0);
    assert.ok(local(xyz(spike, j0))[2] > 0.511);
    assert.throws(() => head(m, spike, 1), /filled inter-lobe saddle/);
    const press = p.slice();
    for (const row of s.filament.rows) {
      const z = local(xyz(p, row[0]))[2];
      if (Math.abs(z - 0.2161) > 0.032) continue;
      const rr = row.map((j) => local(xyz(p, j))),
        mid = rr.reduce((a, v) => a + v[0], 0) / rr.length;
      for (const [k, i] of row.entries()) {
        const [x, y, h] = rr[k];
        press.set(world(mid + 0.11 * (x - mid), y, h), 3 * i);
      }
    }
    assert.throws(() => body(m, press, 1), /empty or oversized filament/);
  }
});
test("a real narrow surface inserted into the full old entry ray must fail the path, not a radius-label test", () => {
  const m = build();
  assert.equal(m.stamens.length, 6);
  const { world, local } = basis(m),
    s = m.stamens[1],
    angle = arcEntrances[0];
  for (const p of [m.referencePosition, m.position]) {
    const edited = p.slice(),
      rows = s.anther.neckRows.filter(
        (a) => Math.abs(local(xyz(p, a[0]))[2] - 0.44) < 0.016,
      );
    assert.ok(rows.length >= 2);
    for (const q of rows)
      for (const [j, i] of q.slice(0, 2).entries()) {
        const a = angle + (j ? 1 : -1) * 0.013,
          [, , h] = local(xyz(p, i));
        edited.set(world(0.204 * Math.cos(a), 0.204 * Math.sin(a), h), 3 * i);
      }
    assert.throws(
      () => oldRoutes(m, edited, 0.44, false),
      /new stamen obstructs actual old entry leg/,
    );
    // A full triangle, not just a point in the target leg, was changed.
    assert.ok(
      m.faceIds.some(
        (_, i) =>
          tri(m.index, i).filter((v) =>
            rows.some((q) => q.slice(0, 2).includes(v)),
          ).length >= 2,
      ),
    );
  }
});
