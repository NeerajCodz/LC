import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageThirdMatureAndroecium } from "../../src/borage/third-mature-androecium/index.mjs";
import { buildBorageFourthMatureGynoecium } from "../../src/borage/fourth-mature-gynoecium/index.mjs";
import {
  buildBorageThirdMatureFaucalScales,
  graftThirdMatureFaucalScales,
} from "../../src/borage/third-mature-faucal-scales/index.mjs";

const old = buildBorageFourthMatureGynoecium();
const m = buildBorageThirdMatureFaucalScales();
type Model = typeof m;
type Input = typeof old;
type V = [number, number, number];
const flower = "borage-original/cluster/3/";
const tube = flower + "corolla/tube";
const prefix = flower + "corolla/faucal-scale/";
const face = (m: Pick<Model, "index">, i: number) =>
  Array.from(m.index.subarray(3 * i, 3 * i + 3));
const siteId = (k: number, i: number) =>
  tube + "/f/inner/4/" + (10 + k * 24 + i);
const siteIndex = (k: number, i: number) => old.faceIds.indexOf(siteId(k, i));
const cuts = new Map(
  Array.from({ length: 5 }, (_, k) =>
    Array.from({ length: 4 }, (_, j) => [siteId(k, j), [k, j]] as const),
  ).flat(),
);
const roots = Array.from({ length: 5 }, (_, k) => {
  const j = k * 12 + 6;
  return [
    [3, j],
    [3, j - 1],
    [4, j - 1],
    [4, j],
    [4, j + 1],
    [3, j + 1],
  ].map(([r, n]) => old.vertexIds.indexOf(tube + "/v/inner/" + r + "/" + n));
});
const upper = "borage-preview/stalk/0/f/upper-original/1/0/a";
const fourth = "borage-original/cluster/4/";
const collar = fourth + "gynoecium/collar";
const fourthTip = fourth + "gynoecium/stigma";
const obsoleteFloor = fourth + "receptacle";
const members = (x: typeof m) =>
  x.thirdFaucalScales.map((s) => [s.owner, s.rim, s.top, s.back, s.rail]);

function preserves(next: Model, base: Input) {
  const n = base.vertexIds.length,
    f0 = base.faceIds.length;
  assert.equal(next.vertexIds.length, n + 825);
  assert.equal(next.faceIds.length, f0 + 1650);
  assert.deepEqual(next.vertexIds.slice(0, n), base.vertexIds);
  assert.deepEqual(next.vertexOwners.slice(0, n), base.vertexOwners);
  assert.deepEqual(
    next.referencePosition.subarray(0, n * 3),
    base.referencePosition,
  );
  assert.deepEqual(next.position.subarray(0, n * 3), base.position);
  assert.deepEqual(next.position, new Float32Array(next.referencePosition));
  assert.equal(next.vertexIds.length, next.vertexOwners.length);
  assert.equal(next.faceIds.length, next.faceOwners.length);
  assert.equal(next.faceIds.length * 3, next.index.length);
  assert.equal(next.vertexIds.length, new Set(next.vertexIds).size);
  assert.equal(next.faceIds.length, new Set(next.faceIds).size);
  const special = new Set([
    "index",
    "faceIds",
    "vertexIds",
    "position",
    "referencePosition",
    "faceOwners",
    "vertexOwners",
  ]);
  for (const name of Object.keys(base) as (keyof Input)[]) {
    if (!special.has(name)) assert.deepEqual(next[name], base[name], name);
  }
  let replaced = 0,
    keptRow4 = 0,
    keptStamens = 0;
  for (let i = 0; i < f0; i++) {
    const id = base.faceIds[i],
      cut = cuts.get(id);
    if (cut) {
      const [k, ordinal] = cut;
      const owner = prefix + k;
      assert.equal(next.faceOwners[i], owner);
      assert.equal(next.faceIds[i], owner + "/f/top/1/" + ordinal);
      replaced++;
    } else {
      assert.equal(next.faceIds[i], id);
      assert.equal(next.faceOwners[i], base.faceOwners[i]);
      for (let j = i * 3; j < (i + 1) * 3; j++)
        assert.equal(next.index[j], base.index[j]);
      if (id.startsWith(tube + "/f/inner/4/")) keptRow4++;
      if (id.startsWith(flower + "androecium/stamen/")) keptStamens++;
    }
  }
  assert.ok(next.faceIds.slice(f0).every((x) => x.startsWith(prefix)));
  assert.ok(!next.faceIds.some((s) => cuts.has(s)));
  assert.equal(replaced, 20);
  assert.equal(keptRow4, 100);
  assert.equal(keptStamens, 3090);
  assert.deepEqual(
    next.thirdFaucalScales.map((s) => s.rim),
    roots,
  );
}

