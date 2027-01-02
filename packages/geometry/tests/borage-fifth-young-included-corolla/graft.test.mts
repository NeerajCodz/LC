import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageSixthYoungBud } from "../../src/borage/sixth-young-bud/index.mjs";
import {
  buildBorageFifthYoungIncludedCorolla,
  graftFifthYoungIncludedCorolla,
} from "../../src/borage/fifth-young-included-corolla/index.mjs";

type Old = ReturnType<typeof buildBorageSixthYoungBud>;
type New = ReturnType<typeof buildBorageFifthYoungIncludedCorolla>;
const old = buildBorageSixthYoungBud();
const lining = "borage-original/cluster/5/receptacle/lining",
  floor = "borage-original/cluster/5/receptacle/chamber-floor",
  own = "borage-original/cluster/5/young-corolla/",
  cut = lining + "/f/inner/21/";
const cuts = Array.from({ length: 48 }, (_, f) => cut + f);
const ac = new Set([0, 3, 4, 8, 9, 13, 14, 17, 18, 19, 22, 23]);
const trio = (m: Pick<Old, "index">, f: number) => [
  ...m.index.subarray(3 * f, 3 * f + 3),
];
const faces = (m: Old, id: string) => m.faceIds.indexOf(id);
const vOf = (m: Old, row: number, k: number) =>
  m.vertexIds.indexOf(lining + "/v/inner/" + row + "/" + k);
