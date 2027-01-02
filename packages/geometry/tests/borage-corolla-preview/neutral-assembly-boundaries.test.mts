import assert from "node:assert/strict";
import test from "node:test";
import { buildBorageBasalLeaf } from "../../src/borage/basal-leaf/index.mjs";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageNeutralAssemblyBoundaries } from "../../src/borage/neutral-assembly-boundaries.mjs";
import { buildBorageRootedFork } from "../../src/borage/rooted-fork/index.mjs";

const assembly = buildBorageNeutralAssemblyBoundaries();
const { mesh, axis, basalShoot, branches, bracts } = assembly;
const vertices = new Map(mesh.vertexIds.map((id, v) => [id, v]));
const faces = new Map(mesh.faceIds.map((id, f) => [id, f]));
type Boundary = (typeof branches)[number]["distal"];

function incidentDirection(face: number, a: number, b: number) {
  const offset = 3 * face;
  for (let i = 0; i < 3; i++) {
    const x = mesh.index[offset + i];
    const y = mesh.index[offset + ((i + 1) % 3)];
    if (x === a && y === b) return 1;
    if (x === b && y === a) return -1;
  }
  return 0;
}

function checkBoundary(boundary: Boundary) {
  const rim = boundary.rimVertexIds.map((id) => {
    const v = vertices.get(id);
    assert.notEqual(v, undefined);
    return v!;
  });
  assert.ok(rim.length >= 3);
  assert.equal(new Set(rim).size, rim.length);
  assert.equal(boundary.edgeFaces.length, rim.length);
  for (const [i, { fromFaceId, toFaceId }] of boundary.edgeFaces.entries()) {
    const from = faces.get(fromFaceId)!;
    const to = faces.get(toFaceId)!;
    const a = rim[i];
    const b = rim[(i + 1) % rim.length];
    assert.equal(mesh.faceOwners[from], boundary.fromOwner);
    assert.equal(mesh.faceOwners[to], boundary.toOwner);
    const direction = incidentDirection(from, a, b);
    assert.notEqual(direction, 0);
    assert.equal(incidentDirection(to, a, b), -direction);
    if (boundary.kind === "proof-cap") {
      const center = vertices.get(boundary.centerVertexId)!;
      assert.equal(boundary.fromOwner, boundary.toOwner);
      assert.ok(mesh.index.subarray(3 * to, 3 * to + 3).includes(center));
      assert.ok(!mesh.index.subarray(3 * from, 3 * from + 3).includes(center));
    } else {
      assert.notEqual(boundary.fromOwner, boundary.toOwner);
    }
  }
}

function checkRetention(
  boundary: Boundary,
  prior: { vertexIds: string[]; referencePosition: Float64Array },
  rim: number[],
) {
  assert.deepEqual(
    boundary.rimVertexIds,
    rim.map((v) => prior.vertexIds[v]),
  );
  for (const [i, id] of boundary.rimVertexIds.entries()) {
    const v = vertices.get(id)!;
    assert.deepEqual(
      mesh.referencePosition.subarray(3 * v, 3 * v + 3),
      prior.referencePosition.subarray(3 * rim[i], 3 * rim[i] + 3),
    );
  }
  checkBoundary(boundary);
}

test("distal carriers retain the first fork and welded proximal shoot and leaf", () => {
  const fork = buildBorageRootedFork();
  const basal = buildBorageBasalLeaf();
  assert.deepEqual(branches[0].root, fork.root);
  checkRetention(branches[0].mouth, fork, fork.mouth);
  checkRetention(branches[0].throat, fork, fork.throat);
  checkRetention(branches[1].mouth, basal, basal.secondFork.mouth);
  checkRetention(branches[1].throat, basal, basal.secondFork.throat);
  checkRetention(basalShoot.cymeBase, fork, fork.ports.base.rim);
  checkRetention(basalShoot.proximal, basal, basal.ports.base.rim);
  checkRetention(basalShoot.leafNode, basal, basal.basalLeaf.nodeRim);
  checkRetention(
    basalShoot.petioleRoot,
    basal,
    basal.basalLeaf.petioleRings[0],
  );
  checkRetention(basalShoot.bladeRoot, basal, basal.basalLeaf.bladeRings[0]);
  assert.ok(!vertices.has(fork.vertexIds[fork.ports.base.center]));
  assert.equal(basalShoot.cymeBase.fromOwner, axis.source.id);
  assert.equal(basalShoot.cymeBase.toOwner, basalShoot.proximal.fromOwner);
  assert.equal(basalShoot.leafNode.fromOwner, basalShoot.cymeBase.toOwner);
  assert.equal(basalShoot.petioleRoot.fromOwner, basalShoot.leafNode.toOwner);
  assert.equal(basalShoot.bladeRoot.fromOwner, basalShoot.petioleRoot.toOwner);
});

test("all six carrier roots and tips resolve without treating proof caps as flowers", () => {
  const source = borageFrames();
  assert.deepEqual(
    branches.map((branch) => branch.sourceStem.id),
    source.pedicels.map((stem) => stem.id),
  );
  for (const [i, branch] of branches.entries()) {
    const stem = source.pedicels[i];
    const tip = source.clusters[i + 1];
    assert.deepEqual(branch.root, {
      axisT: stem.axisT,
      position: stem.points[0],
    });
    assert.equal(branch.sourceTip.id, stem.tipClusterId);
    assert.deepEqual(branch.sourceTip.position, tip.position);
    assert.deepEqual(stem.points.at(-1), branch.sourceTip.position);
    assert.equal(branch.mouth.fromOwner, axis.source.id);
    assert.equal(branch.throat.fromOwner, branch.mouth.toOwner);
    assert.equal(branch.throat.toOwner, stem.id);
    assert.equal(branch.distal.fromOwner, stem.id);
    checkBoundary(branch.mouth);
    checkBoundary(branch.throat);
    checkBoundary(branch.distal);
  }
  assert.deepEqual(
    branches.map((branch) => branch.distal.kind),
    ["weld", "weld", "weld", "proof-cap", "proof-cap", "proof-cap"],
  );
  assert.equal(axis.terminal.fromOwner, axis.source.id);
  checkBoundary(axis.terminal);
});

test("coincident bract roots retain separate path identity without a fabricated weld", () => {
  assert.equal(bracts.kind, "source-paths-only");
  assert.equal(bracts.paths.length, 3);
  for (const [i, bract] of bracts.paths.entries()) {
    assert.notEqual(bract.id, branches[i].sourceStem.id);
    assert.equal(bract.axisT, branches[i].root.axisT);
    assert.deepEqual(bract.points[0], branches[i].root.position);
    assert.ok(!mesh.faceOwners.includes(bract.id));
  }
});

test("retained boundary IDs and edge witnesses are deterministic", () => {
  const { mesh: otherMesh, ...other } = buildBorageNeutralAssemblyBoundaries();
  const { mesh: firstMesh, ...first } = assembly;
  assert.notEqual(otherMesh.index, firstMesh.index);
  assert.deepEqual(other, first);
});
