import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageThirdMaturePerianth } from "../../src/borage/third-mature-perianth/index.mjs";
import { buildBorageMiddleCymeBranches } from "../../src/borage/middle-cyme-branches/index.mjs";
import {
  buildBorageUpperCymeOriginalVariant,
  appendBorageUpperCymeOriginalVariant,
} from "../../src/borage/upper-cyme-original-variant/index.mjs";
import { openUpperInlet } from "../../src/borage/upper-cyme-original-variant/inlet.mjs";
import { upperAxisRadius } from "../../src/borage/upper-cyme-original-variant/sections.mjs";

type M = ReturnType<typeof buildBorageUpperCymeOriginalVariant>;
type P = Float32Array | Float64Array;
type V = [number, number, number];
const prior = buildBorageThirdMaturePerianth();
const { axis, pedicels, clusters } = borageFrames();
const stems = pedicels.slice(4),
  tips = clusters.slice(5);
const origin = axis.points[6],
  distal = axis.points[8];
const oldFan = (id: string) =>
  id.startsWith(axis.id + "/f/cap/middle-continuation/");
const capSlot = prior.ports.continuation.center,
  begin = prior.faceIds.length - 24;
const firstFan = prior.faceIds.indexOf(
  axis.id + "/f/cap/middle-continuation/0",
);
function survivors(
  source: Pick<typeof prior, "faceIds" | "faceOwners" | "index">,
) {
  const retain = source.faceIds.map((id) => !oldFan(id));
  return {
    faceIds: source.faceIds.filter((_, i) => retain[i]),
    faceOwners: source.faceOwners.filter((_, i) => retain[i]),
    index: source.index.filter((_, i) => retain[Math.floor(i / 3)]),
  };
}
const vertexLimit = prior.vertexIds.length;
const rim = Array.from({ length: 24 }, (_, i) =>
  prior.vertexIds.indexOf(axis.id + "/v/middle/48/" + i),
);
const oldCenterId = axis.id + "/v/cap/middle-continuation";
const newCenterId = axis.id + "/v/cap/upper-terminal";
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
          sub(xyz(prior.referencePosition, rim[(k + 1) % 24]), origin),
        ),
      ),
    [0, 0, 0],
  ),
);
const H = (p: V) => dot(sub(p, origin), n);
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);