function verifyOld(before: Old, m: New) {
  const n = before.vertexIds.length,
    f0 = before.faceIds.length;
  assert.equal(m.vertexIds.length, n + 960);
  assert.equal(m.faceIds.length, f0 + 1920);
  assert.equal(m.index.length, m.faceIds.length * 3);
  assert.equal(m.vertexOwners.length, m.vertexIds.length);
  assert.equal(m.faceOwners.length, m.faceIds.length);
  assert.equal(new Set(m.vertexIds).size, m.vertexIds.length);
  assert.equal(new Set(m.faceIds).size, m.faceIds.length);
  assert.ok(m.index instanceof Uint16Array);
  assert.deepEqual(
    m.referencePosition.subarray(0, n * 3),
    before.referencePosition,
  );
  assert.deepEqual(m.position.subarray(0, n * 3), before.position);
  assert.deepEqual(m.position, Float32Array.from(m.referencePosition));
  assert.deepEqual(m.vertexIds.slice(0, n), before.vertexIds);
  assert.deepEqual(m.vertexOwners.slice(0, n), before.vertexOwners);
  for (const [k, id] of m.vertexIds.entries())
    if (k >= n)
      assert.ok(id.startsWith(own) && m.vertexOwners[k].startsWith(own));
  const front = before.youngBudFifth.inner[20],
    rear = before.youngBudFifth.inner[21];
  const next = m.fifthIncludedCorolla;
  assert.deepEqual(next.mount.outer, front);
  assert.deepEqual(next.mount.inner, rear);
  assert.equal(next.sourceClusterId, before.youngBudFifth.sourceClusterId);
  assert.deepEqual(
    next.outer.map((r) => r.length),
    [24, 24, 24, 24, 24, 48, 48, 48, 48],
  );
  assert.deepEqual(
    next.inner.map((r) => r.length),
    [24, 24, 24, 24, 24, 48, 48, 48, 48],
  );
  assert.deepEqual(
    next.lip.map((r) => r.length),
    Array<number>(7).fill(48),
  );
  assert.equal(
    new Set([...next.outer.flat(), ...next.inner.flat(), ...next.lip.flat()])
      .size,
    960,
  );
  const remove = new Set(cuts);
  for (const [f, id] of before.faceIds.entries()) {
    if (remove.has(id)) continue;
    assert.equal(m.faceIds[f], id);
    assert.equal(m.faceOwners[f], before.faceOwners[f]);
    for (let k = 0; k < 3; k++)
      assert.equal(m.index[3 * f + k], before.index[3 * f + k]);
  }
  assert.ok(!m.faceIds.some((id) => id.startsWith(cut)));
  assert.ok(m.faceIds.slice(f0).every((id) => id.startsWith(own)));
  for (let k = 0; k < 24; k++) {
    const j = (k + 1) % 24,
      a = front[k],
      a1 = front[j],
      b = rear[k],
      b1 = rear[j];
    assert.deepEqual([vOf(before, 20, k), vOf(before, 21, k)], [a, b]);
    const x = faces(before, cut + 2 * k),
      y = faces(before, cut + (2 * k + 1));
    const split = ac.has(k);
    assert.deepEqual(trio(before, x), split ? [a, a1, b1] : [a, a1, b]);
    assert.deepEqual(trio(before, y), split ? [a, b1, b] : [a1, b1, b]);
    assert.deepEqual(
      trio(before, faces(before, lining + "/f/inner/20/" + (2 * k + 1))),
      [vOf(before, 19, split ? k : j), a1, a],
    );
    const f = faces(before, floor + "/f/fan/" + k);
    assert.deepEqual(trio(m, f), [before.youngBudFifth.floor.center, b, b1]);
    assert.equal(m.faceIds[x], own + "outer/f/band/0/" + 2 * k);
    assert.equal(m.faceIds[y], own + "return/f/seat/" + (2 * k + 1));
    assert.deepEqual(trio(m, x).slice(0, 2), [a, a1]);
    const w = trio(m, y);
    assert.ok(w.some((i, j) => i === b1 && w[(j + 1) % 3] === b));
    assert.ok(!w.includes(before.youngBudFifth.floor.center));
  }
  const mesh = new Set([
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
    "index",
    "position",
    "referencePosition",
  ]);
  for (const key of Object.keys(before) as (keyof Old)[])
    if (!mesh.has(key)) assert.deepEqual(m[key], before[key], key);
}
test("actual composed donor loses only its forty-eight named lining faces and preserves its real floor", () => {
  const lock = structuredClone(old),
    result = graftFifthYoungIncludedCorolla(old);
  assert.deepEqual(old, lock);
  verifyOld(lock, result);
  assert.deepEqual(result, buildBorageFifthYoungIncludedCorolla());
  assert.equal(result.youngBudFifth.floor.center, 25352);
  assert.equal("sixth" in result.ports, false);
  assert.equal(result.sixthYoungBud.proofFloor.center, 25929);
  const latestSixth = "borage-original/cluster/6/";
  assert.equal(
    result.vertexOwners.filter((s) => s.startsWith(latestSixth)).length,
    4749,
  );
  assert.equal(
    result.faceOwners.filter((s) => s.startsWith(latestSixth)).length,
    9520,
  );
  assert.equal(
    result.faceIds.filter((s) =>
      s.startsWith("borage-preview/stalk/6/f/cap/young/"),
    ).length,
    0,
  );
  assert.deepEqual(result.sixthYoungBud, lock.sixthYoungBud);
  assert.equal(result.upperCyme.firstFace, 47608);
  assert.equal(result.thirdGynoecium.stigma.tip, 19656);
  assert.equal(result.fourthGynoecium.stigma.tip, 21073);
});
function swap(m: Old, i: number, j: number) {
  const a = trio(m, i),
    b = trio(m, j);
  m.index.set(a, 3 * j);
  m.index.set(b, 3 * i);
  [m.faceIds[i], m.faceIds[j]] = [m.faceIds[j], m.faceIds[i]];
  [m.faceOwners[i], m.faceOwners[j]] = [m.faceOwners[j], m.faceOwners[i]];
}
test("stable-ID admission tolerates real changes in cut-slot ordinals, not a changed seam phase", () => {
  const x = structuredClone(old),
    first = x.upperCyme.firstFace,
    q = faces(x, cut + 1);
  swap(x, first, q);
  x.upperCyme.firstFace = q;
  swap(x, faces(x, cut + 33), faces(x, floor + "/f/fan/6"));
  swap(x, faces(x, cut + 14), faces(x, cut + 40));
  const y = graftFifthYoungIncludedCorolla(x);
  verifyOld(x, y);
  assert.deepEqual(
    y.referencePosition,
    buildBorageFifthYoungIncludedCorolla().referencePosition,
  );
  const rot = structuredClone(old),
    b = rot.youngBudFifth.inner[21];
  b.push(b.shift()!);
  assert.throws(
    () => graftFifthYoungIncludedCorolla(rot),
    /fifth.*(phase|pin|floor)/i,
  );
});
test("wrong annular diagonal/owner, misdirected reverse mates, and a displaced old floor are refused", () => {
  const tests: ((x: Old) => void)[] = [
    (x) => {
      const [a, b] = x.youngBudFifth.inner.slice(20);
      x.index.set([a[0], a[1], b[0]], 3 * faces(x, cut + "0"));
      x.index.set([a[1], b[1], b[0]], 3 * faces(x, cut + "1"));
    },
    (x) => {
      x.faceOwners[faces(x, cut + 17)] = floor;
    },
    (x) => {
      const f = faces(x, lining + "/f/inner/20/23"),
        [a, b, c] = trio(x, f);
      x.index.set([a, c, b], 3 * f);
    },
    (x) => {
      const f = faces(x, floor + "/f/fan/4"),
        [a, b, c] = trio(x, f);
      x.index.set([a, c, b], 3 * f);
    },
    (x) => {
      const f = faces(x, floor + "/f/fan/4");
      x.faceIds[f] += "/stale";
    },
    (x) => {
      x.index[3 * x.upperCyme.firstFace] = x.youngBudFifth.floor.center;
    },
  ];
  for (const mutate of tests) {
    const x = structuredClone(old);
    mutate(x);
    assert.throws(
      () => graftFifthYoungIncludedCorolla(x),
      /fifth.*(annulus|mate|floor)/i,
    );
  }
});
test("even a tiny donor rim, predecessor, or floor change hidden by Float32 is rejected", () => {
  for (const id of [
    vOf(old, 20, 14),
    vOf(old, 21, 0),
    vOf(old, 19, 17),
    old.youngBudFifth.floor.center,
  ]) {
    const x = structuredClone(old),
      j = id * 3;
    x.referencePosition[j] += Number.EPSILON;
    assert.notEqual(x.referencePosition[j], old.referencePosition[j]);
    assert.equal(Math.fround(x.referencePosition[j]), old.position[j]);
    assert.throws(
      () => graftFifthYoungIncludedCorolla(x),
      /fifth.*(pin|floor)/i,
    );
  }
});
test("a false seat reopens neither a raw fifth cap nor a retagged reproductive floor", () => {
  const a = structuredClone(old);
  a.vertexOwners[a.youngBudFifth.floor.center] = own + "gynoecium";
  assert.throws(() => graftFifthYoungIncludedCorolla(a), /fifth.*floor/i);
  const b = structuredClone(old);
  b.upperCyme.branches[0].tip.kind = "mature";
  assert.throws(() => graftFifthYoungIncludedCorolla(b), /fifth.*lineage/i);
  const c = {
    ...old,
    ports: {
      ...old.ports,
      fifth: {
        center: old.youngBudFifth.floor.center,
        rim: old.youngBudFifth.floor.rim,
      },
    },
  };
  assert.throws(() => graftFifthYoungIncludedCorolla(c), /fifth.*layout/i);
  const d = {
    ...old,
    fifthIncludedCorolla:
      buildBorageFifthYoungIncludedCorolla().fifthIncludedCorolla,
  };
  assert.throws(() => graftFifthYoungIncludedCorolla(d), /fifth.*layout/i);
});
test("indexed capacity, duplicate identities and noncanonical rounding fail closed", () => {
  const x = structuredClone(old);
  while (x.vertexIds.length < 65536 - 960)
    x.vertexIds.push("overfill-" + x.vertexIds.length);
  assert.throws(() => graftFifthYoungIncludedCorolla(x), /exceeds Uint16/);
  const y = structuredClone(old);
  y.faceIds[4] = y.faceIds[5];
  assert.throws(() => graftFifthYoungIncludedCorolla(y), /duplicate.*fifth/i);
  const z = structuredClone(old);
  z.position[3 * z.youngBudFifth.inner[20][0]] = NaN;
  assert.throws(() => graftFifthYoungIncludedCorolla(z), /rounding/i);
});
