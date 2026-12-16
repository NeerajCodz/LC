import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageFourthMatureGynoecium } from "../../src/borage/fourth-mature-gynoecium/index.mjs";

type V = [number, number, number];
type P = Float64Array | Float32Array;
type ClipBand = [lower: number, upper: number];
const m = buildBorageFourthMatureGynoecium(),
  g = m.fourthGynoecium;
const ns = "borage-original/cluster/4/gynoecium/";
const origin: V = [0.64, 0.09, -0.18],
  axis: V = [0.64, -0.48, -0.6],
  R = 0.0085;
const u: V = [0.7593189305143975, 0.5146265818067299, 0.39823892710330705];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, b: number): V => [a[0] * b, a[1] * b, a[2] * b];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const v = cross(axis, u);
const len = (q: V) => Math.hypot(...q);
const angle = (a: V, b: V) =>
  (Math.atan2(len(cross(a, b)), dot(a, b)) * 180) / Math.PI;
const h = (p: V) => dot(p, axis);
const radial = (p: V) => sub(p, mul(axis, h(p)));
const r = (p: V) => len(radial(p));
const read = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const locate = (p: P, i: number) => mul(sub(read(p, i), origin), 1 / R);
const point = (h0: number, r0 = 0, phi = 0) =>
  add(
    mul(axis, h0),
    mul(add(mul(u, Math.cos(phi)), mul(v, Math.sin(phi))), r0),
  );
const world = (p: V) => add(origin, mul(p, R));
const spread = (x: number[]) => Math.max(...x) - Math.min(...x);
const area = (a: V, b: V, c: V) => cross(sub(b, a), sub(c, a));
const fresh = (f: number) => m.faceIds[f].startsWith(ns);
const center = (q: V[]) => mul(q.reduce(add, [0, 0, 0]), 1 / q.length);
const corners = (f: number) => Array.from(m.index.subarray(3 * f, 3 * f + 3));

