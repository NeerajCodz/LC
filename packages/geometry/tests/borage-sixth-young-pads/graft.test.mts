import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFifthYoungIncludedCorolla } from "../../src/borage/fifth-young-included-corolla/index.mjs";
import {
  buildBorageSixthYoungPads,
  graftSixthYoungPads,
} from "../../src/borage/sixth-young-pads/index.mjs";

type Prior = ReturnType<typeof buildBorageFifthYoungIncludedCorolla>;
type Model = ReturnType<typeof buildBorageSixthYoungPads>;
const prior = buildBorageFifthYoungIncludedCorolla();
const ns = "borage-original/cluster/6/";
const src = ns + "corolla",
  own = ns + "immature-staminal-pad/";
const sites = [4, 11, 18, 25, 32];
const cuts = sites.flatMap((j) =>
  [j - 1, j].flatMap((k) => [
    src + "/f/hollow/12/" + k + "/a",
    src + "/f/hollow/12/" + k + "/b",
  ]),
);
const fAt = (m: Prior, id: string) => m.faceIds.indexOf(id);
const tri = (m: { index: Uint16Array }, f: number) => [
  ...m.index.subarray(3 * f, 3 * f + 3),
];
const vAt = (m: Prior, r: number, k: number) =>
  m.vertexIds.indexOf(src + "/v/hollow/" + r + "/" + k);
