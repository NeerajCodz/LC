import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFifthYoungIncludedCorolla } from "../../src/borage/fifth-young-included-corolla/index.mjs";
import { buildBorageSixthYoungPads } from "../../src/borage/sixth-young-pads/index.mjs";

type V = [number, number, number];
type P = Float64Array | Float32Array;
type Tri = V;
const m = buildBorageSixthYoungPads(),
  old = buildBorageFifthYoungIncludedCorolla();
const own = "borage-original/cluster/6/immature-staminal-pad/";
const corolla = "borage-original/cluster/6/corolla/";
const floor = "borage-original/cluster/6/receptacle/f/chamber-floor/";
const O: V = [0.34, -0.07, 0.04];
const N: V = [-0.3599820013498871, -0.8799560032997257, 0.3099845011624023];
const U: V = [-0.07949622520002136, 0.35998200134988717, 0.9295661939222389];
const R = 0.0085;
const plus = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const B = cross(N, U);
const corner = (idx: Uint16Array, f: number): Tri => [
  idx[3 * f],
  idx[3 * f + 1],
  idx[3 * f + 2],
];
const all = m.faceIds.map((_, i) => corner(m.index, i));
const prior = old.faceIds.map((_, i) => corner(old.index, i));
const newF = all.filter((_, i) => m.faceIds[i].startsWith(own));
const mesh = (p: P, o = O, n = N, u = U): V[] => {
  const v = cross(n, u);
  return Array.from({ length: p.length / 3 }, (_, i) => {
    const q = mul(sub([p[3 * i], p[3 * i + 1], p[3 * i + 2]], o), 1 / R);
    return [dot(q, u), dot(q, v), dot(q, n)];
  });
};
const world = (v: V) =>
  plus(O, mul(plus(mul(N, v[2]), plus(mul(U, v[0]), mul(B, v[1]))), R));
