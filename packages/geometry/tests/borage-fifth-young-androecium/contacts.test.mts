import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parent,
  mesh,
  members,
  both,
  R,
  fifth,
  sixth,
  pads,
  tube,
  own,
  fresh,
  corners,
  at,
  minus,
  cross,
  dot,
  norm,
  type V,
  type P,
} from "./mesh.mjs";

const next = (i: number) => (i + 1) % 3;
const key = (i: number, j: number) => 65536 * i + j;
const O: V = [0.53, -0.04, 0.09];
function closedComponent(index: typeof mesh.index, size: number) {
  const links = Array.from({ length: size }, () => new Map<number, number>());
  for (let f = 0; f < index.length / 3; f++) {
    const q = corners(f, index);
    for (const [j, i] of q.entries()) {
      const b = q[next(j)];
      assert.ok(!links[i].has(b), "duplicate link");
      links[i].set(b, q[next(next(j))]);
    }
  }
  let E = 0;
  for (const link of links) {
    const start = link.keys().next().value;
    assert.ok(start !== undefined, "unused vertex");
    let i = start,
      n = 0;
    do {
      const j = link.get(i);
      assert.ok(j !== undefined && ++n <= link.size, "broken link");
      i = j;
    } while (i !== start);
    assert.equal(link.size, n, "pinch");
    E += n / 2;
  }
  const seen = new Set([0]);
  for (const i of seen) for (const k of links[i].keys()) seen.add(k);
  assert.equal(seen.size, links.length, "separate shell");
  return E;
}
function topology(p: P, index = mesh.index) {
  assert.equal(index.length, mesh.faceIds.length * 3, "incomplete shell");
  const E = closedComponent(index, p.length / 3);
  const edges = new Map<number, number>(),
    normals: V[] = [];
  const roots = new Set(
    members.flatMap((m) => m.rim.map((i, k) => key(i, m.rim[(k + 1) % 6]))),
  );
  assert.equal(roots.size, 30);
  const disks = members.map(() => ({
    faces: 0,
    volume: 0,
    vertices: new Set<number>(),
    edges: new Set<number>(),
  }));
  let volume = 0,
    angle = 90,
    altitude = Infinity,
    rim = 0,
    internal = 0,
    seams = 0;
  const dv = (q: V) => {
    const [a, b, c] = q.map((i) => minus(at(p, i), O));
    return dot(a, cross(b, c)) / 6;
  };
  for (let f = 0; f < mesh.faceIds.length; f++) {
    const q = corners(f, index),
      [a, b, c] = q.map((i) => at(p, i));
    const u = minus(b, a),
      v = minus(c, b),
      w = minus(a, c),
      n = cross(u, v),
      area = norm(n);
    assert.ok(area > 0, "flat face");
    normals.push(n);
    const d = dv(q);
    volume += d;
    const added = fresh(f);
    if (added) {
      const [x, y, z] = [u, v, w].map(norm);
      angle = Math.min(
        angle,
        (Math.asin(area / Math.max(x * y, y * z, z * x)) * 180) / Math.PI,
      );
      altitude = Math.min(altitude, area / Math.max(x, y, z) / R);
      const k = Number(mesh.faceOwners[f].split("/")[4]),
        disk = disks[k];
      disk.faces++;
      disk.volume +=
        (d - (f < parent.faceIds.length ? dv(corners(f, parent.index)) : 0)) /
        R ** 3;
      for (const [j, i] of q.entries()) {
        const b = q[next(j)];
        disk.edges.add(key(Math.min(i, b), Math.max(i, b)));
        disk.vertices.add(i);
      }
    }
    for (const [j, i] of q.entries()) {
      const b = q[next(j)];
      const opposite = edges.get(key(b, i));
      if (opposite === undefined) {
        edges.set(key(i, b), f);
        continue;
      }
      edges.delete(key(b, i));
      const other = fresh(opposite);
      if (!added && !other) continue;
      const bend =
        (Math.atan2(
          norm(cross(n, normals[opposite])),
          dot(n, normals[opposite]),
        ) *
          180) /
        Math.PI;
      if (added && other) internal = Math.max(internal, bend);
      else {
        assert.ok(
          roots.delete(added ? key(i, b) : key(b, i)),
          "unexpected rim",
        );
        assert.equal(mesh.faceOwners[added ? opposite : f], tube + "return");
        seams++;
        rim = Math.max(rim, bend);
      }
    }
  }
  assert.equal(edges.size, 0, "unmatched edge");
  assert.deepEqual([seams, roots.size], [30, 0]);
  const V = p.length / 3,
    F = index.length / 3;
  assert.deepEqual([V, E, F, V - E + F], [46992, 140970, 93980, 2]);
  assert.ok(
    volume > 0 && rim < 68 && internal < 82 && angle >= 12 && altitude > 0.0015,
    "angle, thickness or reversed volume",
  );
  for (const d of disks) {
    assert.deepEqual([d.vertices.size, d.edges.size, d.faces], [109, 318, 210]);
    assert.ok(d.volume > 0.000095, "insufficient positive tissue");
  }
  return {
    V,
    E,
    F,
    seams,
    angle,
    altitude,
    rim,
    internal,
    volume,
    added: disks.map((d) => d.volume),
  };
}
test("five oriented disks have thirty reverse mates, positive thickness and a single cyclic link at every vertex", (t) => {
  for (const p of both)
    t.diagnostic(JSON.stringify({ type: p.constructor.name, ...topology(p) }));
});
test("removing or flipping a real distal fan breaks the shell", () => {
  const i = mesh.index.slice(),
    [a, b, c] = corners(mesh.faceIds.length - 1);
  assert.equal(a, members[4].tip);
  i.set([a, c, b], i.length - 3);
  assert.throws(() => topology(mesh.position, i), /link/);
  assert.throws(() => topology(mesh.position, i.slice(0, -3)), /incomplete/);
});