const retained = [
  ["11/4/b", "12/5/a", "13/4/a", "13/3/a", "12/2/b", "11/3/b"],
  ["11/11/b", "12/12/a", "13/11/a", "13/10/a", "12/9/b", "11/10/b"],
  ["11/18/b", "12/19/b", "13/18/a", "13/17/a", "12/16/a", "11/17/b"],
  ["11/25/b", "12/26/b", "13/25/a", "13/24/a", "12/23/a", "11/24/b"],
  ["11/32/b", "12/33/b", "13/32/a", "13/31/a", "12/30/a", "11/31/b"],
];
const slot = (m: Prior, k: number) => fAt(m, cuts[k]);
function preserve(m: Model, p: Prior) {
  const nv = p.vertexIds.length,
    nf = p.faceIds.length;
  assert.equal(m.vertexIds.length, nv + 245);
  assert.equal(m.faceIds.length, nf + 490);
  assert.deepEqual(
    m.referencePosition.subarray(0, nv * 3),
    p.referencePosition,
  );
  assert.deepEqual(m.position.subarray(0, nv * 3), p.position);
  assert.deepEqual(m.position, Float32Array.from(m.referencePosition));
  assert.deepEqual(m.vertexIds.slice(0, nv), p.vertexIds);
  assert.deepEqual(m.vertexOwners.slice(0, nv), p.vertexOwners);
  assert.equal(new Set(m.vertexIds).size, m.vertexIds.length);
  assert.equal(new Set(m.faceIds).size, m.faceIds.length);
  assert.ok(m.index instanceof Uint16Array && !m.index.includes(65535));
  const local = new Map(cuts.map((id, i) => [id, i]));
  for (const [f, id] of p.faceIds.entries()) {
    const q = local.get(id);
    if (q === undefined) {
      assert.equal(m.faceIds[f], id);
      assert.equal(m.faceOwners[f], p.faceOwners[f]);
      for (let j = 0; j < 3; j++)
        assert.equal(m.index[3 * f + j], p.index[3 * f + j]);
    } else {
      assert.equal(
        m.faceIds[f],
        own + Math.floor(q / 4) + "/f/shoulder/0/" + (q % 4),
      );
    }
  }
  assert.ok(m.faceIds.slice(nf).every((id) => id.startsWith(own)));
  assert.ok(m.vertexIds.slice(nv).every((id) => id.startsWith(own)));
  assert.ok(m.faceIds.every((id) => !local.has(id)));
  const mutable = new Set([
    "index",
    "position",
    "referencePosition",
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
  ]);
  for (const key of Object.keys(p) as (keyof Prior)[])
    if (!mutable.has(key)) assert.deepEqual(m[key], p[key], key);
  assert.equal(m.upperCyme.firstFace, p.upperCyme.firstFace);
  assert.equal(m.ports.terminal.center, 1992);
  assert.equal(m.sixthYoungBud.proofFloor.center, 25929);
  assert.equal(m.youngBudFifth.floor.center, 25352);
  assert.equal(m.thirdGynoecium.stigma.tip, 19656);
  assert.equal(m.fourthGynoecium.stigma.tip, 21073);
  assert.equal(
    m.fifthIncludedCorolla.sourceClusterId,
    "borage-preview/cluster/5",
  );
  let edges = 0;
  for (const [i, j] of sites.entries()) {
    const C = (k: number) => vAt(p, 11, k),
      D = (k: number) => vAt(p, 12, k);
    const root = [C(j), C(j + 1), D(j + 1), D(j), D(j - 1), C(j - 1)];
    const descriptor = m.sixthYoungPads.pads[i];
    assert.deepEqual(descriptor.rim, root);
    assert.deepEqual(
      descriptor.rings.map((r) => r.length),
      [12, 12, 12, 12],
    );
    assert.equal(descriptor.sector, j);
    assert.equal(descriptor.owner, own + i);
    assert.equal(m.vertexIds[descriptor.crest], own + i + "/v/crest");
    assert.equal(
      new Set([...descriptor.rings.flat(), descriptor.crest]).size,
      49,
    );
    for (const [k, a] of root.entries()) {
      const b = root[(k + 1) % root.length];
      const old = fAt(p, src + "/f/hollow/" + retained[i][k]);
      assert.ok(old >= 0);
      const order = tri(m, old);
      assert.ok(order.some((t, i) => t === b && order[(i + 1) % 3] === a));
      const mate = m.faceIds.findIndex((id, f) => {
        if (!id.startsWith(own + i + "/f/shoulder/0/")) return false;
        const q = tri(m, f);
        return q.some((x, i) => x === a && q[(i + 1) % 3] === b);
      });
      assert.ok(mate >= 0);
      edges++;
    }
  }
  assert.equal(edges, 30);
}
test("only twenty admitted real sixth wall slots differ, with thirty literal opposite mates and all earlier shapes preserved", () => {
  const lock = structuredClone(prior);
  const m = graftSixthYoungPads(prior);
  assert.deepEqual(lock, prior);
  preserve(m, lock);
  assert.deepEqual(m, buildBorageSixthYoungPads());
});
function moveSlot(x: Prior, a: number, b: number) {
  const q = tri(x, a),
    p = tri(x, b);
  x.index.set(q, 3 * b);
  x.index.set(p, 3 * a);
  [x.faceIds[a], x.faceIds[b]] = [x.faceIds[b], x.faceIds[a]];
  [x.faceOwners[a], x.faceOwners[b]] = [x.faceOwners[b], x.faceOwners[a]];
}
test("reordered actual donor slots are resolved by stable IDs without moving the original upper receptacle", () => {
  const x = structuredClone(prior),
    a = x.upperCyme.firstFace,
    b = slot(x, 3);
  moveSlot(x, a, b);
  x.upperCyme.firstFace = b;
  moveSlot(x, slot(x, 8), x.faceIds.length - 1);
  moveSlot(x, slot(x, 4), slot(x, 16));
  const m = graftSixthYoungPads(x);
  preserve(m, x);
  assert.deepEqual(
    m.referencePosition,
    buildBorageSixthYoungPads().referencePosition,
  );
  assert.equal(
    m.faceIds[m.upperCyme.firstFace],
    "borage-preview/stalk/0/f/upper-original/1/0/a",
  );
});
test("rotated stage records and even sub-Float32 changes of an exact phase pin are rejected", () => {
  const x = structuredClone(prior);
  const r = x.sixthYoungBud.corolla.hollow[11];
  r.push(r.shift()!);
  assert.throws(() => graftSixthYoungPads(x), /sixth pad.*(pin|phase)/i);
  const p = structuredClone(prior);
  const i = vAt(p, 12, 32) * 3;
  p.referencePosition[i] += Number.EPSILON;
  assert.equal(Math.fround(p.referencePosition[i]), p.position[i]);
  assert.throws(() => graftSixthYoungPads(p), /sixth pad.*pin/i);
});
test("wrong real disk triples, retainer orientation and isolated extra floor ownership cannot enter", () => {
  const mutations = [
    (x: Prior) => {
      const f = slot(x, 11),
        [a, b, c] = tri(x, f);
      x.index.set([a, c, b], 3 * f);
    },
    (x: Prior) => {
      x.faceOwners[slot(x, 3)] = own + "0";
    },
    (x: Prior) => {
      const f = fAt(x, src + "/f/hollow/13/4/a"),
        [a, b, c] = tri(x, f);
      x.index.set([a, c, b], 3 * f);
    },
    (x: Prior) => {
      const f = fAt(x, src + "/f/hollow/11/18/b");
      x.index[3 * f] = vAt(x, 10, 19);
    },
    (x: Prior) => {
      x.vertexOwners[x.sixthYoungBud.proofFloor.center] = own + "0";
    },
    (x: Prior) => {
      x.index[3 * x.upperCyme.firstFace] = x.sixthYoungBud.proofFloor.center;
    },
  ];
  for (const mutate of mutations) {
    const x = structuredClone(prior);
    mutate(x);
    assert.throws(
      () => graftSixthYoungPads(x),
      /sixth pad.*(seat|mate|floor)/i,
    );
  }
});
test("the real fifth-included role, paired cast, owner identities, and capacity fail closed", () => {
  const y = structuredClone(prior);
  y.fifthIncludedCorolla.sourceClusterId = "borage-preview/cluster/4";
  assert.throws(() => graftSixthYoungPads(y), /sixth pad.*precursor/i);
  const z = structuredClone(prior);
  z.position[0] = NaN;
  assert.throws(() => graftSixthYoungPads(z), /rounding/i);
  const x = structuredClone(prior);
  x.faceIds[1] = x.faceIds[0];
  assert.throws(() => graftSixthYoungPads(x), /sixth pad.*duplicate/i);
  const w = structuredClone(prior);
  while (w.vertexIds.length < 65536 - 245)
    w.vertexIds.push("sentinel-" + w.vertexIds.length);
  assert.throws(() => graftSixthYoungPads(w), /exceeds Uint16/i);
  const v = {
    ...prior,
    sixthYoungPads: buildBorageSixthYoungPads().sixthYoungPads,
  };
  assert.throws(() => graftSixthYoungPads(v), /sixth pad.*layout/i);
});
