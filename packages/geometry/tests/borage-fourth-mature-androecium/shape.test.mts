import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthMatureAndroecium as build } from "../../src/borage/fourth-mature-androecium/index.mjs";

type V = [number, number, number];
type P = Float64Array | Float32Array;
const m = build(),
  stamens = m.fourthAndroecium.stamens;
const prefix = "borage-original/cluster/4/";
const ownerBase = prefix + "androecium/stamen/";
const center: V = [0.64, 0.09, -0.18],
  n: V = [0.64, -0.48, -0.6],
  u: V = [0.7593189305143975, 0.5146265818067299, 0.39823892710330705];
const R = 0.0085,
  rad = Math.PI / 180;
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const v = cross(n, u),
  norm = (q: V) => Math.hypot(...q);
const angle = (a: V, b: V) => Math.atan2(norm(cross(a, b)), dot(a, b)) / rad;
const z = (p: V) => p[2],
  r = (p: V) => Math.hypot(p[0], p[1]);
const ray = (a: number): V => [Math.cos(a), Math.sin(a), 0];
const polar = (h: number, r: number, a = 0): V => [
  r * Math.cos(a),
  r * Math.sin(a),
  h,
];
const point = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
function inFourthFrame(a: V): V {
  const q = mul(sub(a, center), 1 / R);
  return [dot(u, q), dot(v, q), dot(n, q)];
}
function local(p: P) {
  return Array.from({ length: p.length / 3 }, (_, i) =>
    inFourthFrame(point(p, i)),
  );
}
const world = (q: V) =>
  add(center, mul(add(mul(n, q[2]), add(mul(u, q[0]), mul(v, q[1]))), R));
const average = (x: V[]) => mul(x.reduce(add, [0, 0, 0]), 1 / x.length);
const spread = (x: number[]) => Math.max(...x) - Math.min(...x);
const fresh = (i: number) => m.faceIds[i].startsWith(ownerBase);
const tip = (i: number) => fresh(i) && m.faceIds[i].includes("/f/tip/");
const corners = (i: number) => Array.from(m.index.subarray(3 * i, 3 * i + 3));

function body(pos: V[], indices = m.index, labels = m.faceOwners) {
  const nv = pos.length,
    nf = m.faceIds.length;
  assert.equal(nv, m.vertexIds.length);
  assert.equal(indices.length, 3 * nf);
  assert.ok(nv <= 65535 && !indices.includes(65535));
  const edgeKey = (i: number, j: number) =>
    Math.min(i, j) * nv + Math.max(i, j);
  const edgeOf = new Map<number, number>(),
    normals: V[] = [];
  const links = Array.from({ length: nv }, () => new Map<number, number>());
  const membrane = new Set(
    stamens.flatMap((s) => s.rim.map((i, k) => edgeKey(i, s.rim[(k + 1) % 6]))),
  );
  const featureOwners = new Set(
    stamens.flatMap((s) => [s.filamentOwner, s.antherOwner]),
  );
  const seen = new Set<string>();
  let volume = 0,
    minAngle = 180,
    minAlt = Infinity,
    maxWeld = 0,
    maxFace = 0,
    maxTip = 0;
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(indices.subarray(3 * f, 3 * f + 3));
    assert.ok(ids.every((i) => i < nv) && new Set(ids).size === 3);
    const [a, b, c] = ids.map((i) => pos[i]),
      normal = cross(sub(b, a), sub(c, a)),
      size = norm(normal);
    assert.ok(size > 0 && Number.isFinite(size), "collapsed facet");
    normals.push(normal);
    volume += dot(a, cross(b, c)) / 6;
    const newPart = fresh(f);
    if (newPart) {
      assert.ok(
        featureOwners.has(labels[f]) &&
          m.faceIds[f].startsWith(labels[f] + "/f/"),
        "wrong fourth organ owner",
      );
      const k = Number(labels[f].split("/")[5]),
        part = stamens[k];
      assert.ok(
        ids.every(
          (i) =>
            part.rim.includes(i) ||
            m.vertexOwners[i] === part.filamentOwner ||
            m.vertexOwners[i] === part.antherOwner,
        ),
        "nonlocal site reused",
      );
      seen.add(labels[f]);
    }
    for (const [k, i] of ids.entries()) {
      const j = ids[(k + 1) % 3],
        q = ids[(k + 2) % 3];
      assert.ok(!links[i].has(j), "repeated directed edge");
      links[i].set(j, q);
      const e = edgeKey(i, j),
        other = edgeOf.get(e);
      if (other === undefined) edgeOf.set(e, f);
      else if (newPart !== fresh(other)) {
        assert.ok(membrane.delete(e), "wrong fourth root edge");
        maxWeld = Math.max(maxWeld, angle(normal, normals[other]));
      } else if (newPart) {
        if (tip(f) || tip(other))
          maxTip = Math.max(maxTip, angle(normal, normals[other]));
        else maxFace = Math.max(maxFace, angle(normal, normals[other]));
      }
      if (!newPart) continue;
      const x = sub(pos[j], pos[i]),
        y = sub(pos[q], pos[i]);
      minAngle = Math.min(minAngle, angle(x, y));
      minAlt = Math.min(minAlt, size / norm(x));
    }
  }
  for (const [i, ring] of links.entries()) {
    assert.ok(ring.size >= 3, "orphan or small vertex link");
    const start = ring.keys().next().value!;
    let j = start;
    for (let a = 1; a <= ring.size; a++) {
      assert.ok(links[j].has(i), "unpaired edge");
      j = ring.get(j)!;
      assert.ok(
        j !== undefined && (j !== start || a === ring.size),
        "split link",
      );
    }
    assert.equal(j, start);
  }
  const reached = new Set([0]);
  for (const i of reached) for (const j of links[i].keys()) reached.add(j);
  assert.equal(reached.size, nv);
  assert.equal(nv - edgeOf.size + nf, 2);
  assert.equal(membrane.size, 0);
  assert.equal(seen.size, 10);
  assert.ok(volume > 0);
  assert.ok(minAngle > 10 && minAlt > 0.003, "fourth triangle sliver/altitude");
  assert.ok(
    maxWeld < 65 && maxFace < 84 && maxTip < 54,
    "folded fourth stamen joint",
  );
  return {
    v: nv,
    e: edgeOf.size,
    f: nf,
    volume: volume * R ** 3,
    minAngle,
    minAltitude: minAlt * R,
    maxWeld,
    maxFace,
    maxTip,
  };
}

