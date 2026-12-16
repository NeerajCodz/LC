import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthMatureFaucalScales } from "../../src/borage/fourth-mature-faucal-scales/index.mjs";
import {
  buildBorageFifthYoungCalyx,
  graftFifthYoungCalyx,
} from "../../src/borage/young-fifth-calyx/index.mjs";

type Prior = ReturnType<typeof buildBorageFourthMatureFaucalScales>;
type Model = ReturnType<typeof buildBorageFifthYoungCalyx>;
const old = buildBorageFourthMatureFaucalScales();
const stalk = "borage-preview/stalk/5";
const group = "borage-original/cluster/5/";
const cap = stalk + "/f/cap/young/";
const receptacle = group + "receptacle";
const priorCenter = stalk + "/v/cap/young";
const face = (m: Pick<Prior, "index">, f: number) => [
  ...m.index.subarray(3 * f, 3 * f + 3),
];
const k24 = Array.from({ length: 24 }, (_, k) => k);
const endId = (k: number) => stalk + "/v/upper/16/" + ((k + 10) % 24);
const preId = (k: number) => stalk + "/v/upper/15/" + ((k + 10) % 24);
const beforeFace = (x: Prior, k: number) => x.faceIds.indexOf(cap + k);

function preservation(x: Model, before: Prior) {
  const { center, rim } = before.ports.fifth;
  const n = before.vertexIds.length,
    f0 = before.faceIds.length;
  assert.equal(x.vertexIds.length, n + 1872);
  assert.equal(x.faceIds.length, f0 + 3744);
  assert.equal(x.index.length, 3 * x.faceIds.length);
  assert.equal(x.vertexIds.length, x.vertexOwners.length);
  assert.equal(x.faceIds.length, x.faceOwners.length);
  assert.equal(new Set(x.vertexIds).size, x.vertexIds.length);
  assert.equal(new Set(x.faceIds).size, x.faceIds.length);
  const candidateNoPort = { ...before.ports };
  Reflect.deleteProperty(candidateNoPort, "fifth");
  assert.deepEqual(x.ports, candidateNoPort);
  assert.ok(!("fifth" in x.ports));
  const replace = new Map(k24.map((k) => [beforeFace(before, k), k]));
  assert.equal(replace.size, 24);
  for (const [f, id] of before.faceIds.entries()) {
    const k = replace.get(f);
    if (k === undefined) {
      assert.equal(x.faceIds[f], id);
      assert.equal(x.faceOwners[f], before.faceOwners[f]);
      for (let j = 0; j < 3; j++)
        assert.equal(x.index[3 * f + j], before.index[3 * f + j]);
      continue;
    }
    const next = (k + 1) % 24,
      q = (k + 10) % 24,
      a = before.vertexIds.indexOf(endId(k)),
      b = before.vertexIds.indexOf(endId(next)),
      w = before.vertexIds.indexOf(preId(k)),
      mate = before.faceIds.indexOf(stalk + "/f/wall/16/" + q + "/b");
    assert.equal(rim[k], a);
    assert.deepEqual(face(before, f), [center, a, b]);
    assert.deepEqual(face(before, mate), [w, b, a]);
    assert.equal(x.faceIds[f], receptacle + "/f/neck/" + 2 * k);
    assert.equal(x.faceOwners[f], receptacle);
    assert.deepEqual(face(x, f).slice(0, 2), [a, b]);
    assert.ok(x.youngBudFifth.neck.includes(face(x, f)[2]));
  }
  assert.ok(x.faceIds.slice(f0).every((id) => id.startsWith(group)));
  assert.ok(x.faceOwners.slice(f0).every((id) => id.startsWith(group)));
  for (let i = 0; i < n; i++) {
    if (i === center) continue;
    assert.equal(x.vertexIds[i], before.vertexIds[i]);
    assert.equal(x.vertexOwners[i], before.vertexOwners[i]);
    for (let k = 0; k < 3; k++) {
      assert.ok(
        Object.is(
          x.referencePosition[i * 3 + k],
          before.referencePosition[i * 3 + k],
        ),
      );
      assert.ok(Object.is(x.position[i * 3 + k], before.position[i * 3 + k]));
    }
  }
  assert.deepEqual(x.position, Float32Array.from(x.referencePosition));
  const meshKeys = new Set([
    "index",
    "position",
    "referencePosition",
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
    "ports",
  ]);
  for (const k of Object.keys(before) as (keyof Prior)[])
    if (!meshKeys.has(k)) assert.deepEqual(x[k], before[k], k);
  assert.equal(x.vertexIds.includes(priorCenter), false);
  assert.equal(
    x.faceIds.some((id) => id.startsWith(cap)),
    false,
  );
}
test("only the 24 exact fifth fan slots and retired center change in the composed donor", () => {
  const before = structuredClone(old);
  const actual = graftFifthYoungCalyx(old);
  assert.deepEqual(old, before, "the graft mutated its input");
  preservation(actual, before);
  assert.deepEqual(actual, buildBorageFifthYoungCalyx());
  assert.equal(actual.upperCyme.firstFace, 47608);
  assert.equal(actual.thirdGynoecium.stigma.tip, 19656);
  assert.equal(actual.fourthGynoecium.stigma.tip, 21073);
  assert.equal(actual.ports.sixth.center, 25929);
  assert.equal(actual.fourthFaucalScales.length, 5);
});