test("a closed, locally manifold but detached stalk still fails the global link walk", () => {
  const detached: number[] = [];
  for (const [f, id] of mesh.faceIds.entries()) {
    if (!id.startsWith(own + "0/stalk/f/0/")) detached.push(...corners(f));
    else if (f < parent.faceIds.length)
      detached.push(...corners(f, parent.index));
  }
  // Restore all four cells on the wall and separately close the shoulder.
  // Every local link must pass before the missing connection is detected.
  const r = members[0].stalk[0];
  for (let i = 1; i + 1 < r.length; i++) detached.push(r[0], r[i + 1], r[i]);
  assert.throws(
    () => closedComponent(Uint16Array.from(detached), mesh.vertexIds.length),
    /separate shell/,
  );
});

// All actual binary endpoints share an exact dyadic lattice. No epsilon:
// clip each segment to the opposite triangle's plane and three inward sides.
type I = [bigint, bigint, bigint];
const sub = (a: I, b: I): I => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const inner = (a: I, b: I) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const outer = (a: I, b: I): I => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const point = (p: P, i: number) =>
  at(p, i).map((x) => BigInt(x * 2 ** 128)) as I;
function triangle(q: V, read: (i: number) => I) {
  const a = q.map(read),
    n = outer(sub(a[1], a[0]), sub(a[2], a[0]));
  assert.ok(inner(n, n) > 0n);
  const sides = a.map((v, k) => outer(n, sub(a[next(k)], v)));
  function where(v: I) {
    const h = inner(n, sub(v, a[0]));
    return [h, -h, ...sides.map((e, k) => inner(e, sub(v, a[k])))];
  }
  return { q, a, where };
}
type Tri = ReturnType<typeof triangle>;
function reaches(a: Tri, b: Tri) {
  const values = a.a.map(b.where);
  edge: for (let i = 0; i < 3; i++) {
    const j = next(i),
      start = b.q.includes(a.q[i]),
      end = b.q.includes(a.q[j]);
    if (start && end) continue;
    let lo = 0n,
      ld = 1n,
      hi = 1n,
      hd = 1n;
    for (let k = 0; k < 5; k++) {
      const u = values[i][k],
        v = values[j][k];
      if (u < 0n && v < 0n) continue edge;
      if (u < 0n && -u * ld > lo * (v - u)) {
        lo = -u;
        ld = v - u;
      }
      if (v < 0n && u * hd < hi * (u - v)) {
        hi = u;
        hd = u - v;
      }
    }
    if (lo * hd <= hi * ld && !(start && hi === 0n) && !(end && lo === ld))
      return true;
  }
  return false;
}
const forbidden = (a: Tri, b: Tri) =>
  a.q.every((i) => b.q.includes(i)) || reaches(a, b) || reaches(b, a);