function morphology(q: V[]) {
  const heights: number[] = [],
    reaches: number[] = [],
    widths: number[] = [],
    rotations: number[] = [],
    minCreases: number[] = [],
    shoulderDifferences: number[] = [];
  const returns = stamens.map((s, k) => {
    assert.equal(s.filament.length, 11);
    assert.equal(s.anther.length, 22);
    const a = (2 * Math.PI * k) / 5,
      d = ray(a),
      side = ray(a + Math.PI / 2);
    const footprint = s.filament
      .map((row) => average(row.map((i) => q[i])))
      .map(r);
    const mid = Math.max(...footprint.slice(5, -1)),
      edge = footprint.at(-1)!;
    assert.ok(
      footprint[0] > 0.681 &&
        footprint[4] < 0.64 &&
        mid - footprint[4] > 0.023 &&
        mid - edge > 0.0115 &&
        edge > 0.644 &&
        edge < 0.652,
      "fourth filament lost its inward/outward/return sweep",
    );
    const b = q[s.apex],
      height = z(b),
      reach = r(b),
      yaw = Math.atan2(dot(b, side), dot(b, d)) / rad;
    assert.ok(
      height > 1.55 &&
        height < 1.76 &&
        reach > 0.619 &&
        reach < 0.65 &&
        Math.abs(yaw) < 2.0,
      "fourth included apex outside its own profile",
    );
    heights.push(height);
    reaches.push(reach);
    rotations.push(yaw);
    const rows = s.anther.map((row) => row.map((i) => q[i]));
    widths.push(
      Math.max(...rows.map((row) => Math.abs(dot(sub(row[3], row[9]), side)))),
    );
    const pair = rows
      .slice(4, 11)
      .map((row) => {
        const c = average(row),
          near = ray(Math.atan2(c[1], c[0]));
        return [dot(near, sub(row[5], row[6])), dot(near, sub(row[7], row[6]))];
      })
      .reduce((a, b) => (Math.min(...a) > Math.min(...b) ? a : b));
    const small = Math.min(...pair),
      skew = Math.abs(pair[0] - pair[1]);
    assert.ok(
      small > 0.0035 && skew > 0.002,
      "paired anther crest or intercrest groove flattened",
    );
    minCreases.push(small);
    shoulderDifferences.push(skew);
    assert.ok(
      s.filament.flat().every((i) => m.vertexOwners[i] === s.filamentOwner) &&
        s.anther.flat().every((i) => m.vertexOwners[i] === s.antherOwner) &&
        m.vertexOwners[s.apex] === s.antherOwner,
      "fourth tissue owner changed",
    );
    return { inset: footprint[4], bulge: mid, receded: edge };
  });
  assert.ok(
    spread(heights) > 0.16 &&
      spread(reaches) > 0.022 &&
      spread(widths) > 0.022 &&
      Math.min(...rotations) < -1.5 &&
      Math.max(...rotations) > 1.5,
    "cloned fourth anther shape",
  );
  assert.ok(widths.every((x) => x > 0.105 && x < 0.136));
  return {
    heights,
    reaches,
    widths,
    rotations,
    minCreases,
    shoulderDifferences,
    returns,
  };
}

