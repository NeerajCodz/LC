import assert from "node:assert/strict";
import test from "node:test";
import { buildBorageFourthDistalAssembly } from "../../src/borage/fourth-distal-assembly.mjs";
import { buildBorageNeutralAssemblyBoundaries } from "../../src/borage/neutral-assembly-boundaries.mjs";

const neutral = buildBorageNeutralAssemblyBoundaries();
const prior = neutral.mesh;
const before = structuredClone(prior);
const assembly = buildBorageFourthDistalAssembly(prior);
const { mesh, distal, proofFloor, retiredProofCap } = assembly;
const oldCap = neutral.branches[3].distal;
const receptacle = "borage-original/cluster/4/receptacle";
const faceById = new Map(mesh.faceIds.map((id, f) => [id, f]));
const vertexById = new Map(mesh.vertexIds.map((id, v) => [id, v]));
const tri = (m: { index: Uint16Array }, f: number) =>
  m.index.subarray(3 * f, 3 * f + 3);

function hasEdge(face: number, a: number, b: number) {
  const t = tri(mesh, face);
  return t.some((v, i) => v === a && t[(i + 1) % 3] === b);
}

test("the neutral fourth proof cap becomes a weld on the exact same indexed arrival pins", () => {
  assert.ok(oldCap.kind === "proof-cap");
  assert.equal(distal.kind, "weld");
  assert.equal(distal.fromOwner, oldCap.fromOwner);
  assert.equal(distal.toOwner, receptacle);
  assert.deepEqual(distal.rimVertexIds, oldCap.rimVertexIds);
  assert.deepEqual(mesh.fourthPerianth.mountRim, prior.ports.fourth.rim);
  assert.deepEqual(
    retiredProofCap.faceIds,
    oldCap.edgeFaces.map((side) => side.toFaceId),
  );
  assert.equal(retiredProofCap.centerVertexId, oldCap.centerVertexId);
  assert.ok(!vertexById.has(retiredProofCap.centerVertexId));
  assert.ok(retiredProofCap.faceIds.every((id) => !faceById.has(id)));
  for (const [i, { fromFaceId, toFaceId }] of distal.edgeFaces.entries()) {
    const rim = prior.ports.fourth.rim;
    const a = rim[i],
      b = rim[(i + 1) % rim.length];
    assert.equal(vertexById.get(distal.rimVertexIds[i]), a);
    assert.equal(fromFaceId, oldCap.edgeFaces[i].fromFaceId);
    const from = faceById.get(fromFaceId)!,
      to = faceById.get(toFaceId)!;
    assert.equal(prior.faceIds[from], fromFaceId);
    assert.deepEqual(tri(mesh, from), tri(prior, from));
    assert.ok(hasEdge(from, b, a));
    assert.ok(hasEdge(to, a, b));
    assert.equal(mesh.faceOwners[to], receptacle);
    for (const key of ["referencePosition", "position"] as const)
      assert.deepEqual(
        mesh[key].subarray(3 * a, 3 * a + 3),
        prior[key].subarray(3 * a, 3 * a + 3),
      );
  }
  const { fourth, ...keptPorts } = prior.ports;
  assert.equal(mesh.fourthPerianth.proofFloor.center, fourth.center);
  assert.deepEqual(mesh.ports, keptPorts);
  assert.deepEqual(prior, before);
});

test("only the fourth fan slots are replaced, with a recessed proof floor rather than reproductive tissue", () => {
  const { center, rim } = mesh.fourthPerianth.proofFloor;
  assert.equal(proofFloor.kind, "proof-cap");
  assert.equal(center, prior.ports.fourth.center);
  assert.equal(vertexById.get(proofFloor.centerVertexId), center);
  assert.equal(mesh.vertexOwners[center], receptacle);
  assert.equal(mesh.fourthPerianth.calyx.sepals.length, 5);
  assert.equal(mesh.fourthPerianth.corolla.petals.length, 5);
  assert.deepEqual(assembly.scope.notAssembled, [
    "gynoecium",
    "androecium",
    "faucal-scales",
  ]);
  const capIndex = new Map(retiredProofCap.faceIds.map((id, i) => [id, i]));
  for (const [f, id] of prior.faceIds.entries()) {
    const i = capIndex.get(id);
    if (i === undefined) {
      assert.equal(mesh.faceIds[f], id);
      assert.equal(mesh.faceOwners[f], prior.faceOwners[f]);
      for (let k = 0; k < 3; k++)
        assert.equal(mesh.index[3 * f + k], prior.index[3 * f + k]);
      continue;
    }
    const a = rim[i],
      b = rim[(i + 1) % rim.length];
    const witness = proofFloor.edgeFaces[i];
    assert.equal(proofFloor.rimVertexIds[i], mesh.vertexIds[a]);
    assert.equal(witness.toFaceId, mesh.faceIds[f]);
    assert.deepEqual(Array.from(tri(mesh, f)), [center, a, b]);
    assert.ok(hasEdge(faceById.get(witness.fromFaceId)!, b, a));
  }
  assert.equal(
    mesh.faceIds[mesh.upperCyme.firstFace],
    prior.faceIds[prior.upperCyme.firstFace],
  );
  const reproductive =
    /^borage-original\/cluster\/4\/(?:gynoecium|androecium|corolla\/faucal-scale)\//;
  assert.ok(!mesh.faceOwners.some((owner) => reproductive.test(owner)));
});

test("matching labels do not admit a wrong fan, moved pin, or substituted carrier wall", () => {
  const f = prior.faceIds.indexOf(retiredProofCap.faceIds[0]);
  const fan = { ...prior, index: prior.index.slice() };
  [fan.index[3 * f + 1], fan.index[3 * f + 2]] = [
    fan.index[3 * f + 2],
    fan.index[3 * f + 1],
  ];
  assert.throws(() => buildBorageFourthDistalAssembly(fan), /fourth fan/);

  const pin = {
    ...prior,
    position: prior.position.slice(),
    referencePosition: prior.referencePosition.slice(),
  };
  const j = 3 * prior.ports.fourth.rim[0];
  pin.referencePosition[j] += 1e-4;
  pin.position[j] = pin.referencePosition[j];
  assert.throws(() => buildBorageFourthDistalAssembly(pin), /fourth rim/);

  const wall = { ...prior, faceIds: prior.faceIds.slice() };
  const mate = faceById.get(distal.edgeFaces[0].fromFaceId)!;
  wall.faceIds[mate] += "/substitute";
  assert.throws(
    () => buildBorageFourthDistalAssembly(wall),
    /fourth distal mount identity/,
  );
});
