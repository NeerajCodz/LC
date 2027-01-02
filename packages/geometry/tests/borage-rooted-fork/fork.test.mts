import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageRootedFork } from "../../src/borage/rooted-fork/index.mjs";

type Mesh = ReturnType<typeof buildBorageRootedFork>;
type Buffer = Float32Array | Float64Array;
type Vec = [number, number, number];
const {
  axis,
  pedicels: [stem],
  clusters: [, tip],
} = borageFrames();
const collar = "borage-fork/collar/0-1";

function point(p: Buffer, i: number): Vec {
  return [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
}
function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function mul(a: Vec, k: number): Vec {
  return [a[0] * k, a[1] * k, a[2] * k];
}
function dot(a: Vec, b: Vec) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: Vec, b: Vec): Vec {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
const length = (a: Vec) => Math.hypot(...a);
const unit = (a: Vec) => mul(a, 1 / length(a));
const center = (p: Buffer, ids: number[]) =>
  mul(
    ids.reduce<Vec>((a, i) => add(a, point(p, i)), [0, 0, 0]),
    1 / ids.length,
  );

function checkFrames(m: Mesh, p: Buffer) {
  const tolerance = p instanceof Float32Array ? 4e-8 : 1e-13;
  const near = (a: Vec, b: Vec) =>
    assert.ok(length(sub(a, b)) < tolerance, "source alignment");
  const [root, p1, p2, end] = stem.points;
  assert.equal(m.coordinateSpace, "borage-head-local");
  assert.equal(m.units, "legacy-authored-units-unresolved");
  assert.equal(m.root.axisT, 0.14);
  assert.deepEqual(m.root.position, root);
  assert.equal(m.tipClusterId, tip.id);
  assert.equal(tip.kind, "mature");

  // Check real mesh stations rather than trusting the source frame metadata.
  for (const [port, location, radius] of [
    [m.ports.base, axis.points[0], axis.radius],
    [
      m.ports.continuation,
      axis.points[2],
      axis.radius + (axis.endRadius - axis.radius) / 4,
    ],
    [m.ports.mature, end, stem.endRadius],
  ] as const) {
    near(point(p, port.center), location);
    near(center(p, port.rim), location);
    for (const i of port.rim)
      assert.ok(
        Math.abs(length(sub(point(p, i), location)) - radius) < tolerance,
      );
  }
  const arrival = unit(tip.basis[1]);
  near(end, tip.position);
  near(unit(sub(end, p2)), arrival);
  for (const i of m.ports.mature.rim)
    assert.ok(Math.abs(dot(sub(point(p, i), end), arrival)) < tolerance);
  near(center(p, m.axisSample), axis.points[1]);
  near(center(p, m.landmarks[0]), p1);
  near(center(p, m.landmarks[1]), p2);
  const direction = unit(sub(p1, root));
  const start = add(root, mul(direction, 0.035));
  near(center(p, m.throat), start);
  for (const i of m.throat) {
    const d = sub(point(p, i), start);
    assert.ok(Math.abs(length(d) - stem.radius) < tolerance);
    assert.ok(Math.abs(dot(d, direction)) < tolerance);
  }
  // Opposite samples across the branch sit on the root station, not the .125 sample.
  for (const k of [0, m.mouth.length / 2]) {
    const delta = sub(point(p, m.mouth[k]), root);
    const r = axis.radius + (axis.endRadius - axis.radius) * stem.axisT;
    assert.ok(Math.abs(length(delta) - r) < tolerance, "mouth axis station");
  }
}

test("the sampled shaft, exact root and first mature source controls survive both encodings", () => {
  const m = buildBorageRootedFork();
  assert.ok(m.position instanceof Float32Array);
  assert.ok(m.referencePosition instanceof Float64Array);
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  for (const p of [m.referencePosition, m.position]) checkFrames(m, p);
});
test("snapping an actual root rim sample to the nearest axis knot fails", () => {
  const m = buildBorageRootedFork();
  const i = m.mouth[0],
    p = m.referencePosition;
  p.set(add(point(p, i), sub(axis.points[1], stem.points[0])), 3 * i);
  assert.throws(() => checkFrames(m, p), /mouth axis station/);
});
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);
const ringEdges = (ring: number[]) =>
  new Set(ring.map((a, i) => edge(a, ring[(i + 1) % ring.length])));