test("only the .75 fan is retired; no inherited descriptors or data are silently replaced", () => {
  const m = buildBorageUpperCymeOriginalVariant();
  assert.deepEqual(m, appendBorageUpperCymeOriginalVariant(prior));
  assert.equal(capSlot, 1992);
  assert.deepEqual(
    rim,
    Array.from({ length: 24 }, (_, i) => 18168 + i),
  );
  assert.equal(m.vertexIds[capSlot], newCenterId);
  assert.equal(m.vertexIds.includes(oldCenterId), false);
  assert.equal("continuation" in m.ports, false);
  assert.equal(m.ports.terminal.center, capSlot);
  assert.deepEqual(m.upperCyme.proximalRim, rim);
  assert.equal(m.upperCyme.firstFace, begin);
  assert.ok(
    m.index instanceof Uint16Array &&
      m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array,
  );
  assert.ok(
    m.vertexIds.length - vertexLimit <= 6500 && m.vertexIds.length <= 65535,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  for (const key of ["position", "referencePosition"] as const) {
    assert.deepEqual(
      m[key].subarray(0, 3 * capSlot),
      prior[key].subarray(0, 3 * capSlot),
    );
    assert.deepEqual(
      m[key].subarray(3 * (capSlot + 1), 3 * vertexLimit),
      prior[key].subarray(3 * (capSlot + 1)),
    );
  }
  assert.deepEqual(m.vertexOwners.slice(0, vertexLimit), prior.vertexOwners);
  assert.deepEqual(
    m.vertexIds.slice(0, vertexLimit),
    prior.vertexIds.with(capSlot, newCenterId),
  );
  const kept = survivors(prior);
  assert.deepEqual(m.index.subarray(0, 3 * begin), kept.index);
  for (const key of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(m[key].slice(0, begin), kept[key]);
  assert.equal(
    m.faceIds.some((id) =>
      id.startsWith(axis.id + "/f/cap/middle-continuation/"),
    ),
    false,
  );
  for (const key of ["base", "fourth"] as const)
    assert.deepEqual(m.ports[key], prior.ports[key]);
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
      assert.deepEqual(m[k], prior[k]);
});

test("fan lookup is ID-based, survives unrelated face ordering and keeps surviving port records", () => {
  const source = {
    ...prior,
    faceIds: prior.faceIds.toReversed(),
    faceOwners: prior.faceOwners.toReversed(),
    index: new Uint16Array(prior.index.length),
    ports: {
      continuation: prior.ports.continuation,
      base: prior.ports.base,
      fourth: prior.ports.fourth,
    },
    later: { slot: "untouched" },
  };
  for (let i = 0; i < source.faceIds.length; i++)
    source.index.set(
      prior.index.subarray(3 * i, 3 * i + 3),
      source.index.length - 3 * (i + 1),
    );
  const m = appendBorageUpperCymeOriginalVariant(source);
  const kept = survivors(source);
  assert.deepEqual(m.faceIds.slice(0, begin), kept.faceIds);
  assert.deepEqual(m.index.subarray(0, 3 * begin), kept.index);
  assert.deepEqual(m.ports.fourth, source.ports.fourth);
  assert.equal("third" in m.ports, false);
  assert.deepEqual(m.later, source.later);
});

test("the same upper coordinates and face identities attach before or after the third perianth", () => {
  const old = buildBorageMiddleCymeBranches(),
    a = appendBorageUpperCymeOriginalVariant(old),
    b = buildBorageUpperCymeOriginalVariant();
  assert.equal("third" in b.ports, false);
  assert.deepEqual(a.ports.third, old.ports.third);
  assert.deepEqual(b.thirdPerianth, prior.thirdPerianth);
  assert.notEqual(a.upperCyme.firstFace, b.upperCyme.firstFace);
  assert.notEqual(
    old.faceIds.indexOf(axis.id + "/f/cap/middle-continuation/0"),
    firstFan,
  );
  assert.deepEqual(
    a.vertexIds.slice(old.vertexIds.length),
    b.vertexIds.slice(vertexLimit),
  );
  for (const key of ["referencePosition", "position"] as const)
    assert.deepEqual(
      a[key].subarray(3 * old.vertexIds.length),
      b[key].subarray(3 * vertexLimit),
    );
  assert.deepEqual(
    a.faceIds.slice(a.upperCyme.firstFace),
    b.faceIds.slice(b.upperCyme.firstFace),
  );
  for (let j = 0; j < 3 * (b.faceIds.length - b.upperCyme.firstFace); j++)
    assert.equal(
      a.vertexIds[a.index[3 * a.upperCyme.firstFace + j]],
      b.vertexIds[b.index[3 * b.upperCyme.firstFace + j]],
    );
});
test("displaced, aliased or duplicated inlet, reversed proof fan and malformed Float32 data fail closed", () => {
  const a = structuredClone(prior);
  a.position[3 * rim[6]] += 0.0001;
  assert.throws(() => openUpperInlet(a), /rounding|rim/);
  const b = structuredClone(prior);
  b.referencePosition[3 * rim[6]] += 0.0001;
  b.position[3 * rim[6]] = b.referencePosition[3 * rim[6]];
  assert.throws(() => openUpperInlet(b), /rim/);
  const c = structuredClone(prior);
  c.index[3 * firstFan + 2] = rim[23];
  assert.throws(() => openUpperInlet(c), /fan/);
  const d = structuredClone(prior);
  d.index[0] = capSlot;
  assert.throws(() => openUpperInlet(d), /retired/);
  const e = structuredClone(prior);
  e.vertexIds[1] = oldCenterId;
  assert.throws(() => openUpperInlet(e), /duplicate/);
  const f = structuredClone(prior);
  f.faceIds[1] = f.faceIds[firstFan];
  assert.throws(() => openUpperInlet(f), /duplicate/);
  const g = structuredClone(prior);
  g.ports.fourth.center = capSlot;
  assert.throws(() => openUpperInlet(g), /retired/);
  const h = structuredClone(prior);
  h.referencePosition[3] = Infinity;
  h.position[3] = Infinity;
  assert.throws(() => openUpperInlet(h), /rounding/);
  const i = structuredClone(prior);
  i.vertexIds.length = 65536;
  assert.throws(() => openUpperInlet(i), /Uint16/);
  const j = structuredClone(prior);
  j.referencePosition[0] = 1 + 2 ** -24;
  j.position[0] = j.referencePosition[0];
  assert.throws(() => openUpperInlet(j), /rounding/);
  const k = structuredClone(prior);
  const mate = k.faceIds.findIndex(
    (_, f) =>
      f < begin &&
      [0, 1, 2].some(
        (j) =>
          k.index[3 * f + j] === rim[1] &&
          k.index[3 * f + ((j + 1) % 3)] === rim[0],
      ),
  );
  assert.notEqual(mate, -1);
  const pos = 3 * mate;
  [k.index[pos + 1], k.index[pos + 2]] = [k.index[pos + 2], k.index[pos + 1]];
  assert.throws(() => openUpperInlet(k), /rim mate/);
});

test("only this original variant flares on the two planned cosine windows; the straight taper remains infeasible", () => {
  for (const [start, left, right, end, r] of [
    [0.752, 0.778, 0.822, 0.853, 0.0148],
    [0.888, 0.908, 0.972, 0.994, 0.0146],
  ]) {
    for (const t of [start, left, right, end]) {
      assert.equal(
        upperAxisRadius(t),
        t === start || t === end ? 0.024 - 0.016 * t : r,
      );
      const h = 1e-7;
      assert.ok(
        Math.abs(
          upperAxisRadius(t + h) +
            upperAxisRadius(t - h) -
            2 * upperAxisRadius(t),
        ) /
          h <
          1e-5,
      );
    }
    for (const [t, w] of [
      [(start + left) / 2, 0.5],
      [(left + right) / 2, 1],
      [(right + end) / 2, 0.5],
    ]) {
      assert.ok(
        Math.abs(upperAxisRadius(t) - ((1 - w) * (0.024 - 0.016 * t) + w * r)) <
          1e-14,
      );
    }
  }
  for (const t of [0.75, 0.875, 1])
    assert.equal(upperAxisRadius(t), 0.024 - 0.016 * t);
  for (const { axisT } of stems)
    assert.ok(2 * (0.024 - 0.016 * axisT) < 0.0246);
  assert.ok(0.024 - 0.016 * stems[1].axisT < 0.009);
  assert.throws(() => upperAxisRadius(0.74), RangeError);
});

const lerp = (a: V, b: V, t: number) => add(a, mul(sub(b, a), t));
function sample([a, b, c, d]: V[], t: number) {
  const ab = lerp(a, b, t),
    bc = lerp(b, c, t),
    cd = lerp(c, d, t);
  const f = lerp(ab, bc, t),
    g = lerp(bc, cd, t);
  return { center: lerp(f, g, t), tangent: unit(sub(g, f)) };
}
function verifySections(m: M, p: P) {
  const tol = p instanceof Float32Array ? 6e-8 : 3e-13;
  const near = (a: V, b: V, label: string) =>
    assert.ok(len(sub(a, b)) < tol, label);
  const { shaft, branches } = m.upperCyme;
  const knots = [0.75, 0.8, 0.875, 0.94, 1];
  const src = [
    origin,
    stems[0].points[0],
    axis.points[7],
    stems[1].points[0],
    distal,
  ];
  assert.deepEqual(shaft.knots, knots);
  assert.equal(shaft.spans.length, 4);
  for (const [j, s] of shaft.spans.entries()) {
    near(s[0], src[j], "axis start");
    near(s[3], src[j + 1], "axis end");
    if (j === 0) near(unit(sub(s[1], s[0])), n, "inlet normal");
    else {
      const prev = shaft.spans[j - 1];
      near(
        mul(sub(prev[3], prev[2]), 1 / (knots[j] - knots[j - 1])),
        mul(sub(s[1], s[0]), 1 / (knots[j + 1] - knots[j])),
        "non-C1 axis",
      );
    }
  }
  for (const t of knots)
    assert.ok(
      shaft.rings.some((r) => r.t === t),
      "missing original axis station",
    );
  function axisAt(t: number) {
    const i = knots.slice(1).findIndex((v) => v >= t);
    return sample(shaft.spans[i], (t - knots[i]) / (knots[i + 1] - knots[i]));
  }
  function onCircle(
    id: number,
    { center, tangent }: { center: V; tangent: V },
    r: number,
  ) {
    const q = sub(xyz(p, id), center);
    assert.ok(
      Math.abs(len(q) - r) < tol && Math.abs(dot(q, tangent)) < tol,
      "sample off exact circle",
    );
  }
  const mouths = new Map<number, number>();
  assert.equal(branches.length, 2);
  const widths = branches.map((b, k) => {
    const stem = stems[k],
      tip = tips[k],
      root = stem.points[0],
      end = stem.points[3],
      entry = k === 0 ? 0.6 : 0.625;
    const port = k === 0 ? m.ports.fifth : m.ports.sixth;
    const start = sample(stem.points, entry).center,
      d = unit(sub(start, root));
    assert.deepEqual(b.root, { axisT: stem.axisT, position: root });
    assert.equal(b.branchId, stem.id);
    assert.equal(b.tipClusterId, tip.id);
    assert.equal(b.collarId, "borage-fork/collar/0-" + (k + 5));
    assert.deepEqual(b.tip, tip);
    assert.equal(b.tip.kind, "young");
    assert.deepEqual(b.coefficients, stem.points);
    assert.equal(b.mouth.length, 24);
    assert.equal(b.throat.length, 24);
    const arc = b.mouth.map((i) => xyz(p, i));
    const transverse = len(sub(arc[0], arc[12])),
      axial = len(sub(arc[6], arc[18]));
    assert.ok(transverse > 0.0246 && axial > 0.024, "narrow aperture");
    assert.ok(
      Math.abs(
        transverse -
          2 * (k === 0 ? 0.0148 : 0.0146) * Math.sin(k === 0 ? 1.2 : 1.24),
      ) <
        2 * tol,
    );
    assert.ok(
      Math.abs(axial - (k === 0 ? 0.03631816973288 : 0.04922818054065)) <
        2 * tol,
    );
    const project = (pt: V) => {
      const v = sub(pt, root);
      return sub(v, mul(d, dot(v, d)));
    };
    let angle = 0;
    for (const [j, i] of b.mouth.entries()) {
      const t =
        stem.axisT + (k === 0 ? 0.019 : 0.028) * Math.sin((Math.PI * j) / 12);
      mouths.set(i, t);
      const x = project(arc[j]),
        y = project(arc[(j + 1) % 24]),
        cr = dot(cross(x, y), d);
      assert.ok(
        cr / len(sub(y, x)) > 0.0135,
        "mouth loses convex support around branch ray",
      );
      angle += Math.atan2(cr, dot(x, y));
    }
    assert.ok(Math.abs(angle - 2 * Math.PI) < 1e-10);
    assert.ok(b.rings.length > 2);
    assert.equal(b.rings[0].u, entry);
    assert.equal(b.rings.at(-1)?.u, 1);
    assert.deepEqual(b.rings[0].ring, b.throat);
    assert.deepEqual(b.rings.at(-1)?.ring, port.rim);
    for (const [idx, { ring, u }] of b.rings.entries()) {
      assert.ok(idx === 0 || u > b.rings[idx - 1].u);
      const q = sample(stem.points, u),
        r = 0.012 - ((0.012 - 0.0085) * (u - entry)) / (1 - entry);
      assert.equal(ring.length, 24);
      near(average(p, ring), q.center, "coefficient suffix not followed");
      for (const i of ring) onCircle(i, q, r);
    }
    near(xyz(p, port.center), end, "young center");
    near(
      xyz(p, port.rim[0]),
      add(end, mul(unit(tip.basis[0]), 0.0085)),
      "young seam phase",
    );
    for (const i of port.rim)
      onCircle(i, { center: end, tangent: unit(tip.basis[1]) }, 0.0085);
    return { transverse, axial };
  });
  assert.equal(mouths.size, 48);
  for (const row of shaft.rings) {
    assert.ok(row.ring.filter((i) => i >= 0 && !mouths.has(i)).length >= 15);
    for (const i of row.ring)
      if (i >= 0) {
        const t = mouths.get(i) ?? row.t;
        onCircle(i, axisAt(t), upperAxisRadius(t));
        mouths.delete(i);
      }
  }
  assert.equal(mouths.size, 0);
  near(average(p, m.ports.terminal.rim), distal, "terminal ring");
  near(xyz(p, m.ports.terminal.center), distal, "terminal center");
  assert.deepEqual(shaft.rings.at(-1)?.ring, m.ports.terminal.rim);
  return widths;
}

function verifyThroats(m: M, p: P) {
  return stems.map(({ points }, k) => {
    const root = points[0],
      start = sample(points, k === 0 ? 0.6 : 0.625).center,
      d = unit(sub(start, root)),
      mid = lerp(root, start, 0.5);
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
      const center = mul(add(add(a, b), c), 1 / 3),
        q = sub(center, root);
      // A positive separating-plane bound holds over every point in the
      // triangle and over the full closed segment, not just sampled centers.
      const options = [
        q,
        sub(q, mul(d, dot(q, d))),
        sub(center, start),
        n,
        mul(n, -1),
      ];
      let gap = -Infinity;
      for (const v of options)
        if (len(v) > 0) {
          const t = unit(v);
          gap = Math.max(
            gap,
            Math.min(dot(a, t), dot(b, t), dot(c, t)) -
              Math.max(dot(root, t), dot(start, t)),
          );
        }
      min = Math.min(min, gap);
    }
    assert.ok(min > 0.009, "pinched throat " + min);
    assert.ok(
      Math.abs(winding / (4 * Math.PI) - 1) < 1e-9,
      "throat lacks a material interior",
    );
    return min;
  });
}

// Evaluate the prior shaft at the x=.30 clipping plane, not just at
// original vertices: the far side of the old cyme includes tall petals.
function clearance(m: M, p: P) {
  let oldH = -Infinity,
    newH = Infinity,
    shaftZ = -Infinity,
    shaftY = Infinity,
    oldBranchX = Infinity,
    newX = -Infinity,
    oldBranchZ = -Infinity;
  const boundary = new Set(rim);
  for (let f = 0; f < begin; f++)
    for (let j = 0; j < 3; j++) {
      const i = m.index[3 * f + j],
        a = xyz(p, i),
        b = xyz(p, m.index[3 * f + ((j + 1) % 3)]);
      // The fourth exposed stalk turns down. Its separation is certified
      // below in X (and in Z against the fifth tube), not by this plane.
      if (m.faceOwners[f] === pedicels[3].id) {
        oldBranchX = Math.min(oldBranchX, a[0]);
        oldBranchZ = Math.max(oldBranchZ, a[2]);
        continue;
      }
      if (boundary.has(i)) assert.ok(Math.abs(H(a)) < 3e-8);
      else if (a[0] >= 0.3) oldH = Math.max(oldH, H(a));
      if ((a[0] < 0.3 && b[0] > 0.3) || (b[0] < 0.3 && a[0] > 0.3))
        oldH = Math.max(oldH, H(lerp(a, b, (0.3 - a[0]) / (b[0] - a[0]))));
    }
  const ranges = m.upperCyme.branches.map(() => ({
    minX: Infinity,
    maxX: -Infinity,
    minZ: Infinity,
    maxY: -Infinity,
  }));
  for (let f = begin; f < m.faceIds.length; f++) {
    const o = m.faceOwners[f];
    for (let j = 0; j < 3; j++) {
      const id = m.index[3 * f + j],
        v = xyz(p, id),
        [x, y, z] = v;
      if (!boundary.has(id)) newH = Math.min(newH, H(v));
      assert.ok(x > 0.3, "left support corridor");
      if (o !== stems[0].id) newX = Math.max(newX, x);
      if (o === axis.id) {
        shaftZ = Math.max(shaftZ, z);
        shaftY = Math.min(shaftY, y);
      } else {
        const k = m.upperCyme.branches.findIndex(
          (b) => o === b.branchId || o === b.collarId,
        );
        const r = ranges[k];
        r.minX = Math.min(r.minX, x);
        r.maxX = Math.max(r.maxX, x);
        if (o === stems[k].id) {
          r.minZ = Math.min(r.minZ, z);
          r.maxY = Math.max(r.maxY, y);
        }
      }
    }
  }
  const branchGap = ranges[0].minX - ranges[1].maxX;
  const exposedAxisGap = Math.min(
    ranges[0].minZ - shaftZ,
    shaftY - ranges[1].maxY,
  );
  assert.ok(oldH < -0.00825 && newH > 0.0003, "broken seam support");
  assert.ok(
    branchGap > 0.004 && exposedAxisGap > 0.004,
    "broken branch separation",
  );
  assert.ok(
    oldBranchX - newX > 0.004 && ranges[0].minZ - oldBranchZ > 0.004,
    "old fourth branch clearance",
  );
  return {
    oldH,
    newH,
    branchGap,
    exposedAxisGap,
    oldBranchGap: oldBranchX - newX,
  };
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
    m.upperCyme.branches.flatMap(
      (b) =>
        [
          [pair(axis.id, b.collarId), ringEdges(b.mouth)],
          [pair(b.branchId, b.collarId), ringEdges(b.throat)],
        ] as const,
    ),
  );
  const authoredOwners = new Set([
    axis.id,
    ...m.upperCyme.branches.flatMap((b) => [b.branchId, b.collarId]),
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
    if (f >= begin) {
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
      if (prev !== undefined && f >= begin) {
        if (prev < begin)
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
        f >= begin &&
        !m.faceIds[f].includes("/f/cap/") &&
        !m.faceIds[prev].includes("/f/cap/")
      ) {
        const prior = normals.get(e)!;
        const turn =
          (Math.atan2(len(cross(outward, prior)), dot(outward, prior)) * 180) /
          Math.PI;
        if (prev < begin) seamBend = Math.max(seamBend, turn);
        else wallBend = Math.max(wallBend, turn);
      }
      normals.set(e, outward);
      inc.set(e, f);
      assert.ok(!links[i].has(k), "repeated directed edge");
      links[i].set(k, l);
      if (f < begin) continue;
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
  for (const port of [m.ports.terminal, m.ports.fifth, m.ports.sixth])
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

test("one outward shell with five exact welds, open interiors and two correct young carriers in both encodings", (t) => {
  const m = buildBorageUpperCymeOriginalVariant();
  for (const p of [m.referencePosition, m.position]) {
    const widths = verifySections(m, p);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        widths,
        ...topology(m, p),
        ...clearance(m, p),
        throats: verifyThroats(m, p),
      }),
    );
  }
});

test("wrong winding, backward support, moved mouth and occluded throat are not accepted", () => {
  const m = buildBorageUpperCymeOriginalVariant(),
    p = m.position,
    i = 3 * begin;
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  assert.throws(
    () => topology(m, p),
    /repeated directed edge|unpaired halfedge/,
  );
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  const bad = p.slice();
  bad.set(sub(origin, mul(n, 0.02)), 3 * m.upperCyme.firstAxisRing[6]);
  assert.throws(() => clearance(m, bad), /broken seam support/);
  for (const [k, b] of m.upperCyme.branches.entries()) {
    const narrow = p.slice();
    narrow.set(stems[k].points[0], 3 * b.mouth[0]);
    assert.throws(() => verifySections(m, narrow), /narrow aperture/);
    const pinch = p.slice();
    pinch.set(average(p, b.throat), 3 * b.throat[0]);
    assert.throws(() => verifyThroats(m, pinch), /pinched throat/);
  }
});
