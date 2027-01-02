import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRose } from "@lc/species/rose";
import { createRoseStudyHost } from "@lc/three/rose";
import {
  Box3,
  Group,
  Matrix4,
  Mesh,
  Scene,
  Vector3,
  type BufferGeometry,
  type MeshStandardMaterial,
} from "three";

type Organ = Mesh<BufferGeometry, MeshStandardMaterial>;

const stemId = "vcavqwu";
const collarId = "hwlptqr";
const collarHeight = 0.238;

function organMeshes(root: Group) {
  const organs = new Map<string, Organ>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    assert.ok(!organs.has(object.name), `duplicate organ ${object.name}`);
    organs.set(object.name, object);
  });
  assert.equal(organs.size, 67);
  return organs;
}

function checkKey(
  root: Group,
  bloom: 0 | 0.5 | 1,
  shift: Vector3,
  rootToWorld: Matrix4,
) {
  const sample = evaluateRose({ bloom });
  const organs = organMeshes(root);
  const bounds = new Box3();
  const point = new Vector3();
  const expected = new Vector3();
  const worldToRoot = rootToWorld.clone().invert();
  for (const [id, y] of [[stemId, 0], [collarId, collarHeight]] as const) {
    point.setFromMatrixPosition(organs.get(id)!.matrixWorld).applyMatrix4(worldToRoot);
    assert.ok(
      point.distanceTo(expected.set(0, y, 0).add(shift)) < 1e-12,
      `${id} anchor at bloom ${bloom} with shift ${shift.y}: ${point.toArray()}`,
    );
  }
  for (const source of sample.meshes) {
    const organ = organs.get(source.id);
    assert.ok(organ, source.id);
    assert.equal(
      organ.parent,
      source.parent === null ? root : organs.get(source.parent),
    );
    assert.equal(organ.userData.role, source.role);
    expected.fromArray(source.anchor).add(shift).applyMatrix4(rootToWorld);
    assert.ok(point.setFromMatrixPosition(organ.matrixWorld).distanceTo(expected) < 1e-12, source.id);

    const geometry = organ.geometry;
    const position = geometry.getAttribute("position");
    assert.equal(position.count, source.positions.length / 3);
    for (const vertex of [
      0,
      Math.floor(position.count / 2),
      position.count - 1,
    ]) {
      point
        .fromBufferAttribute(position, vertex)
        .applyMatrix4(organ.matrixWorld);
      expected.fromArray(source.positions, vertex * 3).add(shift).applyMatrix4(rootToWorld);
      assert.ok(
        point.distanceTo(expected) < 5e-8,
        `${source.id} vertex ${vertex} at ${bloom}`,
      );
    }
    assert.deepEqual(geometry.getAttribute("normal").array, source.normals);
    assert.deepEqual(geometry.getAttribute("uv").array, source.uv);
    assert.deepEqual(geometry.index?.array, source.indices);
    assert.deepEqual(geometry.getAttribute("color")?.array, source.colors);
    assert.equal(organ.material.vertexColors, source.colors !== undefined);
    assert.deepEqual(
      organ.material.color.toArray(),
      source.colors ? [1, 1, 1] : sample.materials[source.material].base,
    );
    assert.deepEqual(geometry.morphAttributes, {});
    for (let i = 0; i < source.positions.length; i += 3) {
      bounds.expandByPoint(point.fromArray(source.positions, i).add(shift).applyMatrix4(rootToWorld));
    }
  }
  // Under a rotated, nonuniformly scaled parent, transforming each organ AABB
  // overstates its bounds. Compare the installed vertices in world space.
  const actualBounds = new Box3().setFromObject(root, true);
  assert.ok(actualBounds.min.distanceTo(bounds.min) < 5e-8);
  assert.ok(actualBounds.max.distanceTo(bounds.max) < 5e-8);
}