function extents(p: P) {
  const b4 = "borage-original/cluster/4/corolla/faucal-scale/";
  let x5 = Infinity,
    x6 = -Infinity,
    xPads = -Infinity,
    x = Infinity,
    y = -Infinity,
    y4 = Infinity,
    n6 = 0,
    nPads = 0,
    n4 = 0,
    n5 = 0,
    added = 0;
  for (const [f, id] of mesh.faceOwners.entries()) {
    const a = fresh(f),
      b = id.startsWith(fifth),
      c = id.startsWith(sixth),
      d = id.startsWith(b4),
      e = id.startsWith(pads);
    assert.equal(e, mesh.faceIds[f].startsWith(pads));
    if (!b && !c && !d) continue;
    if (a) added++;
    if (b) n5++;
    if (c) n6++;
    if (d) n4++;
    if (e) nPads++;
    for (const i of corners(f)) {
      if (a) {
        x = Math.min(x, p[3 * i]);
        y = Math.max(y, p[3 * i + 1]);
      }
      if (b) x5 = Math.min(x5, p[3 * i]);
      if (c) x6 = Math.max(x6, p[3 * i]);
      if (e) xPads = Math.max(xPads, p[3 * i]);
      if (d) y4 = Math.min(y4, p[3 * i + 1]);
    }
  }
  assert.deepEqual([added, n5, n6, n4, nPads], [1050, 6718, 10010, 1930, 510]);
  assert.ok(xPads <= x6);
  assert.ok(
    x - x6 > 0.182 && x5 - x6 > 0.17 && y4 - y > 0.1239,
    "inter-bud slab intrusion",
  );
  return {
    X6: x - x6,
    XPad: x - xPads,
    vsPads: added * nPads,
    wholeX: x5 - x6,
    Y4: y4 - y,
    vsSixth: added * n6,
    vsFourth: added * n4,
  };
}
test("exact contacts check all earlier, new-vs-earlier and new-vs-new triangles in both casts", (t) => {
  for (const p of both) {
    const xyz = mesh.vertexIds.map((_, i) => point(p, i));
    const boxes = mesh.faceIds
      .map((_, f) => {
        const q = corners(f),
          v = q.map((i) => at(p, i));
        const lo = [0, 1, 2].map((j) => Math.min(...v.map((a) => a[j])));
        const hi = [0, 1, 2].map((j) => Math.max(...v.map((a) => a[j])));
        return { q, lo, hi, f, added: fresh(f) };
      })
      .sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);
    const cache: Tri[] = [];
    const exact = (v: (typeof boxes)[number]) =>
      (cache[v.f] ??= triangle(v.q, (i) => xyz[i]));
    const shared = [0, 0, 0];
    let total = 0,
      inside = 0,
      padCandidates = 0;
    for (const [i, a] of boxes.entries())
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (b.lo[0] > a.hi[0]) break;
        if (
          a.lo[1] > b.hi[1] ||
          a.hi[1] < b.lo[1] ||
          a.lo[2] > b.hi[2] ||
          a.hi[2] < b.lo[2]
        )
          continue;
        total++;
        assert.ok(
          !forbidden(exact(a), exact(b)),
          mesh.faceIds[a.f] + " impinges on " + mesh.faceIds[b.f],
        );
        if (a.added !== b.added) {
          const retained = mesh.faceOwners[a.added ? b.f : a.f];
          if (retained.startsWith(pads)) padCandidates++;
          else assert.equal(retained, tube + "return");
          shared[a.q.filter((i) => b.q.includes(i)).length]++;
        } else if (a.added) {
          assert.equal(
            mesh.faceOwners[a.f].split("/")[4],
            mesh.faceOwners[b.f].split("/")[4],
          );
          inside++;
        }
      }
    assert.deepEqual(shared, [20, 282, 30]);
    assert.equal(padCandidates, 0);
    assert.ok(total > 631000 && inside > 6500);
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        pairs: (boxes.length * (boxes.length - 1)) / 2,
        total,
        inside,
        padCandidates,
        shared,
        ...extents(p),
      }),
    );
  }
});
test("off-index touch and strict stalk-to-return, sixth lip and pad punctures in both directions are physical failures", () => {
  const q = members[0].stalk;
  const a = q[1][0],
    b = q[2][0];
  const f = mesh.faceIds.findIndex(
    (_, f) => fresh(f) && corners(f).includes(a) && corners(f).includes(b),
  );
  const returnFace = mesh.faceIds.indexOf(tube + "return/f/band/7/1");
  const other = mesh.faceIds.findIndex((id) =>
    id.startsWith(sixth + "corolla/f/lip/3/"),
  );
  const floor = mesh.faceIds.indexOf(
    fifth + "receptacle/chamber-floor/f/fan/2",
  );
  const padFace = mesh.faceIds.indexOf(pads + "0/f/crest/3");
  assert.ok(Math.min(f, returnFace, other, floor, padFace) >= 0);
  assert.ok(corners(padFace).includes(mesh.sixthYoungPads.pads[0].crest));
  for (const p of both) {
    const tri = (v: P, t: number) => triangle(corners(t), (i) => point(v, i));
    const touch = p.slice();
    touch.set(at(p, mesh.youngBudFifth.floor.center), 3 * b);
    assert.ok(
      !forbidden(tri(p, f), tri(p, floor)) &&
        forbidden(tri(touch, f), tri(p, floor)),
    );
    for (const [from, to] of [
      [f, returnFace],
      [f, other],
      [other, f],
      [f, padFace],
      [padFace, f],
    ]) {
      const [u, v] = from === f ? [a, b] : corners(from);
      const target = tri(p, to);
      assert.ok(!forbidden(tri(p, from), target));
      const bad = p.slice();
      for (let k = 0; k < 3; k++) {
        const x = target.q.reduce((s, i) => s + p[3 * i + k], 0) / 3;
        bad[3 * v + k] = x + (x - p[3 * u + k]) / 8;
      }
      const A = target.where(point(bad, u)),
        B = target.where(point(bad, v));
      const abs = (x: bigint) => (x < 0n ? -x : x);
      assert.ok(
        A[0] * B[0] < 0n &&
          [2, 3, 4].every((k) => A[k] * abs(B[0]) + B[k] * abs(A[0]) > 0n),
        "mutation missed strict interior",
      );
      assert.ok(forbidden(tri(bad, from), target));
      if (to !== returnFace)
        assert.throws(() => extents(bad), /slab intrusion/);
    }
  }
});
