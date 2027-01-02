import assert from "node:assert/strict";
import test from "node:test";
import { buildBorageFourthDistalAndroeciumAssembly } from "../../src/borage/fourth-distal-androecium-assembly.mjs";
import { buildBorageFourthDistalGynoeciumAssembly } from "../../src/borage/fourth-distal-gynoecium-assembly.mjs";
import { buildBorageFourthMatureAndroecium } from "../../src/borage/fourth-mature-androecium/index.mjs";

const prior = buildBorageFourthDistalGynoeciumAssembly().mesh;
const before = structuredClone(prior);
const { mesh, welds } = buildBorageFourthDistalAndroeciumAssembly(prior);
const tube = "borage-original/cluster/4/corolla/tube";
const stamen = "borage-original/cluster/4/androecium/stamen/";
const fifthFloor = "borage-original/cluster/5/receptacle/chamber-floor";
const faces = new Map(prior.faceIds.map((id, f) => [id, f]));
const joined = new Map(mesh.faceIds.map((id, f) => [id, f]));
const tri = (m: { index: Uint16Array }, f: number) =>
  m.index.subarray(3 * f, 3 * f + 3);
const hasEdge = (corners: Uint16Array, a: number, b: number) =>
  corners.some((v, k) => v === a && corners[(k + 1) % 3] === b);

const retired = new Set(
  Array.from({ length: 5 }, (_, k) =>
    Array.from(
      { length: 4 },
      (_, j) => tube + "/f/inner/3/" + ((32 * k + 158 + j) % 160),
    ),
  ).flat(),
);

test("five fourth filaments share only the thirty directed tube edges of the twenty membrane cuts", () => {
  const roots = mesh.fourthAndroecium.stamens;
  assert.equal(welds.length, 5);
  assert.deepEqual(
    new Set(welds.flatMap((weld) => weld.retiredFaceIds)),
    retired,
  );
  assert.ok(mesh.faceIds.every((id) => !retired.has(id)));
  const pins = new Set<number>();
  for (const [k, weld] of welds.entries()) {
    const { rim, filamentOwner } = roots[k];
    assert.equal(weld.kind, "weld");
    assert.equal(weld.fromOwner, tube);
    assert.equal(weld.toOwner, filamentOwner);
    assert.equal(weld.edgeFaces.length, 6);
    assert.deepEqual(
      weld.rimVertexIds,
      rim.map((i) => prior.vertexIds[i]),
    );
    for (const [j, { fromFaceId, toFaceId }] of weld.edgeFaces.entries()) {
      const a = rim[j];
      const b = rim[(j + 1) % 6];
      const from = faces.get(fromFaceId)!;
      const to = joined.get(toFaceId)!;
      assert.equal(mesh.vertexOwners[a], tube);
      assert.equal(mesh.faceOwners[from], tube);
      assert.equal(mesh.faceOwners[to], filamentOwner);
      assert.equal(toFaceId, filamentOwner + "/f/return/0/" + 2 * j);
      assert.deepEqual(tri(mesh, from), tri(prior, from));
      assert.ok(hasEdge(tri(mesh, from), b, a));
      assert.ok(hasEdge(tri(mesh, to), a, b));
      pins.add(a);
    }
  }
  assert.equal(pins.size, 30);
});

test("the authored organ geometry is identical by stable ID on the retained fifth and fourth-gynoecium host", () => {
  const original = buildBorageFourthMatureAndroecium();
  function organFaces(m: typeof mesh | typeof original) {
    const face = (f: number) => ({
      owner: m.faceOwners[f],
      corners: Array.from(tri(m, f), (v) => ({
        id: m.vertexIds[v],
        owner: m.vertexOwners[v],
        reference: m.referencePosition.subarray(3 * v, 3 * v + 3),
        point: m.position.subarray(3 * v, 3 * v + 3),
      })),
    });
    const result = new Map<string, ReturnType<typeof face>>();
    for (const [f, id] of m.faceIds.entries())
      if (id.startsWith(stamen)) result.set(id, face(f));
    assert.equal(result.size, 3690);
    return result;
  }
  assert.deepEqual(organFaces(mesh), organFaces(original));
});

test("every prior stream and floor, lining, and capped-tip join survives outside the exact cuts", () => {
  for (const [f, id] of prior.faceIds.entries()) {
    if (retired.has(id)) {
      assert.ok(mesh.faceOwners[f].startsWith(stamen));
      continue;
    }
    assert.equal(mesh.faceIds[f], id);
    assert.equal(mesh.faceOwners[f], prior.faceOwners[f]);
    for (let k = 0; k < 3; k++)
      assert.equal(mesh.index[3 * f + k], prior.index[3 * f + k]);
  }
  for (const field of [
    "vertexIds",
    "vertexOwners",
    "referencePosition",
    "position",
  ] as const)
    assert.deepEqual(mesh[field].slice(0, prior[field].length), prior[field]);
  for (const field of ["vertexOwners", "faceOwners"] as const)
    assert.ok(
      mesh[field]
        .slice(prior[field].length)
        .every((id) => id.startsWith(stamen)),
    );
  assert.deepEqual(mesh.fourthPerianth, prior.fourthPerianth);
  assert.deepEqual(mesh.fourthGynoecium, prior.fourthGynoecium);
  assert.deepEqual(mesh.youngBudFifth, prior.youngBudFifth);
  assert.deepEqual(mesh.fifthIncludedCorolla, prior.fifthIncludedCorolla);
  assert.deepEqual(mesh.upperCyme, prior.upperCyme);
  assert.deepEqual(mesh.ports, prior.ports);
  assert.deepEqual(prior, before);
});

test("a moved cut still retires its membrane without consuming the fifth seam witness", () => {
  const moved = structuredClone(prior);
  const cut = faces.get(welds[0].retiredFaceIds[0])!;
  const keptId = fifthFloor + "/f/fan/0";
  const kept = faces.get(keptId)!;
  for (const field of ["faceIds", "faceOwners"] as const)
    [moved[field][cut], moved[field][kept]] = [
      moved[field][kept],
      moved[field][cut],
    ];
  moved.index.set(tri(prior, cut), 3 * kept);
  moved.index.set(tri(prior, kept), 3 * cut);

  const result = buildBorageFourthDistalAndroeciumAssembly(moved);
  assert.deepEqual(result.welds, welds);
  assert.equal(result.mesh.faceIds[cut], keptId);
  assert.deepEqual(tri(result.mesh, cut), tri(prior, kept));
  assert.equal(result.mesh.faceIds[kept], mesh.faceIds[cut]);
});

test("same vertices do not admit a foreign owner or a lookalike retained wall face", () => {
  const cut = faces.get(welds[0].retiredFaceIds[0])!;
  const foreign = { ...prior, faceOwners: prior.faceOwners.slice() };
  foreign.faceOwners[cut] = fifthFloor;
  assert.throws(
    () => buildBorageFourthDistalAndroeciumAssembly(foreign),
    /membrane/,
  );

  const from = faces.get(welds[0].edgeFaces[0].fromFaceId)!;
  const imitation = { ...prior, faceIds: prior.faceIds.slice() };
  imitation.faceIds[from] = tube + "/f/inner/2/160";
  assert.throws(
    () => buildBorageFourthDistalAndroeciumAssembly(imitation),
    /root weld identity/,
  );
});
