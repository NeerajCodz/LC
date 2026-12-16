import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageMatureCalyx } from "../../src/borage/mature-calyx/index.mjs";
import { buildBorageMatureGynoecium } from "../../src/borage/mature-gynoecium/index.mjs";
import { removeCalyxFloor } from "../../src/borage/mature-gynoecium/transplant.mjs";

type Mesh = ReturnType<typeof buildBorageMatureGynoecium>;
type Position = Float64Array | Float32Array;
type V = [number, number, number];
const previous = buildBorageMatureCalyx();
const {
  clusters: [, tip],
  pedicels: [pedicel],
} = borageFrames();
const center = tip.position,
  R = pedicel.endRadius;
const removedVertex = 2329,
  firstFace = 4512,
  lastFace = 4535;
const rim = Array.from({ length: 24 }, (_, i) => 2305 + i);
const namespace = "borage-original/cluster/1/gynoecium";
const ovary = (i: number) => namespace + "/ovary/lobe/" + i;
const point = (p: Position, i: number): V => [
  p[3 * i],
  p[3 * i + 1],
  p[3 * i + 2],
];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (v: V) => Math.hypot(...v);
const unit = (v: V) => mul(v, 1 / len(v));
const n = unit(tip.basis[1]);
const height = (v: V) => dot(sub(v, center), n) / R;
const radial = (v: V) => sub(sub(v, center), mul(n, height(v) * R));
const radius = (v: V) => len(radial(v)) / R;
const u = unit(radial(point(previous.referencePosition, rim[0]))),
  v = cross(n, u);
const sample = (h: number, r = 0, a = 0) =>
  add(
    center,
    mul(
      add(mul(n, h), add(mul(u, r * Math.cos(a)), mul(v, r * Math.sin(a)))),
      R,
    ),
  );
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);
const survivingVertices = previous.vertexIds.length - 1;
const survivingFaces = previous.faceIds.length - 24;

function verifySurvivors(m: Mesh) {
  const remap = (i: number) => (i < removedVertex ? i : i - 1);
  const ring = (row: number[]) => row.map(remap);
  const positions = (key: "position" | "referencePosition") => [
    ...previous[key].subarray(0, removedVertex * 3),
    ...previous[key].subarray((removedVertex + 1) * 3),
  ];
  assert.deepEqual(
    Array.from(m.referencePosition.subarray(0, survivingVertices * 3)),
    positions("referencePosition"),
  );
  assert.deepEqual(
    Array.from(m.position.subarray(0, survivingVertices * 3)),
    positions("position"),
  );
  for (const key of ["vertexIds", "vertexOwners"] as const) {
    assert.deepEqual(m[key].slice(0, survivingVertices), [
      ...previous[key].slice(0, removedVertex),
      ...previous[key].slice(removedVertex + 1),
    ]);
  }
  for (const key of ["faceIds", "faceOwners"] as const) {
    assert.deepEqual(m[key].slice(0, survivingFaces), [
      ...previous[key].slice(0, firstFace),
      ...previous[key].slice(lastFace + 1),
    ]);
  }
  assert.deepEqual(
    Array.from(m.index.slice(0, survivingFaces * 3)),
    [
      ...previous.index.subarray(0, firstFace * 3),
      ...previous.index.subarray((lastFace + 1) * 3),
    ].map(remap),
  );
  const { floorCenter, ...oldCalyx } = previous.calyx;
  assert.equal(floorCenter, removedVertex);
  assert.equal("floorCenter" in m.calyx, false);
  assert.deepEqual(
    m.calyx,
    {
      ...oldCalyx,
      rim: ring(oldCalyx.rim),
      outerRim: ring(oldCalyx.outerRim),
      innerRim: ring(oldCalyx.innerRim),
      sepals: oldCalyx.sepals.map((s) => ({
        owner: s.owner,
        outer: s.outer.map(ring),
        inner: s.inner.map(ring),
      })),
    },
    "stale calyx remap",
  );
  for (const k of ["base", "continuation"] as const) {
    const { center, rim } = previous.ports[k];
    assert.deepEqual(m.ports[k], { center: remap(center), rim: ring(rim) });
  }
  for (const key of ["mouth", "throat", "axisSample"] as const)
    assert.deepEqual(m[key], ring(previous[key]));
  assert.deepEqual(m.landmarks, previous.landmarks.map(ring));
  assert.deepEqual(m.gynoecium.rim, rim);
  assert.ok(
    !m.vertexIds.includes(previous.vertexIds[removedVertex]),
    "old floor center survived",
  );
  const oldFan = new Set(previous.faceIds.slice(firstFace, lastFace + 1));
  assert.ok(
    m.faceIds.every((id) => !oldFan.has(id)),
    "old floor fan survived",
  );
}

