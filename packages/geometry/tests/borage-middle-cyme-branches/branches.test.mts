import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageSecondMatureFaucalScales } from "../../src/borage/second-mature-faucal-scales/index.mjs";
import { buildBorageMiddleCymeBranches } from "../../src/borage/middle-cyme-branches/index.mjs";
import { openMiddleContinuation } from "../../src/borage/middle-cyme-branches/transplant.mjs";

type M = ReturnType<typeof buildBorageMiddleCymeBranches>;
type P = Float32Array | Float64Array;
type V = [number, number, number];
type Section = { ring: number[]; distance: number };
const prior = buildBorageSecondMatureFaucalScales();
const { axis, pedicels, clusters } = borageFrames();
const stems = pedicels.slice(2, 4),
  tips = clusters.slice(3, 5);
const origin = axis.points[3],
  distal = axis.points[6];
const capSlot = 1992,
  begin = 18802,
  endFace = 18826;
const faceLimit = prior.faceIds.length - 24,
  vertexLimit = prior.vertexIds.length;
const rim = Array.from({ length: 24 }, (_, i) => 7710 + i);
const oldCenterId = axis.id + "/v/cap/distal-continuation";
const newCenterId = axis.id + "/v/cap/middle-continuation";
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, d: number): V => [a[0] * d, a[1] * d, a[2] * d];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (v: V) => Math.hypot(...v),
  unit = (v: V) => mul(v, 1 / len(v));
const xyz = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const average = (p: P, r: number[]) =>
  mul(
    r.reduce<V>((a, i) => add(a, xyz(p, i)), [0, 0, 0]),
    1 / r.length,
  );
const n = unit(
  rim.reduce<V>(
    (s, i, k) =>
      add(
        s,
        cross(
          sub(xyz(prior.referencePosition, i), origin),
          sub(xyz(prior.referencePosition, rim[(k + 1) % rim.length]), origin),
        ),
      ),
    [0, 0, 0],
  ),
);

const H = (p: V) => dot(sub(p, origin), n);
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);

