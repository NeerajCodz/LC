import assert from "node:assert/strict";
import test from "node:test";
import { buildBorageFourthDistalAndroeciumAssembly } from "../../src/borage/fourth-distal-androecium-assembly.mjs";
import { buildBorageFourthDistalFaucalScalesAssembly } from "../../src/borage/fourth-distal-faucal-scales-assembly.mjs";
import { buildBorageFourthMatureAndroecium } from "../../src/borage/fourth-mature-androecium/index.mjs";
import { graftFourthMatureFaucalScales } from "../../src/borage/fourth-mature-faucal-scales/index.mjs";

const { mesh: prior } = buildBorageFourthDistalAndroeciumAssembly();
const before = structuredClone(prior);
const { mesh, welds } = buildBorageFourthDistalFaucalScalesAssembly(prior);
const corolla = "borage-original/cluster/4/corolla/";
const tube = corolla + "tube";
const cups = corolla + "faucal-scale/";
const fifthFloor = "borage-original/cluster/5/receptacle/chamber-floor";
const slots = new Map(prior.faceIds.map((id, f) => [id, f]));
const joined = new Map(mesh.faceIds.map((id, f) => [id, f]));
const tri = (m: { index: Uint16Array }, f: number) =>
  m.index.subarray(3 * f, 3 * f + 3);
const hasEdge = (corners: Uint16Array, a: number, b: number) =>
  corners.some((v, i) => v === a && corners[(i + 1) % 3] === b);

test("the five scales retire only their twenty disks and meet thirty exact tube and petal mates", () => {
  assert.equal(welds.length, 5);
  const rimPins = new Set<number>();
  for (const [k, weld] of welds.entries()) {
    const { rim, owner } = mesh.fourthFaucalScales[k];
    const j = 8 + 16 * k;
    assert.equal(weld.toOwner, owner);
    assert.deepEqual(
      weld.rimVertexIds,
      [
        [4, j],
        [4, j - 1],
        [5, j - 1],
        [5, j],
        [5, j + 1],
        [4, j + 1],
      ].map(([r, i]) => tube + "/v/inner/" + r + "/" + i),
    );
    assert.deepEqual(
      weld.rimVertexIds,
      rim.map((v) => prior.vertexIds[v]),
    );
    for (const [i, id] of weld.retiredFaceIds.entries()) {
      assert.equal(id, tube + "/f/inner/5/" + (2 * j - 2 + i));
      const f = slots.get(id)!;
      assert.equal(mesh.faceIds[f], owner + "/f/top/1/" + i);
      assert.equal(mesh.faceOwners[f], owner);
      assert.ok(!joined.has(id));
    }
    assert.equal(weld.retiredFaceIds.length, 4);
    assert.equal(weld.edgeFaces.length, 6);
    for (const [
      i,
      { fromOwner, fromFaceId, toFaceId },
    ] of weld.edgeFaces.entries()) {
      const a = rim[i],
        b = rim[(i + 1) % rim.length];
      const from = slots.get(fromFaceId)!;
      const to = joined.get(toFaceId)!;
      if (i === 2 || i === 3) {
        assert.equal(fromOwner, corolla + "petal/" + k);
        assert.equal(fromFaceId, fromOwner + "/f/top/1/" + (i === 2 ? 4 : 6));
      } else assert.equal(fromOwner, tube);
      assert.equal(mesh.faceOwners[from], fromOwner);
      assert.equal(mesh.faceOwners[to], owner);
      assert.equal(mesh.vertexOwners[a], tube);
      assert.deepEqual(tri(mesh, from), tri(prior, from));
      assert.ok(hasEdge(tri(mesh, from), b, a));
      assert.ok(hasEdge(tri(mesh, to), a, b));
      rimPins.add(a);
    }
  }
  assert.equal(rimPins.size, 30);
});

