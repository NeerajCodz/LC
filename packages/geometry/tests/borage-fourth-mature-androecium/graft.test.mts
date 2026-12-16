import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthMatureGynoecium } from "../../src/borage/fourth-mature-gynoecium/index.mjs";
import { buildBorageThirdMatureFaucalScales } from "../../src/borage/third-mature-faucal-scales/index.mjs";
import {
  buildBorageFourthMatureAndroecium as build,
  graftFourthMatureAndroecium as graft,
} from "../../src/borage/fourth-mature-androecium/index.mjs";

const before = buildBorageThirdMatureFaucalScales();
type Prior = typeof before;
type Result = ReturnType<typeof build>;
const tube = "borage-original/cluster/4/corolla/tube";
const stamen = "borage-original/cluster/4/androecium/stamen/";
const anchor = "borage-preview/stalk/0/f/upper-original/1/0/a";
const at = (m: { index: Uint16Array }, i: number) =>
  Array.from(m.index.subarray(3 * i, 3 * i + 3));
const oldMembranes = new Set(
  Array.from({ length: 5 }, (_, k) =>
    Array.from(
      { length: 4 },
      (_, j) => tube + "/f/inner/3/" + ((32 * k + 158 + j) % 160),
    ),
  ).flat(),
);
const drop = (m: Prior) =>
  new Set(m.faceIds.flatMap((id, f) => (oldMembranes.has(id) ? [f] : [])));
const oldRoots = Array.from({ length: 5 }, (_, k) => {
  const j = 16 * k;
  return [
    [2, j],
    [2, j - 1],
    [3, j - 1],
    [3, j],
    [3, j + 1],
    [2, j + 1],
  ].map(([h, i]) =>
    before.vertexIds.indexOf(tube + "/v/inner/" + h + "/" + ((80 + i) % 80)),
  );
});