function topology(m: Mesh, p: Buffer) {
  const v = p.length / 3,
    f = m.index.length / 3;
  assert.ok(m.index instanceof Uint16Array);
  assert.equal(m.vertexIds.length, v);
  assert.equal(m.faceIds.length, f);
  assert.equal(new Set(m.vertexIds).size, v);
  assert.equal(new Set(m.faceIds).size, f);
  assert.equal(m.faceOwners.length, f);
  assert.equal(m.vertexOwners.length, v);
  const links = Array.from({ length: v }, () => new Map<number, number>());
  const edges = new Map<string, string[]>();
  const mouth = new Set(m.mouth),
    throat = new Set(m.throat);
  const boundary = new Map([
    [axis.id, ringEdges(m.mouth)],
    [stem.id, ringEdges(m.throat)],
  ]);
  assert.equal(mouth.size, 24);
  assert.equal(throat.size, 24);
  const counter = new Map<string, number>();
  let volume6 = 0,
    angle = 0,
    minArea = Infinity;
  for (let i = 0; i < f; i++) {
    const ids = Array.from(m.index.subarray(i * 3, i * 3 + 3));
    const owner = m.faceOwners[i];
    assert.ok([axis.id, stem.id, collar].includes(owner));
    counter.set(owner, (counter.get(owner) ?? 0) + 1);
    for (let j = 0; j < 3; j++) {
      const a = ids[j],
        b = ids[(j + 1) % 3],
        c = ids[(j + 2) % 3];
      assert.ok(a < v && b < v && c < v && a !== b);
      const label = m.vertexOwners[a];
      assert.ok(
        owner === label ||
          (owner === collar &&
            (label === axis.id
              ? mouth.has(a)
              : label === stem.id && throat.has(a))),
        "exclusive ownership",
      );
      assert.ok(!links[a].has(b), "duplicate directed halfedge");
      links[a].set(b, c);
      const k = edge(a, b);
      if (!edges.has(k)) edges.set(k, []);
      edges.get(k)!.push(owner);
    }
    const [a, b, c] = ids.map((j) => sub(point(p, j), stem.points[0]));
    const area = length(cross(sub(b, a), sub(c, a))) / 2;
    assert.ok(area > 0, "zero-area face");
    minArea = Math.min(area, minArea);
    const det = dot(a, cross(b, c));
    volume6 += det;
    // Oriented solid angle: the actual authored root must be inside the shell.
    angle +=
      2 *
      Math.atan2(
        det,
        length(a) * length(b) * length(c) +
          dot(a, b) * length(c) +
          dot(b, c) * length(a) +
          dot(c, a) * length(b),
      );
  }
  for (const [k, owners] of edges) {
    assert.equal(owners.length, 2, "unpaired edge");
    if (owners[0] !== owners[1]) {
      assert.ok(owners.includes(collar));
      assert.ok(
        boundary.get(owners.find((x) => x !== collar)!)?.delete(k),
        "unexpected cross-owner edge",
      );
    }
  }
  for (const rim of boundary.values())
    assert.equal(rim.size, 0, "missing shared seam");
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const first = link.keys().next().value!;
    let a = first;
    for (let step = 0; step < link.size; step++) {
      assert.ok(links[a].has(i), "reverse halfedge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== first || step === link.size - 1),
        "split or open vertex link",
      );
    }
    assert.equal(a, first);
  }
  const seen = new Set([0]);
  for (const i of seen) for (const j of links[i].keys()) seen.add(j);
  assert.equal(seen.size, v, "multiple shells");
  for (const port of Object.values(m.ports)) {
    const fan = links[port.center];
    assert.deepEqual(new Set(fan.keys()), new Set(port.rim));
    assert.deepEqual(
      new Set([...fan].map(([a, b]) => edge(a, b))),
      ringEdges(port.rim),
    );
  }
  assert.equal(v - edges.size + f, 2);
  assert.ok(volume6 > 0);
  assert.ok(Math.abs(angle / (4 * Math.PI) - 1) < 1e-10);
  return {
    v,
    e: edges.size,
    f,
    volume: volume6 / 6,
    minArea,
    owners: Object.fromEntries(counter),
  };
}

