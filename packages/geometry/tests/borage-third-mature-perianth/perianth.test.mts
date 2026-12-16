import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageMiddleCymeBranches } from "../../src/borage/middle-cyme-branches/index.mjs";
import { buildBorageThirdMaturePerianth } from "../../src/borage/third-mature-perianth/index.mjs";
import { openThirdMatureEnd } from "../../src/borage/third-mature-perianth/transplant.mjs";

type M = ReturnType<typeof buildBorageThirdMaturePerianth>;
type P = Float64Array | Float32Array;
type V = [number, number, number];
const old = buildBorageMiddleCymeBranches();
const {
  clusters: [, first, second, tip],
  pedicels: [firstStem, secondStem, stem],
} = borageFrames();
const R = stem.endRadius,
  O = tip.position;
const formerCenter = 19656,
  firstFace = 39240,
  baseF = old.faceIds.length - 24,
  baseV = old.vertexIds.length;
const rim = Array.from({ length: 24 }, (_, k) => 19464 + k);
const ns = "borage-original/cluster/3/";
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (x: V) => Math.hypot(...x),
  unit = (x: V) => mul(x, 1 / len(x));
const pt = (p: P, i: number): V => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
const n = unit(tip.basis[1]);
const h = (p: V) => dot(sub(p, O), n) / R;
const project = (p: V) => sub(sub(p, O), mul(n, h(p) * R));
const radius = (p: V) => len(project(p)) / R;
const u = unit(project(pt(old.referencePosition, rim[0]))),
  v = cross(n, u);
const bearing = (a: number) => add(mul(u, Math.cos(a)), mul(v, Math.sin(a)));
const phi = (q: V, t: number) => {
  const d = bearing(t);
  return (
    (Math.atan2(dot(project(q), cross(n, d)), dot(project(q), d)) * 180) /
    Math.PI
  );
};
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);

