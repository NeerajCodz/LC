import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageSecondMatureAndroecium } from "../../src/borage/second-mature-androecium/index.mjs";
import { buildBorageSecondMatureFaucalScales } from "../../src/borage/second-mature-faucal-scales/index.mjs";
import { openSecondFaucalSlots } from "../../src/borage/second-mature-faucal-scales/transplant.mjs";

type M = ReturnType<typeof buildBorageSecondMatureFaucalScales>;
type P = Float64Array | Float32Array;
type V = [number, number, number];

const old = buildBorageSecondMatureAndroecium();
const {
  clusters: [, , tip],
  pedicels: [, stem],
} = borageFrames();
const c = tip.position,
  R = stem.endRadius;
const baseV = old.vertexIds.length,
  baseF = old.faceIds.length - 20;
const prefix = "borage-original/cluster/2/corolla/faucal-scale/";
const tube = "borage-original/cluster/2/corolla/tube/";
const cuts = new Set(
  Array.from({ length: 5 }, (_, k) =>
    Array.from({ length: 4 }, (_, j) => 25392 + 24 * k + j),
  ).flat(),
);
const slots = Array.from({ length: 5 }, (_, k) => {
  const a = 12715 + 6 + 12 * k,
    b = 12775 + 6 + 12 * k;
  return [a, a - 1, b - 1, b, b + 1, a + 1];
});

const pt = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (p: V) => Math.sqrt(dot(p, p));
const unit = (p: V): V => mul(p, 1 / len(p));
const n = unit(tip.basis[1]);
const h = (p: V) => dot(sub(p, c), n) / R;
const radial = (p: V) => sub(sub(p, c), mul(n, h(p) * R));
const radius = (p: V) => len(radial(p)) / R;
const u = unit(
  radial(pt(old.referencePosition, old.secondPerianth.mountRim[0])),
);
const v = cross(n, u);
const bearing = (k: number) => ((2 * k + 1) * Math.PI) / 5;
const ray = (t: number) => add(mul(u, Math.cos(t)), mul(v, Math.sin(t)));
const pose = (z: number, r = 0, t = 0): V =>
  add(c, mul(add(mul(n, z), mul(ray(t), r)), R));
const key = (i: number, j: number) => (i < j ? i + ":" + j : j + ":" + i);

function verifySurvivors(m: M) {
  assert.deepEqual(
    m.secondFaucalScales.map((d) => d.rim),
    slots,
  );
  for (const a of ["position", "referencePosition"] as const)
    assert.deepEqual(m[a].subarray(0, 3 * baseV), old[a]);
  for (const a of ["vertexIds", "vertexOwners"] as const)
    assert.deepEqual(m[a].slice(0, baseV), old[a]);
  for (const a of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(
      m[a].slice(0, baseF),
      old[a].filter((_, i) => !cuts.has(i)),
    );
  assert.deepEqual(
    m.index.subarray(0, 3 * baseF),
    old.index.filter((_, i) => !cuts.has(Math.floor(i / 3))),
  );
  const stale = new Set(Array.from(cuts, (i) => old.faceIds[i]));
  assert.ok(
    m.faceIds.every((id) => !stale.has(id)),
    "old second faucal disk retained",
  );
  const arrays = new Set([
    "referencePosition",
    "position",
    "vertexIds",
    "vertexOwners",
    "index",
    "faceIds",
    "faceOwners",
  ]);
  for (const a of Object.keys(old) as (keyof typeof old)[])
    if (!arrays.has(a))
      assert.deepEqual(m[a], old[a], "retained metadata changed: " + a);
}

test("only five reserved original disk patches are replaced, with untouched survivor bytes and every prior descriptor", () => {
  assert.equal(cuts.size, 20);
  for (const f of cuts) {
    assert.equal(old.faceIds[f], tube + "f/inner/4/" + (f - 25382));
    assert.equal(old.faceOwners[f], tube.slice(0, -1));
  }
  assert.equal(new Set(slots.flat()).size, 30);
  const m = buildBorageSecondMatureFaucalScales();
  verifySurvivors(m);
  assert.ok(
    m.referencePosition instanceof Float64Array &&
      m.position instanceof Float32Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageSecondMatureFaucalScales(), m);
});

test("guard rejects displaced or mislabeled rim, reversed disk and surviving stale face", () => {
  const a = buildBorageSecondMatureAndroecium();
  a.position[3 * slots[0][2] + 1] += 1e-4;
  assert.throws(() => openSecondFaucalSlots(a), /second faucal rim/);
  const b = buildBorageSecondMatureAndroecium();
  b.vertexOwners[slots[1][4]] = "bad";
  assert.throws(() => openSecondFaucalSlots(b), /second faucal rim/);
  const d = buildBorageSecondMatureAndroecium(),
    i = 3 * 25392;
  [d.index[i + 1], d.index[i + 2]] = [d.index[i + 2], d.index[i + 1]];
  assert.throws(() => openSecondFaucalSlots(d), /second faucal disk/);
  const e = buildBorageSecondMatureAndroecium(),
    [, , from, to] = slots[2];
  let retained = -1;
  for (let f = 0; f < e.faceIds.length; f++) {
    for (let j = 0; j < 3; j++)
      if (e.index[3 * f + j] === to && e.index[3 * f + ((j + 1) % 3)] === from)
        retained = f;
  }
  assert.ok(retained >= 0 && !cuts.has(retained));
  const a0 = 3 * retained,
    a1 = a0 + 1;
  [e.index[a0], e.index[a1]] = [e.index[a1], e.index[a0]];
  assert.throws(
    () => openSecondFaucalSlots(e),
    /retained second faucal rim winding/,
  );
  const m = buildBorageSecondMatureFaucalScales();
  m.index = new Uint16Array([...m.index, ...old.index.subarray(i, i + 3)]);
  m.faceIds.push(old.faceIds[25392]);
  m.faceOwners.push(old.faceOwners[25392]);
  assert.throws(() => verifySurvivors(m), /old second faucal disk retained/);
});

function winding(m: M, p: P, q: V) {
  let angle = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const a = sub(pt(p, m.index[i]), q),
      b = sub(pt(p, m.index[i + 1]), q),
      d = sub(pt(p, m.index[i + 2]), q);
    const la = len(a),
      lb = len(b),
      ld = len(d);
    angle +=
      2 *
      Math.atan2(
        dot(a, cross(b, d)),
        la * lb * ld + dot(a, b) * ld + dot(b, d) * la + dot(d, a) * lb,
      );
  }
  return angle / (4 * Math.PI);
}
function air(m: M, p: P, q: V, label: string) {
  assert.ok(Math.abs(winding(m, p, q)) < 1e-9, label);
}

