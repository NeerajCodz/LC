import assert from "node:assert/strict";
import test from "node:test";
import { buildBorageFifthDistalIncludedAssembly } from "../../src/borage/fifth-distal-included-assembly.mjs";
import { buildBorageFourthDistalAssembly } from "../../src/borage/fourth-distal-assembly.mjs";
import { buildBorageFourthDistalGynoeciumAssembly } from "../../src/borage/fourth-distal-gynoecium-assembly.mjs";
import { buildBorageFourthMatureGynoecium } from "../../src/borage/fourth-mature-gynoecium/index.mjs";

const fifth = buildBorageFifthDistalIncludedAssembly();
const prior = fifth.mesh;
const before = structuredClone(prior);
const { mesh, floorWeld, retiredProofFloor } =
  buildBorageFourthDistalGynoeciumAssembly(prior);
const { proofFloor } = prior.fourthPerianth;
const gyn = "borage-original/cluster/4/gynoecium";
const collar = gyn + "/collar";
const receptacle = "borage-original/cluster/4/receptacle";
const faces = new Map(prior.faceIds.map((id, f) => [id, f]));
const tri = (m: { index: Uint16Array }, f: number) =>
  Array.from(m.index.subarray(3 * f, 3 * f + 3));

test("the original proof floor becomes a gynoecium weld on its exact oriented pins", () => {
  const fourth = buildBorageFourthDistalAssembly();
  assert.equal(floorWeld.kind, "weld");
  assert.equal(floorWeld.fromOwner, receptacle);
  assert.equal(floorWeld.toOwner, collar);
  assert.equal(floorWeld.edgeFaces.length, 24);
  assert.deepEqual(floorWeld.rimVertexIds, fourth.proofFloor.rimVertexIds);
  assert.equal(
    retiredProofFloor.centerVertexId,
    fourth.proofFloor.centerVertexId,
  );
  assert.deepEqual(
    retiredProofFloor.faceIds,
    fourth.proofFloor.edgeFaces.map((edge) => edge.toFaceId),
  );
  assert.ok(!mesh.vertexIds.includes(retiredProofFloor.centerVertexId));
  assert.ok(!("proofFloor" in mesh.fourthPerianth));
  const organ = mesh.fourthGynoecium;
  assert.equal(organ.stigma.tip, proofFloor.center);
  assert.equal(mesh.vertexIds[organ.stigma.tip], gyn + "/stigma/v/tip");
  assert.deepEqual(organ.floorRim, proofFloor.rim);
  for (const [k, edge] of floorWeld.edgeFaces.entries()) {
    const { fromFaceId, toFaceId, retiredFaceId } = edge;
    const a = organ.floorRim[k];
    const b = organ.floorRim[(k + 1) % organ.floorRim.length];
    const from = faces.get(fromFaceId)!;
    const to = faces.get(retiredFaceId)!;
    assert.equal(mesh.vertexIds[a], floorWeld.rimVertexIds[k]);
    assert.equal(fromFaceId, fourth.proofFloor.edgeFaces[k].fromFaceId);
    assert.equal(retiredFaceId, fourth.proofFloor.edgeFaces[k].toFaceId);
    assert.equal(mesh.faceIds[from], fromFaceId);
    assert.equal(mesh.faceOwners[from], receptacle);
    const mate = tri(mesh, from);
    assert.deepEqual(mate, tri(prior, from));
    assert.ok(mate.some((v, j) => v === b && mate[(j + 1) % 3] === a));
    assert.deepEqual(tri(prior, to), [proofFloor.center, a, b]);
    assert.equal(toFaceId, collar + "/f/seam/" + k);
    assert.equal(mesh.faceIds[to], toFaceId);
    assert.equal(mesh.faceOwners[to], collar);
    assert.deepEqual(tri(mesh, to), [a, b, organ.collar[0][k]]);
  }
});