function preserve(m: M) {
  const meta = m.thirdPerianth;
  assert.deepEqual(meta.mountRim, rim);
  assert.deepEqual(meta.frame, {
    clusterId: tip.id,
    kind: "mature",
    sourceScale: tip.scale,
    sourceDelay: tip.delay,
    sourceNod: tip.nod,
  });
  assert.equal(meta.proofFloor.center, formerCenter);
  assert.equal(
    m.vertexIds[formerCenter],
    ns + "receptacle/v/proof-floor-center",
  );
  assert.equal(m.vertexOwners[formerCenter], ns + "receptacle");
  assert.equal("third" in m.ports, false);
  assert.deepEqual(m.ports.base, old.ports.base);
  assert.deepEqual(m.ports.continuation, old.ports.continuation);
  assert.deepEqual(m.ports.fourth, old.ports.fourth);
  for (const k of ["position", "referencePosition"] as const) {
    assert.deepEqual(
      m[k].subarray(0, 3 * formerCenter),
      old[k].subarray(0, 3 * formerCenter),
    );
    assert.deepEqual(
      m[k].subarray(3 * (formerCenter + 1), 3 * baseV),
      old[k].subarray(3 * (formerCenter + 1)),
    );
  }
  for (const k of ["vertexIds", "vertexOwners"] as const) {
    assert.deepEqual(
      m[k].slice(0, formerCenter),
      old[k].slice(0, formerCenter),
    );
    assert.deepEqual(
      m[k].slice(formerCenter + 1, baseV),
      old[k].slice(formerCenter + 1),
    );
  }
  assert.deepEqual(
    m.index.subarray(0, 3 * baseF),
    new Uint16Array([
      ...old.index.subarray(0, 3 * firstFace),
      ...old.index.subarray(3 * (firstFace + 24)),
    ]),
  );
  for (const k of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(m[k].slice(0, baseF), [
      ...old[k].slice(0, firstFace),
      ...old[k].slice(firstFace + 24),
    ]);
  assert.ok(!m.vertexIds.includes(stem.id + "/v/cap/mature"));
  assert.ok(
    m.faceIds.every((x) => !x.startsWith(stem.id + "/f/cap/mature/")),
    "mature proof cap survived",
  );
  const meshes = new Set([
    "position",
    "referencePosition",
    "index",
    "faceIds",
    "faceOwners",
    "vertexIds",
    "vertexOwners",
    "ports",
  ]);
  for (const k of Object.keys(old) as (keyof typeof old)[])
    if (!meshes.has(k))
      assert.deepEqual(m[k], old[k], "old tissue descriptor changed: " + k);
}
test("replace precisely the third mature terminal fan, not either earlier blossom or any other port", () => {
  const m = buildBorageThirdMaturePerianth();
  preserve(m);
  assert.ok(
    m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageThirdMaturePerianth(), m);
});
test("misphased mount, reversed old fan and reintroduced cap are all rejected", () => {
  const a = buildBorageMiddleCymeBranches();
  a.position[3 * rim[0]] += 0.0001;
  assert.throws(() => openThirdMatureEnd(a), /third mature rim/);
  const b = buildBorageMiddleCymeBranches(),
    j = 3 * firstFace;
  [b.index[j + 1], b.index[j + 2]] = [b.index[j + 2], b.index[j + 1]];
  assert.throws(() => openThirdMatureEnd(b), /third mature cap/);
  const m = buildBorageThirdMaturePerianth();
  m.faceIds.push(old.faceIds[firstFace]);
  m.faceOwners.push(old.faceOwners[firstFace]);
  assert.throws(() => preserve(m), /mature proof cap survived/);
});

function perianth(m: M, p: P) {
  const s = m.thirdPerianth,
    q = (i: number) => pt(p, i);
  assert.equal(s.calyx.sepals.length, 5);
  assert.equal(s.corolla.petals.length, 5);
  let minH = Infinity,
    maxOld = -Infinity,
    minThickness = Infinity,
    minSupport = Infinity,
    sepAngle = 0,
    petAngle = 0;
  for (let i = 0; i < p.length / 3; i++) {
    const z = h(q(i));
    if (rim.includes(i)) {
      assert.ok(Math.abs(z * R) < 4e-8, "existing rim plane drift");
      continue;
    }
    if (i >= baseV || i === formerCenter) minH = Math.min(minH, z);
    else maxOld = Math.max(maxOld, z);
  }
  assert.ok(
    minH >= 0.12 && maxOld * R < -0.00596,
    "third-mature terminal separation failed",
  );
  const sepalHeight: number[] = [],
    petalReach: number[] = [],
    petalCamber: number[] = [],
    petalRoll: number[] = [],
    baseWidth: number[] = [],
    shoulderWidth: number[] = [];
  let minEvertion = Infinity;
  for (const [k, t] of s.calyx.sepals.entries()) {
    const a = (2 * k * Math.PI) / 5;
    assert.equal(t.owner, ns + "sepal/" + k);
    assert.ok(t.outer.length === t.inner.length && t.outer.length >= 9);
    const last = t.outer.at(-1)!,
      mid = last[(last.length - 1) / 2];
    const apex = Math.max(...last.map((i) => h(q(i))));
    sepalHeight.push(apex);
    const eversion =
      radius(q(mid)) - radius(q(t.outer[0][(last.length - 1) / 2]));
    minEvertion = Math.min(minEvertion, eversion);
    assert.ok(
      apex >= 2.83 && apex <= 3.36 && eversion > 0.39,
      "not an everted narrow sepal",
    );
    for (const [j, row] of t.outer.entries()) {
      assert.equal(row.length, t.inner[j].length);
      for (const [i, id] of row.entries()) {
        const inner = t.inner[j][i];
        sepAngle = Math.max(
          sepAngle,
          Math.abs(phi(q(id), a)),
          Math.abs(phi(q(inner), a)),
        );
        const thick = radius(q(id)) - radius(q(inner));
        minSupport = Math.min(
          minSupport,
          dot(project(q(id)), bearing(a)) / R,
          dot(project(q(inner)), bearing(a)) / R,
        );
        minThickness = Math.min(minThickness, thick);
        assert.ok(thick > 0.05, "pinched or reversed third sepal skins");
      }
    }
  }
  for (const [k, t] of s.corolla.petals.entries()) {
    const a = ((2 * k + 1) * Math.PI) / 5;
    assert.equal(t.owner, ns + "corolla/petal/" + k);
    assert.ok(t.top.length === t.back.length && t.top.length >= 12);
    petalReach.push(Math.max(...t.top.flat().map((i) => radius(q(i)))));
    const profile = t.top[Math.floor(t.top.length * 0.45)],
      center = profile[(profile.length - 1) / 2],
      L = profile[0],
      B = profile.at(-1)!;
    petalCamber.push(h(q(center)) - 0.5 * (h(q(L)) + h(q(B))));
    petalRoll.push(h(q(B)) - h(q(L)));
    const span = (r: number[]) =>
      len(sub(project(q(r[0])), project(q(r.at(-1)!)))) / R;
    baseWidth.push(span(t.top[0]));
    shoulderWidth.push(span(profile));
    for (const [j, row] of t.top.entries()) {
      assert.equal(row.length, t.back[j].length);
      for (const [i, id] of row.entries()) {
        const back = t.back[j][i],
          thick = h(q(id)) - h(q(back));
        minSupport = Math.min(
          minSupport,
          dot(project(q(id)), bearing(a)) / R,
          dot(project(q(back)), bearing(a)) / R,
        );
        minThickness = Math.min(minThickness, thick);
        assert.ok(thick > 0.05, "pinched or reversed third petal skins");
        petAngle = Math.max(
          petAngle,
          Math.abs(phi(q(id), a)),
          Math.abs(phi(q(back), a)),
        );
        assert.ok(
          h(q(back)) > 1.0 && h(q(id)) < 1.76,
          "third petal lifts out of the low rotate whorl",
        );
      }
    }
  }
  const range = (a: number[]) => Math.max(...a) - Math.min(...a);
  assert.ok(
    range(sepalHeight) > 0.32 &&
      range(petalReach) > 0.37 &&
      range(petalCamber) > 0.07 &&
      range(petalRoll) > 0.035,
    "third perianth repeats an identical blade or sepal",
  );
  assert.ok(
    petalReach.every((x) => x > 3.68 && x < 4.26),
    "third short-petaled outline escaped",
  );
  assert.ok(
    shoulderWidth.every((x, k) => x > 2.1 * baseWidth[k]),
    "third blade shoulder not broadly rounded",
  );
  const relative = (i: number, f: typeof first, r: number) => {
    const a = unit(f.basis[1]),
      q = sub(pt(old.referencePosition, i), f.position);
    return len(sub(q, mul(a, dot(q, a)))) / r;
  };
  const firstReach = old.corolla.petals.map((a) =>
    Math.max(
      ...a.top.flat().map((i) => relative(i, first, firstStem.endRadius)),
    ),
  );
  const secondReach = old.secondPerianth.corolla.petals.map((a) =>
    Math.max(
      ...a.top.flat().map((i) => relative(i, second, secondStem.endRadius)),
    ),
  );
  const normal = (a: number[]) => {
    const mean = a.reduce((s, v) => s + v, 0) / a.length;
    return a.map((v) => v / mean);
  };
  const x = normal(petalReach),
    y = normal(secondReach);
  const profileGap = Math.min(
    ...[1, -1].flatMap((s) =>
      x.map(
        (_, j) =>
          Math.hypot(...x.map((v, k) => v - y[(j + s * k + 5) % 5])) /
          Math.sqrt(5),
      ),
    ),
  );
  assert.ok(
    range(firstReach) < 1e-10 &&
      profileGap > 0.027 &&
      Math.max(...petalReach) < Math.max(...secondReach) - 0.29,
    "third outline is a restaged earlier mature whorl",
  );
  assert.ok(
    sepAngle < 15 && petAngle < 14 && 36 - sepAngle - petAngle > 6,
    "third petal/sepal convex clearance wedges overlap",
  );
  const angularGap = 36 - sepAngle - petAngle;
  // Both directed radial support and angular wedges are convex by
  // construction, so the lower bound applies to entire facets, not just
  // sampled edge points or vertex pairs of the opposing whorls.
  const whorlGap = 2 * minSupport * Math.sin((angularGap * Math.PI) / 360);
  assert.ok(whorlGap > 0.12, "insufficient positive perianth whorl separation");
  assert.ok(s.corolla.outerRim.every((i) => radius(q(i)) < 0.97));
  assert.ok(
    s.corolla.innerRim.every(
      (i) => radius(q(i)) > 0.79 && h(q(i)) > 1.25 && h(q(i)) < 1.39,
    ),
  );
  const f = s.proofFloor;
  assert.equal(f.rim.length, 24);
  assert.ok(h(q(f.center)) >= 0.23 && h(q(f.center)) <= 0.28);
  assert.ok(
    f.rim.every(
      (i) => h(q(i)) < 0.31 && radius(q(i)) > 0.32 && radius(q(i)) < 0.39,
    ),
  );
  return {
    minH,
    maxOld,
    minThickness,
    sepAngle,
    petAngle,
    angularGap,
    whorlGap,
    profileGap,
    sepalHeight,
    petalReach,
    petalCamber,
    petalRoll,
    minEvertion,
    shoulderWidth,
  };
}

function bore(m: M, p: P) {
  const start = add(O, mul(n, 0.56 * R)),
    end = add(O, mul(n, 4.1 * R));
  const tissue = add(O, mul(n, 0.16 * R));
  let min = Infinity,
    air = 0,
    below = 0;
  const angle = (a: V[], w: V) => {
    const [p, q, r] = a.map((x) => sub(x, w));
    return (
      2 *
      Math.atan2(
        dot(p, cross(q, r)),
        len(p) * len(q) * len(r) +
          dot(p, q) * len(r) +
          dot(p, r) * len(q) +
          dot(q, r) * len(p),
      )
    );
  };
  for (let i = 0; i < m.index.length; i += 3) {
    const x = Array.from(m.index.subarray(i, i + 3)).map((k) => pt(p, k));
    const c = mul(x.reduce(add, [0, 0, 0] as V), 1 / 3);
    const proj = project(c);
    const axes = [n, mul(n, -1), ...(len(proj) > 0 ? [unit(proj)] : [])];
    const support = Math.max(
      ...axes.map(
        (a) =>
          Math.min(...x.map((v) => dot(a, v))) -
          Math.max(dot(a, start), dot(a, end)),
      ),
    );
    min = Math.min(min, support);
    air += angle(x, start);
    below += angle(x, tissue);
  }
  assert.ok(min > 0.18 * R, "third throat closed above its temporary floor");
  assert.ok(
    Math.abs(air / (4 * Math.PI)) < 1e-9 &&
      Math.abs(below / (4 * Math.PI) - 1) < 1e-9,
    "incorrect open throat or underlying proof floor",
  );
  return min / R;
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
  const join = new Set(rim.map((v, k) => edge(v, rim[(k + 1) % rim.length])));
  const inc = new Map<string, number>(),
    links = Array.from({ length: nv }, () => new Map<number, number>());
  const owners = new Set([
    ns + "calyx",
    ns + "receptacle",
    ns + "corolla/tube",
    ...m.thirdPerianth.calyx.sepals.map((r) => r.owner),
    ...m.thirdPerianth.corolla.petals.map((r) => r.owner),
  ]);
  let vol = 0,
    minAngle = 180,
    minAltitude = Infinity;
  const observed = new Set<string>();
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3)),
      owner = m.faceOwners[f];
    assert.ok(ids.every((i) => i < nv) && new Set(ids).size === 3, "bad index");
    const [a, b, c] = ids.map((i) => sub(pt(p, i), O));
    const area2 = len(cross(sub(b, a), sub(c, a)));
    assert.ok(area2 > 0);
    vol += dot(a, cross(b, c));
    if (f >= baseF) {
      assert.ok(
        owners.has(owner) && m.faceIds[f].startsWith(owner + "/f/"),
        "wrong perianth owner",
      );
      observed.add(owner);
      for (const i of ids)
        assert.ok(
          i >= baseV || i === formerCenter || rim.includes(i),
          "unrelated prior geometry used",
        );
    }
    for (let j = 0; j < 3; j++) {
      const i = ids[j],
        k = ids[(j + 1) % 3],
        l = ids[(j + 2) % 3],
        key = edge(i, k),
        previous = inc.get(key);
      if (f >= baseF && previous !== undefined && previous < baseF)
        assert.ok(join.delete(key), "wrong mount seam");
      inc.set(key, f);
      assert.ok(!links[i].has(k), "repeated directed edge");
      links[i].set(k, l);
      if (f < baseF) continue;
      const q = sub(pt(p, k), pt(p, i)),
        r = sub(pt(p, l), pt(p, i));
      minAngle = Math.min(
        minAngle,
        (Math.atan2(len(cross(q, r)), dot(q, r)) * 180) / Math.PI,
      );
      minAltitude = Math.min(minAltitude, area2 / len(q));
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const start = link.keys().next().value!;
    let a = start;
    for (let j = 1; j <= link.size; j++) {
      assert.ok(links[a].has(i), "unpaired halfedge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== start || j === link.size),
        "split vertex link",
      );
    }
    assert.equal(a, start);
  }
  const visited = new Set([0]);
  for (const i of visited) for (const j of links[i].keys()) visited.add(j);
  assert.equal(visited.size, nv);
  assert.equal(nv - inc.size + nf, 2);
  assert.equal(join.size, 0);
  assert.equal(observed.size, 13);
  assert.deepEqual(
    new Set(links[formerCenter].keys()),
    new Set(m.thirdPerianth.proofFloor.rim),
  );
  assert.ok(
    vol > 0 && minAngle >= 10 && minAltitude > 0.003 * R,
    "poor third-mature triangle: " + minAngle,
  );
  return { v: nv, e: inc.size, f: nf, minAngle, minAltitude, volume: vol / 6 };
}

