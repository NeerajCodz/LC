import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageRootedFork } from "../../src/borage/rooted-fork/index.mjs";
import { buildBorageMatureCalyx } from "../../src/borage/mature-calyx/index.mjs";

type I = [bigint, bigint, bigint];
type V = [number, number, number];
const scale = 2 ** 128;
const encode = (v: number) => BigInt(v * scale); // dyadic, nonintegral/nonfinite input fails closed
const sub = (a: I, b: I): I => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: I, b: I) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: I, b: I): I => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const abs = (x: bigint) => (x < 0n ? -x : x);
const exact = (p: V): I => [encode(p[0]), encode(p[1]), encode(p[2])];

function triangle(positions: V[], ids: number[], role: string) {
  const p = ids.map((i) => positions[i]);
  const [a, b, c] = p.map(exact);
  const e = [sub(b, a), sub(c, b), sub(a, c)];
  const n = cross(e[0], e[1]);
  assert.ok(dot(n, n) > 0n, "zero exact area");
  const plane = (u: I) => dot(n, sub(u, a));
  const halves = (u: I) =>
    [a, b, c].map((q, i) => dot(n, cross(e[i], sub(u, q))));
  const lo = [0, 1, 2].map((j) => Math.min(...p.map((q) => q[j])));
  const hi = [0, 1, 2].map((j) => Math.max(...p.map((q) => q[j])));
  return { ids, p: [a, b, c], e, n, plane, halves, lo, hi, role };
}
type Tri = ReturnType<typeof triangle>;

// Clip the coplanar segment to the three closed halfplanes on the triangle.
// Fractions remain unnormalized and all denominators here are positive.
function coplanar(s: bigint[], t: bigint[]) {
  let [lo, dlo, hi, dhi] = [0n, 1n, 1n, 1n];
  for (const [i, p] of s.entries()) {
    const q = t[i];
    if (p >= 0n && q >= 0n) continue;
    if (p < 0n && q < 0n) return false;
    if (p < 0n) {
      if (-p * dlo > lo * (q - p)) [lo, dlo] = [-p, q - p];
    } else if (p * dhi < hi * (p - q)) {
      [hi, dhi] = [p, p - q];
    }
  }
  return lo * dhi <= hi * dlo;
}

function hits(t: Tri, p: I, q: I) {
  const a = t.plane(p),
    b = t.plane(q);
  if (a * b > 0n) return false;
  const s = t.halves(p),
    u = t.halves(q);
  if (a === 0n && b === 0n) return coplanar(s, u);
  return s.every((x, i) => abs(b) * x + abs(a) * u[i] >= 0n);
}

function forbidden(a: Tri, b: Tri) {
  const shared = a.ids.filter((i) => b.ids.includes(i));
  const rest = (t: Tri) => t.p.filter((_, i) => !shared.includes(t.ids[i]));
  if (shared.length === 3) return true;
  if (shared.length === 2) {
    const [q] = rest(b);
    // The common edge lies on the sole intersection line when planes differ.
    if (a.plane(q) !== 0n) return false;
    const i = a.ids.findIndex(
      (k, j) => shared.includes(k) && shared.includes(a.ids[(j + 1) % 3]),
    );
    // Coplanar incident faces may meet only from separate sides.
    return a.halves(q)[i] > 0n;
  }
  if (shared.length === 1) {
    const [u, v] = rest(a),
      [p, q] = rest(b);
    // Extra overlap of convex triangles from a shared vertex must reach
    // at least one edge opposite that vertex.
    return hits(a, p, q) || hits(b, u, v);
  }
  return (
    a.p.some((p, i) => hits(b, p, a.p[(i + 1) % 3])) ||
    b.p.some((p, i) => hits(a, p, b.p[(i + 1) % 3]))
  );
}

function separated(a: Tri, b: Tri, margin: bigint) {
  const axes = [
    a.n,
    b.n,
    ...a.e.flatMap((e) => b.e.map((f) => cross(e, f))),
    ...a.e.map((e) => cross(e, a.n)),
    ...b.e.map((e) => cross(e, b.n)),
  ];
  for (const u of axes) {
    const [x0, x1, x2] = a.p.map((v) => dot(v, u)),
      [y0, y1, y2] = b.p.map((v) => dot(v, u));
    const min = (x: bigint, y: bigint, z: bigint) =>
      x < y ? (x < z ? x : z) : y < z ? y : z;
    const max = (x: bigint, y: bigint, z: bigint) =>
      x > y ? (x > z ? x : z) : y > z ? y : z;
    const d1 = min(x0, x1, x2) - max(y0, y1, y2),
      d2 = min(y0, y1, y2) - max(x0, x1, x2);
    const d = d1 > d2 ? d1 : d2;
    if (d > 0n && d * d > margin * margin * dot(u, u)) return true;
  }
  return false;
}

