import assert from "node:assert/strict";
import test from "node:test";
import { buildBorageFifthDistalAssembly } from "../../src/borage/fifth-distal-assembly.mjs";
import { buildBorageFourthDistalAssembly } from "../../src/borage/fourth-distal-assembly.mjs";
import { buildBorageNeutralAssemblyBoundaries } from "../../src/borage/neutral-assembly-boundaries.mjs";
import { buildBorageFifthYoungCalyx } from "../../src/borage/young-fifth-calyx/index.mjs";

const neutral = buildBorageNeutralAssemblyBoundaries();
const fifth = neutral.branches[4];
const fourth = buildBorageFourthDistalAssembly(neutral.mesh);
const prior = fourth.mesh;
const before = structuredClone(prior);
const { mesh, distal, chamberFloor, retiredProofCap } =
  buildBorageFifthDistalAssembly(prior);
const { youngBudFifth: bud } = mesh;
const stalk = "borage-preview/stalk/5";
const cluster = "borage-original/cluster/5/";
const receptacle = cluster + "receptacle";
const faceById = new Map(mesh.faceIds.map((id, f) => [id, f]));
const tri = (m: { index: Uint16Array }, f: number) =>
  m.index.subarray(3 * f, 3 * f + 3);

test("the fifth proof cut is welded on its phased pins and exact reverse carrier triangles", () => {
  const oldCap = fifth.distal;
  assert.ok(oldCap.kind === "proof-cap");
  assert.equal(bud.sourceStalkId, fifth.sourceStem.id);
  assert.equal(bud.sourceClusterId, fifth.sourceTip.id);
  assert.equal(distal.kind, "weld");
  assert.equal(distal.fromOwner, oldCap.fromOwner);
  assert.equal(distal.toOwner, receptacle);
  assert.deepEqual(distal.rimVertexIds, oldCap.rimVertexIds);
  assert.deepEqual(bud.mount, prior.ports.fifth.rim);
  assert.deepEqual(
    retiredProofCap.faceIds,
    oldCap.edgeFaces.map((e) => e.toFaceId),
  );
  assert.equal(retiredProofCap.centerVertexId, oldCap.centerVertexId);
  assert.ok(!mesh.vertexIds.includes(retiredProofCap.centerVertexId));
  assert.ok(retiredProofCap.faceIds.every((id) => !faceById.has(id)));

  const prev = prior.upperCyme.branches[0].rings[15].ring;
  assert.equal(distal.edgeFaces.length, bud.mount.length);
  for (const [k, { fromFaceId, toFaceId }] of distal.edgeFaces.entries()) {
    const a = bud.mount[k],
      b = bud.mount[(k + 1) % bud.mount.length],
      q = (k + 10) % bud.mount.length;
    const from = faceById.get(fromFaceId)!;
    const to = faceById.get(toFaceId)!;
    assert.equal(distal.rimVertexIds[k], stalk + "/v/upper/16/" + q);
    assert.equal(fromFaceId, stalk + "/f/wall/16/" + q + "/b");
    assert.equal(fromFaceId, oldCap.edgeFaces[k].fromFaceId);
    assert.equal(mesh.faceOwners[from], stalk);
    assert.deepEqual(Array.from(tri(mesh, from)), [prev[q], b, a]);
    assert.deepEqual(tri(mesh, from), tri(prior, from));
    assert.equal(toFaceId, receptacle + "/f/neck/" + 2 * k);
    assert.equal(mesh.faceOwners[to], receptacle);
    assert.deepEqual(Array.from(tri(mesh, to).subarray(0, 2)), [a, b]);
    assert.equal(prior.faceIds[to], retiredProofCap.faceIds[k]);
  }
});

test("all retained geometry and the fourth weld survive the fifth cap replacement", () => {
  const { fifth: oldCap, ...otherPorts } = prior.ports;
  assert.deepEqual(mesh.ports, otherPorts);
  assert.deepEqual(mesh.fourthPerianth, prior.fourthPerianth);
  const cut = new Set(retiredProofCap.faceIds);
  for (const [f, id] of prior.faceIds.entries()) {
    if (cut.has(id)) continue;
    assert.equal(mesh.faceIds[f], id);
    assert.equal(mesh.faceOwners[f], prior.faceOwners[f]);
    assert.deepEqual(tri(mesh, f), tri(prior, f));
  }
  for (const [v, id] of prior.vertexIds.entries()) {
    if (v === oldCap.center) continue;
    assert.equal(mesh.vertexIds[v], id);
    assert.equal(mesh.vertexOwners[v], prior.vertexOwners[v]);
    for (let j = 3 * v; j < 3 * v + 3; j++) {
      assert.equal(mesh.referencePosition[j], prior.referencePosition[j]);
      assert.equal(mesh.position[j], prior.position[j]);
    }
  }
  assert.deepEqual(prior, before);
});

test("only the original outer-calyx stage is installed, with its recessed chamber floor", () => {
  const composite = buildBorageFifthYoungCalyx();
  const sourceFaces = new Map<string, number>();
  for (const [f, id] of composite.faceIds.entries())
    if (id.startsWith(cluster)) sourceFaces.set(id, f);
  const owners = new Set<string>();
  for (const [f, id] of mesh.faceIds.entries()) {
    if (!id.startsWith(cluster)) continue;
    const source = sourceFaces.get(id);
    assert.notEqual(source, undefined, id);
    assert.equal(mesh.faceOwners[f], composite.faceOwners[source!]);
    owners.add(mesh.faceOwners[f]);
    const actual = tri(mesh, f);
    const expected = tri(composite, source!);
    for (const [k, v] of actual.entries()) {
      const u = expected[k];
      assert.equal(mesh.vertexIds[v], composite.vertexIds[u]);
      for (let j = 0; j < 3; j++) {
        assert.equal(
          mesh.referencePosition[3 * v + j],
          composite.referencePosition[3 * u + j],
        );
        assert.equal(mesh.position[3 * v + j], composite.position[3 * u + j]);
      }
    }
    sourceFaces.delete(id);
  }
  assert.equal(sourceFaces.size, 0);
  const floor = receptacle + "/chamber-floor";
  assert.deepEqual(
    owners,
    new Set([receptacle, cluster + "calyx", receptacle + "/lining", floor]),
  );
  assert.equal(chamberFloor.kind, "chamber-floor");
  assert.equal(chamberFloor.centerVertexId, floor + "/v/center");
  assert.equal(bud.floor.center, prior.ports.fifth.center);
  assert.deepEqual(
    chamberFloor.rimVertexIds,
    bud.floor.rim.map((v) => mesh.vertexIds[v]),
  );
  for (const [k, a] of bud.floor.rim.entries()) {
    const b = bud.floor.rim[(k + 1) % bud.floor.rim.length];
    const f = faceById.get(floor + "/f/fan/" + k)!;
    assert.deepEqual(Array.from(tri(mesh, f)), [bud.floor.center, a, b]);
  }
});

test("a substituted carrier corner is rejected even with the right rim edge and labels", () => {
  const changed = { ...prior, index: prior.index.slice() };
  const f = faceById.get(distal.edgeFaces[0].fromFaceId)!;
  const back = prior.upperCyme.branches[0].rings[15].ring;
  changed.index[3 * f] = back[11];
  assert.throws(
    () => buildBorageFifthDistalAssembly(changed),
    /fifth reverse mate/,
  );
});
