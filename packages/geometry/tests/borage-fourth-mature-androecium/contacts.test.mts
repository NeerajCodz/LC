import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthDistalAndroeciumAssembly } from "../../src/borage/fourth-distal-androecium-assembly.mjs";
import { buildBorageFourthMatureAndroecium as build } from "../../src/borage/fourth-mature-androecium/index.mjs";

type Z = [bigint, bigint, bigint];
type P = Float64Array | Float32Array;
const grid = 2 ** 128;
const sub = (a: Z, b: Z): Z => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Z, b: Z) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Z, b: Z): Z => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function lift(p: P) {
  // Scaling by a power of two is exact before BigInt conversion.
  // Conversion rejects all noninteger results instead of equating them.
  return Array.from({ length: p.length / 3 }, (_, i): Z => [
    BigInt(grid * p[3 * i]),
    BigInt(grid * p[3 * i + 1]),
    BigInt(grid * p[3 * i + 2]),
  ]);
}
function simplex(q: Z[], ids: number[]) {
  const [a, b, c] = ids.map((i) => q[i]),
    n = cross(sub(b, a), sub(c, a));
  assert.ok(dot(n, n) > 0n, "zero exact face area");
  const points = [a, b, c],
    inward = points.map((x, k) => cross(n, sub(points[(k + 1) % 3], x)));
  function signs(x: Z) {
    return [
      dot(n, sub(x, a)),
      ...points.map((p, i) => dot(inward[i], sub(x, p))),
    ];
  }
  return { ids, points, signs };
}
type Tri = ReturnType<typeof simplex>;
const abs = (k: bigint) => (k < 0n ? -k : k);
function hit(x: Z, y: Z, f: Tri, strict = false) {
  const [a, ...u] = f.signs(x),
    [b, ...v] = f.signs(y);
  if (a * b > 0n || (strict && a * b >= 0n)) return false;
  if (a !== 0n || b !== 0n) {
    // With nonidentical signed distances and opposite sides (or a
    // single endpoint in the plane), evaluate the intersection's exact
    // barycentric signs without ever rounding the interpolation point.
    return u.every((s, i) =>
      strict
        ? abs(b) * s + abs(a) * v[i] > 0n
        : abs(b) * s + abs(a) * v[i] >= 0n,
    );
  }
  let lo = 0n,
    ld = 1n,
    hi = 1n,
    hd = 1n;
  for (const [i, s] of u.entries()) {
    const e = v[i];
    if (s < 0n && e < 0n) return false;
    if (s < 0n && -s * ld > lo * (e - s)) {
      lo = -s;
      ld = e - s;
    }
    if (e < 0n && s * hd < hi * (s - e)) {
      hi = s;
      hd = s - e;
    }
    if (lo * hd > hi * ld) return false;
  }
  return true;
}
function forbidden(p: Z[], a: Tri, b: Tri) {
  const same = a.ids.filter((i) => b.ids.includes(i));
  if (same.length === 3) return true;
  if (same.length === 2) {
    const v = sub(p[same[1]], p[same[0]]);
    const side = (t: Tri) =>
      cross(v, sub(p[t.ids.find((i) => !same.includes(i))!], p[same[0]]));
    const x = side(a),
      y = side(b);
    return dot(cross(x, y), v) === 0n && dot(x, y) > 0n;
  }
  // If there is a shared vertex, any nontrivial triangle intersection
  // can extend from that vertex to an opposite edge of either triangle.
  const touches = (a: Tri, b: Tri) =>
    a.ids.some((i, k) => {
      const j = a.ids[(k + 1) % 3];
      return i !== same[0] && j !== same[0] && hit(p[i], p[j], b);
    });
  return touches(a, b) || touches(b, a);
}
test("exact segment and facet signs distinguish touching indexed lips, coplanar overlaps and detached interior crossings", () => {
  const q: Z[] = [
    [0n, 0n, 0n],
    [4n, 0n, 0n],
    [0n, 4n, 0n],
    [0n, -2n, 0n],
    [1n, 1n, -1n],
    [1n, 1n, 1n],
    [0n, 0n, 0n],
    [1n, 1n, 0n],
    [2n, 0n, 0n],
  ];
  const a = simplex(q, [0, 1, 2]),
    bad = (...ids: number[]) => forbidden(q, a, simplex(q, ids));
  assert.ok(hit(q[4], q[5], a, true) && !hit(q[0], q[5], a, true));
  assert.ok(!bad(1, 0, 3) && !bad(1, 0, 5));
  assert.ok(bad(0, 1, 7) && bad(1, 0, 2) && bad(0, 4, 5) && bad(6, 1, 3));
  assert.throws(() => bad(0, 1, 8), /zero exact/);
});
const m = build();
const id = "borage-original/cluster/4/androecium/stamen/",
  priorThird = "borage-original/cluster/3/androecium/stamen/",
  priorFlap = "borage-original/cluster/3/corolla/faucal-scale/";