test("the five row-four grafts replace only the literal twenty face slots and preserve every unrelated byte and unconsumed port", () => {
  const before = structuredClone(old);
  const next = graftThirdMatureFaucalScales(old);
  assert.deepEqual(old, before);
  preserves(next, before);
  preserves(m, before);
  assert.equal(
    m.faceIds.length,
    next.faceIds.length,
    "default composer omitted fourth tissue",
  );
  assert.deepEqual(m, next);
  assert.equal(m.thirdGynoecium.stigma.tip, 19656);
  assert.equal(m.upperCyme.firstFace, 47608);
  assert.equal(m.faceIds[m.upperCyme.firstFace], upper);
  assert.equal(m.fourthGynoecium.stigma.tip, 21073);
  assert.deepEqual(m.ports, old.ports);
  assert.equal(m.thirdFaucalScales.length, 5);
  assert.ok(
    m.index instanceof Uint16Array &&
      m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array,
  );
});

test("the default graft preserves the actual fourth organ and all 24 remodeled former-floor slots", () => {
  assert.ok("fourthGynoecium" in m, "default composer omitted fourth tissue");
  const g = m.fourthGynoecium;
  assert.ok(!("proofFloor" in m.fourthPerianth));
  assert.ok(
    !m.faceIds.some((id) => id.startsWith(obsoleteFloor + "/f/proof-floor/")),
  );
  assert.equal(g.stigma.tip, 21073);
  assert.equal(m.vertexIds[g.stigma.tip], fourthTip + "/v/tip");
  assert.equal(m.vertexOwners[g.stigma.tip], fourthTip);
  assert.deepEqual(g, old.fourthGynoecium);
  assert.deepEqual(m.fourthPerianth, old.fourthPerianth);
  const rim = g.floorRim;
  assert.equal(rim.length, 24);
  for (const [k, i] of rim.entries()) {
    const f = old.faceIds.indexOf(collar + "/f/seam/" + k);
    assert.equal(f, 42072 + k);
    assert.equal(m.faceOwners[f], collar);
    assert.equal(m.faceIds[f], collar + "/f/seam/" + k);
    assert.deepEqual(face(m, f), [i, rim[(k + 1) % 24], g.collar[0][k]]);
  }
});

test("an actual stale fourth floor, mislabeled cap or reopened old fan slot is rejected", () => {
  const pre = buildBorageThirdMatureAndroecium();
  // Real older geometry with only the newer descriptor injected must not
  // be mistaken for a tissue-bearing composite.
  assert.throws(
    () =>
      graftThirdMatureFaucalScales({
        ...pre,
        fourthGynoecium: old.fourthGynoecium,
      }),
    /faucal.*stale fourth proof-floor/i,
  );
  const wrong = structuredClone(old),
    tip = old.fourthGynoecium.stigma.tip;
  const i = wrong.faceIds.indexOf(collar + "/f/seam/7");
  assert.equal(i, pre.faceIds.indexOf(obsoleteFloor + "/f/proof-floor/7"));
  // Tube ray geometry and fourth identity labels persist; genuine old fan
  // corner indices have replaced only one of the 24 modern oriented slots.
  wrong.index.set(face(pre, i), 3 * i);
  assert.throws(
    () => graftThirdMatureFaucalScales(wrong),
    /faucal.*fourth seam/i,
  );
  wrong.index.set(face(old, i), 3 * i);
  wrong.referencePosition.set(
    pre.referencePosition.subarray(3 * tip, 3 * tip + 3),
    3 * tip,
  );
  wrong.position.set(pre.position.subarray(3 * tip, 3 * tip + 3), 3 * tip);
  assert.throws(
    () => graftThirdMatureFaucalScales(wrong),
    /faucal.*fourth stigma/i,
  );

  const mixed = structuredClone(old);
  mixed.faceIds[i] = pre.faceIds[i];
  mixed.faceOwners[i] = pre.faceOwners[i];
  assert.throws(
    () => graftThirdMatureFaucalScales(mixed),
    /faucal.*stale fourth proof-floor/i,
  );
});

