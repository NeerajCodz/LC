import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFifthYoungCalyx } from "../../src/borage/young-fifth-calyx/index.mjs";

type I = [bigint, bigint, bigint];
type V = [number, number, number];
type P = Float64Array | Float32Array;
const m = buildBorageFifthYoungCalyx();
const bud = m.youngBudFifth;
const group = "borage-original/cluster/5/";
const flap = "borage-original/cluster/4/corolla/faucal-scale/";
const newFace = (f: number) => m.faceOwners[f].startsWith(group);
const corners = (f: number): V => [
  m.index[3 * f],
  m.index[3 * f + 1],
  m.index[3 * f + 2],
];
const mount = new Set(bud.mount);
const at = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const vector = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const outer = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot3 = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const degree = 180 / Math.PI;
const len = (a: V) => Math.hypot(...a);
const edgeKey = (i: number, j: number) =>
  Math.min(i, j) * 65536 + Math.max(i, j);
const next = (j: number) => (j + 1) % 3;

test("the real output is one outward genus-zero manifold with a substantial continuous folded disk", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const links = Array.from(
      { length: m.vertexIds.length },
      () => new Map<number, number>(),
    );
    const edges = new Map<
      number,
      { a: number; b: number; f: number; count: number }
    >();
    const normals: V[] = [];
    let vol = 0,
      localVol = 0,
      localFaces = 0;
    let minAngle = Infinity,
      minAltitude = Infinity,
      bend = 0,
      joinBend = 0,
      seam = 0;
    const O: V = [0.53, -0.04, 0.09];
    for (const [f, id] of m.faceIds.entries()) {
      const q = corners(f),
        [a, b, c] = q.map((i) => at(p, i));
      const A = vector(b, a),
        B = vector(c, b),
        C = vector(a, c);
      const n = outer(A, B),
        s = len(n);
      assert.ok(s > 0, "flat triangle " + id);
      normals.push(n);
      const v = dot3(vector(a, O), outer(vector(b, O), vector(c, O))) / 6;
      vol += v;
      if (newFace(f)) {
        localFaces++;
        localVol += v; // virtual opposite floor fan through O contributes zero
        const ab = len(A),
          bc = len(B),
          ca = len(C);
        minAltitude = Math.min(minAltitude, s / Math.max(ab, bc, ca));
        minAngle = Math.min(
          minAngle,
          degree * Math.asin(s / Math.max(ab * bc, bc * ca, ca * ab)),
        );
      }
      for (let j = 0; j < 3; j++) {
        const a = q[j],
          b = q[next(j)],
          c = q[next(next(j))];
        assert.ok(
          links[a] && !links[a].has(b),
          "duplicate directed vertex link",
        );
        links[a].set(b, c);
        const key = edgeKey(a, b),
          e = edges.get(key);
        if (!e) {
          edges.set(key, { a, b, f, count: 1 });
          continue;
        }
        assert.ok(
          e.count === 1 && a === e.b && b === e.a,
          "bad opposite halfedge",
        );
        e.count++;
        if (!newFace(f) && !newFace(e.f)) continue;
        const p = normals[e.f];
        const wall = degree * Math.atan2(len(outer(n, p)), dot3(n, p));
        if (newFace(f) !== newFace(e.f)) {
          assert.ok(mount.has(a) && mount.has(b));
          seam++;
          joinBend = Math.max(joinBend, wall);
        } else bend = Math.max(bend, wall);
      }
    }
    assert.equal(seam, 24);
    assert.equal(localFaces, 3768);
    assert.ok(
      [...edges.values()].every((e) => e.count === 2),
      "boundary remaining",
    );
    for (const link of links) {
      const first = link.keys().next().value;
      assert.ok(first !== undefined, "unused vertex");
      let count = 0,
        i = first;
      do {
        const j = link.get(i);
        assert.ok(
          j !== undefined && ++count <= link.size,
          "broken vertex link",
        );
        i = j;
      } while (i !== first);
      assert.equal(count, link.size, "pinched vertex link");
    }
    const reached = new Uint8Array(links.length),
      stack = [0];
    reached[0] = 1;
    while (stack.length) {
      for (const j of links[stack.pop()!].keys()) {
        if (reached[j]) continue;
        reached[j] = 1;
        stack.push(j);
      }
    }
    assert.ok(reached.every(Boolean), "unattached surface component");
    assert.equal(links.length - edges.size + m.faceIds.length, 2);
    assert.ok(vol > 0 && localVol > 4.5e-6, "reversed or collapsed volume");
    assert.ok(
      minAngle > 12 && minAltitude > 0.000085,
      "sliver in folded calyx",
    );
    assert.ok(bend < 75 && joinBend < 2, "fold or stalk kink");
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        V: links.length,
        E: edges.size,
        F: m.faceIds.length,
        seam,
        minAngle,
        minAltitude,
        bend,
        joinBend,
        vol,
        localVol,
      }),
    );
  }
});