test("open third blossom uses distinct asymmetry, positive whorl clearance and a single actual outward tissue shell", (t) => {
  const m = buildBorageThirdMaturePerianth();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(m, p),
        ...perianth(m, p),
        bore: bore(m, p),
      }),
    );
});
test("wrong shell owner, reversed mount winding, raised floor and collapsed petal skin are rejected", () => {
  const m = buildBorageThirdMaturePerianth(),
    p = m.position,
    i = 3 * baseF;
  const own = m.faceOwners[baseF];
  m.faceOwners[baseF] = old.faceOwners[firstFace];
  assert.throws(() => topology(m, p), /wrong perianth owner/);
  m.faceOwners[baseF] = own;
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  assert.throws(
    () => topology(m, p),
    /repeated directed edge|unpaired halfedge/,
  );
  [m.index[i + 1], m.index[i + 2]] = [m.index[i + 2], m.index[i + 1]];
  const plug = p.slice();
  plug.set(add(O, mul(n, 1.21 * R)), 3 * formerCenter);
  assert.throws(() => bore(m, plug), /throat closed/);
  const skin = p.slice(),
    b = m.thirdPerianth.corolla.petals[3];
  skin.set(pt(p, b.back[6][2]), 3 * b.top[6][2]);
  assert.throws(() => perianth(m, skin), /pinched or reversed/);
});
test("equalizing all actual petal reaches breaks the independent compact shape gate", () => {
  const m = buildBorageThirdMaturePerianth(),
    p = m.position.slice();
  for (const b of m.thirdPerianth.corolla.petals) {
    const tail = b.top.at(-1)!;
    for (const i of tail) {
      const x = pt(p, i),
        proj = project(x);
      p.set(add(add(O, mul(n, h(x) * R)), mul(unit(proj), 4.15 * R)), 3 * i);
    }
  }
  assert.throws(() => perianth(m, p), /repeats an identical blade or sepal/);
});