test("each rooted roof, backing and shared chamfer has explicit stable custody and no extra cap", () => {
  for (const [k, s] of m.thirdFaucalScales.entries()) {
    const owner = prefix + k;
    assert.equal(s.owner, owner);
    assert.deepEqual(s.top[0], roots[k].slice(2, 5));
    assert.deepEqual(s.back[0], [roots[k][1], roots[k][0], roots[k][5]]);
    assert.equal(s.top.length, 11);
    assert.equal(s.back.length, 11);
    assert.ok(
      [...s.top.slice(1), ...s.back.slice(1)].every((row) => row.length === 7),
    );
    assert.equal(s.rail.left.length, 10);
    assert.equal(s.rail.right.length, 10);
    assert.equal(s.rail.lip.length, 7);
    assert.equal(s.rail.lip[0], s.rail.left.at(-1));
    assert.equal(s.rail.lip.at(-1), s.rail.right.at(-1));
    const ownedVertices = new Set([
      ...s.top.slice(1).flat(),
      ...s.back.slice(1).flat(),
      ...s.rail.left,
      ...s.rail.right,
      ...s.rail.lip,
    ]);
    assert.equal(ownedVertices.size, 165);
    assert.ok(
      [...ownedVertices].every(
        (i) =>
          m.vertexOwners[i] === owner &&
          m.vertexIds[i].startsWith(owner + "/v/"),
      ),
    );
    const ownedFaces = m.faceOwners.flatMap((o, f) => (o === owner ? [f] : []));
    assert.equal(ownedFaces.length, 334);
    assert.ok(
      ownedFaces.every(
        (f) =>
          m.faceIds[f].startsWith(owner + "/f/") &&
          !face(m, f).every((i) => s.rim.includes(i)),
      ),
    );
  }
});

function swapFaces(p: Input, f: number, g: number) {
  const a = face(p, f),
    b = face(p, g);
  for (const x of [p.faceIds, p.faceOwners]) [x[f], x[g]] = [x[g], x[f]];
  p.index.set(b, 3 * f);
  p.index.set(a, 3 * g);
}
test("honest ordinal relocation and cyclic corner rotations still consume the same geometric disks", () => {
  const x = structuredClone(old);
  const u = x.upperCyme.firstFace,
    a = siteIndex(1, 1),
    b = siteIndex(3, 2);
  const fourthOrdinal = x.faceIds.indexOf(collar + "/f/seam/5");
  swapFaces(x, fourthOrdinal, 123);
  const [r, s, t] = face(x, 123);
  x.index.set([s, t, r], 3 * 123);
  swapFaces(x, u, a);
  swapFaces(x, b, x.faceIds.length - 1);
  x.upperCyme.firstFace = a;
  for (const id of cuts.keys()) {
    const f = x.faceIds.indexOf(id),
      [a, b, c] = face(x, f);
    x.index.set(f % 2 ? [b, c, a] : [c, a, b], 3 * f);
  }
  const y = graftThirdMatureFaucalScales(x);
  preserves(y, x);
  assert.deepEqual(members(y), members(m));
  assert.deepEqual(y.position, m.position);
  assert.equal(y.faceIds[y.upperCyme.firstFace], upper);
  const f = x.faceIds.indexOf(siteId(2, 1)),
    [i, j, k] = face(x, f);
  x.index.set([i, k, j], 3 * f);
  assert.throws(() => graftThirdMatureFaucalScales(x), /faucal.*disk/i);
});