function envelope(m: M, p: P) {
  let min = Infinity,
    low = Infinity,
    high = -Infinity,
    upperR = 0,
    lowSupport = Infinity,
    angular = 0;
  for (let f = baseF; f < m.faceIds.length; f++) {
    const k = Number(m.faceOwners[f].slice(prefix.length));
    assert.ok(m.faceOwners[f] === prefix + k && k >= 0 && k < 5);
    const axis = ray(bearing(k)),
      across = cross(n, axis);
    const ids = [m.index[3 * f], m.index[3 * f + 1], m.index[3 * f + 2]];
    const q = ids.map((j) => pt(p, j));
    const d = (a: V) => dot(radial(a), axis) / R;
    for (const [j, a] of q.entries()) {
      const ha = h(a),
        b = q[(j + 1) % 3],
        hb = h(b),
        da = d(a);
      min = Math.min(min, da);
      angular = Math.max(
        angular,
        (Math.abs(Math.atan2(dot(radial(a), across) / R, da)) * 180) / Math.PI,
      );
      if (ids[j] >= baseV) {
        low = Math.min(low, ha);
        high = Math.max(high, ha);
        upperR = Math.max(upperR, radius(a));
      }
      if (ha <= 1.2) lowSupport = Math.min(lowSupport, da);
      if (ha <= 1.2 !== hb <= 1.2)
        lowSupport = Math.min(
          lowSupport,
          d(add(a, mul(sub(b, a), (1.2 - ha) / (hb - ha)))),
        );
    }
  }
  // Directional support and the angular wedge are convex over each
  // whole triangle. The clipped support includes all low-band crossings,
  // rather than claiming that safe vertex radii alone preserve the bore.
  assert.ok(min > 0.605, "second hood crosses the full inherited annulus");
  assert.ok(lowSupport > 0.73, "second hood blocks low basal witness corridor");
  assert.ok(low >= 1.128 && high <= 1.53, "second hood leaves its axial band");
  assert.ok(
    upperR <= 0.792,
    "second hood penetrates inherited structural wall",
  );
  assert.ok(angular < 12, "second hood enters neighboring wedge");
  return { min, low, high, upperR, lowSupport, angular };
}

