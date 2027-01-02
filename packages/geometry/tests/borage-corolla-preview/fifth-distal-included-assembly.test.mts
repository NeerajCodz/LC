import assert from "node:assert/strict";
import test from "node:test";
import { buildBorageFifthDistalAssembly } from "../../src/borage/fifth-distal-assembly.mjs";
import { buildBorageFifthDistalIncludedAssembly } from "../../src/borage/fifth-distal-included-assembly.mjs";
import { buildBorageFifthYoungIncludedCorolla } from "../../src/borage/fifth-young-included-corolla/index.mjs";

const stage = buildBorageFifthDistalAssembly();
const prior = stage.mesh;
const before = structuredClone(prior);
const { mesh, seams } = buildBorageFifthDistalIncludedAssembly(prior);
const { youngBudFifth: bud, fifthIncludedCorolla: included } = mesh;
const prefix = "borage-original/cluster/5/";
const lining = prefix + "receptacle/lining";
const floor = prefix + "receptacle/chamber-floor";
const corolla = prefix + "young-corolla/";
const faces = new Map(prior.faceIds.map((id, f) => [id, f]));
const tri = (m: { index: Uint16Array }, f: number) =>
  m.index.subarray(3 * f, 3 * f + 3);
const diagonals = new Set([0, 3, 4, 8, 9, 13, 14, 17, 18, 19, 22, 23]);

test("the two included seams use literal lining pins, opposite sides, and their specific retired faces", () => {
  assert.equal(included.sourceClusterId, bud.sourceClusterId);
  assert.deepEqual(included.mount.outer, prior.youngBudFifth.inner[20]);
  assert.deepEqual(included.mount.inner, prior.youngBudFifth.inner[21]);
  assert.equal(seams.outer.edgeFaces.length, 24);
  assert.equal(seams.inner.edgeFaces.length, 24);
  const [q, a, b] = bud.inner.slice(19);
  for (let k = 0; k < 24; k++) {
    const j = (k + 1) % 24;
    const outer = seams.outer.edgeFaces[k];
    const inner = seams.inner.edgeFaces[k];
    const cutA = faces.get(outer.retiredFaceId)!;
    const cutB = faces.get(inner.retiredFaceId)!;
    const keptA = faces.get(outer.fromFaceId)!;
    const keptB = faces.get(inner.fromFaceId)!;
    const ac = diagonals.has(k);
    assert.equal(seams.outer.rimVertexIds[k], lining + "/v/inner/20/" + k);
    assert.equal(seams.inner.rimVertexIds[k], lining + "/v/inner/21/" + k);
    assert.equal(outer.retiredFaceId, lining + "/f/inner/21/" + 2 * k);
    assert.equal(inner.retiredFaceId, lining + "/f/inner/21/" + (2 * k + 1));
    assert.deepEqual(
      Array.from(tri(prior, cutA)),
      ac ? [a[k], a[j], b[j]] : [a[k], a[j], b[k]],
    );
    assert.deepEqual(
      Array.from(tri(prior, cutB)),
      ac ? [a[k], b[j], b[k]] : [a[j], b[j], b[k]],
    );
    assert.equal(outer.fromFaceId, lining + "/f/inner/20/" + (2 * k + 1));
    assert.equal(inner.fromFaceId, floor + "/f/fan/" + k);
    assert.equal(mesh.faceIds[keptA], outer.fromFaceId);
    assert.equal(mesh.faceIds[keptB], inner.fromFaceId);
    assert.equal(mesh.faceOwners[keptA], seams.outer.fromOwner);
    assert.equal(mesh.faceOwners[keptB], seams.inner.fromOwner);
    assert.deepEqual(Array.from(tri(mesh, keptA)), [q[ac ? k : j], a[j], a[k]]);
    assert.deepEqual(Array.from(tri(mesh, keptB)), [
      bud.floor.center,
      b[k],
      b[j],
    ]);
    assert.equal(outer.toFaceId, corolla + "outer/f/band/0/" + 2 * k);
    assert.equal(inner.toFaceId, corolla + "return/f/seat/" + (2 * k + 1));
    assert.equal(mesh.faceIds[cutA], outer.toFaceId);
    assert.equal(mesh.faceIds[cutB], inner.toFaceId);
    assert.equal(mesh.faceOwners[cutA], seams.outer.toOwner);
    assert.equal(mesh.faceOwners[cutB], seams.inner.toOwner);
    assert.deepEqual(Array.from(tri(mesh, cutA).subarray(0, 2)), [a[k], a[j]]);
    assert.deepEqual(Array.from(tri(mesh, cutB).subarray(1)), [b[j], b[k]]);
  }
});