test("the opposite donor diagonal in an otherwise valid oriented disk is rejected", () => {
  const x = structuredClone(old);
  const [a, b, c, d] = roots[2];
  x.index.set([b, d, a], 3 * siteIndex(2, 0));
  x.index.set([b, c, d], 3 * siteIndex(2, 1));
  assert.throws(() => graftThirdMatureFaucalScales(x), /faucal.*disk/i);
});
test("the input rejects dishonest root, custody, frame, rounded coordinates and missing mature organs", () => {
  function bad(change: (x: Input) => void, error: RegExp) {
    const x = structuredClone(old);
    change(x);
    assert.throws(() => graftThirdMatureFaucalScales(x), error);
  }
  const v = roots[0][4],
    f = siteIndex(0, 0);
  bad((x) => {
    x.vertexIds[v] += "/wrong";
  }, /faucal.*rim/i);
  bad((x) => {
    x.vertexOwners[v] = prefix + "intruder";
  }, /faucal.*identity/i);
  bad((x) => {
    x.faceOwners[f] = "different tube";
  }, /faucal.*disk/i);
  bad((x) => {
    x.faceIds[0] = x.faceIds[f];
  }, /faucal.*identity/i);
  bad((x) => {
    x.vertexIds[0] = x.vertexIds[v];
  }, /faucal.*identity/i);
  bad((x) => {
    x.thirdPerianth.mountRim[0] = x.thirdPerianth.mountRim[1];
  }, /faucal.*frame/i);
  bad((x) => {
    x.position[3 * v] += 0.00001;
  }, /faucal.*buffers/i);
  bad((x) => {
    x.referencePosition[3 * v] += 1e-13;
  }, /faucal.*rim/i);
  bad((x) => {
    x.thirdAndroecium.stamens[0].rim[2] = v;
  }, /faucal.*stamen/i);
  bad((x) => {
    x.thirdAndroecium.stamens[1].apex = v;
  }, /faucal.*stamen/i);
  bad((x) => {
    x.thirdGynoecium.stigma.tip = v;
  }, /faucal.*stigma/i);
  bad((x) => {
    x.referencePosition[0] = NaN;
    x.position[0] = NaN;
  }, /faucal.*buffers/i);
  assert.throws(() => graftThirdMatureFaucalScales(m), /faucal.*identity/i);
});
test("missing, forged extra or outward retained tube rim mates fail closed", () => {
  const [i, j] = roots[1],
    other = (k: number) => k - (k % 3) + ((k + 1) % 3);
  const at = old.index.findIndex(
    (v, k) =>
      v === j &&
      old.index[other(k)] === i &&
      !cuts.has(old.faceIds[Math.floor(k / 3)]),
  );
  assert.ok(at >= 0);
  for (const mode of ["removed", "duplicated", "reflected", "alien"]) {
    const x = structuredClone(old);
    if (mode === "removed") x.index[at] = 0;
    if (mode === "reflected")
      [x.index[at], x.index[other(at)]] = [x.index[other(at)], x.index[at]];
    if (mode === "alien") x.faceOwners[Math.floor(at / 3)] = "bad-owner";
    if (mode === "duplicated") {
      x.index.set([j, i, 0]);
      x.faceOwners[0] = tube;
    }
    assert.throws(() => graftThirdMatureFaucalScales(x), /faucal.*mate/i);
  }
});
test("the ten real petal-top mates stay indexed while a counterfeit top owner or stable face ID fails", () => {
  for (let k = 0; k < 5; k++)
    for (const j of [2, 4]) {
      const owner = flower + "corolla/petal/" + k,
        id = owner + "/f/top/0/" + j;
      const f = old.faceIds.indexOf(id);
      assert.ok(f >= 0);
      assert.equal(m.faceIds[f], id);
      assert.equal(m.faceOwners[f], owner);
      assert.deepEqual(face(m, f), face(old, f));
      const x = structuredClone(old);
      x.faceOwners[f] = tube;
      assert.throws(() => graftThirdMatureFaucalScales(x), /faucal.*mate/i);
      x.faceOwners[f] = owner;
      x.faceIds[f] += "/wrong";
      assert.throws(() => graftThirdMatureFaucalScales(x), /faucal.*mate/i);
    }
});

test("Uint16 overflow is rejected before writing joined geometry", () => {
  const x = structuredClone(old),
    n = 65536 - 825 + 1;
  const a = new Float32Array(n * 3),
    b = new Float64Array(n * 3);
  a.set(x.position);
  b.set(x.referencePosition);
  x.position = a;
  x.referencePosition = b;
  for (let i = x.vertexIds.length; i < n; i++) {
    x.vertexIds.push("unclaimed/v/" + i);
    x.vertexOwners.push("unclaimed");
  }
  assert.throws(() => graftThirdMatureFaucalScales(x), /Uint16/);
});

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v: V) => Math.hypot(...v);
const angle = (a: V, b: V) =>
  (180 * Math.atan2(norm(cross(a, b)), dot(a, b))) / Math.PI;
