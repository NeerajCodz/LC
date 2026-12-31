import assert from "node:assert/strict";
import { test } from "node:test";
import {
  xyz,
  tri,
  type P,
  type V,
  type Trip,
} from "../tulip-original-rooted/audit.mjs";
import { build, tepal, opposed } from "./fixture.mjs";

type Exact = [bigint, bigint, bigint];
const minus = (a: Exact, b: Exact): Exact => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
const dot = (a: Exact, b: Exact) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Exact, b: Exact): Exact => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
// Power-of-two common lattice. BigInt conversion throws if not integral.
const lift = (v: V) => v.map((x) => BigInt(x * 2 ** 160)) as Exact;
function facet(p: P, v: Trip) {
  const corners = v.map((i) => lift(xyz(p, i)));
  const n = cross(minus(corners[1], corners[0]), minus(corners[2], corners[0]));
  assert.ok(dot(n, n) > 0n);
  const walls = corners.map((x, i) => cross(n, minus(corners[(i + 1) % 3], x)));
  const at = (x: Exact) => ({
    height: dot(n, minus(x, corners[0])),
    side: walls.map((w, i) => dot(w, minus(x, corners[i]))),
  });
  return { v, corners, at };
}
type Facet = ReturnType<typeof facet>;
type Gate = ReturnType<Facet["at"]>;
function pierce(a: Gate, b: Gate, strict = false) {
  const x = a.height,
    y = b.height;
  if (x * y >= 0n) return false;
  return a.side.every((s, i) => {
    const w = (y < 0n ? -y : y) * s + (x < 0n ? -x : x) * b.side[i];
    return strict ? w > 0n : w >= 0n;
  });
}
// Excluding shared vertices, check if some *open* segment lies on/in
// the closed face. A single interior rational parameter still counts.
function coplanar(a: Gate, b: Gate) {
  let lo = 0n,
    ld = 1n,
    hi = 1n,
    hd = 1n;
  for (const [i, x] of a.side.entries()) {
    const y = b.side[i];
    if (x < 0n && y < 0n) return false;
    if (x < 0n && -x * ld > lo * (y - x)) {
      lo = -x;
      ld = y - x;
    }
    if (y < 0n && x * hd < hi * (x - y)) {
      hi = x;
      hd = x - y;
    }
  }
  return lo * hd <= hi * ld && hi > 0n && lo < ld;
}
function intrudes(a: Facet, b: Facet) {
  const q = a.corners.map(b.at);
  for (const [i, x] of q.entries()) {
    if (
      x.height === 0n &&
      x.side.every((s) => s >= 0n) &&
      !b.v.includes(a.v[i])
    )
      return true;
    const j = (i + 1) % 3,
      y = q[j];
    if (b.v.includes(a.v[i]) && b.v.includes(a.v[j])) continue;
    if (pierce(x, y) || (x.height === 0n && y.height === 0n && coplanar(x, y)))
      return true;
  }
  return false;
}
const forbidden = (a: Facet, b: Facet) =>
  a.v.every((i) => b.v.includes(i)) || intrudes(a, b) || intrudes(b, a);
test("exact full-shell scan: remove only disjoint closed AABBs, permit only common indexed simplices", (t) => {
  const m = build();
  for (const p of [m.referencePosition, m.position]) {
    const faces = m.faceOwners
      .map((o, i) => {
        const v = tri(m.index, i),
          points = v.map((i) => xyz(p, i));
        const lo = [0, 1, 2].map((k) => Math.min(...points.map((x) => x[k]))),
          hi = [0, 1, 2].map((k) => Math.max(...points.map((x) => x[k])));
        return { i, lo, hi, o, wing: o.startsWith(tepal), face: facet(p, v) };
      })
      .sort((a, b) => a.lo[1] - b.lo[1]);
    let narrowed = 0,
      seams = 0,
      peer = 0,
      own = 0,
      carrier = 0;
    for (const [i, a] of faces.entries())
      for (let j = i + 1; j < faces.length; j++) {
        const b = faces[j];
        if (b.lo[1] > a.hi[1]) break;
        if (
          a.lo[0] > b.hi[0] ||
          a.hi[0] < b.lo[0] ||
          a.lo[2] > b.hi[2] ||
          a.hi[2] < b.lo[2]
        )
          continue;
        narrowed++;
        assert.ok(
          !forbidden(a.face, b.face),
          m.faceIds[a.i] + " vs " + m.faceIds[b.i],
        );
        if (a.wing !== b.wing) {
          carrier++;
          if (a.face.v.filter((v) => b.face.v.includes(v)).length === 2)
            seams++;
        } else if (a.wing) {
          if (a.o === b.o) own++;
          else peer++;
        }
      }
    assert.equal(seams, 24);
    assert.ok(own > 1000 && carrier >= seams);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        pairs: (faces.length * (faces.length - 1)) / 2,
        narrowed,
        seams,
        own,
        carrier,
        peer,
        forbidden: 0,
      }),
    );
  }
});
test("refuse real cross-root and cross-tepal edge piercings and geometrically coincident split grafts", () => {
  const m = build();
  for (const p of [m.referencePosition, m.position]) {
    for (const s of [0, 1, 2]) {
      const target = opposed[s][0],
        mate = tri(m.index, target),
        graft = tri(
          m.index,
          m.faceIds.indexOf(m.tepals[s].edges[0].insertedFace),
        );
      const previous = facet(p, mate),
        trueSeam = facet(p, graft);
      assert.ok(!forbidden(previous, trueSeam));
      const clone = new (
        p instanceof Float64Array ? Float64Array : Float32Array
      )(p.length + 3);
      clone.set(p);
      clone.set(xyz(p, m.tepals[s].rim[0]), p.length);
      assert.ok(
        forbidden(
          previous,
          facet(
            clone,
            graft.map((i) =>
              i === m.tepals[s].rim[0] ? p.length / 3 : i,
            ) as Trip,
          ),
        ),
      );
      const blade = (slot: number) =>
        tri(
          m.index,
          m.faceOwners.findIndex(
            (o, i) =>
              o === tepal + slot &&
              tri(m.index, i).every((a) => p[3 * a + 1] > 6.41),
          ),
        );
      const source = blade(s);
      for (const dest of [mate, blade((s + 1) % 3)]) {
        const other = facet(p, dest),
          q = p.slice();
        assert.ok(!forbidden(other, facet(p, source)));
        const centroid = [0, 1, 2].map(
          (k) => dest.reduce((r, v) => r + p[v * 3 + k], 0) / 3,
        );
        q.set(
          centroid.map((x, k) => x + 0.2 * (x - p[source[0] * 3 + k])),
          source[1] * 3,
        );
        const bad = facet(q, source);
        assert.ok(
          pierce(other.at(bad.corners[0]), other.at(bad.corners[1]), true),
          "insufficient piercing witness",
        );
        assert.ok(forbidden(other, bad));
      }
    }
  }
});