test("the head-origin Three host switches poses and disposes only its owned resources", () => {
  const host = createRoseStudyHost({ origin: "head" });
  const peer = createRoseStudyHost();
  try {
    const scene = new Scene();
    const branch = new Group();
    branch.position.set(0.25, -0.5, 0.125);
    scene.add(branch);
    host.attach(scene);
    peer.attach(scene);
    assert.ok(host.root instanceof Group);
    assert.equal(host.root.parent, scene);
    assert.notEqual(host.root, peer.root);
    host.attach(branch);
    assert.equal(host.root.parent, branch);
    assert.deepEqual(scene.children, [branch, peer.root]);
    assert.deepEqual(branch.children, [host.root]);
    assert.throws(() => host.attach(host.root.children[0]), RangeError);

    const initial = host.root.children[0] as Organ;
    const peerStem = peer.root.children[0] as Organ;
    const ownedMaterial = initial.material;
    assert.deepEqual(peerStem.position.toArray(), [0, 0, 0]);
    assert.equal(peer.bloom, 1);
    assert.notEqual(initial.geometry, peerStem.geometry);
    assert.notEqual(
      initial.geometry.getAttribute("position").array,
      peerStem.geometry.getAttribute("position").array,
    );
    assert.notEqual(initial.material, peerStem.material);
    const initialDisposals = [...organMeshes(host.root).values()].map(
      ({ geometry }) => {
        let count = 0;
        geometry.addEventListener("dispose", () => count++);
        return () => count;
      },
    );
    let materialDisposals = 0;
    let peerDisposals = 0;
    ownedMaterial.addEventListener("dispose", () => materialDisposals++);
    peerStem.material.addEventListener("dispose", () => peerDisposals++);
    peerStem.geometry.addEventListener("dispose", () => peerDisposals++);

    assert.throws(() => host.setBloom(0.25), { name: "RoseStudyBloomError" });
    assert.equal(host.bloom, 1);
    assert.equal(host.root.children[0], initial);
    assert.ok(initialDisposals.every((count) => count() === 0));
    initial.geometry = peerStem.geometry;
    initial.material = peerStem.material;
    host.setBloom(0);
    assert.equal(host.bloom, 0);
    assert.equal(peerDisposals, 0);
    assert.equal(host.root.parent, branch);
    assert.equal(initial.parent, null);
    assert.ok(initialDisposals.every((count) => count() === 1));
    assert.equal(materialDisposals, 0);

    const activeStem = host.root.children[0] as Organ;
    let activeDisposals = 0;
    activeStem.geometry.addEventListener("dispose", () => activeDisposals++);
    assert.equal(activeStem.material, ownedMaterial);
    activeStem.geometry = peerStem.geometry;
    activeStem.material = peerStem.material;
    host.dispose();
    host.dispose();
    assert.equal(host.root.parent, null);
    assert.deepEqual(host.root.children, []);
    assert.deepEqual(branch.children, []);
    assert.equal(activeDisposals, 1);
    assert.equal(materialDisposals, 1);
    assert.equal(peerDisposals, 0);
    assert.equal(peer.root.parent, scene);
    assert.equal(peer.root.children[0], peerStem);
    assert.equal(peer.bloom, 1);
    assert.throws(() => host.attach(scene), { name: "RoseStudyDisposedError" });
    assert.throws(() => host.setBloom(0.5), { name: "RoseStudyDisposedError" });
    assert.throws(() => host.bloom, { name: "RoseStudyDisposedError" });
  } finally {
    host.dispose();
    peer.dispose();
  }
});