const tri = (f: number, index = m.index) =>
  Array.from(index.subarray(3 * f, 3 * f + 3));
type ContactMesh = Pick<
  typeof m,
  "index" | "faceIds" | "fourthAndroecium" | "referencePosition" | "position"
>;

function certifyFourthThird(q: Z[]) {
  let zFourth: bigint | undefined,
    zThird: bigint | undefined,
    zFlap: bigint | undefined,
    fourth = 0,
    third = 0,
    flaps = 0;
  for (const [i, name] of m.faceIds.entries()) {
    if (name.startsWith(id)) {
      fourth++;
      for (const v of tri(i))
        if (zFourth === undefined || q[v][2] > zFourth) zFourth = q[v][2];
    } else if (name.startsWith(priorThird)) {
      third++;
      for (const v of tri(i))
        if (zThird === undefined || q[v][2] < zThird) zThird = q[v][2];
    } else if (name.startsWith(priorFlap)) {
      flaps++;
      for (const v of tri(i))
        if (zFlap === undefined || q[v][2] < zFlap) zFlap = q[v][2];
    }
  }
  assert.equal(fourth, 3690);
  assert.equal(third, 3090);
  assert.equal(flaps, 1670);
  assert.ok(
    zFourth !== undefined && zThird !== undefined && zFlap !== undefined,
  );
  const gap = zThird - zFourth;
  assert.ok(
    gap * 5n > 2n * 2n ** 128n,
    "third and fourth anther sheets lost their exact depth separation",
  );
  const cupGap = zFlap - zFourth;
  assert.ok(
    cupGap * 5n > 2n * 2n ** 128n,
    "earlier cup and fourth stamen sheets lost their exact depth separation",
  );
  return {
    fourthFaces: fourth,
    thirdFaces: third,
    crossPairs: fourth * third,
    crossGap: Number(gap) / grid,
    thirdFlaps: flaps,
    fourthXthirdFlaps: fourth * flaps,
    thirdFlapGap: Number(cupGap) / grid,
  };
}
function audit(
  p: P,
  mesh: ContactMesh,
  scope: "whole-shell" | "fourth-stamens",
) {
  const q = lift(p),
    roots = new Set(mesh.fourthAndroecium.stamens.flatMap((x) => x.rim));
  let fourthFaces = 0;
  const faces = mesh.faceIds
    .map((name, i) => {
      const ids = tri(i, mesh.index),
        range = [0, 1, 2].map((k) => ids.map((j) => p[3 * j + k]));
      const newFace = name.startsWith(id);
      if (newFace) fourthFaces++;
      return {
        name,
        facet: simplex(q, ids),
        newFace,
        otherFace: name.startsWith(priorThird),
        earlierCup: name.startsWith(priorFlap),
        lo: range.map((x) => Math.min(...x)),
        hi: range.map((x) => Math.max(...x)),
      };
    })
    .sort((a, b) => a.lo[0] - b.lo[0]);
  let candidates = 0,
    newInteractions = 0,
    oldContacts = 0,
    crossCandidates = 0,
    flapCandidates = 0;
  for (const [i, a] of faces.entries())
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j];
      if (b.lo[0] > a.hi[0]) break;
      if (
        (scope === "fourth-stamens" && !a.newFace && !b.newFace) ||
        a.hi[1] < b.lo[1] ||
        b.hi[1] < a.lo[1] ||
        a.hi[2] < b.lo[2] ||
        b.hi[2] < a.lo[2]
      )
        continue;
      candidates++;
      assert.ok(
        !forbidden(q, a.facet, b.facet),
        a.name + " contacts " + b.name,
      );
      if (a.newFace || b.newFace) newInteractions++;
      if ((a.newFace && b.otherFace) || (b.newFace && a.otherFace))
        crossCandidates++;
      if ((a.newFace && b.earlierCup) || (b.newFace && a.earlierCup))
        flapCandidates++;
      if (a.newFace !== b.newFace) {
        const shared = a.facet.ids.filter((v) => b.facet.ids.includes(v));
        assert.ok(
          shared.every((v) => roots.has(v)),
          "contact on unrelated earlier seed",
        );
        if (shared.length === 2) oldContacts++;
      }
    }
  assert.equal(oldContacts, 30);
  assert.ok(newInteractions > 10000);
  const earlier = scope === "whole-shell" ? certifyFourthThird(q) : undefined;
  if (earlier) {
    assert.equal(crossCandidates, 0);
    assert.equal(flapCandidates, 0);
  }
  return {
    fourthFaces,
    pairs: (faces.length * (faces.length - 1)) / 2,
    candidates,
    newInteractions,
    addedPairUniverse: (fourthFaces * (2 * faces.length - fourthFaces - 1)) / 2,
    oldContacts,
    crossCandidates,
    flapCandidates,
    ...earlier,
  };
}
test("every actual whole-shell pair passes exact signed contact in Float64 and Float32, including all five earlier stamens", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        ...audit(p, m, "whole-shell"),
      }),
    );
});

