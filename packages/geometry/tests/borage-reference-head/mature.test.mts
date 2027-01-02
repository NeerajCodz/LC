import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageOriginalCymeBracts } from "../../src/borage/first-cyme-bract/index.mjs";
import { extractBorageReferenceMatureHead } from "../../src/borage/reference-head/mature.mjs";

const head = "borage-original/cluster/1/";
const stalk = "borage-preview/stalk/1";

function distance(position: Float64Array, a: number, b: number) {
  return Math.hypot(
    position[3 * a] - position[3 * b],
    position[3 * a + 1] - position[3 * b + 1],
    position[3 * a + 2] - position[3 * b + 2],
  );
}

function near(actual: number, expected: number, label: string) {
  assert.ok(Math.abs(actual - expected) < 3e-15, label);
}

test("the mature template preserves all slot-1 tissues and exposes only their actual inlet", () => {
  const source = buildBorageOriginalCymeBracts();
  const donor = extractBorageReferenceMatureHead(source);
  const width = donor.vertexIds.length;
  assert.equal(donor.faceIds.length, 10_594);
  assert.equal(donor.index.length, 3 * donor.faceIds.length);
  assert.equal(new Set(donor.index).size, width);
  assert.equal(new Set(donor.vertexIds).size, width);

  const sourceVertices = new Map(source.vertexIds.map((id, v) => [id, v]));
  const original = donor.vertexIds.map((id, v) => {
    const i = sourceVertices.get(id);
    assert.ok(i !== undefined, id);
    assert.equal(donor.vertexOwners[v], source.vertexOwners[i], id);
    return i;
  });
  const counts = new Map<string, number>();
  const edges = new Map<number, number>();
  const key = (a: number, b: number) => a < b ? a * width + b : b * width + a;
  const direction = (a: number, b: number) => a < b ? 1 : 2;
  let g = 0;
  for (const [f, owner] of source.faceOwners.entries()) {
    if (!owner.startsWith(head)) continue;
    assert.equal(donor.faceOwners[g], owner);
    assert.equal(donor.faceIds[g], source.faceIds[f]);
    counts.set(owner, (counts.get(owner) ?? 0) + 1);
    for (let j = 0; j < 3; j++) {
      const a = donor.index[3 * g + j];
      const b = donor.index[3 * g + (j + 1) % 3];
      assert.equal(original[a], source.index[3 * f + j], donor.faceIds[g]);
      assert.notEqual(a, b, donor.faceIds[g]);
      const edge = key(a, b), dir = direction(a, b);
      const mask = edges.get(edge) ?? 0;
      assert.equal(mask & dir, 0, donor.faceIds[g]);
      edges.set(edge, mask | dir);
    }
    g++;
  }
  assert.equal(g, donor.faceIds.length);

  const faceIds = new Set(donor.faceIds);
  for (const id of ["calyx/f/outer/neck/1", "calyx/f/inner/outlet/0", "corolla/tube/f/inner/2/0"])
    assert.ok(faceIds.has(head + id), id);
  const organs = [
    ["corolla/petal/", "", 388, ["inner/18/0", "outer/18/0", "edge/tip/0"]],
    ["corolla/faucal-scale/", "", 164, ["top/7/0", "back/7/0", "edge/lip/0"]],
    ["androecium/stamen/", "/anther", 276, ["section/16/0", "apex/0"]],
    ["sepal/", "", 288, ["outer/12/0", "inner/12/0", "edge/tip/0"]],
  ] as const;
  for (const [prefix, suffix, faces, charts] of organs) {
    const owners = Array.from({ length: 5 }, (_, k) => head + prefix + k + suffix);
    assert.deepEqual([...counts.keys()].filter((owner) =>
      owner.startsWith(head + prefix) && owner.endsWith(suffix)).sort(), owners);
    for (const owner of owners) {
      assert.equal(counts.get(owner), faces, owner);
      for (const chart of charts) assert.ok(faceIds.has(`${owner}/f/${chart}`), owner);
    }
  }

  const { rim, referencePosition } = donor;
  assert.equal(rim.length, 24);
  const sourceFaces = new Map(source.faceIds.map((id, f) => [id, f]));
  for (const [k, a] of rim.entries()) {
    const next = (k + 1) % rim.length;
    const b: number = rim[next];
    const sa: number = source.calyx.rim[k];
    const sb: number = source.calyx.rim[next];
    assert.equal(original[a], sa);
    assert.equal(donor.vertexIds[a], `${stalk}/v/2/8/${k}`);
    assert.equal(edges.get(key(a, b)), direction(a, b));
    edges.delete(key(a, b));

    // The opposite halfedge was indexed into the old shaft, not a cap.
    const f = sourceFaces.get(`${stalk}/f/wall/2/8/${k}/b`);
    assert.ok(f !== undefined);
    const old = source.index.subarray(3 * f, 3 * f + 3);
    assert.ok(old.some((v, j): boolean => v === sb && old[(j + 1) % 3] === sa));

    const theta = 2 * Math.PI * k / rim.length;
    near(referencePosition[3 * a], 0.0085 * Math.cos(theta), "ring phase X");
    near(referencePosition[3 * a + 1], 0, "ring plane Y");
    near(referencePosition[3 * a + 2], -0.0085 * Math.sin(theta), "ring phase Z");
  }
  for (const [edge, mask] of edges)
    assert.equal(mask, 3, `unexpected open edge ${edge}`);

  const neck = donor.vertexIds.indexOf(head + "calyx/v/neck/0");
  assert.ok(neck >= 0);
  near(referencePosition[3 * neck + 1], 0.24 * 0.0085, "+Y into the calyx");
  // Distances to four noncoplanar surviving vertices constrain every point,
  // including internal tissue as well as the star and the inlet.
  for (const anchor of [rim[0], rim[6], rim[12], neck])
    for (const [v, id] of donor.vertexIds.entries())
      near(distance(referencePosition, v, anchor),
        distance(source.referencePosition, original[v], original[anchor]), id);
});