test("the scale faces match the authored original by stable ID while all prior joins survive", () => {
  const canonical = buildBorageFourthMatureAndroecium();
  const original = graftFourthMatureFaucalScales(canonical);
  function cupFaces(m: typeof mesh | typeof original) {
    const signature = (f: number) => ({
      owner: m.faceOwners[f],
      corners: Array.from(tri(m, f), (v) => ({
        id: m.vertexIds[v],
        owner: m.vertexOwners[v],
        reference: m.referencePosition.subarray(3 * v, 3 * v + 3),
        point: m.position.subarray(3 * v, 3 * v + 3),
      })),
    });
    const faces = new Map<string, ReturnType<typeof signature>>();
    for (const [f, id] of m.faceIds.entries())
      if (id.startsWith(cups)) faces.set(id, signature(f));
    assert.equal(faces.size, 1930);
    return faces;
  }
  assert.deepEqual(cupFaces(mesh), cupFaces(original));
  const retired = new Set(welds.flatMap((w) => w.retiredFaceIds));
  for (const [f, id] of prior.faceIds.entries()) {
    if (retired.has(id)) continue;
    assert.equal(mesh.faceIds[f], id);
    assert.equal(mesh.faceOwners[f], prior.faceOwners[f]);
    for (let i = 0; i < 3; i++)
      assert.equal(mesh.index[3 * f + i], prior.index[3 * f + i]);
  }
  for (const field of [
    "vertexIds",
    "vertexOwners",
    "position",
    "referencePosition",
  ] as const)
    assert.deepEqual(mesh[field].slice(0, prior[field].length), prior[field]);
  assert.deepEqual(mesh.fourthPerianth, prior.fourthPerianth);
  assert.deepEqual(mesh.fourthGynoecium, prior.fourthGynoecium);
  assert.deepEqual(mesh.fourthAndroecium, prior.fourthAndroecium);
  assert.deepEqual(mesh.youngBudFifth, prior.youngBudFifth);
  assert.deepEqual(mesh.fifthIncludedCorolla, prior.fifthIncludedCorolla);
  assert.deepEqual(mesh.ports, prior.ports);
  assert.ok(!("fifth" in mesh.ports));
  assert.equal(
    mesh.vertexIds[mesh.ports.sixth.center],
    "borage-preview/stalk/6/v/cap/young",
  );
  assert.deepEqual(prior, before);

  const untracked = { ...canonical };
  Reflect.deleteProperty(untracked, "thirdFaucalScales");
  assert.throws(
    () => graftFourthMatureFaucalScales(untracked),
    /stale third throat/,
  );
});

test("a row-five disk follows its stable slot across a move beside the fifth chamber floor", () => {
  const moved = structuredClone(prior);
  const cut = slots.get(welds[0].retiredFaceIds[0])!;
  const kept = slots.get(fifthFloor + "/f/fan/0")!;
  for (const field of ["faceIds", "faceOwners"] as const)
    [moved[field][cut], moved[field][kept]] = [
      moved[field][kept],
      moved[field][cut],
    ];
  moved.index.set(tri(prior, cut), 3 * kept);
  moved.index.set(tri(prior, kept), 3 * cut);
  const result = buildBorageFourthDistalFaucalScalesAssembly(moved);
  assert.deepEqual(result.welds, welds);
  assert.equal(result.mesh.faceIds[cut], prior.faceIds[kept]);
  assert.deepEqual(tri(result.mesh, cut), tri(prior, kept));
  assert.equal(result.mesh.faceIds[kept], mesh.faceIds[cut]);
});

test("matching geometry is not enough for a counterfeit scale disk or petal mate", () => {
  const f = slots.get(welds[0].retiredFaceIds[0])!;
  const foreign = { ...prior, faceOwners: prior.faceOwners.slice() };
  foreign.faceOwners[f] = fifthFloor;
  assert.throws(
    () => buildBorageFourthDistalFaucalScalesAssembly(foreign),
    /faucal disk/,
  );

  const g = slots.get(welds[0].edgeFaces[2].fromFaceId)!;
  const imitation = { ...prior, faceIds: prior.faceIds.slice() };
  imitation.faceIds[g] += "/fake";
  assert.throws(
    () => buildBorageFourthDistalFaucalScalesAssembly(imitation),
    /retained rim mate/,
  );
});