test("splice only the pinned calyx floor, preserving every surviving encoded coordinate and face", () => {
  const m = buildBorageMatureGynoecium();
  verifySurvivors(m);
  assert.ok(m.position instanceof Float32Array);
  assert.ok(m.referencePosition instanceof Float64Array);
  assert.ok(m.index instanceof Uint16Array);
  assert.deepEqual(new Float32Array(m.referencePosition), m.position);
  assert.deepEqual(buildBorageMatureGynoecium(), m);
});
test("floor guard fails on moved or re-ordered rim, altered fan or any extra center reference", () => {
  const a = buildBorageMatureCalyx();
  a.referencePosition[rim[0] * 3 + 1] += 0.00019;
  assert.throws(() => removeCalyxFloor(a), /floor rim|coordinate/);
  const b = buildBorageMatureCalyx();
  [b.index[firstFace * 3 + 1], b.index[firstFace * 3 + 2]] = [
    b.index[firstFace * 3 + 2],
    b.index[firstFace * 3 + 1],
  ];
  assert.throws(() => removeCalyxFloor(b), /floor fan/);
  const c = buildBorageMatureCalyx();
  c.index[0] = removedVertex;
  assert.throws(() => removeCalyxFloor(c), /floor center/);
  const d = buildBorageMatureCalyx();
  const x = d.referencePosition.slice(3 * rim[0], 3 * rim[0] + 3);
  d.referencePosition.copyWithin(3 * rim[0], 3 * rim[1], 3 * rim[1] + 3);
  d.referencePosition.set(x, 3 * rim[1]);
  assert.throws(() => removeCalyxFloor(d), /floor rim/);
});
test("retained center/fan and stale indices into a later sepal are caught", () => {
  const m = buildBorageMatureGynoecium();
  const patch = m.calyx.sepals[4];
  patch.outer[2][0]++;
  assert.throws(() => verifySurvivors(m), /stale calyx remap/);
  patch.outer[2][0]--;
  m.vertexIds.push(previous.vertexIds[removedVertex]);
  m.faceIds.push(previous.faceIds[firstFace]);
  assert.throws(() => verifySurvivors(m), /old floor center survived/);
});

function solidWinding(m: Mesh, p: Position, q: V) {
  let angle = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = Array.from(m.index.subarray(i, i + 3)).map((j) =>
      sub(point(p, j), q),
    );
    angle +=
      2 *
      Math.atan2(
        dot(a, cross(b, c)),
        len(a) * len(b) * len(c) +
          dot(a, b) * len(c) +
          dot(a, c) * len(b) +
          dot(b, c) * len(a),
      );
  }
  return angle / (4 * Math.PI);
}
function expectAir(m: Mesh, p: Position, q: V) {
  assert.ok(Math.abs(solidWinding(m, p, q)) < 1e-9, "air witness occupied");
}
function expectTissue(m: Mesh, p: Position, q: V) {
  assert.ok(
    Math.abs(solidWinding(m, p, q) - 1) < 1e-9,
    "tissue witness not inside",
  );
}