test("only the annulus changes; the chamber floor and earlier welds and caps remain", () => {
  const retired = new Set(
    [seams.outer, seams.inner].flatMap((seam) =>
      seam.edgeFaces.map((edge) => edge.retiredFaceId),
    ),
  );
  assert.equal(retired.size, 48);
  assert.ok(mesh.faceIds.every((id) => !retired.has(id)));
  const n = prior.vertexIds.length;
  assert.deepEqual(mesh.vertexIds.slice(0, n), prior.vertexIds);
  assert.deepEqual(mesh.vertexOwners.slice(0, n), prior.vertexOwners);
  assert.deepEqual(
    mesh.referencePosition.subarray(0, 3 * n),
    prior.referencePosition,
  );
  assert.deepEqual(mesh.position.subarray(0, 3 * n), prior.position);
  for (const [f, id] of prior.faceIds.entries()) {
    if (retired.has(id)) continue;
    assert.equal(mesh.faceIds[f], id);
    assert.equal(mesh.faceOwners[f], prior.faceOwners[f]);
    for (let k = 0; k < 3; k++)
      assert.equal(mesh.index[3 * f + k], prior.index[3 * f + k]);
  }
  assert.deepEqual(mesh.youngBudFifth, prior.youngBudFifth);
  assert.equal(
    mesh.vertexIds[bud.floor.center],
    stage.chamberFloor.centerVertexId,
  );
  assert.deepEqual(seams.inner.rimVertexIds, stage.chamberFloor.rimVertexIds);
  assert.deepEqual(mesh.fourthPerianth, prior.fourthPerianth);
  assert.deepEqual(mesh.ports, prior.ports);
  assert.equal(
    mesh.vertexIds[mesh.ports.sixth.center],
    "borage-preview/stalk/6/v/cap/young",
  );
  assert.deepEqual(prior, before);
});

test("the authored included geometry is identical on the local and original composite hosts", () => {
  const source = buildBorageFifthYoungIncludedCorolla();
  const sourceFaces = new Map<string, number>();
  for (const [f, id] of source.faceIds.entries())
    if (id.startsWith(corolla)) sourceFaces.set(id, f);
  const n = prior.vertexIds.length;
  assert.ok(mesh.vertexOwners.slice(n).every((id) => id.startsWith(corolla)));
  assert.ok(
    mesh.faceOwners
      .slice(prior.faceIds.length)
      .every((id) => id.startsWith(corolla)),
  );
  for (const [f, id] of mesh.faceIds.entries()) {
    if (!id.startsWith(corolla)) continue;
    const g = sourceFaces.get(id);
    assert.notEqual(g, undefined, id);
    assert.equal(mesh.faceOwners[f], source.faceOwners[g!]);
    const expected = tri(source, g!);
    for (const [k, v] of tri(mesh, f).entries()) {
      const w = expected[k];
      assert.equal(mesh.vertexIds[v], source.vertexIds[w]);
      assert.equal(mesh.vertexOwners[v], source.vertexOwners[w]);
      for (let j = 0; j < 3; j++) {
        assert.equal(
          mesh.referencePosition[3 * v + j],
          source.referencePosition[3 * w + j],
        );
        assert.equal(mesh.position[3 * v + j], source.position[3 * w + j]);
      }
    }
    sourceFaces.delete(id);
  }
  assert.equal(sourceFaces.size, 0);
});

test("matching labels and directed edges cannot substitute a lining or floor mate", () => {
  const outer = { ...prior, index: prior.index.slice() };
  const f = faces.get(seams.outer.edgeFaces[0].fromFaceId)!;
  outer.index[3 * f] = bud.inner[19][2];
  assert.throws(
    () => buildBorageFifthDistalIncludedAssembly(outer),
    /fifth outer reverse mate/,
  );

  const inner = { ...prior, index: prior.index.slice() };
  const g = faces.get(seams.inner.edgeFaces[0].fromFaceId)!;
  inner.index[3 * g] = prior.ports.sixth.center;
  assert.throws(
    () => buildBorageFifthDistalIncludedAssembly(inner),
    /fifth inner reverse mate or floor/,
  );
});