// Each triangle must admit a separating plane from the entire straight
// root-to-throat segment. Its projected gap bounds distance from below;
// a failed search is a hold, not permission to ignore that triangle.
function clearance(m: Mesh, p: Buffer) {
  const a = stem.points[0],
    d = unit(sub(stem.points[1], a));
  const b = add(a, mul(d, 0.035));
  let lower = Infinity;
  for (let i = 0; i < m.index.length; i += 3) {
    const ids = Array.from(m.index.subarray(i, i + 3));
    const q = sub(center(p, ids), a);
    const candidates = [q, sub(q, mul(d, dot(q, d))), sub(q, sub(b, a))];
    let best = -Infinity;
    for (const n of candidates) {
      if (!length(n)) continue;
      const u = unit(n);
      const gap =
        Math.min(...ids.map((j) => dot(point(p, j), u))) -
        Math.max(dot(a, u), dot(b, u));
      best = Math.max(best, gap);
    }
    lower = Math.min(lower, best);
  }
  assert.ok(lower > 0.01, "pinched root-to-throat corridor: " + lower);
  return lower;
}

test("one outward manifold, two shared seams and an open throat in authored units", (t) => {
  const m = buildBorageRootedFork();
  for (const p of [m.referencePosition, m.position]) {
    const report = topology(m, p);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...report,
        clearance: clearance(m, p),
      }),
    );
  }
});
test("fresh buffers and repeatable ordered IDs", () => {
  const a = buildBorageRootedFork(),
    b = buildBorageRootedFork();
  assert.deepEqual(a, b);
  for (const key of [
    "index",
    "referencePosition",
    "position",
    "faceIds",
    "vertexIds",
    "faceOwners",
    "vertexOwners",
  ] as const)
    assert.notEqual(a[key], b[key]);
});
test("reject a missing port cap triangle", () => {
  const m = buildBorageRootedFork();
  m.index = m.index.slice(0, -3);
  m.faceIds.pop();
  m.faceOwners.pop();
  assert.throws(() => topology(m, m.position), /unpaired edge/);
});
test("reject a pedicel face mislabelled as the parent", () => {
  const m = buildBorageRootedFork();
  m.faceOwners[m.faceOwners.indexOf(stem.id)] = axis.id;
  assert.throws(() => topology(m, m.position), /exclusive ownership/);
});
test("pinching only the emitted throat rejects the Float32 asset", () => {
  const m = buildBorageRootedFork();
  const i = m.throat[0],
    c = center(m.position, m.throat);
  m.position.set(add(c, mul(sub(point(m.position, i), c), 0.1)), 3 * i);
  assert.throws(() => clearance(m, m.position), /pinched/);
});
// A nonzero area alone still admits needle-like triangles or a folded
// collar. Keep even the slender, tapered pedicel above a 10-degree floor
// and require wall neighbors to agree to within a quarter turn.
test("no sliver triangles or flipped wall neighbors", (t) => {
  const m = buildBorageRootedFork();
  const caps = new Set(Object.values(m.ports).map((port) => port.center));
  for (const p of [m.referencePosition, m.position]) {
    const normals = new Map<string, Vec>();
    let minAngle = 180;
    for (let i = 0; i < m.index.length; i += 3) {
      const ids = Array.from(m.index.subarray(i, i + 3));
      const wall = ids.every((id) => !caps.has(id));
      for (let j = 0; j < 3; j++) {
        const a = ids[j],
          b = ids[(j + 1) % 3],
          c = ids[(j + 2) % 3];
        const u = unit(sub(point(p, b), point(p, a))),
          v = unit(sub(point(p, c), point(p, a)));
        minAngle = Math.min(minAngle, (Math.acos(dot(u, v)) * 180) / Math.PI);
        if (!wall) continue;
        const n = unit(cross(u, v)),
          k = edge(a, b),
          adjacent = normals.get(k);
        if (adjacent) assert.ok(dot(n, adjacent) > 0, "wall fold at " + k);
        normals.set(k, n);
      }
    }
    assert.ok(minAngle >= 10, "minimum corner angle: " + minAngle);
    t.diagnostic(p.constructor.name + " minimum angle: " + minAngle);
  }
});

test("reject duplicated identity, reversed winding and false collar ownership", () => {
  const m = buildBorageRootedFork();
  assert.throws(() =>
    topology(
      {
        ...m,
        faceIds: m.faceIds.map((id, i) => (i === 1 ? m.faceIds[0] : id)),
      },
      m.position,
    ),
  );
  const ownership = m.vertexOwners.slice();
  ownership[m.mouth[0]] = collar;
  assert.throws(
    () => topology({ ...m, vertexOwners: ownership }, m.position),
    /exclusive ownership/,
  );
  [m.index[0], m.index[1]] = [m.index[1], m.index[0]];
  assert.throws(() => topology(m, m.position), /duplicate directed halfedge/);
});