function preserve(m: M) {
  assert.equal(m.vertexIds[capSlot], newCenterId);
  assert.equal(m.vertexIds.includes(oldCenterId), false);
  assert.equal(m.ports.continuation.center, capSlot);
  assert.deepEqual(m.middleCyme.proximalRim, rim);
  for (const k of ["position", "referencePosition"] as const) {
    assert.deepEqual(
      m[k].subarray(0, 3 * capSlot),
      prior[k].subarray(0, 3 * capSlot),
    );
    assert.deepEqual(
      m[k].subarray(3 * (capSlot + 1), 3 * vertexLimit),
      prior[k].subarray(3 * (capSlot + 1)),
    );
  }
  assert.deepEqual(m.vertexOwners.slice(0, vertexLimit), prior.vertexOwners);
  assert.deepEqual(
    m.vertexIds.slice(0, capSlot),
    prior.vertexIds.slice(0, capSlot),
  );
  assert.deepEqual(
    m.vertexIds.slice(capSlot + 1, vertexLimit),
    prior.vertexIds.slice(capSlot + 1),
  );
  assert.deepEqual(
    m.index.subarray(0, 3 * faceLimit),
    new Uint16Array([
      ...prior.index.subarray(0, 3 * begin),
      ...prior.index.subarray(3 * endFace),
    ]),
  );
  for (const k of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(m[k].slice(0, faceLimit), [
      ...prior[k].slice(0, begin),
      ...prior[k].slice(endFace),
    ]);
  assert.ok(
    m.faceIds.every(
      (id) => !id.startsWith(axis.id + "/f/cap/distal-continuation/"),
    ),
    "old middle continuation cap retained",
  );
  assert.deepEqual(m.ports.base, prior.ports.base);
  for (const k of Object.keys(prior) as (keyof typeof prior)[])
    if (
      ![
        "ports",
        "position",
        "referencePosition",
        "index",
        "vertexIds",
        "vertexOwners",
        "faceIds",
        "faceOwners",
      ].includes(k)
    )
      assert.deepEqual(m[k], prior[k], "retained metadata changed: " + k);
}

test("exactly the obsolete continuation proof fan is replaced and every survivor and old descriptor is untouched", () => {
  const m = buildBorageMiddleCymeBranches();
  preserve(m);
  assert.ok(
    m.index instanceof Uint16Array &&
      m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageMiddleCymeBranches(), m);
});

test("reversed old proof fan, displaced rim and latent obsolete cap are rejected", () => {
  const a = buildBorageSecondMatureFaucalScales();
  a.position[3 * rim[12]] += 0.0002;
  assert.throws(() => openMiddleContinuation(a), /middle continuation rim/);
  const b = buildBorageSecondMatureFaucalScales();
  b.referencePosition[3 * rim[1]] += 0.0001;
  b.position[3 * rim[1]] = b.referencePosition[3 * rim[1]];
  assert.throws(() => openMiddleContinuation(b), /middle continuation rim/);
  const e = buildBorageSecondMatureFaucalScales(),
    i = 3 * begin;
  [e.index[i + 1], e.index[i + 2]] = [e.index[i + 2], e.index[i + 1]];
  assert.throws(() => openMiddleContinuation(e), /middle continuation cap/);
  const m = buildBorageMiddleCymeBranches();
  m.index = new Uint16Array([...m.index, ...prior.index.subarray(i, i + 3)]);
  m.faceIds.push(prior.faceIds[begin]);
  m.faceOwners.push(prior.faceOwners[begin]);
  assert.throws(() => preserve(m), /old middle continuation cap retained/);
});

function verifyCurves(m: M, p: P) {
  const tol = p instanceof Float32Array ? 6e-8 : 3e-13;
  const near = (a: V, b: V, label: string) =>
    assert.ok(len(sub(a, b)) < tol, label);
  const axisTs = [0.375, 0.46, 0.5, 0.625, 0.63, 0.75],
    src = [
      origin,
      stems[0].points[0],
      axis.points[4],
      axis.points[5],
      stems[1].points[0],
      distal,
    ];
  assert.deepEqual(m.middleCyme.shaft.knots, axisTs);
  const spans = m.middleCyme.shaft.spans;
  assert.equal(spans.length, src.length - 1);
  function verifySpans(
    spans: V[][],
    points: V[],
    steps: number[],
    initial: V,
    terminal?: V,
  ) {
    assert.equal(spans.length, points.length - 1);
    for (const [j, s] of spans.entries()) {
      near(s[0], points[j], "wrong starting knot");
      near(s[3], points[j + 1], "wrong ending knot");
      if (j > 0) {
        const t = spans[j - 1];
        near(
          mul(sub(t[3], t[2]), 1 / (steps[j] - steps[j - 1])),
          mul(sub(s[1], s[0]), 1 / (steps[j + 1] - steps[j])),
          "discontinuous authored knot velocity",
        );
      }
    }
    near(
      unit(sub(spans[0][1], spans[0][0])),
      initial,
      "wrong departure tangent",
    );
    const last = spans[spans.length - 1];
    if (terminal)
      near(unit(sub(last[3], last[2])), terminal, "wrong arrival tangent");
  }
  verifySpans(spans, src, axisTs, n);
  for (const q of spans.flat()) {
    assert.ok(
      H(q) >= -1e-14 && H(q) < 0.189,
      "axis controls leave forward hull",
    );
    assert.ok(
      q[2] >= 0.03889 && q[2] <= 0.055005,
      "axis controls leave source z hull",
    );
  }
  near(
    average(p, m.ports.continuation.rim),
    distal,
    "continuation ring shifted off .75",
  );
  near(
    xyz(p, m.ports.continuation.center),
    distal,
    "continuation cap shifted off .75",
  );
  for (const i of m.ports.continuation.rim)
    assert.ok(Math.abs(len(sub(xyz(p, i), distal)) - 0.012) < tol);
  const basisNear = unit(sub(average(p, m.middleCyme.firstAxisRing), origin));
  assert.ok(dot(basisNear, n) > 0.99, "lost proximal ring tangent");
  const mouth = new Set(m.middleCyme.branches.flatMap((b) => b.mouth));
  // The aperture charts redistribute circumferential sampling, so a
  // ring's arithmetic mean isn't its center. Check every undisplaced
  // sample against the exact source-centered circle and local tangent.
  for (const [k, t] of axisTs.entries()) {
    const section = m.middleCyme.shaft.rings.find((r) => r.t === t);
    assert.ok(section, "missing exact source shaft station: " + t);
    const ring = section.ring.filter((i) => i >= 0 && !mouth.has(i));
    assert.ok(ring.length >= 15, "lost source-centered shaft chart");
    const tangent = k === 0 ? n : unit(sub(spans[k - 1][3], spans[k - 1][2]));
    for (const i of ring) {
      const q = sub(xyz(p, i), src[k]);
      assert.ok(
        Math.abs(len(q) - (0.024 - 0.016 * t)) < tol &&
          Math.abs(dot(q, tangent)) < tol,
        "actual shaft sample shifted off source-center plane at " + t,
      );
    }
  }
  assert.equal(m.middleCyme.branches.length, 2);
  for (const [k, b] of m.middleCyme.branches.entries()) {
    const s = stems[k],
      tip = tips[k],
      port = k === 0 ? m.ports.third : m.ports.fourth;
    const [root, p1, p2, end] = s.points,
      d = unit(sub(p1, root)),
      n = unit(tip.basis[1]);
    const start = add(root, mul(d, 0.06));
    assert.equal(b.tipClusterId, tip.id);
    assert.equal(b.branchId, s.id);
    assert.equal(b.collarId, "borage-fork/collar/0-" + (3 + k));
    assert.deepEqual(b.root, { axisT: s.axisT, position: root });
    assert.deepEqual(b.publicPoints, s.points);
    assert.equal(b.mouth.length, 24);
    assert.equal(b.throat.length, 24);
    const arc = b.mouth.map((i) => xyz(p, i));
    assert.ok(
      len(sub(arc[0], arc[12])) > 0.0246,
      "mouth transverse aperture pinched",
    );
    assert.ok(
      len(sub(arc[6], arc[18])) > 0.024,
      "mouth axial aperture pinched",
    );
    for (const i of [0, 12])
      assert.ok(
        Math.abs(len(sub(arc[i], root)) - (0.024 - 0.016 * s.axisT)) < tol,
      );
    near(
      average(p, b.throat),
      start,
      "actual throat departed from wrong source root",
    );
    const steps = [0];
    for (const [i, q] of [p1, p2, end].entries())
      steps.push(steps[i] + len(sub(q, [start, p1, p2][i])));
    verifySpans(b.spans, [start, p1, p2, end], steps, d, n);
    for (const q of b.spans.flat())
      if (k === 0)
        assert.ok(
          q[2] >= 0.090537718 && H(q) > 0.14165,
          "third exposed curve escapes hull",
        );
      else
        assert.ok(
          q[2] <= 0.003046275 && H(q) > 0.20331,
          "fourth exposed curve escapes hull",
        );
    const [p1Ring, p2Ring] = b.landmarks;
    near(average(p, p1Ring), p1, "actual first authored control skipped");
    near(average(p, p2Ring), p2, "actual second authored control skipped");
    near(average(p, port.rim), end, "actual tip endpoint shifted");
    near(xyz(p, port.center), end, "cap proof center shifted");
    for (const i of port.rim) {
      const q = sub(xyz(p, i), end);
      assert.ok(
        Math.abs(len(q) - 0.0085) < tol && Math.abs(dot(q, n)) < tol,
        "wrong actual arrival basis or radius",
      );
    }
    const check = (s0: Section) => {
      const ctr = average(p, s0.ring),
        r = 0.012 - ((0.012 - 0.0085) * s0.distance) / steps[3];
      assert.ok(s0.ring.length === 24);
      for (const i of s0.ring)
        assert.ok(
          Math.abs(len(sub(xyz(p, i), ctr)) - r) < tol,
          "wrong actual tapered shaft radius",
        );
    };
    check({ ring: b.throat, distance: 0 });
    b.rings.forEach(check);
  }
}

function envelope(m: M, p: P) {
  const boundary = new Set(rim);
  let oldH = -Infinity,
    newH = Infinity,
    shaftZMin = Infinity,
    shaftZMax = -Infinity;
  let thirdZMin = Infinity,
    fourthZMax = -Infinity,
    thirdCollarMaxX = -Infinity,
    fourthCollarMinX = Infinity,
    thirdCollarMinZ = Infinity,
    fourthCollarMaxZ = -Infinity;
  for (let i = 0; i < vertexLimit; i++) {
    if (i === capSlot) continue;
    const w = H(xyz(p, i));
    if (boundary.has(i))
      assert.ok(Math.abs(w) < 3e-8, "old rim plane mismatch");
    else oldH = Math.max(oldH, w);
  }
  assert.ok(oldH < -0.0082549, "old preflight support changed");
  for (let i = faceLimit; i < m.faceIds.length; i++) {
    const owner = m.faceOwners[i];
    for (let j = 0; j < 3; j++) {
      const q = m.index[3 * i + j],
        [x, , z] = xyz(p, q);
      if (!boundary.has(q)) newH = Math.min(newH, H(xyz(p, q)));
      if (owner === axis.id) {
        shaftZMin = Math.min(shaftZMin, z);
        shaftZMax = Math.max(shaftZMax, z);
      } else if (owner === stems[0].id) thirdZMin = Math.min(thirdZMin, z);
      else if (owner === stems[1].id) fourthZMax = Math.max(fourthZMax, z);
      else if (owner === "borage-fork/collar/0-3") {
        thirdCollarMaxX = Math.max(thirdCollarMaxX, x);
        thirdCollarMinZ = Math.min(thirdCollarMinZ, z);
      } else if (owner === "borage-fork/collar/0-4") {
        fourthCollarMinX = Math.min(fourthCollarMinX, x);
        fourthCollarMaxZ = Math.max(fourthCollarMaxZ, z);
      } else assert.fail("unknown middle owner");
    }
  }
  assert.ok(newH > 0.0003, "middle support envelope crosses old shell");
  assert.ok(
    shaftZMin >= 0.02089 && shaftZMax <= 0.073004,
    "shaft leaves certified z corridor",
  );
  assert.ok(
    thirdZMin >= 0.0785376 && fourthZMax <= 0.0150464,
    "exposed branches leave disjoint z corridors",
  );
  assert.ok(
    thirdCollarMaxX <= 0.465 && fourthCollarMinX >= 0.485,
    "two collars lose x separation",
  );
  assert.ok(
    thirdCollarMinZ >= 0.02 && fourthCollarMaxZ <= 0.074,
    "collars crowd opposite exposed branches",
  );
  const branchGap = Math.min(
    fourthCollarMinX - thirdCollarMaxX,
    thirdZMin - fourthZMax,
    thirdZMin - fourthCollarMaxZ,
    thirdCollarMinZ - fourthZMax,
  );
  const exposedAxisGap = Math.min(
    thirdZMin - shaftZMax,
    shaftZMin - fourthZMax,
  );
  assert.ok(
    branchGap > 0.004 && exposedAxisGap > 0.004,
    "whole-branch separation gap collapsed",
  );
  return {
    branchGap,
    exposedAxisGap,
    oldH,
    newH,
    shaftZMin,
    shaftZMax,
    thirdZMin,
    fourthZMax,
    thirdCollarMaxX,
    fourthCollarMinX,
    thirdCollarMinZ,
    fourthCollarMaxZ,
  };
}

function verifyThroats(m: M, p: P) {
  return stems.map(({ points: [root, p1] }) => {
    const d = unit(sub(p1, root)),
      start = add(root, mul(d, 0.06)),
      mid = add(root, mul(d, 0.03));
    let min = Infinity,
      winding = 0;
    for (let i = 0; i < m.index.length; i += 3) {
      const a = xyz(p, m.index[i]),
        b = xyz(p, m.index[i + 1]),
        c = xyz(p, m.index[i + 2]);
      const u = sub(a, mid),
        v = sub(b, mid),
        w = sub(c, mid),
        x = len(u),
        y = len(v),
        z = len(w);
      winding +=
        2 *
        Math.atan2(
          dot(u, cross(v, w)),
          x * y * z + dot(u, v) * z + dot(u, w) * y + dot(v, w) * x,
        );
      const ctr = sub(mul(add(add(a, b), c), 1 / 3), root);
      const options = [
        ctr,
        sub(ctr, mul(d, dot(ctr, d))),
        sub(ctr, mul(d, 0.06)),
        n,
        mul(n, -1),
      ];
      let separation = -Infinity;
      for (const q of options)
        if (len(q) > 0) {
          const t = unit(q);
          separation = Math.max(
            separation,
            Math.min(dot(a, t), dot(b, t), dot(c, t)) -
              Math.max(dot(root, t), dot(start, t)),
          );
        }
      min = Math.min(min, separation);
    }
    assert.ok(min > 0.009, "middle throat is pinched: " + min);
    assert.ok(
      Math.abs(winding / (4 * Math.PI) - 1) < 1e-9,
      "middle throat lacks a material interior",
    );
    return min;
  });
}
function topology(m: M, p: P) {
  const nv = p.length / 3,
    nf = m.index.length / 3;
  assert.equal(m.vertexIds.length, nv);
  assert.equal(m.vertexOwners.length, nv);
  assert.equal(m.faceIds.length, nf);
  assert.equal(m.faceOwners.length, nf);
  assert.equal(new Set(m.vertexIds).size, nv);
  assert.equal(new Set(m.faceIds).size, nf);
  const ringEdges = (r: number[]) =>
    new Set(r.map((i, k) => edge(i, r[(k + 1) % r.length])));
  const junction = ringEdges(rim);
  const pair = (a: string, b: string) => [a, b].sort().join("|");
  const seams = new Map(
    m.middleCyme.branches.flatMap(
      (b) =>
        [
          [pair(axis.id, b.collarId), ringEdges(b.mouth)],
          [pair(b.branchId, b.collarId), ringEdges(b.throat)],
        ] as const,
    ),
  );
  const authoredOwners = new Set([
    axis.id,
    ...m.middleCyme.branches.flatMap((b) => [b.branchId, b.collarId]),
  ]);
  const inc = new Map<string, number>(),
    links = Array.from({ length: nv }, () => new Map<number, number>());
  const normals = new Map<string, V>();
  let minAngle = 180,
    minAlt = Infinity,
    volume6 = 0,
    seamBend = 0,
    wallBend = 0;
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3)),
      o = m.faceOwners[f];
    assert.ok(new Set(ids).size === 3 && ids.every((i) => i < nv), "bad index");
    const [a, b, c] = ids.map((i) => sub(xyz(p, i), origin));
    const normal = cross(sub(b, a), sub(c, a));
    const area2 = len(normal);
    const outward = mul(normal, 1 / area2);
    assert.ok(area2 > 0);
    volume6 += dot(a, cross(b, c));
    if (f >= faceLimit) {
      assert.ok(
        authoredOwners.has(o) && m.faceIds[f].startsWith(o + "/f/"),
        "wrong new patch owner",
      );
      for (const i of ids)
        assert.ok(
          i >= vertexLimit || i === capSlot || rim.includes(i),
          "unexpected original geometry reused",
        );
    }
    for (let j = 0; j < 3; j++) {
      const i = ids[j],
        k = ids[(j + 1) % 3],
        l = ids[(j + 2) % 3],
        e = edge(i, k),
        prev = inc.get(e);
      if (prev !== undefined && f >= faceLimit) {
        if (prev < faceLimit)
          assert.ok(
            o === axis.id && junction.delete(e),
            "wrong continuation seam",
          );
        else if (m.faceOwners[prev] !== o) {
          assert.ok(
            seams.get(pair(o, m.faceOwners[prev]))?.delete(e),
            "wrong branch seam",
          );
        }
      }
      if (
        prev !== undefined &&
        f >= faceLimit &&
        !m.faceIds[f].includes("/f/cap/") &&
        !m.faceIds[prev].includes("/f/cap/")
      ) {
        const prior = normals.get(e)!;
        const turn =
          (Math.atan2(len(cross(outward, prior)), dot(outward, prior)) * 180) /
          Math.PI;
        if (prev < faceLimit) seamBend = Math.max(seamBend, turn);
        else wallBend = Math.max(wallBend, turn);
      }
      normals.set(e, outward);
      inc.set(e, f);
      assert.ok(!links[i].has(k), "repeated directed edge");
      links[i].set(k, l);
      if (f < faceLimit) continue;
      const x = sub(xyz(p, k), xyz(p, i)),
        y = sub(xyz(p, l), xyz(p, i));
      minAngle = Math.min(
        minAngle,
        (Math.atan2(len(cross(x, y)), dot(x, y)) * 180) / Math.PI,
      );
      minAlt = Math.min(minAlt, area2 / len(x));
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const start = link.keys().next().value!;
    let a = start;
    for (let j = 1; j <= link.size; j++) {
      assert.ok(links[a].has(i), "unpaired halfedge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== start || j === link.size),
        "split link",
      );
    }
    assert.equal(a, start);
  }
  const visited = new Set([0]);
  for (const i of visited) for (const j of links[i].keys()) visited.add(j);
  assert.equal(visited.size, nv);
  assert.equal(nv - inc.size + nf, 2);
  assert.equal(junction.size, 0);
  for (const s of seams.values()) assert.equal(s.size, 0);
  for (const port of [m.ports.continuation, m.ports.third, m.ports.fourth])
    assert.deepEqual(
      new Set(links[port.center].keys()),
      new Set(port.rim),
      "unexpected distal cap",
    );
  assert.ok(volume6 > 0);
  assert.ok(minAngle >= 10, "new sliver triangle: " + minAngle);
  assert.ok(minAlt > 0.00005, "new triangle altitude too small");
  assert.ok(
    seamBend < 8,
    "proximal continuation visibly folds at the unchanged rim",
  );
  assert.ok(wallBend < 80, "new non-cap walls fold across a shared edge");
  return {
    v: nv,
    e: inc.size,
    f: nf,
    volume: volume6 / 6,
    minAngle,
    minAlt,
    seamBend,
    wallBend,
  };
}

