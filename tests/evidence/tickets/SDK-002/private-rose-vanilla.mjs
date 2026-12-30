import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { evaluateRose } from "@lc/species/rose";
import { createRoseStudyHost } from "@lc/three/rose";
import { BufferGeometry, Group, Mesh, REVISION, Scene, Vector3 } from "three";

const seed = 1234;
const blooms = [0, 0.5, 1];
const roleCounts = {
  stem: 1,
  rachis: 3,
  leaflet: 15,
  collar: 1,
  petal: 42,
  sepal: 5,
};
const parentRoles = {
  stem: null,
  rachis: "stem",
  leaflet: "rachis",
  collar: "stem",
  petal: "collar",
  sepal: "collar",
};
const organCount = Object.values(roleCounts).reduce(
  (total, count) => total + count,
  0,
);

function anatomyOf(organs) {
  assert.equal(organs.length, organCount);
  const anatomy = new Map(
    organs.map(({ id, role, parent }) => [id, { role, parent }]),
  );
  assert.equal(anatomy.size, organCount, "organ IDs must be unique");
  return anatomy;
}

function checkEvaluations() {
  const studies = blooms.map((bloom) => evaluateRose({ seed, bloom }));
  const counts = {};
  const anatomy = anatomyOf(studies[0].graph.nodes);
  for (const [id, { parent, role }] of anatomy) {
    assert.ok(
      Object.hasOwn(parentRoles, role),
      `${id} has an unexpected role: ${role}`,
    );
    assert.equal(
      parent === null ? null : anatomy.get(parent)?.role,
      parentRoles[role],
      `${id} parent role`,
    );
    counts[role] = (counts[role] ?? 0) + 1;
  }
  assert.deepEqual(counts, roleCounts);

  let previousPetals;
  for (const [index, study] of studies.entries()) {
    const bloom = blooms[index];
    assert.equal(study.seed, seed);
    assert.equal(study.bloom, bloom);
    assert.deepEqual(
      anatomyOf(study.graph.nodes),
      anatomy,
      `anatomy at bloom ${bloom}`,
    );
    assert.deepEqual(
      anatomyOf(study.meshes),
      anatomy,
      `mesh anatomy at bloom ${bloom}`,
    );
    const petals = new Map(
      study.meshes
        .filter(({ role }) => role === "petal")
        .map(({ id, positions }) => [id, positions]),
    );
    if (previousPetals) {
      const moved = [...petals].some(([id, positions]) => {
        const previous = previousPetals.get(id);
        return (
          positions.length !== previous.length ||
          positions.some((value, i) => Math.abs(value - previous[i]) > 2e-8)
        );
      });
      assert.ok(
        moved,
        `bloom ${bloom} must differ from the preceding exact pose`,
      );
    }
    previousPetals = petals;
  }
  assert.throws(() => evaluateRose({ seed, bloom: 0.25 }));
  assert.throws(() => evaluateRose({ seed: seed + 1 }));
  return studies;
}

function checkMeshes(root, study) {
  assert.ok(
    root instanceof Group,
    "Rose root must come from the caller’s Three installation",
  );
  const meshes = new Map();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    assert.ok(
      !meshes.has(object.name),
      `duplicate Three organ: ${object.name}`,
    );
    meshes.set(object.name, object);
  });
  assert.equal(meshes.size, organCount);

  // Evaluation positions use the study frame; the host places vertices in organ-local frames.
  root.updateWorldMatrix(true, true);
  const point = new Vector3();
  for (const source of study.meshes) {
    const mesh = meshes.get(source.id);
    assert.ok(mesh, `missing Three organ: ${source.id}`);
    assert.equal(mesh.userData.role, source.role, `${source.id} role`);
    assert.equal(
      mesh.parent,
      source.parent === null ? root : meshes.get(source.parent),
      `${source.id} parent`,
    );
    const { geometry } = mesh;
    assert.ok(
      geometry instanceof BufferGeometry,
      `${source.id} must use native Three geometry`,
    );
    assert.deepEqual(
      geometry.getIndex()?.array,
      source.indices,
      `${source.id} indices`,
    );
    const position = geometry.getAttribute("position");
    assert.equal(position.itemSize, 3, `${source.id} position item size`);
    assert.equal(
      position.count * 3,
      source.positions.length,
      `${source.id} position count`,
    );
    for (let vertex = 0; vertex < position.count; vertex++) {
      const i = vertex * 3;
      point
        .fromBufferAttribute(position, vertex)
        .applyMatrix4(mesh.matrixWorld);
      const error = Math.max(
        Math.abs(point.x - source.positions[i]),
        Math.abs(point.y - source.positions[i + 1]),
        Math.abs(point.z - source.positions[i + 2]),
      );
      if (!(error <= 2e-8))
        assert.fail(
          `${source.id} vertex ${vertex} differs at bloom ${study.bloom}`,
        );
    }
  }
  return meshes;
}