function anatomy(m: M, p: P) {
  const x = (i: number) => pt(p, i),
    z = (i: number) => h(x(i));
  const range = (a: number[]) => Math.max(...a) - Math.min(...a);
  const recesses: number[] = [],
    notches: number[] = [],
    centers: number[] = [],
    widths: number[] = [],
    reaches: number[] = [],
    cants: number[] = [];
  let thickness = Infinity;
  assert.equal(m.secondFaucalScales.length, 5);
  for (const [k, s] of m.secondFaucalScales.entries()) {
    const a = bearing(k),
      d = ray(a),
      l = cross(n, d);
    assert.equal(s.owner, prefix + k);
    assert.deepEqual(s.top[0], slots[k].slice(2, 5));
    assert.deepEqual(s.back[0], [slots[k][1], slots[k][0], slots[k][5]]);
    assert.ok(s.top.length >= 7);
    assert.equal(s.top.length, s.back.length);
    const center = (row: number[]) => row[(row.length - 1) / 2];
    for (const [i, t] of s.top.entries()) {
      const b = s.back[i];
      assert.equal(t.length, b.length);
      assert.ok(t.length % 2 === 1);
      for (const [j, id] of t.entries()) {
        const gap = z(id) - z(b[j]);
        assert.ok(gap > 0.02, "pinched or reversed second hood");
        thickness = Math.min(thickness, gap);
        if (i > 0) {
          assert.equal(m.vertexOwners[id], s.owner);
          assert.equal(m.vertexOwners[b[j]], s.owner);
          assert.ok(
            len(sub(radial(x(id)), radial(x(b[j])))) / R < 4e-6,
            "paired surfaces diverge",
          );
        }
      }
    }
    const lip = s.top.at(-1)!,
      mid = center(lip),
      left = lip[1],
      right = lip.at(-2)!;
    const reach = dot(radial(x(mid)), d) / R;
    assert.ok(
      reach > 0.62 && reach < 0.657,
      "lip outside authored reach range",
    );
    assert.ok(
      Math.abs(radius(x(mid)) - radius(x(left))) < 0.012 &&
        Math.abs(radius(x(mid)) - radius(x(right))) < 0.012,
      "lip notch not compared at aligned radius",
    );
    const notch = Math.min(z(left), z(right)) - z(mid);
    assert.ok(
      notch > 0.025 && z(mid) > 1.33,
      "second hood lacks an exserted notched lip",
    );
    notches.push(notch);
    centers.push(z(mid));
    reaches.push(reach);
    cants.push(z(right) - z(left));
    widths.push(dot(sub(x(lip.at(-1)!), x(lip[0])), l) / R);
    const floor = s.top
      .slice(2, -1)
      .reduce((a, b) => (z(center(a)) < z(center(b)) ? a : b));
    const i = center(floor),
      recess =
        Math.min(z(floor[0]), z(floor.at(-1)!), z(center(s.top[0])), z(mid)) -
        z(i);
    assert.ok(recess > 0.025, "missing second faucal cup recession");
    recesses.push(recess);
    const q = x(i);
    air(m, p, add(q, mul(n, 0.013 * R)), "cup lacks open concave air");
    assert.ok(
      Math.abs(winding(m, p, sub(q, mul(n, 0.013 * R))) - 1) < 1e-9,
      "cup lacks real back tissue",
    );
    air(m, p, pose(1.16, 0.69, a), "inherited basal air witness blocked");
    const s0 = m.secondAndroecium.stamens[k].anther;
    const row = s0[Math.floor(s0.length / 2)];
    const witness = mul(
      row.reduce<V>((q, j) => add(q, x(j)), [0, 0, 0]),
      1 / row.length,
    );
    air(
      m,
      p,
      pose(h(witness), radius(witness), a),
      "inherited upper interstamen window blocked",
    );
    air(
      m,
      p,
      pose(1.18, 0.43, a - Math.PI / 5),
      "inherited inner access blocked",
    );
  }
  assert.ok(
    range(centers) > 0.028 &&
      range(reaches) > 0.022 &&
      range(widths) > 0.035 &&
      range(cants) > 0.02,
    "second hoods are cloned or not independently canted",
  );
  air(m, p, pose(1.3), "inherited stigma-axis air blocked");
  air(m, p, pose(1.08, 0.3, 0.4), "inherited stigma-side air blocked");
  for (const level of [0.85, 1.22, 1.38, 1.54, 1.78])
    for (const r of [0.22, 0.6])
      for (let k = 0; k < 5; k++)
        air(
          m,
          p,
          pose(level, r, bearing(k)),
          "full inherited air annulus sampled occupied",
        );
  return { recesses, notches, centers, widths, reaches, cants, thickness };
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
  const expected = new Map<string, string>();
  for (const [k, slot] of slots.entries())
    for (const [j, i] of slot.entries())
      expected.set(key(i, slot[(j + 1) % slot.length]), prefix + k);
  const petalEdges = new Set<string>();
  const meshed = new Set<string>(),
    inc = new Map<string, number>();
  const links = Array.from({ length: nv }, () => new Map<number, number>());
  let vol6 = 0,
    minAngle = 180,
    minAltitude = Infinity;
  for (let f = 0; f < nf; f++) {
    const e = Array.from(m.index.subarray(3 * f, 3 * f + 3));
    assert.ok(e.every((i) => i < nv) && new Set(e).size === 3, "bad index");
    const [a, b, d] = e.map((i) => sub(pt(p, i), c));
    const area2 = len(cross(sub(b, a), sub(d, a)));
    assert.ok(area2 > 0, "degenerate face");
    vol6 += dot(a, cross(b, d));
    const owner = m.faceOwners[f];
    if (f >= baseF) {
      const s = m.secondFaucalScales.find((s) => s.owner === owner);
      assert.ok(
        s && m.faceIds[f].startsWith(owner + "/f/"),
        "wrong scale owner",
      );
      meshed.add(owner);
      for (const i of e)
        assert.ok(
          i < baseV
            ? s.rim.includes(i)
            : m.vertexOwners[i] === owner &&
                m.vertexIds[i].startsWith(owner + "/v/"),
          "wrong scale incidence",
        );
    }
    for (let j = 0; j < 3; j++) {
      const i = e[j],
        l = e[(j + 1) % 3],
        o = e[(j + 2) % 3];
      const k = key(i, l),
        prev = inc.get(k);
      if (f >= baseF && prev !== undefined && prev < baseF) {
        assert.equal(expected.get(k), owner, "wrong six-edge weld");
        if (m.faceOwners[prev].includes("/corolla/petal/")) petalEdges.add(k);
        expected.delete(k);
      }
      inc.set(k, f);
      assert.ok(!links[i].has(l), "repeated directed edge");
      links[i].set(l, o);
      if (f < baseF) continue;
      const q = sub(pt(p, l), pt(p, i)),
        w = sub(pt(p, o), pt(p, i));
      minAngle = Math.min(
        minAngle,
        (Math.atan2(len(cross(q, w)), dot(q, w)) * 180) / Math.PI,
      );
      minAltitude = Math.min(minAltitude, area2 / len(q));
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const start = link.keys().next().value!;
    let a = start;
    for (let j = 1; j <= link.size; j++) {
      assert.ok(links[a].has(i), "missing opposite directed edge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== start || j === link.size),
        "split vertex link",
      );
    }
    assert.equal(a, start);
  }
  const vis = new Set([0]);
  for (const i of vis) for (const j of links[i].keys()) vis.add(j);
  assert.equal(vis.size, nv, "detached hood");
  assert.equal(nv - inc.size + nf, 2);
  assert.equal(expected.size, 0);
  assert.equal(meshed.size, 5);
  assert.equal(petalEdges.size, 10, "lost exact petal crease weld");
  assert.ok(vol6 > 0);
  assert.ok(minAngle >= 10, "sliver triangle: " + minAngle);
  assert.ok(minAltitude > 0.003 * R, "collapsed face altitude");
  return {
    v: nv,
    e: inc.size,
    f: nf,
    volume: vol6 / 6,
    minAngle,
    minAltitude,
    petalEdges: petalEdges.size,
  };
}

test("five distinct compact cups have open notches, a backing, preserved air, and one outward manifold in F64 and F32", (t) => {
  const m = buildBorageSecondMatureFaucalScales();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(m, p),
        ...envelope(m, p),
        ...anatomy(m, p),
      }),
    );
});

