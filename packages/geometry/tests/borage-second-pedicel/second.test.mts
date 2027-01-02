import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageMatureFaucalScales } from "../../src/borage/mature-faucal-scales/index.mjs";
import { buildBorageSecondPedicel } from "../../src/borage/second-pedicel/index.mjs";
import { openContinuation } from "../../src/borage/second-pedicel/transplant.mjs";

type M = ReturnType<typeof buildBorageSecondPedicel>;
type P = Float64Array | Float32Array;
type V = [number, number, number];
const prior = buildBorageMatureFaucalScales();
const {
  axis,
  pedicels: [, pedicel],
  clusters: [, , tip],
} = borageFrames();
const [root, p1, p2, end] = pedicel.points,
  origin = axis.points[2],
  distal = axis.points[3];
const capSlot = 1992,
  begin = 3936,
  endFace = 3960;
const faceLimit = prior.faceIds.length - 24,
  vertexLimit = prior.vertexIds.length;
const collar = "borage-fork/collar/0-2",
  rim = Array.from({ length: 24 }, (_, i) => 503 + i);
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
const oldCenterId = axis.id + "/v/cap/continuation";

function preserve(m: M) {
  assert.equal(prior.vertexIds[capSlot], oldCenterId);
  assert.equal(m.vertexIds[capSlot], axis.id + "/v/cap/distal-continuation");
  assert.equal(m.ports.continuation.center, capSlot);
  assert.equal(m.vertexIds.includes(oldCenterId), false);
  assert.deepEqual(m.secondFork.proximalRim, rim);
  assert.deepEqual(m.ports.base, prior.ports.base);
  assert.equal(m.tipClusterId, prior.tipClusterId);
  assert.equal(m.secondFork.tipClusterId, tip.id);
  for (const k of ["referencePosition", "position"] as const) {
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
    m.faceIds.every((id) => !id.startsWith(axis.id + "/f/cap/continuation/")),
    "old continuation cap retained",
  );
  for (const k of [
    "calyx",
    "gynoecium",
    "corolla",
    "androecium",
    "faucalScales",
    "mouth",
    "throat",
    "axisSample",
    "landmarks",
  ] as const)
    assert.deepEqual(m[k], prior[k]);
}
test("only the old continuation cap and its retired center slot change", () => {
  const m = buildBorageSecondPedicel();
  preserve(m);
  assert.ok(
    m.index instanceof Uint16Array &&
      m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageSecondPedicel(), m);
});
test("guard rejects a shifted rim, reversed proof cap and reintroduced obsolete cap", () => {
  const a = buildBorageMatureFaucalScales();
  a.position[3 * rim[1]] += 0.0002;
  assert.throws(() => openContinuation(a), /continuation rim/);
  const b = buildBorageMatureFaucalScales();
  [b.index[3 * begin + 1], b.index[3 * begin + 2]] = [
    b.index[3 * begin + 2],
    b.index[3 * begin + 1],
  ];
  assert.throws(() => openContinuation(b), /continuation cap/);
  const m = buildBorageSecondPedicel();
  m.faceIds.push(prior.faceIds[begin]);
  m.faceOwners.push(prior.faceOwners[begin]);
  assert.throws(() => preserve(m), /old continuation cap retained/);
});

function sourceFrames(m: M, p: P) {
  const tol = p instanceof Float32Array ? 5e-8 : 1e-13;
  const near = (a: V, b: V) =>
    assert.ok(len(sub(a, b)) < tol, "actual source control mismatch");
  const branch = m.secondFork;
  assert.deepEqual(branch.root, { axisT: 0.3, position: root });
  assert.deepEqual(branch.axisRange, [0.25, 0.375]);
  assert.ok(
    dot(unit(sub(average(p, branch.firstAxisRing), origin)), n) > 0.995,
    "lost proximal tangent",
  );
  assert.ok(branch.mouth.length === 24 && branch.throat.length === 24);
  for (const k of [0, 12]) {
    const r = len(sub(xyz(p, branch.mouth[k]), root));
    assert.ok(
      Math.abs(r - (axis.radius + 0.3 * (axis.endRadius - axis.radius))) < tol,
      "mouth not centered at exact root",
    );
  }
  const direction = unit(sub(p1, root)),
    start = add(root, mul(direction, 0.04));
  near(average(p, branch.throat), start);
  for (const i of branch.throat) {
    const d = sub(xyz(p, i), start);
    assert.ok(
      Math.abs(len(d) - pedicel.radius) < tol &&
        Math.abs(dot(d, direction)) < tol,
    );
  }
  near(average(p, branch.landmarks[0]), p1);
  near(average(p, branch.landmarks[1]), mul(add(p1, p2), 0.5));
  near(average(p, branch.landmarks[2]), p2);
  const arr = unit(tip.basis[1]);
  near(tip.position, end);
  near(unit(sub(end, p2)), arr);
  for (const [port, location, r] of [
    [m.ports.second, end, pedicel.endRadius],
    [
      m.ports.continuation,
      distal,
      axis.radius + 0.375 * (axis.endRadius - axis.radius),
    ],
  ] as const) {
    near(average(p, port.rim), location);
    near(xyz(p, port.center), location);
    for (const j of port.rim) {
      const d = sub(xyz(p, j), location);
      assert.ok(Math.abs(len(d) - r) < tol);
      if (port === m.ports.second)
        assert.ok(Math.abs(dot(d, arr)) < tol, "arrival frame mismatch");
    }
  }
}