function verifyOrgans(m: Mesh, p: Position) {
  const { lobes, style, stigma } = m.gynoecium;
  assert.equal(lobes.length, 4, "four ovarian lobes");
  const h = (i: number) => height(point(p, i)),
    r = (i: number) => radius(point(p, i));
  const styleBase = Math.max(...style[0].map(h));
  assert.ok(styleBase >= 0.475 && styleBase <= 0.525, "style is not recessed");
  const peaks = [];
  for (const [ordinal, lobe] of lobes.entries()) {
    assert.equal(lobe.owner, ovary(ordinal));
    assert.ok(lobe.crest.length >= 5);
    assert.ok(lobe.crest.every((i) => m.vertexOwners[i] === lobe.owner));
    const peak = Math.max(...lobe.crest.map(h));
    peaks.push(peak);
    assert.ok(peak >= 0.71 && peak <= 0.82, "flattened ovarian lobe");
    assert.ok(
      peak - styleBase > 0.16,
      "style rises from the apex, not the basin",
    );
    const saddles = Math.max(...lobe.saddles.flat().map(h));
    assert.ok(peak - saddles > 0.14, "no true saddle between adjacent lobes");
    const widen = Math.max(...lobe.crest.map(r));
    const valley = Math.max(...lobe.saddles.flat().map(r));
    assert.ok(
      widen > 0.49 && widen <= 0.64 && widen - valley > 0.17,
      "no distinct lobe prominence",
    );
    expectTissue(m, p, sample(0.55, 0.46, (ordinal * Math.PI) / 2));
    expectAir(m, p, sample(0.55, 0.46, ((ordinal + 0.5) * Math.PI) / 2));
    expectAir(m, p, sample(0.55, 0.46, (ordinal * Math.PI) / 2 - Math.PI / 8));
    expectAir(m, p, sample(0.55, 0.46, (ordinal * Math.PI) / 2 + Math.PI / 8));
  }
  let prev = 0;
  for (const row of style) {
    const closest = Math.min(...row.map(h)),
      farthest = Math.max(...row.map(h));
    assert.ok(
      closest > prev && farthest - closest < 1e-5,
      "nonaxial style level",
    );
    prev = closest;
    assert.ok(row.every((i) => m.vertexOwners[i] === namespace + "/style"));
    assert.ok(
      row.every((i) => r(i) >= 0.045 && r(i) <= 0.08),
      "style is broad or pinched",
    );
  }
  assert.ok(prev > Math.max(...peaks) + 0.45);
  expectTissue(m, p, sample(1.1));
  expectAir(m, p, sample(1.1, 0.12));
  const s = stigma.rings.flat().map(r);
  assert.ok(
    stigma.rings
      .flat()
      .every((i) => m.vertexOwners[i] === namespace + "/stigma"),
  );
  assert.ok(m.vertexOwners[stigma.tip] === namespace + "/stigma");
  assert.ok(
    h(stigma.tip) >= 1.45 && h(stigma.tip) <= 1.6,
    "stigma tip placement",
  );
  assert.ok(
    Math.max(...s) > 0.089 && Math.max(...s) < 0.12 && r(stigma.tip) < 1e-5,
    "stigma not minute and distinct",
  );
}

test("four outward ovary peaks and interlobe saddles, with a lower slender style and minute stigma", () => {
  const m = buildBorageMatureGynoecium();
  for (const p of [m.referencePosition, m.position]) verifyOrgans(m, p);
});
test("reject fifth lobe, flattened crest, apical insertion and overwide style", () => {
  const m = buildBorageMatureGynoecium();
  const g = m.gynoecium,
    p = m.position;
  g.lobes.push(g.lobes[0]);
  assert.throws(() => verifyOrgans(m, p), /four ovarian lobes/);
  g.lobes.pop();
  const flat = p.slice();
  for (const i of g.lobes[0].crest)
    flat.set(add(point(p, i), mul(n, -0.2 * R)), 3 * i);
  assert.throws(() => verifyOrgans(m, flat), /flattened ovarian lobe/);
  const high = p.slice(),
    first = g.style[0];
  for (const i of first) high.set(add(point(p, i), mul(n, 0.25 * R)), 3 * i);
  assert.throws(() => verifyOrgans(m, high), /style is not recessed/);
  const fat = p.slice();
  for (const i of g.style.flat())
    fat.set(add(point(p, i), mul(radial(point(p, i)), 1.1)), 3 * i);
  assert.throws(() => verifyOrgans(m, fat), /style is broad/);
});

