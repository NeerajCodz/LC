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
  type Object3D,
} from "three";

type Organ = Mesh<BufferGeometry, MeshStandardMaterial>;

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

function checkKey(root: Group, bloom: 0 | 0.5 | 1, offset: Vector3) {
  const sample = evaluateRose({ bloom });
  const organs = organMeshes(root);
  const bounds = new Box3();
  const point = new Vector3();
  const expected = new Vector3();
  root.updateWorldMatrix(true, true);
  for (const source of sample.meshes) {
    const organ = organs.get(source.id);
    assert.ok(organ, source.id);
    assert.equal(
      organ.parent,
      source.parent === null ? root : organs.get(source.parent),
    );
    assert.equal(organ.userData.role, source.role);
    expected.fromArray(source.anchor).add(offset);
    assert.ok(organ.getWorldPosition(point).distanceTo(expected) < 1e-12);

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
      expected.fromArray(source.positions, vertex * 3).add(offset);
      assert.ok(
        point.distanceTo(expected) < 2e-8,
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
    bounds.expandByPoint(point.fromArray(source.bounds.min).add(offset));
    bounds.expandByPoint(point.fromArray(source.bounds.max).add(offset));
  }
  const actualBounds = new Box3().setFromObject(root);
  assert.ok(actualBounds.min.distanceTo(bounds.min) < 2e-8);
  assert.ok(actualBounds.max.distanceTo(bounds.max) < 2e-8);
}

test("the private Three host switches authored scenes and owns only its own resources", () => {
  const host = createRoseStudyHost();
  const peer = createRoseStudyHost({ bloom: 1 });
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
    initial.material.addEventListener("dispose", () => materialDisposals++);
    peerStem.material.addEventListener("dispose", () => peerDisposals++);
    peerStem.geometry.addEventListener("dispose", () => peerDisposals++);

    assert.throws(() => host.setBloom(0.25), { name: "RoseStudyBloomError" });
    assert.equal(host.bloom, 1);
    assert.equal(host.root.children[0], initial);
    assert.ok(initialDisposals.every((count) => count() === 0));
    for (const bloom of [1, 0, 0.5] as const) {
      host.setBloom(bloom);
      assert.equal(host.bloom, bloom);
      checkKey(host.root, bloom, branch.position);
      const stem: Object3D = host.root.children[0];
      host.setBloom(bloom);
      assert.equal(host.root.children[0], stem);
    }
    assert.equal(host.root.parent, branch);
    assert.equal(initial.parent, null);
    assert.ok(initialDisposals.every((count) => count() === 1));
    assert.equal(materialDisposals, 0);

    const activeStem = host.root.children[0] as Organ;
    let activeDisposals = 0;
    activeStem.geometry.addEventListener("dispose", () => activeDisposals++);
    assert.equal(activeStem.material, initial.material);
    activeStem.geometry = peerStem.geometry;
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

test("the middle compound leaf view matches the installed root-space subtree at every pose", () => {
  const host = createRoseStudyHost({ bloom: 0 });
  const parent = new Group();
  parent.position.set(0.25, -0.5, 0.125);
  parent.rotation.set(0.2, -0.5, 0.1);
  parent.scale.set(0.7, 1.4, 2);

  try {
    host.attach(parent);
    const worldToRoot = new Matrix4();
    const organToRoot = new Matrix4();
    const bounds = new Box3();
    const point = new Vector3();
    const reported = new Vector3();
    let previous: typeof host.organView = null;

    for (const bloom of [0, 0.5, 1] as const) {
      host.setBloom(bloom);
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

      const rachis = host.root.getObjectByName("jvfkscr");
      assert.ok(rachis instanceof Mesh);
      assert.equal(rachis.children.length, 5);
      const subtree = [rachis, ...rachis.children];
      assert.deepEqual(
        view.organs,
        subtree.map(({ name, userData }) => ({ id: name, role: userData.role })),
      );

      host.root.updateWorldMatrix(true, true);
      worldToRoot.copy(host.root.matrixWorld).invert();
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

      host.setBloom(bloom);
      assert.equal(host.organView, view);
      previous = view;
    }

    assert.throws(() => host.setBloom(0.75), { name: "RoseStudyBloomError" });
    assert.equal(host.organView, previous);
  } finally {
    host.dispose();
  }
  assert.equal(host.organView, null);
});

test("the private Three host rejects alternate seeds and non-authored keys", () => {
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
});
