import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageMatureGynoecium } from "../../src/borage/mature-gynoecium/index.mjs";
import { buildBorageMatureOriginalCorolla } from "../../src/borage/mature-original-corolla/index.mjs";
import { removeShoulderBand } from "../../src/borage/mature-original-corolla/transplant.mjs";

type Mesh = ReturnType<typeof buildBorageMatureOriginalCorolla>;
type Pos = Float64Array | Float32Array;
type V = [number, number, number];
const old = buildBorageMatureGynoecium();
const {
  clusters: [, tip],
  pedicels: [pedicel],
} = borageFrames();
const center = tip.position,
  R = pedicel.endRadius;
const bounds = {
  first: 4356,
  last: 4451,
  count: 96,
  vertices: 4196,
  faces: 8292,
};
const A = Array.from({ length: 36 }, (_, i) => 2269 + i);
const B = Array.from({ length: 60 }, (_, i) => 2209 + i);
const c = "borage-original/cluster/1/corolla";
const point = (p: Pos, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a: V) => Math.hypot(...a);
const unit = (a: V) => mul(a, 1 / len(a));
const n = unit(tip.basis[1]);
const height = (p: V) => dot(sub(p, center), n) / R;
const rad = (p: V) => sub(sub(p, center), mul(n, height(p) * R));
const rho = (p: V) => len(rad(p)) / R;
const u = unit(rad(point(old.referencePosition, old.calyx.rim[0]))),
  v = cross(n, u);
const dir = (a: number) => add(mul(u, Math.cos(a)), mul(v, Math.sin(a)));
const phi = (a: V, k: number) => {
  const d = dir(k);
  return Math.atan2(dot(a, cross(n, d)), dot(a, d));
};
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);
const edges = (r: number[]) => r.map((v, i) => edge(v, r[(i + 1) % r.length]));