function trim(q: V[], h: number, above: boolean) {
  const inside = (x: V) => (above ? x[2] >= h : x[2] <= h);
  return q.flatMap((x, i) => {
    const y = q[(i + 1) % q.length],
      inX = inside(x),
      inY = inside(y),
      next = inX ? [x] : [];
    if (inX !== inY)
      next.push(add(x, mul(sub(y, x), (h - x[2]) / (y[2] - x[2]))));
    return next;
  });
}
function airGuard(q: V[]) {
  const bands = [
    [0.84, 0.975],
    [0.975, 1.1],
    [1.1, 1.17],
    [1.17, 1.222],
    [1.222, 1.8],
  ];
  const oldLimit = [0.7, 0.715, 0.741, 0.747, 0.75];
  const stamenMaxes = [0.687, 0.69, 0.677, 0.68, 0.699];
  const oldWall = Array<number>(bands.length).fill(Infinity),
    inside = Array<number>(bands.length).fill(0);
  let support = Infinity,
    wedge = 0,
    aboveGyn = 0,
    gynHeight = 0,
    aboveWall = Infinity,
    upperWall = Infinity;
  for (const [f, id] of m.faceIds.entries()) {
    const ids = corners(f),
      tri = ids.map((i) => q[i]);
    let kind: "stamen" | "gyn" | "wall";
    if (fresh(f)) {
      kind = "stamen";
      const k = Number(id.split("/")[5]),
        a = (2 * Math.PI * k) / 5,
        d = ray(a),
        side = ray(a + Math.PI / 2);
      for (const p of tri) {
        const w = dot(p, d);
        support = Math.min(support, w);
        wedge = Math.max(wedge, Math.abs(Math.atan2(dot(p, side), w)) / rad);
        assert.ok(p[2] > 0.8399, "new fourth organ went behind its root");
      }
    } else kind = id.startsWith(prefix + "gynoecium/") ? "gyn" : "wall";
    const ceiling = Math.max(...tri.map(z)),
      floor = Math.min(...tri.map(z));
    const hull = (band: number[]) =>
      trim(trim(tri, band[0], true), band[1], false);
    const projection = (poly: V[]) => {
      const c = average(poly),
        d = ray(Math.atan2(c[1], c[0]));
      return Math.min(...poly.map((v) => dot(d, v)));
    };
    if (ceiling >= 0.82 && kind !== "stamen") {
      if (kind === "gyn") {
        const poly = trim(tri, 0.82, true);
        if (poly.length) aboveGyn = Math.max(aboveGyn, ...poly.map(r));
        gynHeight = Math.max(gynHeight, ceiling);
      } else {
        const poly = trim(tri, 0.82, true);
        if (poly.length) aboveWall = Math.min(aboveWall, projection(poly));
        const high = trim(tri, 1.17, true);
        if (high.length) upperWall = Math.min(upperWall, projection(high));
      }
    }
    // A hybrid (actual seam) triangle contains retained casing vertices;
    // compare against casing clearance only on fully new faces.
    const full =
      kind === "stamen" &&
      ids.every((i) => m.vertexOwners[i].startsWith(ownerBase));
    if (!full && kind !== "wall") continue;
    for (const [i, band] of bands.entries()) {
      if (ceiling < band[0] || floor > band[1]) continue;
      const poly = hull(band);
      if (!poly.length) continue;
      if (full) inside[i] = Math.max(inside[i], ...poly.map(r));
      else oldWall[i] = Math.min(oldWall[i], projection(poly));
    }
  }
  assert.ok(
    support > 0.605 && wedge < 7.55,
    "new stamen enters inner air or a reserved angular window",
  );
  assert.ok(
    aboveGyn > 0 &&
      aboveGyn < 0.087 &&
      gynHeight < 1.135 &&
      aboveWall > 0.699 &&
      upperWall > 0.746,
    "old fourth wall or stigma envelope changed",
  );
  for (let i = 0; i < bands.length; i++) {
    assert.ok(
      oldWall[i] > oldLimit[i] &&
        inside[i] < stamenMaxes[i] &&
        oldWall[i] - inside[i] > 0.012,
      "stamen meets the old fourth casing in band " + i,
    );
  }
  const gap = 2 * support * Math.sin((36 - wedge) * rad);
  assert.ok(
    gap > 0.56 && support - aboveGyn > 0.52,
    "interstamen or style gap too small",
  );
  return {
    support,
    wedge,
    aboveGyn,
    gynHeight,
    aboveWall,
    upperWall,
    oldWall,
    newEnvelope: inside,
    betweenStamens: gap,
    styleClearance: support - aboveGyn,
  };
}