test("two genuine shared-wall branches preserve exact axis samples, taper and continuous nonpinched throats in both encodings", (t) => {
  const m = buildBorageMiddleCymeBranches();
  for (const p of [m.referencePosition, m.position]) {
    verifyCurves(m, p);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(m, p),
        ...envelope(m, p),
        throats: verifyThroats(m, p),
      }),
    );
  }
});

test("wrong seam winding, backwards support, pinched throat and crossed collar isolation are rejected", () => {
  const m = buildBorageMiddleCymeBranches(),
    p = m.position,
    i = 3 * faceLimit;
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  assert.throws(
    () => topology(m, p),
    /repeated directed edge|unpaired halfedge/,
  );
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  const backward = p.slice();
  backward.set(sub(origin, mul(n, 0.025)), 3 * m.middleCyme.firstAxisRing[3]);
  assert.throws(() => envelope(m, backward), /support envelope/);
  const pinch = p.slice(),
    throat = m.middleCyme.branches[1].throat,
    ctr = average(p, throat),
    v = throat[0];
  pinch.set(add(ctr, mul(sub(xyz(p, v), ctr), 0.1)), 3 * v);
  assert.throws(() => verifyThroats(m, pinch), /throat is pinched/);
  const crossed = p.slice(),
    branch = m.middleCyme.branches[0];
  crossed[3 * branch.throat[0]] = 0.5;
  assert.throws(() => envelope(m, crossed), /collars lose x separation/);
});