test("exact contact and clearance predicates reject only indexed exterior contacts", () => {
  const points: V[] = [
    [0, 0, 0],
    [2, 0, 0],
    [0, 2, 0],
    [1, 1, 0],
    [1, 1, -1],
    [1, 1, 1],
    [1, -1, 0],
    [4, 0, 0],
    [4, 1, 0],
    [-1, 0, 0],
    [0, 0, 0.00009],
    [2, 0, 0.00009],
    [0, 2, 0.00009],
    [0, 0, 0.00011],
    [2, 0, 0.00011],
    [0, 2, 0.00011],
    [0, 0, 0],
  ];
  const tr = (ids: number[]) => triangle(points, ids, "");
  const root = tr([0, 1, 2]);
  const f = (...ids: number[]) => forbidden(root, tr(ids));
  assert.equal(f(0, 1, 6), false);
  assert.equal(f(0, 1, 4), false);
  assert.equal(f(0, 6, 9), false);
  assert.equal(f(0, 1, 3), true);
  assert.equal(f(4, 5, 6), true);
  assert.equal(f(7, 8, 9), true);
  assert.equal(f(7, 8, 6), false);
  assert.equal(f(0, 4, 5), true);
  assert.equal(f(16, 6, 9), true);
  assert.throws(() => f(0, 1, 7), /zero exact area/);
  assert.equal(separated(root, tr([10, 11, 12]), encode(0.0001)), false);
  assert.equal(separated(root, tr([13, 14, 15]), encode(0.0001)), true);
});

test("whole shell contact audit and nonlocal inner-to-outer separation in both encodings", (t) => {
  const m = buildBorageMatureCalyx();
  const {
    clusters: [, tip],
  } = borageFrames();
  const center = exact(tip.position),
    direction = exact(tip.basis[1]);
  const first = buildBorageRootedFork().ports.mature.center;
  const margin = 0.0001;
  const boxPadding = 2 * margin; // conservative even after rounding the subtraction
  const inner = (x: Tri) => x.role.startsWith("inner/");
  const outer = (x: Tri) => x.role.startsWith("outer/");
  for (const p of [m.referencePosition, m.position]) {
    const points: V[] = Array.from({ length: p.length / 3 }, (_, i) => [
      p[3 * i],
      p[3 * i + 1],
      p[3 * i + 2],
    ]);
    for (let i = first; i < points.length; i++)
      assert.ok(
        dot(sub(exact(points[i]), center), direction) > 0n,
        "strictly distal in exact encoded coordinates",
      );
    const faces = m.faceIds.map((id, i) =>
      triangle(
        points,
        Array.from(m.index.subarray(3 * i, 3 * i + 3)),
        id.split("/f/")[1],
      ),
    );
    let candidates = 0,
      gaps = 0,
      stacks = 0;
    for (const [i, a] of faces.entries())
      for (let j = i + 1; j < faces.length; j++) {
        const b = faces[j];
        const sep = Math.max(
          a.lo[0] - b.hi[0],
          b.lo[0] - a.hi[0],
          a.lo[1] - b.hi[1],
          b.lo[1] - a.hi[1],
          a.lo[2] - b.hi[2],
          b.lo[2] - a.hi[2],
        );
        if (sep <= 0) {
          candidates++;
          assert.ok(!forbidden(a, b), m.faceIds[i] + " meets " + m.faceIds[j]);
        }
        if ((inner(a) && outer(b)) || (outer(a) && inner(b))) {
          stacks++;
          if (sep <= boxPadding) {
            gaps++;
            assert.ok(
              separated(a, b, encode(margin)),
              m.faceIds[i] + " wall clearance against " + m.faceIds[j],
            );
          }
        }
      }
    assert.ok(
      stacks > 0 && gaps > 0,
      "wall clearance check must include real paired triangles",
    );
    t.diagnostic(
      p.constructor.name +
        ": " +
        candidates +
        " exact contact predicates of " +
        (faces.length * (faces.length - 1)) / 2 +
        " pairs; " +
        gaps +
        " exact separating gaps of " +
        stacks +
        " inner/outer pairs at " +
        margin +
        " authored units",
    );
  }
});
