import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { readBorageOriginalStatic } from "../../../species/src/borage/original-static-reader.mjs";
import { buildBorageFifthYoungIncludedCorolla } from "../../src/borage/fifth-young-included-corolla/index.mjs";
import { graftFifthYoungAndroecium } from "../../src/borage/fifth-young-androecium/index.mjs";
import { mesh, own, pads, parent } from "./mesh.mjs";

test("the dynamic geometry consumer keeps five fifth stamens and five independent sixth pads in one typed assembly", () => {
  const latest = graftFifthYoungAndroecium(parent);
  assert.deepEqual(latest, mesh);
  assert.equal(latest.fifthYoungAndroecium.stamens.length, 5);
  assert.deepEqual(latest.sixthYoungPads, parent.sixthYoungPads);
  assert.equal(latest.sixthYoungPads.pads.length, 5);
  assert.equal(
    latest.vertexOwners.filter((id) => id.startsWith(own)).length,
    515,
  );
  assert.equal(
    latest.vertexOwners.filter((id) => id.startsWith(pads)).length,
    245,
  );
  assert.equal(
    latest.faceOwners.filter((id) => id.startsWith(own)).length,
    1050,
  );
  assert.equal(
    latest.faceOwners.filter((id) => id.startsWith(pads)).length,
    510,
  );
  assert.deepEqual(
    [latest.vertexIds.length, latest.faceIds.length],
    [46992, 93980],
  );
});

test("the old pinned reader retains its own version and rejects newer geometry instead of silently dropping tissue", () => {
  const historical = buildBorageFifthYoungIncludedCorolla();
  const snapshot = readBorageOriginalStatic(historical);
  assert.equal(
    createHash("sha256")
      .update(JSON.stringify(snapshot.manifest))
      .digest("hex"),
    "72377a7a7f3f5222be368df6dd302e111c54072421c241932b184088b6aa05a4",
  );
  assert.equal(snapshot.mesh.position.length / 3, 46232);
  assert.equal(snapshot.mesh.index.length / 3, 92460);
  assert.equal(snapshot.manifest.surfaces.length, 172);
  assert.deepEqual(snapshot.mesh.index, historical.index);
  assert.deepEqual(
    snapshot.mesh.referencePosition,
    historical.referencePosition,
  );
  assert.deepEqual(snapshot.mesh.position, historical.position);
  assert.notEqual(snapshot.mesh.index.buffer, historical.index.buffer);
  const historicalReturn =
    "borage-original/cluster/5/young-corolla/return/f/band/6/0";
  assert.equal(snapshot.face(historicalReturn)?.role, "young-corolla-return");
  assert.ok(!mesh.faceIds.includes(historicalReturn));
  for (const model of [parent, mesh])
    assert.throws(
      () => readBorageOriginalStatic(model),
      /unknown vertex owner borage-original\/cluster\/6\/immature-staminal-pad\/0/,
    );
  assert.deepEqual(
    readBorageOriginalStatic(historical).manifest,
    snapshot.manifest,
  );
});
