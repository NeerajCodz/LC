import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthDistalFaucalScalesAssembly } from "../../src/borage/fourth-distal-faucal-scales-assembly.mjs";
import { buildBorageFourthMatureFaucalScales } from "../../src/borage/fourth-mature-faucal-scales/index.mjs";

type V = [bigint, bigint, bigint];
type Point = [number, number, number];
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const ids = (a: Uint16Array, i: number) =>
  Array.from(a.subarray(3 * i, 3 * i + 3));
function triangle(coords: Point[], index: number[]) {
  // Multiplication by a power of two is exact on this domain. BigInt rejects
  // non-integral coordinates rather than rounding away a possible contact.
  const v = index.map((i) => coords[i].map((x) => BigInt(x * 2 ** 128)) as V);
  const n = cross(minus(v[1], v[0]), minus(v[2], v[0]));
  assert.ok(dot(n, n) > 0n, "degenerate triangle");
  const side = v.map((a, i) => cross(n, minus(v[(i + 1) % 3], a)));
  function planes(q: V) {
    const h = dot(n, minus(q, v[0]));
    return [h, -h, ...side.map((s, i) => dot(s, minus(q, v[i])))];
  }
  return { index, v, planes };
}
type T = ReturnType<typeof triangle>;
// Clip each directed edge against the other closed triangle. In a
// nondegenerate source triangle a shared simplex can include a whole
// edge or just one endpoint on it; an interior hit elsewhere is forbidden.
function reaches(a: T, b: T) {
  const signs = a.v.map(b.planes);
  for (let j = 0; j < 3; j++) {
    const k = (j + 1) % 3,
      attached0 = b.index.includes(a.index[j]),
      attached1 = b.index.includes(a.index[k]);
    if (attached0 && attached1) continue;
    let l = 0n,
      ld = 1n,
      r = 1n,
      rd = 1n;
    for (let h = 0; h < 5; h++) {
      const p = signs[j][h],
        q = signs[k][h];
      if (p < 0n && q < 0n) {
        l = 2n;
        ld = 1n;
        break;
      }
      if (p < 0n && -p * ld > l * (q - p)) {
        l = -p;
        ld = q - p;
      }
      if (q < 0n && p * rd < r * (p - q)) {
        r = p;
        rd = p - q;
      }
    }
    if (l * rd > r * ld) continue;
    if (attached0 && r === 0n) continue;
    if (attached1 && l === ld) continue;
    return true;
  }
  return false;
}
function forbidden(a: T, b: T) {
  return (
    a.index.every((v) => b.index.includes(v)) || reaches(a, b) || reaches(b, a)
  );
}

function crossesInterior(a: V, b: V, target: T) {
  const x = target.planes(a),
    y = target.planes(b);
  const w = x[0],
    e = y[0];
  if (w * e >= 0n) return false;
  const abs = (q: bigint) => (q < 0n ? -q : q);
  return [2, 3, 4].every((j) => x[j] * abs(e) + y[j] * abs(w) > 0n);
}
test("exact segment admission distinguishes legal indexed contact from coplanar overlap, a shared-root crossing and an unindexed touch", () => {
  const p: Point[] = [
    [0, 0, 0],
    [4, 0, 0],
    [0, 4, 0],
    [0, -1, 0],
    [1, 1, 0],
    [1, 1, -1],
    [1, 1, 1],
    [0, 0, 0],
    [-1, 0, 1],
  ];
  const a = triangle(p, [0, 1, 2]);
  assert.ok(!forbidden(a, triangle(p, [1, 0, 3])));
  assert.ok(!forbidden(a, triangle(p, [0, 8, 3])));
  for (const branch of [
    [0, 1, 4],
    [0, 5, 6],
    [7, 8, 3],
    [3, 5, 6],
    [1, 2, 0],
  ])
    assert.ok(forbidden(a, triangle(p, branch)));
  assert.throws(() => triangle(p, [0, 1, 7]), /degenerate/);
});

const m = buildBorageFourthMatureFaucalScales();
type P = Float32Array | Float64Array;
const pAt = (p: P) =>
  Array.from(
    { length: p.length / 3 },
    (_, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]] as Point,
  );