function transform(j: number) {
  const a = (j * Math.PI) / 18,
    x = Math.cos(a),
    y = Math.sin(a);
  return {
    seat: ([a, b, h]: V): V => {
      const s = (h - 1.12) / 0.46,
        u = a - (0.008 + 0.008 * s),
        v = b - (-0.006 - 0.008 * s);
      return [x * u + y * v, -y * u + x * v, h];
    },
    from: ([r, t, h]: V): V => {
      const s = (h - 1.12) / 0.46;
      return [
        x * r - y * t + 0.008 + 0.008 * s,
        y * r + x * t - 0.006 - 0.008 * s,
        h,
      ];
    },
  };
}
const det = (a: V, b: V, c: V) =>
  (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
function clip(poly: V[], signed: (v: V) => number) {
  const q: V[] = [];
  for (const [k, a] of poly.entries()) {
    const b = poly[(k + 1) % poly.length],
      m = signed(a),
      n = signed(b);
    if (m >= 0) q.push(a);
    if (m >= 0 !== n >= 0) q.push(plus(a, mul(sub(b, a), m / (m - n))));
  }
  return q;
}
function baseOn(v: V, t: V[]) {
  const [a, b, c] = t,
    z = det(a, b, c);
  const x = det(a, v, c) / z,
    y = det(a, b, v) / z;
  return {
    radial: (1 - x - y) * a[0] + x * b[0] + y * c[0],
    min: Math.min(x, y, 1 - x - y),
  };
}
function trimFor(j: number) {
  return [j - 1, j].flatMap((k) =>
    ["a", "b"].map((a) => {
      const f = old.faceIds.indexOf(corolla + "f/hollow/12/" + k + "/" + a);
      assert.ok(f >= 0);
      return prior[f];
    }),
  );
}
function radialNorm(p: V) {
  return Math.hypot(p[0], p[1]);
}
function winding(p: V[], target: V, faces = all) {
  let a = 0;
  for (const [i, j, k] of faces) {
    const x = sub(p[i], target),
      y = sub(p[j], target),
      z = sub(p[k], target);
    const X = Math.hypot(...x),
      Y = Math.hypot(...y),
      Z = Math.hypot(...z);
    a += Math.atan2(
      dot(x, cross(y, z)),
      X * Y * Z + dot(x, y) * Z + dot(y, z) * X + dot(z, x) * Y,
    );
  }
  return a / (2 * Math.PI);
}
test("the pads are five independently skewed positive tissue lenses rather than a relabeled corolla surface", (t) => {
  for (const s of [m.referencePosition, m.position]) {
    const P = mesh(s);
    const body = [];
    for (const [k, site] of m.sixthYoungPads.pads.entries()) {
      const { seat, from } = transform(site.sector);
      const clippedOld = trimFor(site.sector).map((f) =>
        f.map((i) => seat(P[i])),
      );
      const crest = seat(P[site.crest]);
      const section = clippedOld
        .map((v) => baseOn(crest, v))
        .sort((a, b) => b.min - a.min)[0];
      assert.ok(section.min > 0.005, "seat crest is not truly in the old disk");
      const depth = section.radial - crest[0];
      assert.ok(
        depth > 0.013 && depth < 0.024,
        "flat, excessively deep or unseated pad",
      );
      const ownFace = all.filter((_, f) => m.faceOwners[f] === own + k);
      assert.equal(ownFace.length, 102);
      const edges = site.rim.map((i) => seat(P[i]));
      const t0 =
        (Math.min(...edges.map((x) => x[1])) +
          Math.max(...edges.map((x) => x[1]))) /
        2;
      const h0 =
        (Math.min(...edges.map((x) => x[2])) +
          Math.max(...edges.map((x) => x[2]))) /
        2;
      const tBias = crest[1] - t0,
        hBias = crest[2] - h0;
      assert.ok(Math.abs(tBias) > 0.002 && Math.abs(hBias) > 0.0015);
      assert.equal(Math.sign(tBias), [-1, 1, -1, 1, 1][k]);
      assert.equal(Math.sign(hBias), [1, -1, 1, -1, 1][k]);
      const shape: V[] = [];
      let low = Infinity,
        high = 0,
        wedge = 0;
      for (const f of ownFace) {
        const q = f.map((i) => seat(P[i]));
        for (const [k, i] of f.entries()) {
          const a = q[k];
          low = Math.min(low, a[0]);
          wedge = Math.max(
            wedge,
            (Math.abs(Math.atan2(a[1], a[0])) * 180) / Math.PI,
          );
          high = Math.max(high, radialNorm(P[i]));
          assert.ok(a[2] >= 1.2648 && a[2] <= 1.3553);
        }
        // Partition actual output faces at each of the old affine
        // quadrilaterals' diagonals before measuring their relief.
        for (const a of clippedOld) {
          let q0 = q;
          const sign = Math.sign(det(a[0], a[1], a[2]));
          for (const [i, x] of a.entries()) {
            const y = a[(i + 1) % 3];
            q0 = clip(q0, (v) => sign * det(x, y, v));
          }
          shape.push(
            ...clip(q0, (v) => baseOn(v, a).radial - v[0] - depth * 0.5),
          );
        }
      }
      assert.ok(low > 0.232 && wedge <= 13 && high <= 0.295);
      const widths = [1, 2].map(
        (d) =>
          Math.max(...shape.map((x) => x[d])) -
          Math.min(...shape.map((x) => x[d])),
      );
      assert.ok(
        widths[0] > 0.04 && widths[1] > 0.038 && shape.length > 30,
        "narrow/paper pad at half depth: " + widths,
      );
      const tissue = from([crest[0] + 0.45 * depth, crest[1], crest[2]]);
      const air = from([crest[0] - 0.012, crest[1], crest[2]]);
      assert.ok(
        Math.abs(winding(P, tissue) - 1) < 1e-8 &&
          Math.abs(winding(P, tissue, prior)) < 1e-8,
        "no true new tissue above the earlier wall",
      );
      assert.ok(
        Math.abs(winding(P, air)) < 1e-8,
        "pad seals clear air on its inward face",
      );
      body.push({ depth, widths, tBias, hBias, low, wedge, high });
    }
    assert.ok(
      Math.max(...body.map((x) => x.depth)) -
        Math.min(...body.map((x) => x.depth)) >
        0.005,
    );
    t.diagnostic(JSON.stringify({ type: s.constructor.name, body }));
  }
});

function closest(q: V[]) {
  let r = Infinity,
    positive = false,
    negative = false,
    area = 0;
  for (const [k, a] of q.entries()) {
    const b = q[(k + 1) % q.length];
    const x = b[0] - a[0],
      y = b[1] - a[1],
      den = x * x + y * y;
    const t = den ? Math.max(0, Math.min(1, -(a[0] * x + a[1] * y) / den)) : 0;
    r = Math.min(r, Math.hypot(a[0] + x * t, a[1] + y * t));
    const c = a[0] * b[1] - a[1] * b[0];
    area += c;
    positive ||= c > 0;
    negative ||= c < 0;
  }
  return Math.abs(area) > 1e-15 && !(positive && negative) ? 0 : r;
}
const axial: V[] = [
  [0.009, -0.006, 0.909],
  [0.011, -0.009, 1.39],
  [0.016, -0.015, 1.7],
  [0.02, -0.018, 1.99],
  [0.02, -0.018, 2.432],
];
const basin: V[] = [
  [0.008, -0.006, 1.12],
  [0.016, -0.014, 1.58],
];
const lateral = Array.from({ length: 5 }, (_, i): V[] => {
  const a = ((2 * i + 1) * Math.PI) / 5;
  return [
    [1.11, 0.63],
    [1.2, 0.635],
    [1.3, 0.63],
    [1.43, 0.58],
    [1.56, 0.52],
    [1.68, 0.46],
    [1.79, 0.39],
    [1.9, 0.33],
    [2.02, 0.29],
    [2.135, 0.27],
    [2.43, 0.3],
  ].map(([h, r]) => [r * Math.cos(a), r * Math.sin(a), h]);
});
function pathClearance(p: V[], faces: Tri[], path: V[]) {
  let min = Infinity,
    count = 0;
  for (const f of faces) {
    const v = f.map((i) => p[i]),
      l = Math.min(...v.map((x) => x[2])),
      h = Math.max(...v.map((x) => x[2]));
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1],
        b = path[k];
      if (h < a[2] || l > b[2]) continue;
      const t = clip(
        clip(v, (x) => x[2] - a[2]),
        (x) => b[2] - x[2],
      );
      if (!t.length) continue;
      count++;
      const q = t.map((x) =>
        sub(x, plus(a, mul(sub(b, a), (x[2] - a[2]) / (b[2] - a[2])))),
      );
      min = Math.min(min, closest(q));
    }
  }
  assert.ok(count > 0, "missing real airway surface at its measured levels");
  return { min, count };
}
test("all actual offset axial, lower chamber and five separate side paths retain the same continuous minimum supports", (t) => {
  const O5: V = [0.53, -0.04, 0.09],
    U5: V = [0.1438703611927753, -0.32011205883432053, -0.936391792445402];
  const N5: V = [0.3201120588343208, -0.880308161794383, 0.350122564350038];
  const paths = [axial, basin, ...lateral],
    bounds = [0.06468, 0.22457, 0.0505, 0.06052, 0.0559, 0.05263, 0.05207];
  for (const s of [m.referencePosition, m.position]) {
    const p = mesh(s),
      a = paths.map((q) => pathClearance(p, all, q));
    for (const [i, x] of a.entries()) {
      assert.ok(x.min > bounds[i], "actual sixth axial/chamber/side path lost");
      assert.equal(x.min, pathClearance(p, prior, paths[i]).min);
    }
    const localPads = paths.map((q) => pathClearance(p, newF, q).min);
    assert.ok(
      localPads[0] > 0.23 &&
        localPads[1] > 0.232 &&
        localPads.slice(2).every((x) => x > 0.29),
    );
    const q = mesh(s, O5, N5, U5);
    const fifth = [
      pathClearance(q, all, [
        [0, 0, 0.53],
        [0, 0, 3.06],
      ]),
      pathClearance(q, all, [
        [0, 0, 1.12],
        [0, 0, 1.85],
      ]),
    ];
    assert.ok(fifth[0].min > 0.1549 && fifth[1].min > 0.7672);
    for (const [i, x] of [
      [
        0,
        [
          [0, 0, 0.53],
          [0, 0, 3.06],
        ],
      ],
      [
        1,
        [
          [0, 0, 1.12],
          [0, 0, 1.85],
        ],
      ],
    ] as [number, V[]][])
      assert.equal(fifth[i].min, pathClearance(q, prior, x).min);
    let air = 0;
    for (const path of paths)
      for (const x of path) {
        assert.ok(
          Math.abs(winding(p, x)) < 1e-8,
          "continuous sixth path is not air",
        );
        air++;
      }
    assert.ok(
      Math.abs(winding(p, [0.006, -0.005, 0.81]) - 1) < 1e-8,
      "sixth floor tissue was not preserved",
    );
    t.diagnostic(
      JSON.stringify({
        type: s.constructor.name,
        axial: a[0],
        basin: a[1],
        side: a.slice(2),
        localPads,
        fifth,
        air,
      }),
    );
  }
});
test("genuine pinched supports, an actually sewn former mouth and an absent pad cannot pass", () => {
  for (const p of [m.referencePosition, m.position]) {
    const points = mesh(p),
      q = p.slice(),
      site = m.sixthYoungPads.pads[1],
      c = transform(site.sector);
    const o = c.seat(points[site.crest]);
    q.set(world(c.from([0.215, o[1], o[2]])), 3 * site.crest);
    const bad = mesh(q),
      proximity = pathClearance(bad, all, basin);
    assert.ok(
      proximity.min < 0.219,
      "inward pad mutant did not invade protected lower clearance",
    );
    assert.equal(
      pathClearance(bad, all, axial).min,
      pathClearance(points, all, axial).min,
      "wrong mutant improperly overrode the distinct upper aperture test",
    );
    const ownFace = all.filter((_, f) => m.faceOwners[f] === own + "1");
    assert.ok(pathClearance(bad, ownFace, basin).min < 0.232);
    const filled = p.slice(),
      h = m.sixthYoungBud.corolla.aperture;
    const center = m.sixthYoungBud.proofFloor.center;
    filled.set(world([0.02, -0.018, 2.035]), 3 * center);
    const f = all.filter((_, i) => {
      const id = m.faceIds[i];
      return (
        !id.startsWith(corolla + "f/hollow/") &&
        !id.startsWith(own) &&
        !id.startsWith(floor)
      );
    });
    f.push(...h.map((v, i): V => [center, v, h[(i + 1) % h.length]]));
    const shut = mesh(filled);
    assert.ok(Math.abs(winding(shut, [0.011, -0.009, 1.39], f) - 1) < 1e-8);
    assert.ok(
      pathClearance(shut, f, axial).min < 1e-6,
      "sealed body not rejected as a false mouth",
    );
    const r = trimFor(site.sector).map((f) => f.map((i) => c.seat(points[i])));
    const original = fromOldProof(site.sector, points, r);
    assert.ok(Math.abs(winding(points, original, prior)) < 1e-8);
    assert.ok(Math.abs(winding(points, original) - 1) < 1e-8);
  }
});
function fromOldProof(sector: number, p: V[], trim: V[][]) {
  const site = m.sixthYoungPads.pads.find((x) => x.sector === sector)!;
  const c = transform(sector),
    a = c.seat(p[site.crest]);
  const base = trim
    .map((t) => baseOn(a, t))
    .sort((a, b) => b.min - a.min)[0].radial;
  return c.from([(a[0] + base) * 0.5, a[1], a[2]]);
}