function body(p: P, index = m.index, labels = m.faceOwners) {
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  assert.equal(p.length, 3 * nv);
  assert.equal(index.length, 3 * nf);
  assert.ok(nv <= 65535 && !index.includes(65535));
  assert.equal(new Set(m.vertexIds).size, nv);
  assert.equal(new Set(m.faceIds).size, nf);
  const sites = Array.from({ length: nv }, (_, i) => locate(p, i));
  const vertices = Array.from({ length: nv }, () => new Map<number, number>());
  const edges = new Map<number, number>(),
    normals: V[] = [];
  const key = (i: number, j: number) => Math.min(i, j) * nv + Math.max(i, j);
  const rim = new Set(g.floorRim),
    seam = new Set(g.floorRim.map((i, k) => key(i, g.floorRim[(k + 1) % 24])));
  const owners = new Set([
    ns + "collar",
    ns + "style",
    ns + "stigma",
    ...g.lobes.map((x) => x.owner),
  ]);
  const seen = new Set<string>();
  let volume = 0,
    minAngle = 180,
    minAltitude = Infinity,
    internalBend = 0,
    seamBend = 0;
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(index.subarray(3 * f, 3 * f + 3)),
      role = labels[f];
    assert.ok(ids.every((i) => i < nv) && new Set(ids).size === 3);
    const xyz = ids.map((i) => sites[i]),
      [a, b, c] = xyz;
    const normal = area(a, b, c),
      size = len(normal);
    assert.ok(size > 0 && Number.isFinite(size), "degenerate geometry");
    normals.push(normal);
    volume += dot(a, cross(b, c)) / 6;
    const added = fresh(f);
    if (added) {
      assert.ok(
        owners.has(role) && m.faceIds[f].startsWith(role + "/f/"),
        "wrong reproductive owner",
      );
      seen.add(role);
      assert.ok(
        ids.every((i) => rim.has(i) || m.vertexOwners[i].startsWith(ns)),
        "borrowed unrelated indexed tissue",
      );
    }
    for (const [k, i] of ids.entries()) {
      const j = ids[(k + 1) % 3],
        l = ids[(k + 2) % 3];
      assert.ok(!vertices[i].has(j), "repeated directed edge");
      vertices[i].set(j, l);
      const e = key(i, j),
        other = edges.get(e);
      if (other === undefined) edges.set(e, f);
      else if (added !== fresh(other)) {
        assert.ok(seam.delete(e), "wrong join rim");
        seamBend = Math.max(seamBend, angle(normal, normals[other]));
      } else if (added)
        internalBend = Math.max(internalBend, angle(normal, normals[other]));
      if (!added) continue;
      const x = sub(sites[j], sites[i]),
        y = sub(sites[l], sites[i]);
      minAngle = Math.min(minAngle, angle(x, y));
      minAltitude = Math.min(minAltitude, size / len(x));
    }
  }
  for (const [i, link] of vertices.entries()) {
    assert.ok(link.size >= 3, "orphan vertex or tiny fan");
    const first = link.keys().next().value!;
    let j = first;
    for (let k = 1; k <= link.size; k++) {
      assert.ok(vertices[j].has(i), "unpaired edge");
      j = link.get(j)!;
      assert.ok(
        j !== undefined && (j !== first || k === link.size),
        "split vertex link",
      );
    }
    assert.equal(j, first);
  }
  const flood = new Set([0]);
  for (const i of flood) for (const j of vertices[i].keys()) flood.add(j);
  assert.equal(flood.size, nv);
  assert.equal(nv - edges.size + nf, 2);
  assert.equal(seam.size, 0);
  assert.equal(seen.size, owners.size);
  assert.ok(volume > 0);
  assert.ok(
    minAngle >= 10 && minAltitude >= 0.004,
    "short or sliver facet " + minAngle + " " + minAltitude,
  );
  assert.ok(
    seamBend < 76 && internalBend < 90,
    "abrupt weld or basin slope " + seamBend + " " + internalBend,
  );
  return {
    v: nv,
    e: edges.size,
    f: nf,
    volume: volume * R ** 3,
    minAngle,
    minAltitudeR: minAltitude,
    seamBend,
    internalBend,
  };
}
function worldWinding(p: P, sample: V) {
  let sum = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const a = sub(read(p, m.index[i]), sample),
      b = sub(read(p, m.index[i + 1]), sample),
      c = sub(read(p, m.index[i + 2]), sample);
    const A = len(a),
      B = len(b),
      C = len(c);
    sum +=
      2 *
      Math.atan2(
        dot(a, cross(b, c)),
        A * B * C + dot(a, b) * C + dot(b, c) * A + dot(c, a) * B,
      );
  }
  return sum / (4 * Math.PI);
}
const winding = (p: P, at: V) => worldWinding(p, world(at));
function anatomy(p: P) {
  const q = (i: number) => locate(p, i);
  const basin = center(g.style[0].map(q)),
    heights: number[] = [],
    reaches: number[] = [];
  assert.ok(
    h(basin) > 0.418 &&
      h(basin) < 0.432 &&
      r(basin) > 0.004 &&
      r(basin) < 0.016,
    "fourth basin not low and offset",
  );
  assert.equal(g.lobes.length, 4);
  for (const [k, lobe] of g.lobes.entries()) {
    assert.equal(lobe.owner, ns + "ovary/lobe/" + k);
    assert.ok(
      lobe.crest.length >= 10 &&
        lobe.crest.every((i) => m.vertexOwners[i] === lobe.owner),
    );
    assert.equal(lobe.saddles.length, 2);
    const ridge = lobe.crest.map(q),
      peak = ridge.reduce((a, b) => (h(a) > h(b) ? a : b));
    const top = h(peak),
      reach = Math.max(...ridge.map(r)),
      saddle = Math.max(...lobe.saddles.flat().map((i) => h(q(i))));
    heights.push(top);
    reaches.push(reach);
    assert.ok(
      top > 0.62 &&
        top < 0.735 &&
        reach > 0.52 &&
        reach < 0.57 &&
        saddle < 0.485 &&
        top - saddle > 0.16,
      "fourth lobe is high, narrow or flattened",
    );
    assert.ok(
      top - h(basin) > 0.2,
      "style did not rise from the recessed basin",
    );
    const a = Math.atan2(dot(v, peak), dot(u, peak));
    assert.ok(
      Math.abs(winding(p, point(0.57, 0.39, a)) - 1) < 1e-9,
      "missing rounded lobe tissue",
    );
    assert.ok(
      Math.abs(winding(p, point(0.57, 0.39, a + Math.PI / 4))) < 1e-9,
      "interlobe saddle filled",
    );
  }
  assert.ok(
    spread(heights) > 0.065 && spread(reaches) > 0.02,
    "equalized fourth lobe profiles",
  );
  const shaft = g.style.map((row) => center(row.map(q))),
    offset = shaft.map(r);
  const max = Math.max(...offset),
    turn = offset.indexOf(max),
    end = offset.at(-1)!;
  assert.ok(
    max > 0.037 &&
      max < 0.049 &&
      end > 0.015 &&
      end < 0.025 &&
      max - end > 0.015 &&
      turn >= 6 &&
      turn < shaft.length - 6,
    "missing fourth style return",
  );
  assert.ok(
    dot(shaft[0], u) < -0.003 &&
      dot(shaft[turn], u) > 0.037 &&
      dot(shaft.at(-1)!, v) < -0.01,
    "lost offset or signed style sweep",
  );
  const tips = q(g.stigma.tip);
  assert.ok(
    h(tips) > 1.115 && h(tips) < 1.135 && r(tips) > 0.022 && r(tips) < 0.042,
    "not an included small stigma",
  );
  assert.ok(
    g.stigma.rings.every((row) =>
      row.every((i) => m.vertexOwners[i] === ns + "stigma" && r(q(i)) < 0.089),
    ),
  );
  assert.ok(
    Math.abs(winding(p, point(0.15)) - 1) < 1e-9,
    "retained receptacle missing",
  );
  assert.ok(Math.abs(winding(p, shaft[turn]) - 1) < 1e-9, "empty style center");

  const {
    clusters: [, , , third],
  } = borageFrames();
  const thirdUp = mul(third.basis[1], 1 / len(third.basis[1]));
  const thirdTip =
    dot(sub(read(p, m.thirdGynoecium.stigma.tip), third.position), thirdUp) / R;
  assert.ok(
    thirdTip - h(tips) > 0.1,
    "fourth not separately developed from third",
  );
  return {
    basinH: h(basin),
    heights,
    reaches,
    styleBow: max,
    bowHeight: h(shaft[turn]),
    bowEnd: end,
    tip: [h(tips), r(tips)],
  };
}