const fourth = "borage-original/cluster/4/",
  third = "borage-original/cluster/3/",
  prefix = fourth + "corolla/faucal-scale/",
  stem = fourth + "androecium/stamen/",
  stigma = fourth + "gynoecium/";
const thirdFlap = third + "corolla/faucal-scale/",
  thirdStamen = third + "androecium/stamen/";
const isFlap = (f: number) => m.faceIds[f].startsWith(prefix);
type ContactMesh = Pick<
  typeof m,
  "index" | "faceIds" | "fourthFaucalScales" | "position" | "referencePosition"
>;
const pair = (cup: string, mate: string) => cup + "\n" + mate;

function crossSection(p: P) {
  let maxFourthZ = -Infinity,
    minThirdZ = Infinity,
    countFlap = 0,
    countStamen = 0;
  for (const [f, id] of m.faceIds.entries()) {
    const next = isFlap(f),
      old = id.startsWith(third);
    assert.equal(next, m.faceOwners[f].startsWith(prefix));
    assert.equal(old, m.faceOwners[f].startsWith(third));
    if (!next && !old) continue;
    const z = ids(m.index, f).map((i) => p[3 * i + 2]);
    if (next) maxFourthZ = Math.max(maxFourthZ, ...z);
    if (old) minThirdZ = Math.min(minThirdZ, ...z);
    if (id.startsWith(thirdFlap)) countFlap++;
    if (id.startsWith(thirdStamen)) countStamen++;
  }
  const gap = minThirdZ - maxFourthZ;
  assert.equal(countFlap, 1670);
  assert.equal(countStamen, 3090);
  // Coordinate endpoints are exact inputs. An affine triangle lies in
  // their closed interval, so this is independent of the contact sweep.
  assert.ok(
    Number.isFinite(maxFourthZ) && maxFourthZ < minThirdZ && gap > 0.39,
    "third body depth separation lost",
  );
  return { maxFourthZ, minThirdZ, gap, countFlap, countStamen };
}
function audit(mesh: ContactMesh, p: P, expectedWelds?: ReadonlySet<string>) {
  const v = pAt(p);
  const rims = new Set(mesh.fourthFaucalScales.flatMap((s) => s.rim));
  const axes = [0, 1, 2];
  const faces = mesh.faceIds.map((id, f) => {
    const corners = ids(mesh.index, f);
    return {
      f,
      corners,
      lo: axes.map((j) => Math.min(...corners.map((i) => v[i][j]))),
      hi: axes.map((j) => Math.max(...corners.map((i) => v[i][j]))),
      fresh: id.startsWith(prefix),
    };
  });
  const cupFaces = faces.filter((f) => f.fresh);
  const aCount = cupFaces.length;
  assert.equal(aCount, 1930);
  let boxes = faces;
  if (expectedWelds) {
    // Endpoints bound the entire affine triangle in both encodings.
    // Discard only retained faces disjoint from the union bounds of the cups.
    const lo = axes.map((j) => Math.min(...cupFaces.map((f) => f.lo[j])));
    const hi = axes.map((j) => Math.max(...cupFaces.map((f) => f.hi[j])));
    boxes = faces.filter((f) =>
      axes.every((j) => f.lo[j] <= hi[j] && lo[j] <= f.hi[j]),
    );
  }
  boxes.sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);
  const cache = new Map<number, T>();
  const exact = (e: (typeof boxes)[number]) => {
    let p = cache.get(e.f);
    if (!p) {
      p = triangle(v, e.corners);
      cache.set(e.f, p);
    }
    return p;
  };
  let all = 0,
    fresh = 0,
    joins = 0,
    jaw = 0,
    cap = 0,
    thirdContacts = 0;
  for (const [i, a] of boxes.entries())
    for (let k = i + 1; k < boxes.length; k++) {
      const b = boxes[k];
      if (b.lo[0] > a.hi[0]) break;
      if (
        (expectedWelds && !a.fresh && !b.fresh) ||
        a.lo[1] > b.hi[1] ||
        b.lo[1] > a.hi[1] ||
        a.lo[2] > b.hi[2] ||
        b.lo[2] > a.hi[2]
      )
        continue;
      all++;
      if (a.fresh || b.fresh) fresh++;
      assert.ok(
        !forbidden(exact(a), exact(b)),
        mesh.faceIds[a.f] + " intersects " + mesh.faceIds[b.f],
      );
      if (a.fresh !== b.fresh) {
        const shared = a.corners.filter((x) => b.corners.includes(x));
        assert.ok(
          shared.every((x) => rims.has(x)),
          "foreign new simplex",
        );
        const old = mesh.faceIds[(a.fresh ? b : a).f];
        if (shared.length === 2) {
          joins++;
          const cup = mesh.faceIds[(a.fresh ? a : b).f];
          if (expectedWelds)
            assert.ok(expectedWelds.has(pair(cup, old)), "unapproved cup join");
        }
        if (old.startsWith(stem)) jaw++;
        if (old.startsWith(stigma)) cap++;
        if (old.startsWith(third)) thirdContacts++;
      }
    }
  assert.equal(joins, 30);
  assert.equal(jaw, 0);
  assert.equal(cap, 0);
  assert.equal(thirdContacts, 0);
  assert.ok(fresh > 10000);
  if (!expectedWelds) assert.ok(all > fresh);
  return {
    pairs: (faces.length * (faces.length - 1)) / 2,
    all,
    fresh,
    freshPairs: (aCount * (2 * faces.length - aCount - 1)) / 2,
    joins,
    jaw,
    cap,
    thirdContacts,
  };
}