test("reject incorrect owner/winding, pinched skin, filled notch and radial or lower air encroachment", () => {
  const m = buildBorageSecondMatureFaucalScales(),
    i = 3 * baseF,
    p = m.position,
    s = m.secondFaucalScales[0];
  m.faceOwners[baseF] = m.secondFaucalScales[1].owner;
  assert.throws(() => topology(m, p), /wrong scale owner/);
  m.faceOwners[baseF] = s.owner;
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  assert.throws(
    () => topology(m, p),
    /repeated directed edge|missing opposite directed edge/,
  );
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  const pinch = p.slice();
  pinch.set(pt(p, s.back[2][3]), 3 * s.top[2][3]);
  assert.throws(() => anatomy(m, pinch), /pinched or reversed/);
  const flat = p.slice(),
    lip = s.top.at(-1)!,
    mid = lip[3];
  flat.set(
    add(pt(p, mid), mul(n, (h(pt(p, lip[1])) - h(pt(p, mid))) * R)),
    3 * mid,
  );
  assert.throws(() => anatomy(m, flat), /notched lip/);
  const inner = p.slice();
  inner.set(pose(1.35, 0.59, bearing(0)), 3 * mid);
  assert.throws(() => envelope(m, inner), /full inherited annulus/);
  const low = p.slice();
  low.set(pose(1.19, 0.71, bearing(0)), 3 * s.back[1][3]);
  assert.throws(() => envelope(m, low), /low basal witness corridor/);
});
