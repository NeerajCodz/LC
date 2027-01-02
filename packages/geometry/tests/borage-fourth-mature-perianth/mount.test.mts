import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageUpperCymeOriginalVariant } from "../../src/borage/upper-cyme-original-variant/index.mjs";
import { buildBorageThirdMatureGynoecium } from "../../src/borage/third-mature-gynoecium/index.mjs";
import {
  appendBorageFourthMaturePerianth as graft,
  buildBorageFourthMaturePerianth as build,
} from "../../src/borage/fourth-mature-perianth/index.mjs";

const prior = buildBorageThirdMatureGynoecium();
const upperOnly = buildBorageUpperCymeOriginalVariant();
type Input = typeof prior;
const terminal = "borage-preview/stalk/4";
const socket = terminal + "/f/cap/mature/";
const bloom = "borage-original/cluster/4/";
const rim = Array.from({ length: 24 }, (_, i) => 20881 + i);
const retired = 21073;
const upperFirst = "borage-preview/stalk/0/f/upper-original/1/0/a";
const third = "borage-original/cluster/3/gynoecium/";
const tri = (m: { index: Uint16Array }, f: number) =>
  Array.from(m.index.subarray(f * 3, f * 3 + 3));

function check(old: Input, m: ReturnType<typeof build>) {
  const { fourthPerianth: s } = m;
  const { fourth, ...kept } = old.ports;
  assert.equal(fourth.center, retired);
  assert.deepEqual(fourth.rim, rim);
  assert.deepEqual(s.mountRim, rim);
  assert.deepEqual(s.frame, {
    clusterId: "borage-preview/cluster/4",
    kind: "mature",
    sourceScale: 0.68,
    sourceDelay: 0.09,
    sourceNod: 0.018,
  });
  assert.deepEqual(m.ports, kept);
  const mutable = new Set([
    "index",
    "faceIds",
    "faceOwners",
    "referencePosition",
    "position",
    "vertexIds",
    "vertexOwners",
    "ports",
  ]);
  for (const name of Object.keys(old) as (keyof Input)[])
    if (!mutable.has(name)) assert.deepEqual(m[name], old[name], name);
  assert.equal(m.faceIds[m.upperCyme.firstFace], upperFirst);
  assert.equal(s.proofFloor.center, retired);
  assert.equal(m.vertexOwners[retired], bloom + "receptacle");
  assert.equal(m.vertexIds[retired], bloom + "receptacle/v/proof-floor-center");
  assert.equal(new Set(s.proofFloor.rim).size, 24);
  assert.equal(s.proofFloor.rim.length, 24);
  const replace = new Map(rim.map((_, i) => [socket + i, i]));
  let swaps = 0;
  for (const [f, id] of old.faceIds.entries()) {
    const k = replace.get(id);
    if (k === undefined) {
      assert.equal(m.faceIds[f], id);
      assert.equal(m.faceOwners[f], old.faceOwners[f]);
      assert.deepEqual(tri(m, f), tri(old, f));
    } else {
      swaps++;
      assert.deepEqual(tri(old, f), [retired, rim[k], rim[(k + 1) % 24]]);
      assert.equal(m.faceIds[f], bloom + "receptacle/f/proof-floor/" + k);
      assert.equal(m.faceOwners[f], bloom + "receptacle");
      assert.deepEqual(tri(m, f), [
        retired,
        s.proofFloor.rim[k],
        s.proofFloor.rim[(k + 1) % 24],
      ]);
    }
  }
  assert.equal(swaps, 24);
  assert.ok(
    !m.faceIds.some((x) => x.startsWith(socket)) &&
      !m.vertexIds.includes(terminal + "/v/cap/mature"),
  );
  for (const key of [
    "vertexIds",
    "vertexOwners",
    "referencePosition",
    "position",
  ] as const) {
    const width = key === "vertexIds" || key === "vertexOwners" ? 1 : 3;
    assert.deepEqual(
      m[key].slice(0, width * retired),
      old[key].slice(0, width * retired),
    );
    assert.deepEqual(
      m[key].slice(width * (retired + 1), old[key].length),
      old[key].slice(width * (retired + 1)),
    );
  }
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
}
test("only the retired fourth cap slots change, protecting upper offsets and all old branches", () => {
  const m = graft(prior);
  check(buildBorageThirdMatureGynoecium(), m);
  assert.deepEqual(prior, buildBorageThirdMatureGynoecium());
  const nominal = build();
  assert.ok(
    "thirdGynoecium" in nominal,
    "default composite omitted third reproductive tissue",
  );
  assert.deepEqual(m, nominal);
});
test("stable-ID fan transfer tolerates rearranged faces and an honestly relinked upper anchor", () => {
  const old = { ...structuredClone(prior), extraStage: { ref: "unchanged" } };
  function swap(f: number, g: number) {
    const a = tri(old, f);
    for (const k of ["faceIds", "faceOwners"] as const)
      [old[k][f], old[k][g]] = [old[k][g], old[k][f]];
    old.index.set(tri(old, g), 3 * f);
    old.index.set(a, 3 * g);
  }
  for (let i = 0; i < 24; i++)
    swap(old.faceIds.indexOf(socket + i), 500 + 13 * i);
  swap(old.upperCyme.firstFace, 95);
  old.upperCyme.firstFace = 95;
  const m = graft(old);
  assert.deepEqual(m.extraStage, old.extraStage);
  check(old, m);
});
test("mount rejects stale arrival, wrong cap or mate, retained center, duplicate IDs, phase drift and incorrect emission", () => {
  const reject = (change: (a: Input) => void, re: RegExp) => {
    const x = structuredClone(prior);
    change(x);
    assert.throws(() => graft(x), re);
  };
  const f = prior.faceIds.indexOf(socket + 1);
  reject((x) => (x.upperCyme.firstFace = f), /upper face anchor/);
  reject(
    (x) => (x.faceOwners[x.upperCyme.firstFace] = terminal),
    /upper face anchor/,
  );
  const mate = prior.faceIds.findIndex(
    (id, j) =>
      id.startsWith(terminal + "/f/wall/") &&
      tri(prior, j).includes(rim[0]) &&
      tri(prior, j).includes(rim[1]),
  );
  assert.ok(mate >= 0);
  reject((x) => (x.middleCyme.branches[1].tipClusterId = "other"), /arrival/);
  reject((x) => (x.index[3 * f + 2] = rim[1]), /fan/);
  reject((x) => (x.faceOwners[f] = "wrong"), /fan/);
  reject((x) => (x.faceOwners[mate] = "wrong"), /mate/);
  reject((x) => (x.index[3 * 17] = retired), /retired/);
  reject((x) => (x.ports.sixth.rim[3] = retired), /retired/);
  reject((x) => (x.vertexIds[1] = x.vertexIds[0]), /duplicate/);
  reject((x) => (x.vertexOwners[rim[7]] = "wrong"), /rim/);
  reject((x) => {
    const j = 3 * rim[7];
    x.referencePosition[j] += 0.0001;
    x.position[j] = x.referencePosition[j];
  }, /rim/);
  reject((x) => (x.position[3 * rim[0]] += 0.0001), /rounding/);
  reject(
    (x) =>
      x.vertexIds.push(...Array<string>(65536 - x.vertexIds.length).fill("")),
    /Uint16/,
  );
});