test("whole indexed geometry has only legal simplex contact in Float64 and Float32", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const separation = crossSection(p);
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        ...audit(m, p),
        cupThirdFlapPairs: 1930 * separation.countFlap,
        cupThirdStamenPairs: 1930 * separation.countStamen,
        thirdGap: separation.gap,
      }),
    );
  }
});

function expectCrossings(mesh: ContactMesh, labels: readonly string[]) {
  const f = mesh.faceIds.indexOf(prefix + "0/f/top/10/4");
  assert.ok(f >= 0);
  const branch = ids(mesh.index, f);
  for (const label of labels) {
    const g = mesh.faceIds.indexOf(label);
    assert.ok(g >= 0, "missing actual surface " + label);
    const target = ids(mesh.index, g);
    assert.ok(branch.every((i) => !target.includes(i)));
    const [anchor, moved] = branch;
    for (const p of [mesh.referencePosition, mesh.position]) {
      const q = pAt(p),
        b = triangle(q, target);
      assert.ok(!forbidden(triangle(q, branch), b));
      const center = [0, 1, 2].map(
        (j) => target.reduce((s, i) => s + q[i][j], 0) / 3,
      );
      const shifted = p.slice();
      shifted.set(
        center.map((v, j) => v + (v - q[anchor][j]) / 8),
        3 * moved,
      );
      const a = triangle(pAt(shifted), branch);
      assert.ok(
        crossesInterior(a.v[0], a.v[1], b),
        "no actual strict interior crossing: " + label,
      );
      assert.ok(forbidden(a, b), "crossing not caught: " + label);
      if (label.startsWith(thirdFlap))
        assert.throws(() => crossSection(shifted), /depth separation lost/);
    }
  }
}

test("real flap edges piercing another cup, a stamen, or the actual stigma are rejected in both precisions", () => {
  expectCrossings(m, [
    prefix + "2/f/top/6/5",
    m.fourthAndroecium.stamens[0].antherOwner + "/f/tip/3",
    stigma + "stigma/f/tip/3",
    thirdFlap + "1/f/top/6/3",
  ]);
});

test("on the distal host the exact fourth cup contacts are only the admitted rim simplices", () => {
  const { mesh, welds } = buildBorageFourthDistalFaucalScalesAssembly();
  const expectedWelds = new Set(
    welds.flatMap((weld) =>
      weld.edgeFaces.map(({ fromFaceId, toFaceId }) =>
        pair(toFaceId, fromFaceId),
      ),
    ),
  );
  assert.equal(expectedWelds.size, 30);
  for (const p of [mesh.referencePosition, mesh.position])
    audit(mesh, p, expectedWelds);
  expectCrossings(mesh, [
    "borage-original/cluster/5/receptacle/chamber-floor/f/fan/0",
  ]);
});