function expectTipCrossings(mesh: ContactMesh, targets: readonly string[]) {
  const s = mesh.fourthAndroecium.stamens[0],
    dead = s.apex,
    from = s.anther.at(-1)![1];
  const around = mesh.faceIds.flatMap((name, i) => {
    if (!name.startsWith(s.antherOwner + "/")) return [];
    const ids = tri(i, mesh.index);
    return ids.includes(dead) && ids.includes(from) ? [ids] : [];
  });
  assert.equal(around.length, 2);
  for (const p of [mesh.referencePosition, mesh.position])
    for (const name of targets) {
      const i = mesh.faceIds.indexOf(name);
      assert.ok(i >= 0, name);
      const ids = tri(i, mesh.index),
        prior = lift(p);
      assert.ok(!hit(prior[from], prior[dead], simplex(prior, ids)));
      const modified = p.slice();
      const point = [0, 1, 2].map((k) =>
        ids.reduce((sum, i) => sum + p[3 * i + k] / 3, 0),
      );
      modified.set(
        point.map((q, k) => q + 0.13 * (q - p[3 * from + k])),
        3 * dead,
      );
      const q = lift(modified),
        surface = simplex(q, ids);
      assert.ok(
        hit(q[from], q[dead], surface, true),
        "no actual strict interior crossing against " + name,
      );
      assert.ok(
        around.some((xx) => forbidden(q, simplex(q, xx), surface)),
        "exact oracle missed " + name,
      );
      if (name.startsWith(priorThird) || name.startsWith(priorFlap))
        assert.throws(() => certifyFourthThird(q), /depth separation/);
    }
}

test("strict real fourth tip edge penetrations into a peer anther, its own stigma, third anther and third cup are detected in both typed encodings", () => {
  expectTipCrossings(m, [
    m.fourthAndroecium.stamens[3].antherOwner + "/f/paired/8/3",
    "borage-original/cluster/4/gynoecium/stigma/f/tip/3",
    m.thirdAndroecium.stamens[2].antherOwner + "/f/section/9/3",
    m.thirdFaucalScales[2].owner + "/f/top/6/3",
  ]);
});

test("on the distal host, the authored fourth stamens contact only the indexed tube roots in both encodings", () => {
  const { mesh } = buildBorageFourthDistalAndroeciumAssembly();
  for (const p of [mesh.referencePosition, mesh.position])
    assert.equal(audit(p, mesh, "fourth-stamens").fourthFaces, 3690);
  expectTipCrossings(mesh, [
    "borage-original/cluster/4/gynoecium/stigma/f/tip/3",
    "borage-original/cluster/5/receptacle/chamber-floor/f/fan/0",
  ]);
});