const edge = (a: number, b: number) => Math.min(a, b) * 65536 + Math.max(a, b);
function shell(x: Model, points: Float64Array | Float32Array) {
  const nv = x.vertexIds.length,
    nf = x.faceIds.length;
  const p = (i: number): V => [
    points[i * 3] - 0.6,
    points[i * 3 + 1] - 0.22,
    points[i * 3 + 2] - 0.24,
  ];
  const around = Array.from({ length: nv }, () => new Map<number, number>());
  const allEdges = new Map<number, number>(),
    seams = new Map<number, string>();
  const normals: V[] = [];
  const count = new Map<string, number>();
  let vol = 0,
    minAngle = 180,
    minAltitude = Infinity,
    rootTurn = 0,
    sideTurn = 0,
    mantleTurn = 0;
  for (const s of x.thirdFaucalScales)
    for (const [j, a] of s.rim.entries())
      seams.set(edge(a, s.rim[(j + 1) % 6]), s.owner);
  for (let f = 0; f < nf; f++) {
    const owner = x.faceOwners[f],
      fresh = owner.startsWith(prefix);
    const ids = face(x, f);
    assert.ok(new Set(ids).size === 3 && ids.every((i) => i < nv));
    const [a, b, c] = ids.map(p);
    const v = cross(sub(b, a), sub(c, a)),
      area = norm(v);
    assert.ok(area > 0 && Number.isFinite(area), "bad facet");
    normals.push(v);
    vol += dot(a, cross(b, c)) / 6;
    if (fresh) {
      const k = Number(owner.slice(prefix.length));
      const s = x.thirdFaucalScales[k];
      assert.ok(
        s && s.owner === owner && x.faceIds[f].startsWith(owner + "/f/"),
        "wrong flap custody",
      );
      assert.ok(
        ids.every((i) => s.rim.includes(i) || x.vertexOwners[i] === owner),
        "alien flap vertex",
      );
      count.set(owner, (count.get(owner) ?? 0) + 1);
    }
    for (let k = 0; k < 3; k++) {
      const i = ids[k],
        j = ids[(k + 1) % 3],
        l = ids[(k + 2) % 3];
      assert.ok(!around[i].has(j), "duplicate half-edge");
      around[i].set(j, l);
      if (fresh) {
        const e = sub(p(j), p(i));
        minAngle = Math.min(minAngle, angle(e, sub(p(l), p(i))));
        minAltitude = Math.min(minAltitude, area / norm(e));
      }
      const e = edge(i, j),
        other = allEdges.get(e);
      if (other === undefined) {
        allEdges.set(e, f);
        continue;
      }
      const otherOwner = x.faceOwners[other],
        otherFresh = otherOwner.startsWith(prefix);
      if (!fresh && !otherFresh) continue;
      const turn = angle(v, normals[other]);
      if (fresh !== otherFresh) {
        assert.equal(
          seams.get(e),
          fresh ? owner : otherOwner,
          "unplanned root link",
        );
        seams.delete(e);
        rootTurn = Math.max(rootTurn, turn);
      } else {
        assert.equal(owner, otherOwner, "joined unrelated faucal flaps");
        if (
          x.faceIds[f].includes("/side/") ||
          x.faceIds[other].includes("/side/")
        )
          sideTurn = Math.max(sideTurn, turn);
        else mantleTurn = Math.max(mantleTurn, turn);
      }
    }
  }
  for (const [i, l] of around.entries()) {
    assert.ok(l.size >= 3);
    const a = l.keys().next().value!;
    let j = a;
    for (let k = 1; k <= l.size; k++) {
      assert.ok(around[j].has(i), "unpaired half-edge");
      j = l.get(j)!;
      assert.ok(
        j !== undefined && (j !== a || k === l.size),
        "split vertex link",
      );
    }
    assert.equal(j, a);
  }
  const seen = new Set([0]);
  for (const i of seen) for (const j of around[i].keys()) seen.add(j);
  assert.equal(seen.size, nv);
  assert.equal(seams.size, 0);
  assert.equal(count.size, 5);
  assert.ok([...count.values()].every((x) => x === 334));
  assert.equal(nv - allEdges.size + nf, 2);
  assert.ok(vol > 0);
  assert.ok(
    minAngle >= 10 && minAltitude > 0.003 * 0.0085,
    "sliver: " + JSON.stringify({ minAngle, minAltitude }),
  );
  assert.ok(
    rootTurn < 94 && sideTurn < 103 && mantleTurn < 84,
    "fold: " + JSON.stringify({ rootTurn, sideTurn, mantleTurn }),
  );
  return {
    v: nv,
    e: allEdges.size,
    f: nf,
    vol,
    minAngle,
    minAltitude,
    rootTurn,
    sideTurn,
    mantleTurn,
  };
}
test("both real encodings form one outward shell with thirty literal seams and well-shaped steered mantles", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(JSON.stringify({ type: p.constructor.name, ...shell(m, p) }));
});
test("reflected mantle and wrong flap ownership fail independently", () => {
  const x = structuredClone(m);
  const f = siteIndex(0, 0),
    k = f * 3;
  [x.index[k], x.index[k + 1]] = [x.index[k + 1], x.index[k]];
  assert.throws(
    () => shell(x, x.position),
    /duplicate half-edge|unpaired half-edge/,
  );
  [x.index[k], x.index[k + 1]] = [x.index[k + 1], x.index[k]];
  x.faceOwners[f] = prefix + 1;
  assert.throws(() => shell(x, x.position), /wrong flap custody/);
});