function verifySurvivors(m: Mesh) {
  assert.deepEqual(m.corolla.lowerRim, A);
  assert.deepEqual(m.corolla.upperRim, B);
  for (const name of ["position", "referencePosition"] as const)
    assert.deepEqual(m[name].subarray(0, 3 * bounds.vertices), old[name]);
  for (const name of ["vertexIds", "vertexOwners"] as const)
    assert.deepEqual(m[name].slice(0, bounds.vertices), old[name]);
  for (const name of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(m[name].slice(0, bounds.faces), [
      ...old[name].slice(0, bounds.first),
      ...old[name].slice(bounds.last + 1),
    ]);
  assert.deepEqual(
    m.index.subarray(0, 3 * bounds.faces),
    new Uint16Array([
      ...old.index.subarray(0, 3 * bounds.first),
      ...old.index.subarray(3 * (bounds.last + 1)),
    ]),
  );
  for (const name of [
    "calyx",
    "gynoecium",
    "ports",
    "mouth",
    "throat",
    "axisSample",
    "landmarks",
  ] as const)
    assert.deepEqual(m[name], old[name]);
  assert.ok(
    m.faceIds.every(
      (x) => !x.startsWith("borage-original/cluster/1/calyx/f/inner/shoulder/"),
    ),
    "old annulus retained",
  );
}

test("exact two-rim transplant retains all prior vertices and every non-band face in original order", () => {
  const m = buildBorageMatureOriginalCorolla();
  verifySurvivors(m);
  assert.ok(
    m.index instanceof Uint16Array &&
      m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array,
  );
  assert.deepEqual(new Float32Array(m.referencePosition), m.position);
  assert.deepEqual(buildBorageMatureOriginalCorolla(), m);
});

test("reject shifted rim geometry, changed original band winding and a retained annulus face", () => {
  const a = buildBorageMatureGynoecium();
  a.position[3 * A[3] + 2] += 0.00015;
  assert.throws(() => removeShoulderBand(a), /shoulder rim/);
  const b = buildBorageMatureGynoecium();
  [b.index[3 * bounds.first + 1], b.index[3 * bounds.first + 2]] = [
    b.index[3 * bounds.first + 2],
    b.index[3 * bounds.first + 1],
  ];
  assert.throws(() => removeShoulderBand(b), /shoulder band/);
  const m = buildBorageMatureOriginalCorolla();
  m.index = new Uint16Array([
    ...m.index,
    ...old.index.subarray(3 * bounds.first, 3 * bounds.first + 3),
  ]);
  m.faceIds.push(old.faceIds[bounds.first]);
  m.faceOwners.push(old.faceOwners[bounds.first]);
  assert.throws(() => verifySurvivors(m), /old annulus retained/);
});

function annulusAndLobes(m: Mesh, p: Pos) {
  const { innerTube, outerTube, petals } = m.corolla;
  const P = (i: number) => point(p, i);
  const mouth = innerTube[innerTube.length - 1],
    outside = outerTube[outerTube.length - 1];
  assert.equal(petals.length, 5);
  const h0 = Math.max(...mouth.map((i) => height(P(i))));
  const h1 = Math.max(...outside.map((i) => height(P(i))));
  const stigma = height(P(m.gynoecium.stigma.tip));
  assert.ok(
    h0 >= 1.22 && h0 <= 1.38 && h1 < h0 - 0.1 && stigma > h0 + 0.15,
    "short unobstructed throat/stigma",
  );
  assert.ok(
    outerTube
      .slice(1)
      .flat()
      .every((i) => rho(P(i)) <= 1.08),
    "overwide corolla tube",
  );
  assert.ok(
    innerTube
      .slice(1)
      .flat()
      .every((i) => rho(P(i)) <= 0.86),
    "overwide bore",
  );
  let minBore = Infinity,
    minPetalThickness = Infinity,
    maxPetalAngle = 0,
    maxSepalAngle = 0;
  let gynRadius = 0;
  for (const [i, id] of m.vertexOwners.entries())
    if (id.startsWith("borage-original/cluster/1/gynoecium/"))
      gynRadius = Math.max(gynRadius, rho(P(i)));
  for (let f = bounds.faces; f < m.faceIds.length; f++) {
    const rr = Array.from(m.index.subarray(3 * f, 3 * f + 3)).map((i) =>
      rad(P(i)),
    );
    const axis = unit(rr.reduce(add, [0, 0, 0] as V));
    minBore = Math.min(minBore, ...rr.map((p) => dot(p, axis) / R));
  }
  assert.ok(
    minBore > 0.735 && minBore - gynRadius > 0.1,
    "blocked or pinched open bore",
  );
  for (const [k, petal] of petals.entries()) {
    const { owner, top, back } = petal;
    const mid = ((2 * k + 1) * Math.PI) / 5;
    assert.equal(owner, c + "/petal/" + k);
    assert.equal(top.length, back.length);
    assert.ok(
      top[0].every((i) => mouth.includes(i)) &&
        back[0].every((i) => outside.includes(i)),
      "detached blade root",
    );
    let width = 0,
      reached = 0;
    for (const [j, row] of top.entries()) {
      const q = row.map(P);
      assert.equal(row.length, back[j].length);
      width = Math.max(
        width,
        ...q.flatMap((a) => q.map((b) => len(sub(a, b)) / R)),
      );
      reached = Math.max(reached, ...q.map(rho));
      if (j > 0)
        assert.ok(
          [...row, ...back[j]].every((i) => m.vertexOwners[i] === owner),
          "mixed petal identity",
        );
      for (const [k, i] of row.entries()) {
        const a = P(i),
          b = P(back[j][k]),
          gap = height(a) - height(b);
        minPetalThickness = Math.min(minPetalThickness, gap);
        assert.ok(gap > 0.075, "petal layers collapsed or reversed");
      }
      for (const i of [...row, ...back[j]]) {
        const vv = P(i),
          a = Math.abs(phi(rad(vv), mid));
        maxPetalAngle = Math.max(maxPetalAngle, a);
        assert.ok(a < Math.PI / 15 + 2e-5, "petal enters a sepal wedge");
        assert.ok(
          height(vv) > 1.0 && height(vv) < 1.65,
          "petal extruded instead of spreading",
        );
      }
    }
    const t = top[top.length - 1].map(P);
    assert.ok(
      reached > 4 &&
        reached < 5 &&
        width > 0.75 &&
        width / (reached - 0.84) < 0.4,
      "unrecognizable star lobe",
    );
    assert.ok(
      len(sub(t[0], t[t.length - 1])) / R < 0.25,
      "blade tip did not taper",
    );
  }
  for (const [k, s] of m.calyx.sepals.entries())
    for (const i of [...s.outer.flat(), ...s.inner.flat()]) {
      maxSepalAngle = Math.max(
        maxSepalAngle,
        Math.abs(phi(rad(P(i)), (2 * k * Math.PI) / 5)),
      );
    }
  const gap = ((Math.PI / 5 - maxPetalAngle - maxSepalAngle) * 180) / Math.PI;
  assert.ok(gap > 5.9, "no projected separation from calyx lobes");
  const sample = add(center, mul(n, 1.8 * R));
  // The full bore has a convex-projection clearance proof above. A winding
  // probe in the annulus near the already-present stigma must be air too.
  let angle = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = Array.from(m.index.subarray(i, i + 3)).map((j) =>
      sub(P(j), sample),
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
  assert.ok(Math.abs(angle) < 1e-8, "air near the visible stigma was filled");
  return {
    minBore,
    gynRadius,
    gapDeg: gap,
    minPairedPetalThickness: minPetalThickness,
  };
}

function topology(m: Mesh, p: Pos) {
  const nv = p.length / 3,
    nf = m.index.length / 3;
  assert.equal(m.vertexIds.length, nv);
  assert.equal(m.vertexOwners.length, nv);
  assert.equal(m.faceIds.length, nf);
  assert.equal(m.faceOwners.length, nf);
  assert.equal(new Set(m.faceIds).size, nf);
  assert.equal(new Set(m.vertexIds).size, nv);
  const count = new Set<string>();
  const owners = new Set([
    c + "/receptacle",
    c + "/tube",
    ...Array.from({ length: 5 }, (_, i) => c + "/petal/" + i),
  ]);
  const seam = new Set([...edges(A), ...edges(B)]);
  const seamVerts = new Set([...A, ...B]);
  const incidences = new Map<string, number>();
  const links = Array.from({ length: nv }, () => new Map<number, number>());
  let vol6 = 0,
    minNewAngle = 180,
    minNewAltitude = Infinity;
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3));
    assert.ok(ids.every((i) => i < nv) && new Set(ids).size === 3, "bad index");
    const [a, b, d] = ids.map((i) => sub(point(p, i), center));
    const doubleArea = len(cross(sub(b, a), sub(d, a)));
    assert.ok(doubleArea > 0, "degenerate triangle");
    vol6 += dot(a, cross(b, d));
    if (f >= bounds.faces) {
      const o = m.faceOwners[f];
      assert.ok(owners.has(o) && m.faceIds[f].startsWith(o + "/f/"));
      count.add(o);
      for (const i of ids) {
        assert.ok(
          i >= bounds.vertices || seamVerts.has(i),
          "borrowed non-seam vertex",
        );
        if (i >= bounds.vertices)
          assert.ok(
            m.vertexIds[i].startsWith(m.vertexOwners[i] + "/v/") &&
              owners.has(m.vertexOwners[i]),
          );
      }
    }
    for (let k = 0; k < 3; k++) {
      const i = ids[k],
        j = ids[(k + 1) % 3],
        l = ids[(k + 2) % 3];
      const e = edge(i, j),
        opposite = incidences.get(e);
      if (
        f >= bounds.faces &&
        opposite !== undefined &&
        opposite < bounds.faces
      )
        assert.ok(seam.delete(e), "shifted shared edge");
      incidences.set(e, f);
      assert.ok(!links[i].has(j), "repeated directed edge");
      links[i].set(j, l);
      if (f < bounds.faces) continue;
      const x = sub(point(p, j), point(p, i)),
        y = sub(point(p, l), point(p, i));
      minNewAltitude = Math.min(minNewAltitude, doubleArea / len(x));
      minNewAngle = Math.min(
        minNewAngle,
        (Math.atan2(len(cross(x, y)), dot(x, y)) * 180) / Math.PI,
      );
    }
  }
  assert.equal(count.size, 7);
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const start = link.keys().next().value!;
    let a = start;
    for (let k = 1; k <= link.size; k++) {
      assert.ok(links[a].has(i), "unpaired halfedge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== start || k === link.size),
        "split vertex link",
      );
    }
    assert.equal(a, start);
  }
  const visited = new Set([0]);
  for (const i of visited) for (const j of links[i].keys()) visited.add(j);
  assert.equal(visited.size, nv);
  assert.equal(seam.size, 0, "missing shared edge");
  assert.equal(nv - incidences.size + nf, 2);
  assert.ok(vol6 > 0);
  assert.ok(minNewAngle >= 10, "sliver face: " + minNewAngle);
  assert.ok(minNewAltitude > 0.004 * R, "collapsed triangle altitude");
  return {
    v: nv,
    e: incidences.size,
    f: nf,
    volume: vol6 / 6,
    minNewAngle,
    minNewAltitude,
  };
}