function envelope(m: M, p: P) {
  const boundary = new Set(rim);
  let oldH = -Infinity,
    oldZ = -Infinity,
    minClearance = Infinity;
  for (let i = 0; i < vertexLimit; i++) {
    if (i === capSlot || boundary.has(i)) continue;
    const q = xyz(p, i);
    oldH = Math.max(oldH, H(q));
    oldZ = Math.max(oldZ, q[2]);
  }
  assert.ok(oldH < -0.0194 && oldZ < 0.26018);
  for (let i = faceLimit; i < m.faceIds.length; i++) {
    const ids = Array.from(m.index.subarray(3 * i, 3 * i + 3)),
      q = ids.map((j) => xyz(p, j));
    // Entire triangles are convex: a uniform forward or upward separation
    // is stronger than choosing a different admissible side per vertex.
    const forward = q.every((v, j) =>
      boundary.has(ids[j]) ? Math.abs(H(v)) < 3e-8 : H(v) > 0.0003,
    );
    const upward = q.every((v) => v[2] > 0.274);
    assert.ok(
      forward || upward,
      "violates original-shell support envelope: " + m.faceIds[i],
    );
    if (!ids.some((i) => boundary.has(i))) {
      minClearance = Math.min(
        minClearance,
        Math.max(
          Math.min(...q.map(H)) - oldH,
          Math.min(...q.map((v) => v[2])) - oldZ,
        ),
      );
    }
  }
  return { oldH, oldZ, minClearance };
}

function throat(m: M, p: P) {
  const d = unit(sub(p1, root)),
    start = add(root, mul(d, 0.04));
  let min = Infinity,
    winding = 0;
  const mid = mul(add(root, start), 0.5);
  for (let i = 0; i < m.index.length; i += 3) {
    const ids = Array.from(m.index.subarray(i, i + 3)),
      q = ids.map((j) => xyz(p, j));
    const [x, y, z] = q.map((v) => sub(v, mid));
    winding +=
      2 *
      Math.atan2(
        dot(x, cross(y, z)),
        len(x) * len(y) * len(z) +
          dot(x, y) * len(z) +
          dot(x, z) * len(y) +
          dot(y, z) * len(x),
      );
    const c = sub(average(p, ids), root);
    const options = [
      c,
      sub(c, mul(d, dot(c, d))),
      sub(c, mul(d, 0.04)),
      n,
      mul(n, -1),
    ];
    const gaps = options
      .filter((v) => len(v) > 0)
      .map(unit)
      .map(
        (v) =>
          Math.min(...q.map((a) => dot(a, v))) -
          Math.max(dot(root, v), dot(start, v)),
      );
    min = Math.min(min, Math.max(...gaps));
  }
  assert.ok(min > 0.009, "second throat is pinched: " + min);
  assert.ok(
    Math.abs(winding / (4 * Math.PI) - 1) < 1e-9,
    "second throat path is not inside continuous tissue",
  );
  return min;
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
  const seams = new Map([
    [axis.id, ringEdges(m.secondFork.mouth)],
    [pedicel.id, ringEdges(m.secondFork.throat)],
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
        [axis.id, pedicel.id, collar].includes(o) &&
          m.faceIds[f].startsWith(o + "/f/"),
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
          const owner = o === collar ? m.faceOwners[prev] : o;
          assert.ok(
            (o === collar || m.faceOwners[prev] === collar) &&
              seams.get(owner)?.delete(e),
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
  for (const port of [m.ports.continuation, m.ports.second])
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

test("true second fork shares both walls, follows the source and stays inside certified collision supports", (t) => {
  const m = buildBorageSecondPedicel();
  for (const p of [m.referencePosition, m.position]) {
    sourceFrames(m, p);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(m, p),
        ...envelope(m, p),
        throat: throat(m, p),
      }),
    );
  }
});

test("wrong seam phase, backwards extension and a pinched section are all rejected", () => {
  const m = buildBorageSecondPedicel(),
    p = m.position;
  const f = 3 * faceLimit;
  [m.index[f + 1], m.index[f + 2]] = [m.index[f + 2], m.index[f + 1]];
  assert.throws(
    () => topology(m, p),
    /repeated directed edge|unpaired halfedge/,
  );
  [m.index[f + 1], m.index[f + 2]] = [m.index[f + 2], m.index[f + 1]];
  m.index[f] = rim[3];
  assert.throws(
    () => topology(m, p),
    /wrong continuation seam|repeated directed edge|unpaired halfedge|split link/,
  );
  m.index[f] = rim[0];
  const back = p.slice(),
    i = m.secondFork.firstAxisRing[3];
  back.set(sub(origin, mul(n, 0.025)), 3 * i);
  assert.throws(() => envelope(m, back), /support envelope/);
  const pinch = p.slice(),
    j = m.secondFork.throat[0],
    q = average(p, m.secondFork.throat);
  pinch.set(add(q, mul(sub(xyz(p, j), q), 0.1)), 3 * j);
  assert.throws(() => throat(m, pinch), /throat is pinched/);
});
