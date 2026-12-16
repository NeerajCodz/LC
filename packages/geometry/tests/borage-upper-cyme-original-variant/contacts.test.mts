import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageUpperCymeOriginalVariant } from "../../src/borage/upper-cyme-original-variant/index.mjs";

type M = ReturnType<typeof buildBorageUpperCymeOriginalVariant>;
type V = [bigint, bigint, bigint];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function exact(p: Float32Array | Float64Array) {
  // Multiplication by an exact power of two; BigInt rejects any point
  // that would require rounding to land on this dyadic grid.
  const scale = 2 ** 128;
  return Array.from({ length: p.length / 3 }, (_, i): V => [
    BigInt(p[3 * i] * scale),
    BigInt(p[3 * i + 1] * scale),
    BigInt(p[3 * i + 2] * scale),
  ]);
}
function face(q: V[], ids: number[]) {
  const [a, b, c] = ids.map((i) => q[i]);
  const normal = cross(sub(b, a), sub(c, a));
  assert.ok(dot(normal, normal) > 0n, "degenerate dyadic face");
  const axes = [a, b, c].map((v, i) => [
    v,
    cross(normal, sub(q[ids[(i + 1) % 3]], v)),
  ]);
  function planes(p: V) {
    const distance = dot(normal, sub(p, a));
    return [distance, -distance, ...axes.map(([o, n]) => dot(n, sub(p, o)))];
  }
  return { ids, planes };
}
type Face = ReturnType<typeof face>;
// Intersect an edge with five inclusive half-spaces. Two opposing
// normals fix the triangle plane. Rational bounds also cover coplanar
// edges, vertices landing exactly on an edge and containment.
function hit(a: V, b: V, tri: Face) {
  const u = tri.planes(a),
    v = tri.planes(b);
  let lo = 0n,
    ld = 1n,
    hi = 1n,
    hd = 1n;
  for (let i = 0; i < u.length; i++) {
    if (u[i] < 0n && v[i] < 0n) return false;
    if (u[i] < 0n && -u[i] * ld > lo * (v[i] - u[i])) {
      lo = -u[i];
      ld = v[i] - u[i];
    }
    if (v[i] < 0n && u[i] * hd < hi * (u[i] - v[i])) {
      hi = u[i];
      hd = u[i] - v[i];
    }
    if (lo * hd > hi * ld) return false;
  }
  return true;
}
function forbidden(q: V[], a: Face, b: Face) {
  const shared = a.ids.filter((i) => b.ids.includes(i));
  if (shared.length === 3) return true;
  if (shared.length === 2) {
    const [o, v] = shared.map((i) => q[i]),
      e = sub(v, o);
    const opposite = (f: Face) =>
      sub(q[f.ids.find((i) => !shared.includes(i))!], o);
    const u = opposite(a),
      w = opposite(b),
      n = cross(e, u);
    return dot(n, w) === 0n && dot(n, cross(e, w)) >= 0n;
  }
  // From one common corner a nonzero intersection must reach an
  // opposite edge of one of the two triangles (extend that ray).
  const reaches = (f: Face, g: Face) =>
    f.ids.some((i, k) => {
      const j = f.ids[(k + 1) % 3];
      return i !== shared[0] && j !== shared[0] && hit(q[i], q[j], g);
    });
  return reaches(a, b) || reaches(b, a);
}

test("exact intersection rejects duplicated, crossing, coplanar and partially shared faces", () => {
  const q = exact(
    new Float64Array([
      0, 0, 0, 4, 0, 0, 0, 4, 0, 0, -1, 0, 1, 1, -1, 1, 1, 1, 1, 1, 0, 0, 0, 0,
      2, 1, 0,
    ]),
  );
  const a = face(q, [0, 1, 2]);
  const bad = (...ids: number[]) => forbidden(q, a, face(q, ids));
  assert.ok(!bad(1, 0, 3) && !bad(1, 2, 4) && !bad(0, 3, 5));
  assert.ok(
    bad(0, 2, 1) &&
      bad(3, 4, 5) &&
      bad(0, 1, 6) &&
      bad(0, 6, 8) &&
      bad(7, 1, 3),
  );
  assert.throws(() => bad(0, 7, 2), /degenerate/);
});

function audit(m: M, p: Float32Array | Float64Array) {
  const q = exact(p);
  const faces = m.faceIds
    .map((id, i) => {
      const ids = Array.from(m.index.subarray(3 * i, 3 * i + 3));
      const coord = (d: number) => ids.map((v) => p[3 * v + d]);
      return {
        id,
        i,
        tri: face(q, ids),
        lo: [0, 1, 2].map((d) => Math.min(...coord(d))),
        hi: [0, 1, 2].map((d) => Math.max(...coord(d))),
      };
    })
    .sort((a, b) => a.lo[0] - b.lo[0] || a.i - b.i);
  const old = new Set(m.upperCyme.proximalRim);
  let candidates = 0,
    added = 0,
    sharedEdges = 0;
  for (const [i, a] of faces.entries())
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j];
      if (b.lo[0] > a.hi[0]) break;
      if (
        b.lo[1] > a.hi[1] ||
        a.lo[1] > b.hi[1] ||
        b.lo[2] > a.hi[2] ||
        a.lo[2] > b.hi[2]
      )
        continue;
      candidates++;
      assert.ok(!forbidden(q, a.tri, b.tri), a.id + " hits " + b.id);
      if (Math.max(a.i, b.i) < m.upperCyme.firstFace) continue;
      added++;
      if (Math.min(a.i, b.i) < m.upperCyme.firstFace) {
        const shared = a.tri.ids.filter((k) => b.tri.ids.includes(k));
        assert.ok(
          shared.every((i) => old.has(i)),
          "non-inlet contact",
        );
        if (shared.length === 2) sharedEdges++;
      }
    }
  assert.equal(sharedEdges, 24);
  assert.ok(added > 1000);
  return {
    pairs: (faces.length * (faces.length - 1)) / 2,
    candidates,
    added,
    sharedEdges,
  };
}
test("complete old and new composites intersect only at actual shared simplices", (t) => {
  const m = buildBorageUpperCymeOriginalVariant();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({ precision: p.constructor.name, ...audit(m, p) }),
    );
});
test("copied samples from the prior shaft or another young branch are detected in emitted precision", () => {
  const m = buildBorageUpperCymeOriginalVariant();
  function collide(i: number, j: number) {
    const p = m.position.slice();
    p.set(p.subarray(3 * j, 3 * j + 3), 3 * i);
    const q = exact(p),
      around = (v: number) =>
        m.faceIds.flatMap((_, k) => {
          const ids = Array.from(m.index.subarray(3 * k, 3 * k + 3));
          return ids.includes(v) ? [face(q, ids)] : [];
        });
    const other = around(j);
    assert.ok(around(i).some((a) => other.some((b) => forbidden(q, a, b))));
  }
  collide(m.ports.fifth.rim[5], m.ports.sixth.rim[0]);
  collide(m.upperCyme.firstAxisRing[8], m.middleCyme.firstAxisRing[4]);
});
