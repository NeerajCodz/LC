import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthMaturePerianth } from "../../src/borage/fourth-mature-perianth/index.mjs";
import { buildBorageThirdMatureAndroecium } from "../../src/borage/third-mature-androecium/index.mjs";
import {
  appendBorageFourthMatureGynoecium as graft,
  buildBorageFourthMatureGynoecium as build,
} from "../../src/borage/fourth-mature-gynoecium/index.mjs";

const before = buildBorageThirdMatureAndroecium();
type Prior = typeof before;
type Graft = ReturnType<typeof build>;
const { proofFloor: proof, ...visiblePerianth } = before.fourthPerianth;
const oldFloor = "borage-original/cluster/4/receptacle";
const organ = "borage-original/cluster/4/gynoecium";
const anchor = "borage-preview/stalk/0/f/upper-original/1/0/a";
const thirdBridge = "borage-original/cluster/3/gynoecium/gynobase/f/collar/0/";
const tri = (m: { index: Uint16Array }, f: number) =>
  Array.from(m.index.subarray(3 * f, 3 * f + 3));

function floorFaces(p: Prior) {
  return new Map(
    proof.rim.map((_, j) => [
      p.faceIds.indexOf(oldFloor + "/f/proof-floor/" + j),
      j,
    ]),
  );
}
function preserved(p: Prior, seen: Graft) {
  const slots = floorFaces(p);
  assert.ok(slots.size === 24 && !slots.has(-1));
  assert.deepEqual(seen.fourthPerianth, visiblePerianth);
  assert.ok(!("proofFloor" in seen.fourthPerianth));
  assert.equal(seen.fourthGynoecium.stigma.tip, proof.center);
  assert.equal(seen.vertexIds[proof.center], organ + "/stigma/v/tip");
  assert.equal(seen.vertexOwners[proof.center], organ + "/stigma");
  assert.deepEqual(seen.fourthGynoecium.floorRim, proof.rim);
  const raw = new Set([
    "index",
    "faceIds",
    "faceOwners",
    "position",
    "referencePosition",
    "vertexIds",
    "vertexOwners",
    "fourthPerianth",
  ]);
  for (const k of Object.keys(p) as (keyof Prior)[])
    if (!raw.has(k)) assert.deepEqual(seen[k], p[k], k);
  assert.equal(seen.faceIds[seen.upperCyme.firstFace], anchor);
  assert.deepEqual(
    tri(seen, seen.upperCyme.firstFace),
    tri(p, p.upperCyme.firstFace),
  );

  for (const [f, id] of p.faceIds.entries()) {
    const k = slots.get(f);
    if (k === undefined) {
      assert.equal(seen.faceIds[f], id);
      assert.equal(seen.faceOwners[f], p.faceOwners[f]);
      for (let j = 0; j < 3; j++)
        assert.equal(seen.index[3 * f + j], p.index[3 * f + j]);
    } else {
      assert.equal(seen.faceIds[f], organ + "/collar/f/seam/" + k);
      assert.equal(seen.faceOwners[f], organ + "/collar");
      assert.deepEqual(tri(p, f), [
        proof.center,
        proof.rim[k],
        proof.rim[(k + 1) % 24],
      ]);
      assert.equal(seen.index[3 * f], proof.rim[k]);
      assert.equal(seen.index[3 * f + 1], proof.rim[(k + 1) % 24]);
      assert.ok(seen.index[3 * f + 2] >= p.vertexIds.length);
    }
  }
  for (const stream of [
    "referencePosition",
    "position",
    "vertexIds",
    "vertexOwners",
  ] as const) {
    const stride =
      stream === "referencePosition" || stream === "position" ? 3 : 1;
    assert.deepEqual(
      seen[stream].slice(0, stride * proof.center),
      p[stream].slice(0, stride * proof.center),
    );
    assert.deepEqual(
      seen[stream].slice(stride * (proof.center + 1), p[stream].length),
      p[stream].slice(stride * (proof.center + 1)),
    );
  }
  assert.ok(
    !seen.faceIds.some((id) => id.startsWith(oldFloor + "/f/proof-floor/")),
  );
  assert.ok(!seen.vertexIds.includes(oldFloor + "/v/proof-floor-center"));
  assert.deepEqual(seen.position, new Float32Array(seen.referencePosition));
}
test("fourth floor alone changes while all other authored survivors and earlier stable anchors stay exact", () => {
  const m = build();
  assert.equal(before.upperCyme.firstFace, 47608);
  assert.equal(before.fourthPerianth.proofFloor.center, 21073);
  assert.deepEqual(
    before.fourthPerianth.proofFloor.rim,
    Array.from({ length: 24 }, (_, k) => 29710 + k),
  );
  for (let k = 0; k < 24; k++) {
    assert.equal(before.faceIds[42072 + k], oldFloor + "/f/proof-floor/" + k);
    assert.equal(m.faceIds[44808 + k], thirdBridge + k + "/a");
  }
  preserved(before, m);
  assert.deepEqual(before, buildBorageThirdMatureAndroecium());
});
test("reordered floor faces and a relinked older upper anchor compose by stable identity", () => {
  const p = { ...structuredClone(before), laterStage: { tag: "preserved" } };
  function swap(a: number, b: number) {
    const old = tri(p, a);
    p.index.set(tri(p, b), 3 * a);
    p.index.set(old, 3 * b);
    for (const k of ["faceIds", "faceOwners"] as const)
      [p[k][a], p[k][b]] = [p[k][b], p[k][a]];
  }
  for (const [f, k] of floorFaces(p)) swap(f, 109 + 17 * k);
  swap(p.upperCyme.firstFace, 60);
  p.upperCyme.firstFace = 60;
  const m = graft(p);
  assert.equal(m.laterStage, p.laterStage);
  preserved(p, m);
});
test("wrong roles, retired slot references, a perturbed rim and forgotten ordinal descriptor fail closed", () => {
  const reject = (edit: (p: Prior) => void, rule: RegExp) => {
    const p = structuredClone(before);
    edit(p);
    assert.throws(() => graft(p), rule);
  };
  const f = before.faceIds.indexOf(oldFloor + "/f/proof-floor/1");
  assert.ok(f >= 0);
  reject((p) => (p.faceOwners[f] = "unowned"), /floor fan/);
  reject((p) => (p.index[3 * f + 1] = proof.rim[3]), /floor fan/);
  reject((p) => (p.faceIds[18] = p.faceIds[f]), /duplicate/);
  reject((p) => (p.index[3 * 12] = proof.center), /retired/);
  reject((p) => (p.ports.sixth.center = proof.center), /retired/);
  reject((p) => (p.upperCyme.firstFace = f), /upper face anchor/);
  reject((p) => {
    p.referencePosition[3 * proof.rim[9]] += 0.001;
    p.position[3 * proof.rim[9]] = Math.fround(
      p.referencePosition[3 * proof.rim[9]],
    );
  }, /floor rim/);
  reject((p) => (p.position[3 * proof.rim[9]] += 0.004), /rounding/);
});