function trim(q: V[], at: number, above: boolean) {
  const inside = (x: number) => (above ? x >= at : x <= at);
  const a: V[] = [];
  for (let j = 0; j < q.length; j++) {
    const p = q[j],
      n = q[(j + 1) % q.length],
      ph = h(p),
      nh = h(n);
    if (inside(ph)) a.push(p);
    if (inside(ph) !== inside(nh))
      a.push(add(p, mul(sub(n, p), (at - ph) / (nh - ph))));
  }
  return a;
}
function air(p: P) {
  const vs = Array.from({ length: p.length / 3 }, (_, i) => locate(p, i));
  const bands: ClipBand[] = [
    [0.293, 0.33],
    [0.33, 0.39],
    [0.39, 0.525],
    [0.525, 0.74],
    [0.74, 0.82],
    [0.82, 1.17],
    [1.17, Infinity],
  ];
  const limit = [0.389, 0.5, 0.616, 0.68, 0.694, 0.699, 0.745];
  const organMaxLimit = [0.365, 0.505, 0.57, 0.57, 0.135, 0.135, 0];
  const old = Array<number>(bands.length).fill(Infinity),
    organ = Array<number>(bands.length).fill(0);
  for (let f = 0; f < m.faceIds.length; f++) {
    const q = corners(f).map((i) => vs[i]);
    const heights = q.map(h),
      low = Math.min(...heights),
      high = Math.max(...heights);
    for (const [k, [a, b]] of bands.entries()) {
      if (high < a || low > b) continue;
      const bottom = trim(q, a, true),
        clipped = Number.isFinite(b) ? trim(bottom, b, false) : bottom;
      if (!clipped.length) continue;
      if (fresh(f)) {
        assert.ok(k !== bands.length - 1, "axial passage filled above stigma");
        organ[k] = Math.max(organ[k], ...clipped.map(r));
      } else {
        const ray = radial(center(clipped));
        const n = mul(ray, 1 / len(ray));
        old[k] = Math.min(old[k], ...clipped.map((v) => dot(v, n)));
      }
    }
  }
  for (const [i, min] of old.entries()) {
    assert.ok(
      min > limit[i],
      "retained bowl/tube violates radial support in band " + i,
    );
    assert.ok(
      organ[i] <= organMaxLimit[i],
      "new tissue blocks bowl or annular air in band " + i,
    );
  }
  // Clip bounds apply to whole simplexes. Thus the connected annulus
  // .22–.60R and the cylinder r≤.15R above the tip are disjoint from
  // tissue. A zero winding witness identifies the void side.
  for (const hh of [0.82, 0.95, 1.1, 1.235, 1.76])
    for (const r of [0.22, 0.6])
      for (const a of [0.27, 2.7, 4.46])
        assert.ok(
          Math.abs(winding(p, point(hh, r, a))) < 1e-9,
          "annular winding is not air",
        );
  for (const hh of [1.17, 1.25, 1.48, 1.78, 4.2])
    for (const r of [0, 0.15])
      assert.ok(
        Math.abs(winding(p, point(hh, r, 0.86))) < 1e-9,
        "axial winding is not air",
      );
  return { inheritedSupport: old, organEnvelope: organ, airWitnesses: 40 };
}