function preserves(m: Result, p: Prior) {
  const slots = drop(p),
    addedFaces = m.faceIds.length - p.faceIds.length;
  assert.equal(slots.size, 20);
  assert.equal(m.vertexIds.length - p.vertexIds.length, 1835);
  assert.equal(addedFaces, 3670);
  assert.ok(
    m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(
    m.referencePosition.subarray(0, p.referencePosition.length),
    p.referencePosition,
  );
  assert.deepEqual(m.position.subarray(0, p.position.length), p.position);
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(m.vertexIds.slice(0, p.vertexIds.length), p.vertexIds);
  assert.deepEqual(
    m.vertexOwners.slice(0, p.vertexOwners.length),
    p.vertexOwners,
  );
  assert.equal(new Set(m.faceIds).size, m.faceIds.length);
  assert.equal(new Set(m.vertexIds).size, m.vertexIds.length);
  assert.equal(m.index.length, 3 * m.faceIds.length);
  assert.equal(m.vertexOwners.length, m.vertexIds.length);
  assert.equal(m.faceOwners.length, m.faceIds.length);
  assert.ok(!m.index.includes(65535));
  const streams = new Set([
    "index",
    "position",
    "referencePosition",
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
  ]);
  for (const key of Object.keys(p) as (keyof Prior)[])
    if (!streams.has(key)) assert.deepEqual(m[key], p[key]);
  const reserve = new Set<string>();
  for (const [i, id] of m.faceIds.entries()) {
    assert.ok(!oldMembranes.has(id), "retired membrane survived");
    if (i >= p.faceIds.length || slots.has(i)) {
      assert.ok(
        id.startsWith(stamen) && id.startsWith(m.faceOwners[i] + "/f/"),
        "missing new owner/face ID",
      );
      continue;
    }
    assert.equal(id, p.faceIds[i]);
    assert.equal(m.faceOwners[i], p.faceOwners[i]);
    for (let k = 0; k < 3; k++)
      assert.equal(
        m.index[3 * i + k],
        p.index[3 * i + k],
        "old triangle changed",
      );
    if (
      id.startsWith(tube + "/f/inner/4/") ||
      id.startsWith(tube + "/f/inner/5/")
    )
      reserve.add(id);
  }
  assert.equal(reserve.size, 320);
  assert.deepEqual(
    m.fourthAndroecium.stamens.map((x) => x.rim),
    oldRoots,
  );
}
test("five true six-vertex grafts replace only the twenty actual fourth membrane slots", () => {
  const m = build();
  assert.equal(m.fourthAndroecium.stamens.length, 5);
  assert.equal(
    new Set(m.fourthAndroecium.stamens.flatMap((x) => x.rim)).size,
    30,
  );
  preserves(m, before);
  assert.deepEqual(before, buildBorageThirdMatureFaucalScales());
  assert.deepEqual(m, graft(before));
});
test("all earlier organs, old stump/tip sites, upper anchor and fourth nonstamen rows remain", () => {
  const m = build();
  assert.equal(m.upperCyme.firstFace, 47608);
  assert.equal(m.faceIds[m.upperCyme.firstFace], anchor);
  assert.deepEqual(at(m, 47608), at(before, 47608));
  assert.equal(m.thirdGynoecium.stigma.tip, 19656);
  assert.equal(m.fourthGynoecium.stigma.tip, 21073);
  assert.ok(!("proofFloor" in m.fourthPerianth));
  assert.equal(m.thirdAndroecium.stamens.length, 5);
  assert.deepEqual(m.thirdAndroecium, before.thirdAndroecium);
  assert.deepEqual(m.ports, before.ports);
  for (const port of [
    m.ports.base,
    m.ports.terminal,
    m.ports.fifth,
    m.ports.sixth,
  ]) {
    assert.equal(port.rim.length, 24);
    for (const i of [port.center, ...port.rim])
      assert.deepEqual(
        m.position.subarray(3 * i, 3 * i + 3),
        before.position.subarray(3 * i, 3 * i + 3),
      );
  }
});
function swap(p: Prior, a: number, b: number) {
  const xyz = at(p, a);
  p.index.set(at(p, b), 3 * a);
  p.index.set(xyz, 3 * b);
  for (const key of ["faceIds", "faceOwners"] as const)
    [p[key][a], p[key][b]] = [p[key][b], p[key][a]];
}
test("reordered stable membrane sites and cyclic corners preserve the same graft and relinked upper descriptor", () => {
  const p = { ...structuredClone(before), unrelated: { proof: "retained" } };
  for (const [j, f] of [...drop(p)].entries()) {
    swap(p, f, 811 + 13 * j);
    const i = 3 * (811 + 13 * j);
    [p.index[i], p.index[i + 1], p.index[i + 2]] = [
      p.index[i + 2],
      p.index[i],
      p.index[i + 1],
    ];
  }
  swap(p, p.upperCyme.firstFace, 33);
  p.upperCyme.firstFace = 33;
  const m = graft(p);
  preserves(m, p);
  assert.equal(m.faceIds[m.upperCyme.firstFace], anchor);
  assert.equal(m.unrelated, p.unrelated);
  assert.deepEqual(m.fourthAndroecium, build().fourthAndroecium);
});
test("different membrane geometry, ownership, base phase or mates are not admitted", () => {
  const reject = (change: (p: Prior) => void, re: RegExp) => {
    const p = structuredClone(before);
    change(p);
    assert.throws(() => graft(p), re);
  };
  const f = before.faceIds.indexOf(tube + "/f/inner/3/159"),
    site = oldRoots[0][0],
    mate = before.faceIds.findIndex(
      (id, k) =>
        !oldMembranes.has(id) &&
        at(before, k).includes(site) &&
        at(before, k).includes(oldRoots[0][1]),
    );
  assert.ok(f >= 0 && mate >= 0 && site >= 0);
  reject((p) => (p.faceOwners[f] = "foreign"), /membrane/);
  reject((p) => (p.faceIds[f + 1] = p.faceIds[f]), /duplicate/);
  reject(
    (p) =>
      ([p.index[3 * f], p.index[3 * f + 1]] = [
        p.index[3 * f + 1],
        p.index[3 * f],
      ]),
    /membrane/,
  );
  reject((p) => (p.faceOwners[mate] = "foreign"), /opposing/);
  reject((p) => {
    const j = at(p, mate).indexOf(oldRoots[0][1]);
    assert.ok(j >= 0);
    // A real retained triangle no longer closes the opposite rim edge.
    // Face name and owner are still original.
    p.index[3 * mate + j] = p.ports.base.center;
  }, /incomplete opposing/);
  reject((p) => (p.vertexIds[site] = p.vertexIds[oldRoots[0][1]]), /duplicate/);
  reject((p) => (p.vertexOwners[site] = "foreign"), /root rim/);
  reject((p) => {
    p.referencePosition[3 * site] += 0.0001;
    p.position[3 * site] = p.referencePosition[3 * site];
  }, /root rim/);
  reject((p) => (p.position[3 * site] += 0.0001), /rounding/);
  reject((p) => (p.upperCyme.firstFace = f), /upper anchor/);
  reject(
    (p) =>
      p.vertexIds.push(...Array<string>(65536 - p.vertexIds.length).fill("")),
    /Uint16/,
  );
  assert.throws(() => graft(build()), /already contains/);
});
test("an outward but differently diagonalized actual fourth root is rejected", () => {
  const p = structuredClone(before),
    rim = oldRoots[1];
  const i = p.faceIds.indexOf(tube + "/f/inner/3/30"),
    j = p.faceIds.indexOf(tube + "/f/inner/3/31");
  assert.ok(i >= 0 && j >= 0);
  p.index.set([rim[1], rim[2], rim[0]], 3 * i);
  p.index.set([rim[0], rim[2], rim[3]], 3 * j);
  assert.throws(() => graft(p), /membrane/);
});

test("the canonical successor contains all five actual earlier cupped flaps, their 20 slots and 10 opposite petal-top mates", () => {
  const m = build(),
    pre = buildBorageFourthMatureGynoecium();
  assert.ok("thirdFaucalScales" in m, "composer omitted third faucal tissue");
  assert.equal(m.thirdFaucalScales.length, 5);
  assert.deepEqual(m.thirdFaucalScales, before.thirdFaucalScales);
  assert.equal(m.fourthGynoecium.stigma.tip, 21073);
  assert.equal(m.upperCyme.firstFace, 47608);
  const c3 = "borage-original/cluster/3/";
  const thirdTube = c3 + "corolla/tube";
  const changed = new Set<number>(),
    topMates = new Set<string>(),
    opposite = new Map<number, { owner: string; exactId?: string }>();
  const V = m.vertexIds.length,
    edge = (a: number, b: number) => a * V + b;
  for (const [k, flap] of m.thirdFaucalScales.entries()) {
    const petal = c3 + "corolla/petal/" + k;
    assert.equal(flap.rim.length, 6);
    assert.ok(flap.top.length > 7 && flap.back.length === flap.top.length);
    for (let i = 0; i < 4; i++) {
      const old = thirdTube + "/f/inner/4/" + (10 + 24 * k + i),
        f = pre.faceIds.indexOf(old);
      assert.ok(f >= 0 && !changed.has(f));
      assert.ok(!m.faceIds.includes(old));
      assert.equal(m.faceIds[f], flap.owner + "/f/top/1/" + i);
      assert.equal(m.faceOwners[f], flap.owner);
      assert.deepEqual(at(m, f), at(before, f));
      changed.add(f);
    }
    for (const [j, a] of flap.rim.entries()) {
      const b = flap.rim[(j + 1) % 6];
      const isTop = j === 2 || j === 3;
      opposite.set(edge(b, a), {
        owner: isTop ? petal : thirdTube,
        exactId: isTop ? petal + "/f/top/0/" + (j === 2 ? 2 : 4) : undefined,
      });
    }
  }
  assert.equal(changed.size, 20);
  assert.equal(opposite.size, 30);
  for (const [f, name] of m.faceIds.entries()) {
    if (name.startsWith(c3 + "corolla/faucal-scale/")) continue;
    const ix = at(m, f);
    for (const [j, a] of ix.entries()) {
      const key = edge(a, ix[(j + 1) % 3]),
        expected = opposite.get(key);
      if (!expected) continue;
      assert.equal(m.faceOwners[f], expected.owner);
      if (expected.exactId !== undefined) {
        assert.equal(name, expected.exactId);
        topMates.add(name);
      }
      assert.equal(name, before.faceIds[f]);
      assert.deepEqual(ix, at(before, f));
      opposite.delete(key);
    }
  }
  assert.equal(opposite.size, 0);
  assert.equal(topMates.size, 10);
});
test("original fourth geometry stays bit-exact by stable cyclic identities on the new earlier-flap input", () => {
  const beforeFlaps = graft(buildBorageFourthMatureGynoecium()),
    combined = build();
  assert.ok(
    "thirdFaucalScales" in combined,
    "composer omitted third faucal tissue",
  );
  const own = (
    m: Pick<
      Result,
      | "index"
      | "referencePosition"
      | "position"
      | "vertexIds"
      | "faceIds"
      | "vertexOwners"
      | "faceOwners"
    >,
  ) => ({
    vertices: m.vertexIds.flatMap((id, i) =>
      id.startsWith(stamen)
        ? [
            [
              id,
              m.vertexOwners[i],
              Array.from(m.position.subarray(3 * i, 3 * i + 3)),
              Array.from(m.referencePosition.subarray(3 * i, 3 * i + 3)),
            ],
          ]
        : [],
    ),
    faces: m.faceIds.flatMap((id, i) =>
      id.startsWith(stamen)
        ? [[id, m.faceOwners[i], at(m, i).map((j) => m.vertexIds[j])]]
        : [],
    ),
  });
  assert.notEqual(
    combined.fourthAndroecium.stamens[0].apex,
    beforeFlaps.fourthAndroecium.stamens[0].apex,
  );
  assert.deepEqual(own(combined), own(beforeFlaps));
});