test("the canonical successor includes the five actual third stamens and preserves all twenty membrane replacements", () => {
  const m = build(),
    noStamens = buildBorageFourthMaturePerianth();
  assert.ok(
    "thirdAndroecium" in m,
    "default composer omitted the third stamens",
  );
  assert.deepEqual(m.thirdAndroecium, before.thirdAndroecium);
  assert.deepEqual(m.thirdGynoecium, before.thirdGynoecium);
  assert.equal(m.thirdGynoecium.stigma.tip, 19656);
  const c = "borage-original/cluster/3/";
  const thirdMembrane = c + "corolla/tube/f/inner/3/",
    reserved = c + "corolla/tube/f/inner/4/";
  const used = new Set<number>();
  for (const [k, organ] of m.thirdAndroecium.stamens.entries()) {
    assert.equal(organ.rim.length, 6);
    assert.equal(
      organ.filamentOwner,
      c + "androecium/stamen/" + k + "/filament",
    );
    for (let j = 0; j < 4; j++) {
      const removed = thirdMembrane + ((24 * k + 118 + j) % 120),
        f = noStamens.faceIds.indexOf(removed);
      assert.ok(f >= 0 && !used.has(f));
      assert.ok(!m.faceIds.includes(removed));
      assert.equal(m.faceIds[f], before.faceIds[f]);
      assert.equal(m.faceOwners[f], organ.filamentOwner);
      assert.deepEqual(tri(m, f), tri(before, f));
      used.add(f);
    }
    for (const i of [
      ...organ.rim,
      ...organ.filament.flat(),
      ...organ.anther.flat(),
      organ.apex,
    ]) {
      assert.equal(m.vertexIds[i], before.vertexIds[i]);
      assert.equal(m.vertexOwners[i], before.vertexOwners[i]);
      for (const key of ["position", "referencePosition"] as const)
        assert.deepEqual(
          m[key].subarray(3 * i, 3 * i + 3),
          before[key].subarray(3 * i, 3 * i + 3),
        );
    }
  }
  assert.equal(used.size, 20);
  assert.equal(m.thirdAndroecium.stamens.length, 5);
  const available = before.faceIds.flatMap((id, i) =>
    id.startsWith(reserved) ? [i] : [],
  );
  assert.equal(available.length, 120);
  for (const f of available) {
    assert.equal(m.faceIds[f], before.faceIds[f]);
    assert.deepEqual(tri(m, f), tri(before, f));
  }
  assert.equal(m.faceIds[m.upperCyme.firstFace], anchor);
});
test("the real fourth organ has the same cyclic vertex identities and raw coordinates on either audited predecessor", () => {
  const priorOnly = graft(buildBorageFourthMaturePerianth());
  const combined = build();
  assert.ok(
    "thirdAndroecium" in combined,
    "default composer omitted the third stamens",
  );
  const own = (
    m: Pick<
      Graft,
      | "vertexIds"
      | "vertexOwners"
      | "faceIds"
      | "faceOwners"
      | "index"
      | "position"
      | "referencePosition"
    >,
  ) => {
    return {
      vertices: m.vertexIds.flatMap((id, i) =>
        id.startsWith(organ + "/")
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
        id.startsWith(organ + "/")
          ? [[id, m.faceOwners[i], tri(m, i).map((j) => m.vertexIds[j])]]
          : [],
      ),
    };
  };
  assert.notEqual(
    combined.fourthGynoecium.collar[0][0],
    priorOnly.fourthGynoecium.collar[0][0],
  );
  assert.deepEqual(own(combined), own(priorOnly));
});