test("the canonical composition preserves all third reproductive bridges and their literal directed seam", () => {
  const m = build(),
    floor = upperOnly.thirdPerianth.proofFloor;
  assert.ok(
    "thirdGynoecium" in m,
    "default composite omitted third reproductive tissue",
  );
  assert.equal(prior.upperCyme.firstFace, 47608);
  assert.equal(m.upperCyme.firstFace, 47608);
  assert.equal(m.faceIds[47608], upperFirst);
  assert.deepEqual(tri(m, 47608), tri(upperOnly, 47608));
  assert.deepEqual(m.thirdGynoecium, prior.thirdGynoecium);
  assert.ok(!("proofFloor" in m.thirdPerianth));
  assert.equal(m.thirdGynoecium.stigma.tip, floor.center);
  assert.equal(m.vertexIds[floor.center], third + "stigma/v/tip");
  assert.deepEqual(m.thirdGynoecium.floorRim, floor.rim);
  for (const [k, i] of floor.rim.entries()) {
    const f = upperOnly.faceIds.indexOf(
      "borage-original/cluster/3/receptacle/f/proof-floor/" + k,
    );
    assert.ok(f >= 0);
    const id = third + "gynobase/f/collar/0/" + k + "/a";
    assert.equal(prior.faceIds[f], id);
    assert.equal(m.faceIds[f], id);
    assert.equal(m.faceOwners[f], third + "gynobase");
    assert.equal(m.index[3 * f], i);
    assert.equal(m.index[3 * f + 1], floor.rim[(k + 1) % 24]);
    assert.ok(m.index[3 * f + 2] >= upperOnly.vertexIds.length);
    assert.deepEqual(tri(m, f), tri(prior, f));
  }
  const organVertex = prior.vertexIds.flatMap((id, i) =>
    id.startsWith(third) ? [i] : [],
  );
  assert.ok(organVertex.length > 1000, "third organ geometry missing");
  for (const i of organVertex) {
    assert.equal(m.vertexIds[i], prior.vertexIds[i]);
    assert.equal(m.vertexOwners[i], prior.vertexOwners[i]);
    for (const k of ["position", "referencePosition"] as const)
      assert.deepEqual(
        m[k].subarray(3 * i, 3 * i + 3),
        prior[k].subarray(3 * i, 3 * i + 3),
      );
  }
});
test("all fourth geometry is identical after adding third tissue, by stable rather than displaced numeric IDs", () => {
  const solo = graft(upperOnly),
    together = build();
  assert.ok(
    "thirdGynoecium" in together,
    "default composite omitted third reproductive tissue",
  );
  const comparable = (
    m: Pick<
      ReturnType<typeof build>,
      | "index"
      | "vertexIds"
      | "vertexOwners"
      | "faceIds"
      | "faceOwners"
      | "position"
      | "referencePosition"
    >,
  ) => {
    const vertices = m.vertexIds.flatMap((id, i) =>
      id.startsWith(bloom)
        ? [
            {
              id,
              owner: m.vertexOwners[i],
              reference: Array.from(
                m.referencePosition.subarray(3 * i, 3 * i + 3),
              ),
              emitted: Array.from(m.position.subarray(3 * i, 3 * i + 3)),
            },
          ]
        : [],
    );
    const faces = m.faceIds.flatMap((id, i) =>
      id.startsWith(bloom)
        ? [
            {
              id,
              owner: m.faceOwners[i],
              vertices: tri(m, i).map((j) => m.vertexIds[j]),
            },
          ]
        : [],
    );
    return { vertices, faces };
  };
  assert.notEqual(
    solo.fourthPerianth.proofFloor.rim[0],
    together.fourthPerianth.proofFloor.rim[0],
  );
  assert.deepEqual(comparable(together), comparable(solo));
});