test("only the fourth floor changes; all prior weld faces, fifth lining and source frames survive", () => {
  const retired = new Set(retiredProofFloor.faceIds);
  assert.ok(mesh.faceIds.every((id) => !retired.has(id)));
  for (const [f, id] of prior.faceIds.entries()) {
    if (retired.has(id)) continue;
    assert.equal(mesh.faceIds[f], id);
    assert.equal(mesh.faceOwners[f], prior.faceOwners[f]);
    for (let k = 0; k < 3; k++)
      assert.equal(mesh.index[3 * f + k], prior.index[3 * f + k]);
  }
  for (const stream of [
    "vertexIds",
    "vertexOwners",
    "referencePosition",
    "position",
  ] as const) {
    const stride =
      stream === "position" || stream === "referencePosition" ? 3 : 1;
    const i = stride * proofFloor.center;
    assert.deepEqual(mesh[stream].slice(0, i), prior[stream].slice(0, i));
    assert.deepEqual(
      mesh[stream].slice(i + stride, prior[stream].length),
      prior[stream].slice(i + stride),
    );
  }
  const perianth = Object.fromEntries(
    Object.entries(prior.fourthPerianth).filter(
      ([key]) => key !== "proofFloor",
    ),
  );
  assert.deepEqual(mesh.fourthPerianth, perianth);
  assert.deepEqual(mesh.youngBudFifth, prior.youngBudFifth);
  assert.deepEqual(mesh.fifthIncludedCorolla, prior.fifthIncludedCorolla);
  assert.deepEqual(mesh.upperCyme, prior.upperCyme);
  assert.ok(!("fifth" in prior.ports));
  assert.deepEqual(mesh.ports, prior.ports);
  assert.equal(
    mesh.vertexIds[mesh.ports.sixth.center],
    "borage-preview/stalk/6/v/cap/young",
  );
  assert.deepEqual(prior, before);
});

test("the rooted fourth organ matches the authored original by identity, winding and both coordinates", () => {
  const source = buildBorageFourthMatureGynoecium();
  function organFaces(m: typeof source | typeof mesh) {
    const face = (f: number) => ({
      owner: m.faceOwners[f],
      corners: tri(m, f).map((v) => ({
        id: m.vertexIds[v],
        owner: m.vertexOwners[v],
        referencePosition: m.referencePosition.subarray(3 * v, 3 * v + 3),
        position: m.position.subarray(3 * v, 3 * v + 3),
      })),
    });
    const result = new Map<string, ReturnType<typeof face>>();
    for (const [f, id] of m.faceIds.entries())
      if (id.startsWith(gyn + "/")) result.set(id, face(f));
    return result;
  }
  assert.deepEqual(organFaces(mesh), organFaces(source));
});

test("stable face IDs track the actual cut slots even beside a moved fifth seam face", () => {
  const moved = structuredClone(prior);
  const cut = faces.get(retiredProofFloor.faceIds[0])!;
  const fifthId = fifth.seams.outer.edgeFaces[0].fromFaceId;
  const kept = faces.get(fifthId)!;
  for (const field of ["faceIds", "faceOwners"] as const)
    [moved[field][cut], moved[field][kept]] = [
      moved[field][kept],
      moved[field][cut],
    ];
  moved.index.set(tri(prior, cut), 3 * kept);
  moved.index.set(tri(prior, kept), 3 * cut);

  const next = buildBorageFourthDistalGynoeciumAssembly(moved);
  assert.deepEqual(next.floorWeld, floorWeld);
  assert.equal(next.mesh.faceIds[kept], floorWeld.edgeFaces[0].toFaceId);
  assert.equal(next.mesh.faceIds[cut], fifthId);
  assert.deepEqual(tri(next.mesh, cut), tri(prior, kept));
});

test("a correct bowl rim edge cannot substitute an unapproved face ID", () => {
  const moved = { ...prior, faceIds: prior.faceIds.slice() };
  const f = faces.get(floorWeld.edgeFaces[0].fromFaceId)!;
  moved.faceIds[f] = receptacle + "/f/imitation/0";
  assert.throws(
    () => buildBorageFourthDistalGynoeciumAssembly(moved),
    /wrong opposing bowl mate/,
  );
});

test("a retained port may not reference the fourth center consumed by the graft", () => {
  const aliased = {
    ...prior,
    ports: {
      ...prior.ports,
      sixth: { ...prior.ports.sixth, center: proofFloor.center },
    },
  };
  assert.throws(
    () => buildBorageFourthDistalGynoeciumAssembly(aliased),
    /retired fourth floor center used by another port/,
  );
});