const sub = (a: I, b: I): I => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: I, b: I) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: I, b: I): I => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function dyadic(a: V): I {
  // Multiplying by a power of two is exact here. BigInt refuses data that
  // cannot be represented at the common scale; there is no rounded input.
  return a.map((x) => BigInt(x * 2 ** 128)) as I;
}
function exactTriangle(point: (i: number) => I, index: V) {
  const q = index.map(point);
  const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
  assert.ok(dot(n, n) > 0n, "degenerate exact triangle");
  const sides = q.map((a, i) => cross(n, sub(q[next(i)], a)));
  function where(p: I) {
    const h = dot(n, sub(p, q[0]));
    return [h, -h, ...sides.map((s, i) => dot(s, sub(p, q[i])))];
  }
  return { index, q, where };
}
type Simplex = ReturnType<typeof exactTriangle>;

function exactReaches(a: Simplex, b: Simplex) {
  const halfspaces = a.q.map(b.where);
  for (let i = 0; i < 3; i++) {
    const j = next(i),
      start = b.index.includes(a.index[i]),
      end = b.index.includes(a.index[j]);
    if (start && end) continue;
    let left = 0n,
      ld = 1n,
      right = 1n,
      rd = 1n;
    for (let k = 0; k < 5; k++) {
      const g = halfspaces[i][k],
        h = halfspaces[j][k];
      if (g < 0n && h < 0n) {
        left = 2n;
        ld = 1n;
        break;
      }
      if (g < 0n && -g * ld > (h - g) * left) {
        left = -g;
        ld = h - g;
      }
      if (h < 0n && g * rd < (g - h) * right) {
        right = g;
        rd = g - h;
      }
    }
    if (left * rd > right * ld) continue;
    if (start && right === 0n) continue;
    if (end && left === ld) continue;
    return true;
  }
  return false;
}
function forbidden(a: Simplex, b: Simplex) {
  return (
    a.index.every((i) => b.index.includes(i)) ||
    exactReaches(a, b) ||
    exactReaches(b, a)
  );
}
function pierces(a: I, b: I, t: Simplex) {
  const u = t.where(a),
    v = t.where(b);
  const abs = (x: bigint) => (x < 0n ? -x : x);
  return (
    u[0] * v[0] < 0n &&
    [2, 3, 4].every((k) => u[k] * abs(v[0]) + v[k] * abs(u[0]) > 0n)
  );
}

type B = { f: number; q: V; lo: V; hi: V; young: boolean };
function box(p: P, f: number): B {
  const q = corners(f);
  const a = q.map((i) => at(p, i));
  const lo = [0, 1, 2].map((i) => Math.min(...a.map((a) => a[i]))) as V;
  const hi = [0, 1, 2].map((i) => Math.max(...a.map((a) => a[i]))) as V;
  return { f, q, lo, hi, young: newFace(f) };
}
function separation(p: P) {
  const N: V = [0.3201120588343208, -0.880308161794383, 0.350122564350038];
  const O: V = [0.53, -0.04, 0.09];
  let minYoungH = Infinity,
    maxFlapH = -Infinity,
    maxYoungY = -Infinity,
    minFlapY = Infinity;
  let youngF = 0,
    flapF = 0;
  for (const [f, id] of m.faceIds.entries()) {
    const isYoung = newFace(f);
    const isFlap = id.startsWith(flap);
    assert.equal(isYoung, id.startsWith(group));
    assert.equal(isFlap, m.faceOwners[f].startsWith(flap));
    if (!isYoung && !isFlap) continue;
    if (isYoung) youngF++;
    else flapF++;
    for (const i of corners(f)) {
      const q = at(p, i),
        h = dot3(vector(q, O), N) / 0.0085;
      if (isYoung) {
        minYoungH = Math.min(h, minYoungH);
        maxYoungY = Math.max(q[1], maxYoungY);
      } else {
        maxFlapH = Math.max(h, maxFlapH);
        minFlapY = Math.min(q[1], minFlapY);
      }
    }
  }
  const gapY = minFlapY - maxYoungY,
    gapH = minYoungH - maxFlapH;
  assert.equal(youngF, 3768);
  assert.equal(flapF, 1930);
  // World Y endpoints are exact encoded inputs; affine triangles can't
  // exceed their closed Y interval. Check the fifth axial frame as well.
  assert.ok(gapY > 0.1 && gapH > 19.24, "fourth faucal clearance lost");
  return {
    gapY,
    gapH,
    minYoungH,
    maxFlapH,
    fifthByFourthPairs: youngF * flapF,
  };
}