function checkOrigin(origin: "rooted" | "head") {
  const host = createRoseStudyHost({ bloom: 0, origin });
  const { root } = host;
  const head = origin === "head";
  const shift = new Vector3(0, head ? -collarHeight : 0, 0);
  const parent = new Group();
  parent.position.set(head ? -0.4 : 0.25, -0.5, 0.125);
  parent.rotation.set(0.2, head ? 0.7 : -0.5, 0.1);
  parent.scale.set(0.7, head ? 0.6 : 1.4, 2);
  parent.updateMatrixWorld();
  const parentToWorld = parent.matrixWorld.clone();
  root.position.set(head ? -0.3 : 0.2, 0.125, -0.25);
  root.rotation.set(0.15, -0.24, head ? -0.4 : 0.3);
  root.scale.set(1.2, 0.8, 0.65);
  const rootToParent = new Matrix4().compose(root.position, root.quaternion, root.scale);
  const rootToWorld = new Matrix4().multiplyMatrices(parentToWorld, rootToParent);

  try {
    host.attach(parent);
    root.updateMatrix();
    assert.deepEqual(root.matrix.elements, rootToParent.elements);
    const worldToRoot = new Matrix4();
    const organToRoot = new Matrix4();
    const bounds = new Box3();
    const point = new Vector3();
    const reported = new Vector3();
    let previous: typeof host.organView = null;

    for (const bloom of [0, 0.5, 1] as const) {
      host.setBloom(bloom);
      assert.equal(host.bloom, bloom);
      assert.equal(root.parent, parent);
      root.updateWorldMatrix(true, true);
      assert.deepEqual(parent.matrixWorld.elements, parentToWorld.elements);
      assert.deepEqual(root.matrix.elements, rootToParent.elements);
      checkKey(root, bloom, shift, rootToWorld);

      const view = host.organView;
      assert.ok(view);
      assert.notEqual(view, previous);
      assert.equal(view.bloom, bloom);
      assert.equal(view.key, "middle-compound-leaf");
      for (const part of [
        view,
        view.bounds,
        view.bounds.min,
        view.bounds.max,
        view.insertion,
        view.insertion.point,
        view.organs,
        ...view.organs,
      ]) {
        assert.ok(Object.isFrozen(part));
      }

      const rachis = root.getObjectByName("jvfkscr");
      assert.ok(rachis instanceof Mesh);
      assert.equal(rachis.children.length, 5);
      const subtree = [rachis, ...rachis.children];
      assert.deepEqual(
        view.organs,
        subtree.map(({ name, userData }) => ({ id: name, role: userData.role })),
      );

      worldToRoot.copy(root.matrixWorld).invert();
      assert.equal(view.insertion.parentId, rachis.parent?.name);
      assert.ok(
        point.setFromMatrixPosition(organToRoot.multiplyMatrices(worldToRoot, rachis.matrixWorld))
          .distanceTo(reported.set(...view.insertion.point)) < 1e-12,
      );

      bounds.makeEmpty();
      for (const organ of subtree) {
        assert.ok(organ instanceof Mesh);
        organToRoot.multiplyMatrices(worldToRoot, organ.matrixWorld);
        const position = organ.geometry.getAttribute("position");
        for (let i = 0; i < position.count; i++) {
          bounds.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(organToRoot));
        }
      }
      assert.ok(reported.set(...view.bounds.min).distanceTo(bounds.min) < 2e-8);
      assert.ok(reported.set(...view.bounds.max).distanceTo(bounds.max) < 2e-8);

      const stem = root.getObjectByName(stemId);
      host.setBloom(bloom);
      assert.equal(root.getObjectByName(stemId), stem);
      assert.equal(host.organView, view);
      previous = view;
    }

    assert.throws(() => host.setBloom(0.75), { name: "RoseStudyBloomError" });
    assert.equal(host.organView, previous);
  } finally {
    host.dispose();
  }
  assert.equal(host.organView, null);
}

for (const origin of ["rooted", "head"] as const) {
  test(`the ${origin} Three host installs all authored keys and reports bounds and insertion in root space`, () => {
    checkOrigin(origin);
  });
}

test("the private Three host rejects alternate seeds, non-authored keys and unknown origins", () => {
  for (const seed of [0, 1234.1, NaN]) {
    assert.throws(() => createRoseStudyHost({ seed }), {
      name: "RoseStudySeedError",
    });
  }
  for (const bloom of [-1, 0.25, 0.75, 2, Infinity, NaN]) {
    assert.throws(() => createRoseStudyHost({ bloom }), {
      name: "RoseStudyBloomError",
    });
  }
  for (const origin of ["headOrigin", "", null, 0]) {
    assert.throws(() => createRoseStudyHost({ origin: origin as never }).dispose(), RangeError);
  }
});