function meshChecks(m: Mesh, p: Position) {
  const nv = p.length / 3,
    nf = m.index.length / 3;
  assert.equal(m.vertexIds.length, nv);
  assert.equal(m.vertexOwners.length, nv);
  assert.equal(m.faceIds.length, nf);
  assert.equal(m.faceOwners.length, nf);
  assert.equal(new Set(m.vertexIds).size, nv);
  assert.equal(new Set(m.faceIds).size, nf);
  const valid = new Set([
    namespace + "/gynobase",
    ...Array.from({ length: 4 }, (_, k) => ovary(k)),
    namespace + "/style",
    namespace + "/stigma",
  ]);
  const joins = new Set(rim.map((i, k) => edge(i, rim[(k + 1) % rim.length])));
  const links = Array.from({ length: nv }, () => new Map<number, number>());
  const edges = new Map<string, number>();
  const faceCounts = new Map<string, number>();
  let volume6 = 0,
    minAngle = 180,
    minAltitude = Infinity;
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(f * 3, f * 3 + 3));
    assert.ok(ids.every((i) => i < nv) && new Set(ids).size === 3);
    const o = m.faceOwners[f];
    if (f >= survivingFaces) {
      assert.ok(valid.has(o));
      assert.ok(m.faceIds[f].startsWith(o + "/f/"));
      faceCounts.set(o, (faceCounts.get(o) ?? 0) + 1);
      for (const i of ids)
        assert.ok(
          i >= survivingVertices || rim.includes(i),
          "non-rim survivor used by new anatomy",
        );
    }
    const [a, b, c] = ids.map((i) => sub(point(p, i), center));
    const area2 = len(cross(sub(b, a), sub(c, a)));
    assert.ok(area2 > 0);
    volume6 += dot(a, cross(b, c));
    for (let j = 0; j < 3; j++) {
      const i = ids[j],
        k = ids[(j + 1) % 3],
        l = ids[(j + 2) % 3];
      const key = edge(i, k),
        q = edges.get(key);
      if (q !== undefined && q < survivingFaces && f >= survivingFaces)
        assert.ok(joins.delete(key), "not the exact floor-rim seam");
      edges.set(key, f);
      assert.ok(!links[i].has(k), "duplicate directed edge");
      links[i].set(k, l);
      if (f >= survivingFaces) {
        const x = sub(point(p, k), point(p, i)),
          y = sub(point(p, l), point(p, i));
        minAltitude = Math.min(minAltitude, area2 / len(x));
        minAngle = Math.min(
          minAngle,
          (Math.atan2(len(cross(x, y)), dot(x, y)) * 180) / Math.PI,
        );
      }
    }
  }
  for (let i = survivingVertices; i < nv; i++) {
    const o = m.vertexOwners[i];
    assert.ok(valid.has(o) && m.vertexIds[i].startsWith(o + "/v/"));
    assert.ok([...links[i].keys()].some((k) => m.vertexOwners[k] === o));
  }
  assert.equal(faceCounts.size, 7);
  assert.equal(joins.size, 0, "missing seam");
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const start = link.keys().next().value!;
    let a = start;
    for (let k = 1; k <= link.size; k++) {
      assert.ok(links[a].has(i), "unpaired directed edge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== start || k === link.size),
        "split link",
      );
    }
    assert.equal(a, start);
  }
  const visited = new Set([0]);
  for (const i of visited) for (const j of links[i].keys()) visited.add(j);
  assert.equal(visited.size, nv);
  assert.equal(nv - edges.size + nf, 2);
  assert.ok(volume6 > 0);
  assert.ok(minAltitude > 0.003 * R, "collapsed triangle altitude");
  assert.ok(minAngle >= 8, "sliver face in mature gynoecium: " + minAngle);
  return {
    v: nv,
    e: edges.size,
    f: nf,
    volume: volume6 / 6,
    minAltitude,
    minAngle,
  };
}

// Clip each retained triangle to h >= .38R. Bound its radial distance
// below by projection onto its own radial direction, not by vertex length.
// New tissue lies in a strictly smaller convex cylinder. The unused
// interval is an air annulus all the way out of the cup.
function annulus(m: Mesh, p: Position) {
  const cutoff = 0.38;
  let wall = Infinity,
    organ = 0;
  for (let f = 0; f < m.index.length / 3; f++) {
    const pp = Array.from(m.index.subarray(3 * f, 3 * f + 3)).map((i) =>
      point(p, i),
    );
    const heights = pp.map(height);
    const kept = pp.filter((_, i) => heights[i] >= cutoff);
    if (!kept.length) continue;
    for (const [i, a] of heights.entries()) {
      const k = (i + 1) % 3,
        b = heights[k];
      if (a < cutoff !== b < cutoff)
        kept.push(add(pp[i], mul(sub(pp[k], pp[i]), (cutoff - a) / (b - a))));
    }
    if (f >= survivingFaces) {
      organ = Math.max(organ, ...kept.map(radius));
    } else {
      const q = kept.reduce<V>((s, v) => add(s, radial(v)), [0, 0, 0]);
      const d = unit(q);
      wall = Math.min(wall, ...kept.map((v) => dot(radial(v), d) / R));
    }
  }
  assert.ok(organ <= 0.64, "gynoecium enters the annular cavity");
  assert.ok(wall - organ > 0.1, "calyx wall gap beyond the seam");
  expectAir(m, p, sample(0.6, (wall + organ) / 2, 0.3));
  return { annulusInner: organ, annulusOuter: wall };
}

test("one outward orientable sphere topology, real shared floor seam and open annulus", (t) => {
  const m = buildBorageMatureGynoecium();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...meshChecks(m, p),
        ...annulus(m, p),
      }),
    );
});
test("rerouting one indexed join edge or mislabelling a patch is rejected", () => {
  const m = buildBorageMatureGynoecium();
  const i = 3 * survivingFaces;
  const a = m.index[i];
  m.index[i] = rim[(rim.indexOf(a) + 2) % rim.length];
  assert.throws(
    () => meshChecks(m, m.position),
    /duplicate directed edge|unpaired directed edge|missing seam|not the exact floor-rim seam/,
  );
  m.index[i] = a;
  m.faceOwners[survivingFaces] = previous.faceOwners[firstFace];
  assert.throws(() => meshChecks(m, m.position));
});