function wind(p: V[], q: V) {
  let result = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const a = sub(p[m.index[i]], q),
      b = sub(p[m.index[i + 1]], q),
      c = sub(p[m.index[i + 2]], q);
    const l = norm(a),
      r = norm(b),
      s = norm(c);
    result +=
      2 *
      Math.atan2(
        dot(a, cross(b, c)),
        l * r * s + dot(a, b) * s + dot(b, c) * l + dot(c, a) * r,
      );
  }
  return result / (4 * Math.PI);
}
test("one indexed outward shell retains five distinct roots and has no slivers or folded seams", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({ type: p.constructor.name, ...body(local(p)) }),
    );
});
test("each fourth stamen has a real S-shaped return and a distinct shoulder with two rounded unequally raised crests", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({ type: p.constructor.name, ...morphology(local(p)) }),
    );
});
test("whole-tissue support and signed windings prove fourth annulus, axial bore and interstamen windows remain air", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const q = local(p),
      report = airGuard(q);
    let tissue = 0,
      air = 0;
    const probe = (at: V, inside: number) => {
      assert.ok(
        Math.abs(wind(q, at) - inside) < 1e-8,
        "wrong fourth winding at " + at,
      );
      if (inside) tissue++;
      else air++;
    };
    probe(polar(0.15, 0), 1);
    probe(average(m.fourthGynoecium.stigma.rings[2].map((i) => q[i])), 1);
    for (const h of [1.17, 1.28, 1.43, 1.76, 2.8])
      for (const r of [0, 0.15]) probe(polar(h, r, 0.77), 0);
    for (const [k, s] of stamens.entries()) {
      const a = (2 * Math.PI * k) / 5,
        window = a + Math.PI / 5;
      for (const j of [4, 7]) probe(average(s.filament[j].map((i) => q[i])), 1);
      for (const j of [6, 14]) probe(average(s.anther[j].map((i) => q[i])), 1);
      for (const h of [0.82, 0.91, 1.07, 1.235, 1.56, 1.76])
        for (const r of [0.22, 0.6]) probe(polar(h, r, a), 0);
      for (const h of [1.06, 1.24, 1.57, 1.71])
        probe(polar(h, 0.68, window), 0);
    }
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        ...report,
        tissueWitnesses: tissue,
        airWitnesses: air,
      }),
    );
  }
});
test("genuine inward tip, flipped edge, ownership, cloned height and missing ridge mutations are detected", () => {
  const p = m.position,
    s = stamens[2],
    f = m.faceIds.indexOf(s.filamentOwner + "/f/return/0/2");
  assert.ok(f >= 0);
  const crossed = m.index.slice();
  [crossed[3 * f], crossed[3 * f + 1]] = [crossed[3 * f + 1], crossed[3 * f]];
  assert.throws(
    () => body(local(p), crossed),
    /repeated|wrong fourth root|unpaired/,
  );
  // Small real displacement at an anther cheek makes a harmful fold
  // while maintaining a manifold, positive facet areas and valid labels.
  // The fold-specific gate, not a degenerate triangle, must catch it.
  for (const p of [m.referencePosition, m.position]) {
    const fold = p.slice(),
      q = local(p),
      i = stamens[1].anther[8][6];
    fold.set(world(sub(q[i], mul(ray((2 * Math.PI) / 5), 0.004))), 3 * i);
    assert.throws(() => body(local(fold)), /folded fourth stamen joint/);
  }
  const owners = m.faceOwners.slice();
  owners[f] = stamens[1].filamentOwner;
  assert.throws(
    () => body(local(p), m.index, owners),
    /wrong fourth organ owner/,
  );
  const widened = p.slice();
  widened.set(world(polar(1.66, 0.42, (4 * Math.PI) / 5)), 3 * s.apex);
  assert.throws(() => airGuard(local(widened)), /inner air/);
  const sameHeight = local(p);
  for (const s of stamens) sameHeight[s.apex][2] = 1.64;
  assert.throws(() => morphology(sameHeight), /cloned/);
  const ridge = local(p),
    b = stamens[0];
  for (const row of b.anther) {
    const c = average(row.map((i) => ridge[i])),
      a = ray(Math.atan2(c[1], c[0])),
      i = row[5];
    ridge[i] = sub(
      ridge[i],
      mul(a, dot(sub(ridge[i], ridge[row[6]]), a) + 0.001),
    );
  }
  assert.throws(() => morphology(ridge), /crest/);
});