test("no forbidden triangles meet across the entire composed shell in either precise encoding", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const boxes = m.faceIds
      .map((_, f) => box(p, f))
      .sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);
    const exact = new Map<number, Simplex>();
    const points = Array.from({ length: m.vertexIds.length }, (_, i) =>
      dyadic(at(p, i)),
    );
    function get(e: B) {
      let s = exact.get(e.f);
      if (!s) {
        s = exactTriangle((i) => points[i], e.q);
        exact.set(e.f, s);
      }
      return s;
    }
    let candidates = 0,
      youngPairs = 0,
      seam = 0,
      oldNew = 0,
      fourthCandidates = 0;
    for (const [i, a] of boxes.entries())
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (b.lo[0] > a.hi[0]) break;
        if (
          a.lo[1] > b.hi[1] ||
          b.lo[1] > a.hi[1] ||
          a.lo[2] > b.hi[2] ||
          b.lo[2] > a.hi[2]
        )
          continue;
        candidates++;
        if (a.young || b.young) youngPairs++;
        assert.ok(
          !forbidden(get(a), get(b)),
          m.faceIds[a.f] + " intersects " + m.faceIds[b.f],
        );
        if (a.young === b.young) continue;
        oldNew++;
        const old = a.young ? b : a;
        assert.equal(
          m.faceOwners[old.f],
          "borage-preview/stalk/5",
          "foreign candidate reached fifth calyx",
        );
        if (m.faceIds[old.f].startsWith(flap)) fourthCandidates++;
        const shared = a.q.filter((i) => b.q.includes(i));
        assert.ok(
          shared.every((i) => mount.has(i)),
          "foreign indexed simplex",
        );
        if (shared.length === 2) seam++;
      }
    assert.equal(seam, 24);
    assert.equal(fourthCandidates, 0);
    assert.ok(youngPairs > 23000 && oldNew >= 180 && candidates > youngPairs);
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        pairs: (boxes.length * (boxes.length - 1)) / 2,
        candidates,
        youngPairs,
        seam,
        oldNew,
        fourthCandidates,
        ...separation(p),
      }),
    );
  }
});

test("duplicate, off-rim contact and true interior shell/stalk crossings stay distinguishable", () => {
  const pts: V[] = [
    [0, 0, 0],
    [3, 0, 0],
    [0, 3, 0],
    [0, -1, 0],
    [-1, 0, 1],
    [0, 0, 0],
    [2, 2, 0],
    [1, 1, -1],
    [1, 1, 1],
  ];
  const tri = (q: V) => exactTriangle((i) => dyadic(pts[i]), q);
  const a = tri([0, 1, 2]);
  assert.equal(forbidden(a, tri([1, 0, 3])), false);
  assert.equal(forbidden(a, tri([0, 4, 3])), false);
  for (const q of [
    [0, 1, 6],
    [1, 2, 0],
    [5, 4, 3],
    [3, 7, 8],
  ] as V[])
    assert.equal(forbidden(a, tri(q)), true);
  for (const p of [m.referencePosition, m.position]) {
    const tipFace = m.faceIds.indexOf(group + "calyx/f/outer/16/33");
    const q = corners(tipFace);
    const oldPoint = m.vertexIds.indexOf(
      "borage-preview/stalk/5/v/upper/15/15",
    );
    const neckPoint = bud.neck[5];
    const foreign = [
      m.faceIds.indexOf("borage-preview/stalk/5/f/wall/15/14/a"),
      m.faceIds.indexOf(flap + "1/f/top/7/3"),
    ];
    assert.ok(tipFace >= 0 && oldPoint >= 0 && foreign.every((f) => f >= 0));
    const into = p.slice();
    into.set(at(p, oldPoint), 3 * neckPoint);
    const oldTarget = exactTriangle(
      (i) => dyadic(at(p, i)),
      corners(foreign[0]),
    );
    assert.ok(oldTarget.index.includes(oldPoint));
    const neckFaces = m.faceIds.flatMap((_, f) =>
      newFace(f) && corners(f).includes(neckPoint) ? [corners(f)] : [],
    );
    assert.ok(neckFaces.length > 4);
    assert.ok(
      neckFaces.every(
        (f) =>
          !forbidden(
            exactTriangle((i) => dyadic(at(p, i)), f),
            oldTarget,
          ),
      ),
    );
    assert.ok(
      neckFaces.some((f) =>
        forbidden(
          exactTriangle((i) => dyadic(at(into, i)), f),
          oldTarget,
        ),
      ),
    );

    for (const f of foreign) {
      const goal = corners(f);
      const t = exactTriangle((i) => dyadic(at(p, i)), goal);
      assert.ok(
        !forbidden(
          t,
          exactTriangle((i) => dyadic(at(p, i)), q),
        ),
      );
      const a = at(p, q[0]);
      const c = [0, 1, 2].map(
        (j) => goal.reduce((v, i) => v + p[3 * i + j], 0) / 3,
      );
      const bent = p.slice();
      bent.set(
        c.map((x, j) => x + (x - a[j]) / 8),
        3 * q[1],
      );
      const b = exactTriangle((i) => dyadic(at(bent, i)), q);
      assert.ok(
        pierces(b.q[0], b.q[1], t),
        "mutant missed the real target interior",
      );
      assert.ok(forbidden(t, b));
      if (m.faceIds[f].startsWith(flap))
        assert.throws(() => separation(bent), /fourth faucal clearance lost/);
    }
  }
});