test("the surviving stalk phase and one named recessed floor are the only mount and floor", () => {
  const x = graftFifthYoungCalyx(old);
  const b = x.youngBudFifth;
  const { tip } = x.upperCyme.branches[0];
  assert.equal(b.sourceClusterId, tip.id);
  assert.equal(b.sourceStalkId, stalk);
  assert.deepEqual(
    [tip.sourceClusterOrdinal, tip.kind, tip.scale, tip.delay, tip.nod],
    [5, "young", 0.48, 0.12, 0.014],
  );
  assert.equal(b.outer.length, 18);
  assert.equal(b.inner.length, 22);
  assert.ok(b.outer.every((ring) => ring.length === 48));
  assert.deepEqual(
    b.inner.map((ring) => ring.length),
    [...Array<number>(19).fill(48), 24, 24, 24],
  );
  assert.deepEqual(b.mount, old.ports.fifth.rim);
  assert.equal(b.floor.rim, b.inner[21]);
  assert.equal(b.floor.center, 25352);
  assert.equal(
    x.vertexIds[b.floor.center],
    receptacle + "/chamber-floor/v/center",
  );
  assert.equal(x.vertexOwners[b.floor.center], receptacle + "/chamber-floor");
  const used = new Set([
    b.floor.center,
    ...b.neck,
    ...b.outer.flat(),
    ...b.inner.flat(),
  ]);
  assert.equal(used.size, 1873);
  assert.equal(
    x.vertexIds
      .slice(old.vertexIds.length)
      .filter((_, i) => used.has(old.vertexIds.length + i)).length,
    1872,
  );
  let hits = 0;
  for (const [i, id] of x.faceIds.entries()) {
    const q = face(x, i);
    if (!q.includes(b.floor.center)) continue;
    assert.ok(id.startsWith(receptacle + "/chamber-floor/f/fan/"));
    const k = hits++;
    assert.deepEqual(q, [
      b.floor.center,
      b.floor.rim[k],
      b.floor.rim[(k + 1) % 24],
    ]);
  }
  assert.equal(hits, 24);
});
function swap(x: Prior, a: number, b: number) {
  const aFace = face(x, a),
    bFace = face(x, b);
  [x.faceIds[a], x.faceIds[b]] = [x.faceIds[b], x.faceIds[a]];
  [x.faceOwners[a], x.faceOwners[b]] = [x.faceOwners[b], x.faceOwners[a]];
  x.index.set(aFace, 3 * b);
  x.index.set(bFace, 3 * a);
}
test("the same cyclic stable fan can be spread through unrelated face ordinals without reopening other stages", () => {
  const y = structuredClone(old);
  const priorUpper = y.upperCyme.firstFace,
    f = beforeFace(y, 2);
  swap(y, priorUpper, f);
  y.upperCyme.firstFace = f;
  swap(y, y.faceIds.length - 1, beforeFace(y, 17));
  swap(y, beforeFace(y, 7), beforeFace(y, 11));
  const actual = graftFifthYoungCalyx(y);
  preservation(actual, y);
  assert.equal(
    actual.faceIds[actual.upperCyme.firstFace],
    "borage-preview/stalk/0/f/upper-original/1/0/a",
  );
  assert.deepEqual(
    actual.referencePosition,
    graftFifthYoungCalyx(old).referencePosition,
  );
});

