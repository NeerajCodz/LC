import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthMatureFaucalScales } from "../../src/borage/fourth-mature-faucal-scales/index.mjs";
import { buildBorageSixthYoungPads } from "../../src/borage/sixth-young-pads/index.mjs";

test("the final young graft chain changes only the two admitted caps of the mature composite", () => {
  const mature = buildBorageFourthMatureFaucalScales();
  const final = buildBorageSixthYoungPads();
  const {
    ports: { fifth, sixth, ...retainedPorts },
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    referencePosition,
    position,
    index,
    ...retainedRecords
  } = mature;
  assert.deepEqual(final.ports, retainedPorts);
  const recordKeys = Object.keys(
    retainedRecords,
  ) as (keyof typeof retainedRecords)[];
  for (const key of recordKeys)
    assert.deepEqual(final[key], retainedRecords[key], key);

  const caps = [
    {
      stalk: "borage-preview/stalk/5",
      port: fifth,
      mount: final.youngBudFifth.mount,
      floor: final.youngBudFifth.floor,
      floorOwner: "borage-original/cluster/5/receptacle/chamber-floor",
      owner: "borage-original/cluster/5/receptacle",
      collarPrefix: "/v/neck/",
      faceSuffix: (k: number) => "/f/neck/" + 2 * k,
      centerSuffix: "/v/center",
    },
    {
      stalk: "borage-preview/stalk/6",
      port: sixth,
      mount: final.sixthYoungBud.mountRim,
      floor: final.sixthYoungBud.proofFloor,
      floorOwner: "borage-original/cluster/6/receptacle",
      owner: "borage-original/cluster/6/receptacle",
      collarPrefix: "/v/mount/0/",
      faceSuffix: (k: number) => "/f/mount/" + k + "/a",
      centerSuffix: "/v/chamber-floor/center",
    },
  ];
  const replacedCenters = new Set<number>();
  const replacedFaces = new Set<number>();
  for (const c of caps) {
    const { center, rim } = c.port;
    const oldCenterId = c.stalk + "/v/cap/young";
    const oldFanPrefix = c.stalk + "/f/cap/young/";
    assert.deepEqual(c.mount, rim);
    assert.equal(c.floor.center, center);
    assert.equal(vertexIds[center], oldCenterId);
    assert.ok(!final.vertexIds.includes(oldCenterId));
    assert.equal(final.vertexIds[center], c.floorOwner + c.centerSuffix);
    assert.equal(final.vertexOwners[center], c.floorOwner);
    const start = 3 * center;
    assert.notDeepEqual(
      final.referencePosition.subarray(start, start + 3),
      referencePosition.subarray(start, start + 3),
    );
    assert.notDeepEqual(
      final.position.subarray(start, start + 3),
      position.subarray(start, start + 3),
    );
    replacedCenters.add(center);
    for (const [k, a] of rim.entries()) {
      const id = oldFanPrefix + k;
      const f = faceIds.indexOf(id);
      assert.ok(f >= 0, id);
      replacedFaces.add(f);
      assert.equal(final.faceIds[f], c.owner + c.faceSuffix(k));
      assert.equal(final.faceOwners[f], c.owner);
      const [x, y, z] = final.index.subarray(3 * f, 3 * f + 3);
      assert.equal(x, a, id);
      assert.equal(y, rim[(k + 1) % rim.length], id);
      assert.ok(z >= vertexIds.length, id);
      assert.equal(final.vertexOwners[z], c.owner, id);
      assert.ok(
        final.vertexIds[z] === c.owner + c.collarPrefix + k ||
          final.vertexIds[z] ===
            c.owner + c.collarPrefix + ((k + 1) % rim.length),
        id,
      );
    }
    assert.ok(!final.faceIds.some((id) => id.startsWith(oldFanPrefix)));
  }
  assert.equal(replacedCenters.size, 2);
  assert.equal(replacedFaces.size, 48);

  // Use real buffer slots, including scale roots in the wall and appended
  // scale faces. Owner-based filtering alone could miss displaced triangles.
  for (const [v, id] of vertexIds.entries()) {
    if (replacedCenters.has(v)) continue;
    assert.equal(final.vertexIds[v], id);
    assert.equal(final.vertexOwners[v], vertexOwners[v], id);
    for (let i = 3 * v; i < 3 * v + 3; i++) {
      assert.equal(final.referencePosition[i], referencePosition[i], id);
      assert.equal(final.position[i], position[i], id);
    }
  }
  for (const [f, id] of faceIds.entries()) {
    if (replacedFaces.has(f)) continue;
    assert.equal(final.faceIds[f], id);
    assert.equal(final.faceOwners[f], faceOwners[f], id);
    for (let i = 3 * f; i < 3 * f + 3; i++)
      assert.equal(final.index[i], index[i], id);
  }
  // Also rule out a duplicate or displaced mature group in appended slots.
  const young = /^borage-original\/cluster\/[56]\//;
  for (let v = vertexIds.length; v < final.vertexIds.length; v++)
    assert.ok(
      young.test(final.vertexOwners[v]) && young.test(final.vertexIds[v]),
      final.vertexIds[v],
    );
  for (let f = faceIds.length; f < final.faceIds.length; f++)
    assert.ok(
      young.test(final.faceOwners[f]) && young.test(final.faceIds[f]),
      final.faceIds[f],
    );
});