test("the full fourth organ is one outward surface with well-conditioned facets and literal indexed seams", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(JSON.stringify({ type: p.constructor.name, ...body(p) }));
});
test("four distinct rounded crests, recessed offset basin and a returning included style leave a whole annular and axial air region", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({ type: p.constructor.name, ...anatomy(p), ...air(p) }),
    );
});
test("real altered shells with a reversed seam, missing curve or intrusive stigma are rejected", () => {
  const id = ns + "collar/f/seam/4",
    f = m.faceIds.indexOf(id);
  assert.ok(f >= 0);
  const upside = m.index.slice();
  [upside[3 * f + 1], upside[3 * f + 2]] = [
    upside[3 * f + 2],
    upside[3 * f + 1],
  ];
  assert.throws(
    () => body(m.position, upside),
    /repeated directed edge|wrong join rim|unpaired/,
  );
  const p = m.position;
  const straight = p.slice();
  for (const row of g.style.slice(1)) {
    const c = radial(center(row.map((i) => locate(p, i))));
    for (const i of row) straight.set(world(sub(locate(p, i), c)), 3 * i);
  }
  assert.throws(() => anatomy(straight), /missing fourth style return/);
  for (const original of [m.referencePosition, m.position]) {
    const plug = original.slice();
    plug.set(world(point(1.05, 0.41, 0.47)), 3 * g.stigma.tip);
    assert.throws(() => air(plug), /blocks bowl or annular air/);
    const high = original.slice();
    high.set(world(point(1.185, 0.08, 0.47)), 3 * g.stigma.tip);
    assert.throws(() => air(high), /axial passage filled/);
  }
});

test("the fourth addition preserves the third stigma, all five stamen tissue interiors and their earlier air corridor", (t) => {
  const start: V = [0.6, 0.22, 0.24],
    up: V = [0.719856043185605, -0.4599080275908032, 0.5198960311896037],
    across: V = [-0.665635355754274, -0.6697585672595123, 0.3291702215455802],
    out = cross(up, across);
  const thirdAt = (h: number, r = 0, a = 0) =>
    add(
      start,
      mul(
        add(
          mul(up, h),
          mul(add(mul(across, Math.cos(a)), mul(out, Math.sin(a))), r),
        ),
        R,
      ),
    );
  for (const p of [m.referencePosition, m.position]) {
    let upperFourth = -Infinity;
    for (const [i, id] of m.faceIds.entries())
      if (id.startsWith(ns))
        for (const j of corners(i))
          upperFourth = Math.max(upperFourth, p[3 * j + 2]);
    // Support for the complete enclosing third cylinder, including
    // preserved staminal windows, from h=.16 to 2.2R and r≤.75R.
    const bottomThird =
      start[2] +
      R *
        (Math.min(0.16 * up[2], 2.2 * up[2]) -
          0.75 * Math.hypot(across[2], out[2]));
    const gap = bottomThird - upperFourth;
    assert.ok(
      gap > 0.4,
      "new fourth body reaches third protected air and tissue",
    );
    const probe = (q: V, inside: number) => {
      assert.ok(
        Math.abs(worldWinding(p, q) - inside) < 1e-8,
        "wrong winding in preserved third anatomy",
      );
    };
    probe(thirdAt(0.16), 1);
    probe(center(m.thirdGynoecium.stigma.rings[2].map((i) => read(p, i))), 1);
    for (const h of [1.29, 1.57, 1.94, 2.05]) probe(thirdAt(h), 0);
    for (const [k, s] of m.thirdAndroecium.stamens.entries()) {
      const bearing = (k * 2 * Math.PI) / 5,
        window = bearing + Math.PI / 5;
      probe(center(s.filament[5].map((i) => read(p, i))), 1);
      probe(center(s.anther[9].map((i) => read(p, i))), 1);
      probe(thirdAt(1.09, 0.69, window), 0);
      probe(thirdAt(1.57, 0.68, window), 0);
      for (const h of [0.87, 1.235, 1.69])
        for (const r of [0.22, 0.6]) probe(thirdAt(h, r, bearing), 0);
    }
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        thirdAirTissueSeparation: gap,
        thirdWitnesses: 56,
      }),
    );
  }
});