test("cyclic re-indexing the round port does not erase the authored phase", () => {
  for (const mode of ["rim-only", "coherent"]) {
    const x = structuredClone(old),
      p = x.ports.fifth;
    p.rim.push(p.rim.shift()!);
    if (mode === "coherent") {
      x.upperCyme.branches[0].rings[16].ring = p.rim.slice();
      for (const k of k24)
        x.index.set(
          [p.center, p.rim[k], p.rim[(k + 1) % 24]],
          3 * beforeFace(x, k),
        );
    }
    assert.throws(() => graftFifthYoungCalyx(x), /fifth.*(phase|rim)/i);
  }
});
test("exact rim and derivative pins reject one floating-point change even when Float32 is unchanged", () => {
  for (const id of [endId(0), preId(13)]) {
    const x = structuredClone(old);
    const j = 3 * x.vertexIds.indexOf(id);
    const p = x.referencePosition[j],
      f = x.position[j];
    x.referencePosition[j] = p + Number.EPSILON;
    assert.notEqual(x.referencePosition[j], p);
    assert.equal(Math.fround(x.referencePosition[j]), f);
    assert.throws(() => graftFifthYoungCalyx(x), /fifth.*(phase|rim|pin)/i);
  }
});
test("altered fan, opposite full mate and any leaked use of its center stop the graft", () => {
  const tests = [
    (x: Prior) => {
      const f = beforeFace(x, 11);
      const [a, b, c] = face(x, f);
      x.index.set([a, c, b], 3 * f);
    },
    (x: Prior) => {
      const f = x.faceIds.indexOf(stalk + "/f/wall/16/10/b");
      x.index[3 * f] = x.vertexIds.indexOf(preId(2)); // directed rim still present
    },
    (x: Prior) => {
      const f = x.faceIds.indexOf(stalk + "/f/wall/16/10/b");
      x.faceOwners[f] = x.vertexOwners[x.ports.sixth.center];
    },
    (x: Prior) => {
      const f = x.upperCyme.firstFace;
      x.index[3 * f] = x.ports.fifth.center;
    },
    (x: Prior) => {
      x.ports.sixth.center = x.ports.fifth.center;
    },
    (x: Prior) => {
      x.upperCyme.branches[1].rings[0].ring[0] = x.ports.fifth.center;
    },
    (x: Prior) => {
      x.vertexOwners[x.ports.fifth.rim[0]] = stalk + "/substitute";
    },
    (x: Prior) => {
      x.faceIds[beforeFace(x, 7)] += "/missing";
    },
  ];
  for (const mutate of tests) {
    const x = structuredClone(old);
    mutate(x);
    assert.throws(
      () => graftFifthYoungCalyx(x),
      /fifth.*(fan|mate|center|rim)/i,
    );
  }
});
test("invalid young-source metadata, false rounded values, duplicate identities, and occupied fifth scope are rejected", () => {
  const y = structuredClone(old);
  y.upperCyme.branches[0].tip.delay = 0.13;
  assert.throws(() => graftFifthYoungCalyx(y), /fifth.*lineage/i);
  const f = structuredClone(old);
  f.position[f.position.length - 1] = NaN;
  assert.throws(() => graftFifthYoungCalyx(f), /rounding/i);
  const x = structuredClone(old);
  x.faceIds[1000] = x.faceIds[1001];
  assert.throws(() => graftFifthYoungCalyx(x), /duplicate.*fifth/i);
  const z = { ...old, youngBudFifth: graftFifthYoungCalyx(old).youngBudFifth };
  assert.throws(() => graftFifthYoungCalyx(z), /fifth.*layout/i);
  const n = structuredClone(old);
  n.vertexIds[400] = receptacle + "/v/neck/19";
  assert.throws(() => graftFifthYoungCalyx(n), /duplicate.*fifth/i);
});
test("an addition that would occupy the Uint16 restart sentinel is refused", () => {
  const x = structuredClone(old);
  const limit = 65536 - 1872;
  while (x.vertexIds.length < limit)
    x.vertexIds.push("capacity-witness-" + x.vertexIds.length);
  assert.throws(() => graftFifthYoungCalyx(x), /exceeds Uint16/);
});