test("both actual encodings retain a single outward cyclic-link manifold, a clear bore and five stellate blades", (t) => {
  const m = buildBorageMatureOriginalCorolla();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(m, p),
        ...annulusAndLobes(m, p),
      }),
    );
});
test("shifted new attachment and spurious throat cap are rejected", () => {
  const m = buildBorageMatureOriginalCorolla();
  const i = 3 * bounds.faces;
  m.index[i] = A[2];
  assert.throws(
    () => topology(m, m.position),
    /bad index|shifted shared edge|unpaired halfedge|split vertex link|repeated directed edge|missing shared edge/,
  );
  const next = buildBorageMatureOriginalCorolla();
  const throat = next.corolla.innerTube[next.corolla.innerTube.length - 1];
  const newCenter = next.position.length / 3;
  next.position = new Float32Array([
    ...next.position,
    ...add(center, mul(n, 1.34 * R)),
  ]);
  next.index = new Uint16Array([
    ...next.index,
    ...throat.flatMap((j, k) => [
      newCenter,
      j,
      throat[(k + 1) % throat.length],
    ]),
  ]);
  next.faceIds.push(...throat.map((_, k) => c + "/tube/f/plug/" + k));
  assert.throws(
    () => annulusAndLobes(next, next.position),
    /blocked or pinched open bore/,
  );
});
test("widening a new lobe into the neighboring sepal wedge is rejected", () => {
  const m = buildBorageMatureOriginalCorolla();
  const x = m.corolla.petals[0].top[3][0],
    p = m.position;
  const q = point(p, x),
    a = height(q),
    r = rho(q);
  p.set(add(center, mul(add(mul(n, a), mul(dir(Math.PI / 30), r)), R)), 3 * x);
  assert.throws(() => annulusAndLobes(m, p), /petal enters a sepal wedge/);
});