test("the actual third cups, notch air, interstamen windows and annulus survive the fourth mature addition", (t) => {
  const O3: V = [0.6, 0.22, 0.24],
    N3: V = [0.719856043185605, -0.4599080275908032, 0.5198960311896037],
    U3: V = [-0.665635355754274, -0.6697585672595123, 0.3291702215455802],
    V3 = cross(N3, U3);
  const thirdAt = (h: number, r = 0, a = 0) =>
    add(
      O3,
      mul(
        add(
          mul(N3, h),
          mul(add(mul(U3, Math.cos(a)), mul(V3, Math.sin(a))), r),
        ),
        R,
      ),
    );
  for (const p of [m.referencePosition, m.position]) {
    const q = local(p);
    let Z4 = -Infinity,
      tissue = 0,
      air = 0;
    for (const [i, id] of m.faceIds.entries())
      if (id.startsWith(ownerBase))
        for (const j of corners(i)) Z4 = Math.max(Z4, p[3 * j + 2]);
    // Certified enclosing cylinder for all probed prior third cells,
    // including actual flap surfaces and the spaces above cup roofs.
    // Hull support at vertices extends across every fourth triangle.
    const Z3 = O3[2] + R * (0.16 * N3[2] - 0.9 * Math.hypot(U3[2], V3[2]));
    const gap = Z3 - Z4;
    assert.ok(
      gap > 0.41,
      "fourth stamen approaches the actual third cupped airway",
    );
    const check = (world: V, w: number) => {
      assert.ok(
        Math.abs(wind(q, inFourthFrame(world)) - w) < 1e-8,
        "wrong composed third winding at " + world,
      );
      if (w) tissue++;
      else air++;
    };
    check(thirdAt(0.16), 1);
    check(average(m.thirdGynoecium.stigma.rings[2].map((i) => point(p, i))), 1);
    for (const h of [1.29, 1.6, 2.05]) check(thirdAt(h), 0);
    for (const [k, flap] of m.thirdFaucalScales.entries()) {
      const a = ((k + 0.5) * 2 * Math.PI) / 5;
      for (const row of [5, 10]) {
        const top = point(p, flap.top[row][3]),
          back = point(p, flap.back[row][3]);
        check(average([top, back]), 1);
        check(add(top, mul(N3, 0.019 * R)), 0);
      }
      check(
        average(m.thirdAndroecium.stamens[k].anther[9].map((i) => point(p, i))),
        1,
      );
      check(thirdAt(1.09, 0.69, a), 0);
      check(thirdAt(1.57, 0.68, a), 0);
      for (const h of [0.88, 1.19, 1.49])
        for (const r of [0.22, 0.41, 0.6]) check(thirdAt(h, r, a), 0);
    }
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        thirdCuppedAirGap: gap,
        thirdTissueWitnesses: tissue,
        thirdAirWitnesses: air,
      }),
    );
  }
});