function observePose(root, study, seenGeometries) {
  const snapshot = new Map();
  for (const [id, mesh] of checkMeshes(root, study)) {
    const { geometry } = mesh;
    assert.ok(
      !seenGeometries.has(geometry),
      `${id} reused geometry across organs, poses, or Rose instances`,
    );
    seenGeometries.add(geometry);
    const entry = { mesh, geometry, disposals: 0 };
    geometry.addEventListener("dispose", () => {
      entry.disposals++;
    });
    snapshot.set(id, entry);
  }
  return snapshot;
}

function checkDisposals(snapshot, count) {
  for (const [id, entry] of snapshot) {
    assert.equal(entry.disposals, count, `${id} geometry disposal count`);
  }
}

function checkUnchanged(root, study, snapshot) {
  const meshes = checkMeshes(root, study);
  for (const [id, entry] of snapshot) {
    assert.equal(meshes.get(id), entry.mesh, `${id} mesh was replaced`);
    assert.equal(
      entry.mesh.geometry,
      entry.geometry,
      `${id} geometry was replaced`,
    );
  }
  checkDisposals(snapshot, 0);
}

export function runPrivateRoseVanillaProbe() {
  const [closed, halfway, open] = checkEvaluations();
  const deniedExports = [
    "@lc/species",
    "@lc/species/src/rose/index.mjs",
    "@lc/three",
    "@lc/three/src/rose/study-host.mts",
  ];
  for (const specifier of deniedExports) {
    assert.throws(
      () => import.meta.resolve(specifier),
      { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" },
      specifier,
    );
  }
  const absentPackages = [
    "@lc/react/rose",
    "@react-three/fiber",
    "react",
    "next",
  ];
  for (const specifier of absentPackages) {
    assert.throws(
      () => import.meta.resolve(specifier),
      { code: "ERR_MODULE_NOT_FOUND" },
      specifier,
    );
  }

  const first = createRoseStudyHost({ seed, bloom: 0 });
  const second = createRoseStudyHost();
  const firstRoot = first.root;
  const secondRoot = second.root;
  const firstScene = new Scene();
  const secondScene = new Scene();
  assert.notEqual(firstRoot, secondRoot);
  assert.equal(firstRoot.parent, null);
  assert.equal(secondRoot.parent, null);
  first.attach(firstScene);
  second.attach(secondScene);
  assert.equal(firstRoot.parent, firstScene);
  assert.equal(secondRoot.parent, secondScene);

  const seenGeometries = new Set();
  const firstClosed = observePose(firstRoot, closed, seenGeometries);
  const secondOpen = observePose(secondRoot, open, seenGeometries);

  first.setBloom(0.5);
  assert.equal(first.root, firstRoot);
  assert.equal(firstRoot.parent, firstScene);
  checkDisposals(firstClosed, 1);
  const firstHalfway = observePose(firstRoot, halfway, seenGeometries);
  checkUnchanged(secondRoot, open, secondOpen);

  assert.throws(() => first.setBloom(0.25), RangeError);
  assert.equal(first.root, firstRoot);
  assert.equal(firstRoot.parent, firstScene);
  checkUnchanged(firstRoot, halfway, firstHalfway);
  checkUnchanged(secondRoot, open, secondOpen);

  firstRoot.removeFromParent();
  assert.equal(firstRoot.parent, null);
  assert.ok(!firstScene.children.includes(firstRoot));
  checkUnchanged(firstRoot, halfway, firstHalfway);
  first.attach(secondScene);
  assert.equal(firstRoot.parent, secondScene);
  checkUnchanged(firstRoot, halfway, firstHalfway);

  first.setBloom(1);
  assert.equal(first.root, firstRoot);
  assert.equal(firstRoot.parent, secondScene);
  checkDisposals(firstHalfway, 1);
  const firstOpen = observePose(firstRoot, open, seenGeometries);
  checkUnchanged(secondRoot, open, secondOpen);
  first.setBloom(1);
  checkUnchanged(firstRoot, open, firstOpen);

  second.setBloom(0);
  assert.equal(second.root, secondRoot);
  assert.equal(secondRoot.parent, secondScene);
  checkDisposals(secondOpen, 1);
  const secondClosed = observePose(secondRoot, closed, seenGeometries);
  checkUnchanged(firstRoot, open, firstOpen);

  first.dispose();
  assert.equal(firstRoot.parent, null);
  assert.equal(secondRoot.parent, secondScene);
  checkDisposals(firstOpen, 1);
  checkUnchanged(secondRoot, closed, secondClosed);
  second.dispose();
  assert.equal(secondRoot.parent, null);
  assert.equal(secondScene.children.length, 0);
  for (const snapshot of [
    firstClosed,
    firstHalfway,
    firstOpen,
    secondOpen,
    secondClosed,
  ]) {
    checkDisposals(snapshot, 1);
  }

  return {
    seed,
    blooms,
    roseInstances: 2,
    organCount,
    roleCounts,
    disposedGeometries: seenGeometries.size,
    deniedExports,
    absentPackages,
    threeRevision: REVISION,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  console.log(JSON.stringify(runPrivateRoseVanillaProbe()));
}
