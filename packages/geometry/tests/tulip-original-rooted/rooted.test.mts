import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildActual,
  custody,
  topology,
  xyz,
  tri,
  edge,
  size,
  sub,
  dot,
  cross,
  scale,
  sum,
  winding,
  type V,
  type P,
} from "./audit.mjs";

const base = "tulip-original/",
  stem = base + "stem";
test("only authored static garden tulip metadata and absent below-ground system; deterministic typed buffers", () => {
  const m = buildActual();
  custody(m);
  assert.deepEqual(buildActual(), m);
  assert.deepEqual(m.taxon, {
    name: "Tulipa gesneriana",
    wfo: "wfo-0000743525",
  });
  assert.equal(m.units, "authored-R");
  assert.equal(m.stage, "rooted-original-R0");
  assert.deepEqual(m.root.origin, [0, 0, 0]);
  assert.equal(m.root.kind, "above-ground-shoot-datum");
  assert.equal(m.root.belowGround, "not-modeled");
  assert.deepEqual(xyz(m.referencePosition, m.root.center), [0, 0, 0]);
  assert.ok(m.referencePosition.every((v, i) => i % 3 !== 1 || v >= 0));
  assert.ok(
    !m.faceOwners.some(
      (id) =>
        id.endsWith("/tepal") ||
        id.endsWith("/stamen") ||
        id.endsWith("/ovary"),
    ),
  );
});
test("the actual axis tapers and reaches a continuous, right-handed apical support", (t) => {
  const m = buildActual(),
    first = m.axis[0],
    end = m.axis.at(-1)!;
  assert.equal(first.frame.p[1], 0);
  assert.ok(first.radius > 0.12 && first.radius < 0.14);
  assert.ok(end.radius > 0.07 && end.radius < 0.077);
  const lean = Math.max(
    ...m.axis.map((b) => Math.hypot(b.frame.p[0], b.frame.p[2])),
  );
  assert.ok(lean > 0.07 && lean < 0.2);
  for (const b of [...m.axis.map((a) => a.frame), m.head.frame]) {
    for (const v of [b.n, b.u, b.v]) assert.ok(Math.abs(size(v) - 1) < 1e-12);
    assert.ok(dot(cross(b.u, b.v), b.n) > 1 - 1e-12);
  }
  assert.ok(m.head.frame.p[1] > 5.9 && m.head.frame.p[1] < 6.1);
  for (const p of [m.referencePosition, m.position]) {
    const a = m.head.shoulder.map((i) => sub(xyz(p, i), m.head.frame.p));
    const r = Math.max(
      ...a.map((x) =>
        Math.hypot(dot(x, m.head.frame.u), dot(x, m.head.frame.v)),
      ),
    );
    assert.ok(r > 0.31 && r < 0.35);
    t.diagnostic(
      JSON.stringify({ precision: p.constructor.name, lean, head: r }),
    );
  }
});
test("two actual directed stem windows, sealed at all 62 mating edges with no redundant fan", (t) => {
  const m = buildActual(),
    want = [
      {
        edges: 32,
        cells: [28, 29, 30, 31, 0, 1, 2, 3, 4, 5, 6, 7],
        heights: [0.49, 0.58, 0.67, 0.76, 0.85],
        removed: 96,
      },
      {
        edges: 30,
        cells: [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22],
        heights: [1, 1.085, 1.17, 1.255, 1.34],
        removed: 88,
      },
    ];
  assert.deepEqual(
    m.leaves.map((l) => l.name),
    ["lower", "upper"],
  );
  const faceMap = new Map(m.faceIds.map((id, f) => [id, f]));
  const all = new Set<number>();
  for (const [k, l] of m.leaves.entries()) {
    const a = want[k],
      h = l.root;
    assert.deepEqual(h.cells, a.cells);
    assert.deepEqual(h.heights, a.heights);
    assert.equal(h.rim.length, a.edges);
    assert.equal(h.edges.length, a.edges);
    assert.equal(h.retired.length, a.removed);
    assert.ok(h.retired.every((id) => !faceMap.has(id)));
    for (const i of h.rim) {
      assert.ok(!all.has(i));
      all.add(i);
      assert.equal(m.vertexOwners[i], stem);
    }
  }
  for (const p of [m.referencePosition, m.position]) {
    const pass = topology(m, p);
    for (const l of m.leaves) {
      const foot = m.axis.find((a) => a.y === l.root.heights[0])!.frame;
      const angles = l.root.rim.slice(0, l.root.cells.length + 1).map((i) => {
        const p0 = sub(xyz(p, i), foot.p);
        return Math.atan2(dot(p0, foot.v), dot(p0, foot.u));
      });
      let wrap = 0;
      for (let j = 1; j < angles.length; j++) {
        const d = angles[j] - angles[j - 1];
        wrap += (Math.atan2(Math.sin(d), Math.cos(d)) * 180) / Math.PI;
      }
      assert.ok(
        Math.abs(wrap - (l.name === "lower" ? 135 : 123.75)) < 0.001,
        "incorrect actual stem wrap",
      );
    }
    for (const l of m.leaves)
      for (const [k, e] of l.root.edges.entries()) {
        const a = l.root.rim[k],
          b = l.root.rim[(k + 1) % l.root.rim.length];
        const h = pass.edges.get(edge(a, b))!;
        const inserted = h.find((x) => x?.a === a && x?.b === b)!;
        const retained = h.find((x) => x?.a === b && x?.b === a)!;
        assert.equal(m.faceIds[inserted.f], e.insertedFace);
        assert.equal(m.faceIds[retained.f], e.retainedFace);
        assert.equal(m.faceOwners[inserted.f], l.owner);
        assert.equal(m.faceOwners[retained.f], stem);
      }
    t.diagnostic(
      JSON.stringify({ precision: p.constructor.name, ...pass.summary }),
    );
  }
});
function leafForm(m: ReturnType<typeof buildActual>, p: P) {
  const rs = m.leaves.map((l) => {
    const r = l.sections
      .filter((e) => e.t > 0.36 && e.t < 0.6)
      .map((e) => {
        const raw = e.ring.map((i) => sub(xyz(p, i), e.frame.p));
        const a = raw.map((q) => dot(q, e.frame.u)),
          mid = raw.filter((_, i) => Math.abs(a[i]) < 0.15);
        const crown = mid.map((q) => dot(q, e.frame.v));
        const width = (Math.max(...a) - Math.min(...a)) / 2;
        const bridge = (values: number[]) =>
          (Math.min(...values) + Math.max(...values)) / 2;
        const wall = raw.map((q) => dot(q, e.frame.v));
        const shoulder = wall.filter(
          (_, i) =>
            Math.abs(a[i]) > 0.63 * width && Math.abs(a[i]) < 0.92 * width,
        );
        const broadMid = wall.filter((_, i) => Math.abs(a[i]) < 0.2 * width);
        const channel = bridge(shoulder) - bridge(broadMid);
        return {
          width,
          thickness: Math.max(...crown) - Math.min(...crown),
          channel,
        };
      });
    return {
      width: Math.max(...r.map((a) => a.width)),
      thickness: Math.min(...r.map((a) => a.thickness)),
      channel: Math.min(...r.map((a) => a.channel)),
      tip: xyz(p, l.tip),
      high: Math.max(...l.sections.map((e) => e.frame.p[1])),
    };
  });
  const [a, b] = rs;
  assert.ok(
    a.width > 0.35 && a.width < 0.47 && b.width > 0.23 && b.width < 0.33,
    "lost broad distinctive strap widths",
  );
  assert.ok(
    a.thickness > 0.03 && b.thickness > 0.03 && a.thickness > b.thickness,
    "no independently thick midribs",
  );
  assert.ok(
    a.channel > 0.04 && b.channel > 0.023 && a.channel > b.channel,
    "actual concave channels lost",
  );
  assert.ok(
    a.high > a.tip[1] + 0.12 && b.high < b.tip[1] + 0.07,
    "leaf trajectories flattened or cloned",
  );
  assert.ok(
    Math.hypot(a.tip[0], a.tip[2]) > 2.2 &&
      Math.hypot(b.tip[0], b.tip[2]) > 1.15,
  );
  assert.ok(
    Math.hypot(a.tip[0], a.tip[2]) < 2.6 &&
      Math.hypot(b.tip[0], b.tip[2]) < 1.6,
  );
  return rs;
}
test("broad reflexed lower and thinner erect upper retain real tissue and nearby clear air", (t) => {
  const m = buildActual();
  for (const p of [m.referencePosition, m.position]) {
    const forms = leafForm(m, p);
    let air = 0,
      solid = 0;
    function check(a: V, w: number) {
      assert.ok(
        Math.abs(winding(m, p, a) - w) < 1e-8,
        "wrong real tissue/air " + a,
      );
      if (w) solid++;
      else air++;
    }
    check([0, 0.16, 0], 1);
    check([0, -0.02, 0], 0);
    check([0.35, 3.3, 0.32], 0);
    check(sum(m.head.frame.p, scale(m.head.frame.n, 0.12)), 0);
    check(sum(m.head.frame.p, scale(m.head.frame.n, -0.04)), 1);
    for (const leaf of m.leaves) {
      const mid = leaf.sections.find((s) => s.t > 0.48)!;
      check(mid.frame.p, 1);
      check(sum(mid.frame.p, scale(mid.frame.v, 0.17)), 0);
      check(sum(mid.frame.p, scale(mid.frame.u, 0.61)), 0);
    }
    t.diagnostic(
      JSON.stringify({ precision: p.constructor.name, forms, air, solid }),
    );
  }
  const flat = m.position.slice();
  for (const s of m.leaves[0].sections.filter((e) => e.t > 0.36 && e.t < 0.6))
    for (const i of s.ring) {
      const p = xyz(flat, i);
      flat.set(
        sub(p, scale(s.frame.v, 0.98 * dot(sub(p, s.frame.p), s.frame.v))),
        3 * i,
      );
    }
  assert.throws(() => leafForm(m, flat), /thick midribs/);
  const planar = m.position.slice();
  for (const s of m.leaves[0].sections.filter((e) => e.t > 0.36 && e.t < 0.6)) {
    const rim = s.ring.map((i) => ({ i, q: sub(xyz(planar, i), s.frame.p) })),
      w = Math.max(...rim.map((x) => Math.abs(dot(x.q, s.frame.u))));
    for (const x of rim) {
      const y = dot(x.q, s.frame.u) / w;
      planar.set(
        sub(xyz(planar, x.i), scale(s.frame.v, 0.096 * y * y)),
        3 * x.i,
      );
    }
  }
  assert.throws(() => leafForm(m, planar), /concave channels/);
});
test("thirteen separated apical patches have their own real surface faces and physically opposing rim mates, not organs", (t) => {
  const m = buildActual(),
    F = new Map(m.faceIds.map((e, i) => [e, i])),
    g = m.head.frame,
    used = new Set<number>();
  const rules = {
    ovary: { n: 1, lo: 0, hi: 0.072 },
    stamen: { n: 6, lo: 0.105, hi: 0.145 },
    inner: { n: 3, lo: 0.17, hi: 0.225 },
    outer: { n: 3, lo: 0.255, hi: 0.315 },
  };
  const phase = {
    stamen: [22.5, 78.75, 146.25, 202.5, 258.75, 326.25],
    inner: [73.125, 185.625, 309.375],
    outer: [5.625, 129.375, 253.125],
  };
  assert.equal(m.head.ports.length, 13);
  for (const [k, v] of Object.entries(rules))
    assert.equal(m.head.ports.filter((p) => p.role === k).length, v.n);
  for (const p of [m.referencePosition, m.position]) {
    let minArea = Infinity;
    used.clear();
    for (const a of m.head.ports) {
      assert.equal(a.kind, "sacrificial-closure");
      const q = new Set<number>();
      for (const id of a.faces) {
        const f = F.get(id)!;
        assert.ok(f >= 0);
        assert.equal(m.faceOwners[f], a.owner);
        const b = tri(m.index, f);
        for (const v of b) q.add(v);
        const [i, j, k] = b.map((i) => xyz(p, i));
        const twice = cross(sub(j, i), sub(k, i));
        assert.ok(dot(twice, g.n) > 0, "apical patch not outward");
        minArea = Math.min(minArea, size(twice) / 2);
      }
      let ax = 0,
        ay = 0;
      for (const v of q) {
        assert.ok(!used.has(v), "apical patches welded to each other");
        used.add(v);
        const x = sub(xyz(p, v), g.p),
          u = dot(x, g.u),
          v0 = dot(x, g.v),
          r = Math.hypot(u, v0);
        assert.ok(
          r >= rules[a.role].lo - 0.001 && r <= rules[a.role].hi + 0.001,
          a.role + " outside its disclosed interval: " + r,
        );
        if (r > 0) {
          ax += u / r;
          ay += v0 / r;
        }
      }
      if (a.role !== "ovary") {
        const t = ((Math.atan2(ay, ax) * 180) / Math.PI + 360) % 360;
        assert.ok(
          Math.abs(t - phase[a.role][a.slot]) < 0.001,
          "wrong actual alternating phase",
        );
      }
      assert.equal(
        a.rim.length,
        a.role === "ovary" ? 32 : a.role === "stamen" ? 6 : 8,
      );
      const match = (f: number, x: number, y: number) =>
        tri(m.index, f).some((a, i, b) => a === x && b[(i + 1) % 3] === y);
      for (const [k, e] of a.edges.entries()) {
        const i: number = a.rim[k];
        const j: number = a.rim[(k + 1) % a.rim.length];
        const p = F.get(e.insertedFace)!,
          q = F.get(e.retainedFace)!;
        assert.ok(
          a.faces.includes(e.insertedFace) && !a.faces.includes(e.retainedFace),
        );
        assert.ok(
          match(p, i, j) && match(q, j, i),
          "not a real apical directed edge",
        );
        assert.equal(m.faceOwners[q], base + "receptacle");
      }
      assert.equal(a.rim.length, a.edges.length);
    }
    t.diagnostic(JSON.stringify({ precision: p.constructor.name, minArea }));
  }
});
test("mutants: false rounding, wrong seam and extra duplicate identity, real sharp facet and inactive vertex fail", () => {
  const m = buildActual(),
    round = structuredClone(m);
  round.position[9] += 1e-4;
  assert.throws(() => custody(round), /rounding/);
  const turn = structuredClone(m);
  const f = turn.faceIds.indexOf(turn.leaves[1].root.edges[2].insertedFace);
  const q = tri(turn.index, f);
  turn.index.set([q[0], q[2], q[1]], 3 * f);
  assert.throws(() => topology(turn, turn.position), /edge|opposite/);
  const made = structuredClone(m);
  made.vertexIds[9] = made.vertexIds[1];
  assert.throws(() => custody(made), /duplicate/);
  const under = structuredClone(m);
  under.index = under.index.slice(0, -3);
  under.faceIds.pop();
  under.faceOwners.pop();
  assert.throws(() => topology(under, under.position), /edge/);
  const inactive = structuredClone(m);
  inactive.vertexIds.push(base + "unattached/v/surplus");
  inactive.vertexOwners.push(base + "unattached");
  const p2 = new Float32Array(inactive.position.length + 3);
  p2.set(inactive.position);
  inactive.position = p2;
  assert.throws(() => topology(inactive, inactive.position), /unused/);
  const folding = m.position.slice();
  const s = m.faceIds.findIndex((x) =>
    x.startsWith(base + "leaf/lower/f/blade/31/"),
  );
  assert.ok(s >= 0);
  const [i, j, k] = tri(m.index, s);
  folding.set(
    sum(scale(xyz(folding, i), 0.5), scale(xyz(folding, j), 0.5)),
    3 * k,
  );
  assert.throws(() => topology(m, folding), /quality|flat/);
});
