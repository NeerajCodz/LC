import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRose } from "../../packages/species/src/rose/index.mjs";
import { evaluateRoseHierarchy } from "../../packages/species/src/rose/hierarchy.mts";

const rootId = "vcavqwu";
const collarId = "hwlptqr";
const rachisIds = ["wyxlsqc", "jvfkscr", "bdvlksa"];
const xyz = [0, 1, 2];
const identity = [0, 0, 0, 1];

function traverse(root) {
  const visited = new Map();
  function visit(node, parent) {
    assert(!visited.has(node.id), "repeated child " + node.id);
    const world = parent
      ? xyz.map((k) => parent.world[k] + node.frame.translation[k])
      : [...node.frame.translation];
    const record = { node, parent: parent?.node.id ?? null, world };
    visited.set(node.id, record);
    for (const child of node.children) visit(child, record);
  }
  visit(root, null);
  return visited;
}

function bounding(positions) {
  const min = xyz.map((k) => positions[k]);
  const max = [...min];
  for (let i = 3; i < positions.length; i++) {
    const k = i % 3;
    min[k] = Math.min(min[k], positions[i]);
    max[k] = Math.max(max[k], positions[i]);
  }
  return { min, max };
}

function sameBytes(actual, source, id) {
  assert.equal(actual.constructor, source.constructor, id + " component type");
  assert.notEqual(actual.buffer, source.buffer, id + " storage");
  const bytes = (view) =>
    Buffer.from(view.buffer, view.byteOffset, view.byteLength);
  assert.equal(Buffer.compare(bytes(actual), bytes(source)), 0, id);
}

const ieee = new DataView(new ArrayBuffer(4));
function halfSpacing(value) {
  ieee.setFloat32(0, value, true);
  const biasedExponent = (ieee.getUint32(0, true) >>> 23) & 255;
  return 2 ** (Math.max(1, biasedExponent) - 127 - 24);
}

// Exact low part of a binary64 addition rounded to `sum`.
function tail(a, b, sum) {
  const highB = sum - a;
  return a - (sum - highB) + (b - highB);
}

function triangleNormal(positions, a, b, c) {
  const ux = positions[b] - positions[a];
  const uy = positions[b + 1] - positions[a + 1];
  const uz = positions[b + 2] - positions[a + 2];
  const vx = positions[c] - positions[a];
  const vy = positions[c + 1] - positions[a + 1];
  const vz = positions[c + 2] - positions[a + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

function checkHierarchy(scene, source) {
  assert.equal(scene.format, "lc-rose-study-hierarchy/1");
  assert.equal(scene.bloom, source.bloom);
  assert.equal(scene.seed, source.seed);
  assert.equal(scene.coordinateFrame, source.frame);
  assert.equal(scene.units, source.units);
  assert.equal(scene.root.id, rootId);
  const byId = traverse(scene.root);
  assert.equal(byId.size, 67);
  let edges = 0,
    leaves = 0,
    vertices = 0,
    faces = 0,
    error = 0,
    bound = 0;
  const original = new Map(source.graph.nodes.map((node) => [node.id, node]));
  const geometry = new Map(source.meshes.map((mesh) => [mesh.id, mesh]));
  for (const [id, { node, parent, world }] of byId) {
    const src = original.get(id),
      mesh = geometry.get(id);
    assert(src && mesh, "unknown organ " + id);
    assert.equal(parent, src.parent, "actual parent " + id);
    assert.equal(node.parent, parent, "recorded parent " + id);
    assert.equal(node.role, src.role, "graph role " + id);
    assert.deepEqual(node.frame.rotationXYZW, identity, "baked tilt " + id);
    assert.deepEqual(
      node.frame.translation,
      mesh.parentTranslation,
      "local frame " + id,
    );
    assert.deepEqual(node.attachment, src.attachment, "attachment " + id);
    assert.deepEqual(node.symmetry, src.symmetry, "symmetry " + id);
    assert.equal(node.lineage, src.lineage, "lineage " + id);
    const childIds = source.graph.nodes
      .filter((n) => n.parent === id)
      .map((n) => n.id)
      .sort();
    assert.deepEqual(
      node.children.map((child) => child.id),
      childIds,
      "child order " + id,
    );
    edges += childIds.length;
    leaves += Number(childIds.length === 0);
    const local = node.mesh;
    assert.equal(local.material, mesh.material, "material " + id);
    assert(local.positions instanceof Float32Array, "position format " + id);
    assert.equal(local.positions.length, mesh.positions.length);
    assert.notEqual(local.positions.buffer, mesh.positions.buffer);
    for (const key of ["indices", "normals", "uv"])
      sameBytes(local[key], mesh[key], key + " " + id);
    if (mesh.colors) sameBytes(local.colors, mesh.colors, "colors " + id);
    else assert(!Object.hasOwn(local, "colors"), "extra colors " + id);
    assert.deepEqual(
      local.bounds,
      bounding(local.positions),
      "local bounds " + id,
    );
    for (let i = 0; i < local.positions.length; i++) {
      const axis = i % 3,
        flat = mesh.positions[i],
        a = mesh.anchor[axis];
      const p = local.positions[i],
        path = world[axis],
        localDouble = flat - a;
      assert(
        Object.is(p, Math.fround(localDouble)),
        "local word " + id + ":" + i,
      );
      const rebuilt = path + p,
        d = path - a;
      const allowance =
        halfSpacing(p) +
        Math.abs(tail(flat, -a, localDouble)) +
        Math.abs(d) +
        Math.abs(tail(path, -a, d)) +
        Math.abs(tail(path, p, rebuilt));
      const drift = Math.abs(rebuilt - flat);
      assert(
        drift <= allowance * (1 + 8 * Number.EPSILON),
        "world bound " + id + ":" + i,
      );
      error = Math.max(error, drift);
      bound = Math.max(bound, allowance);
    }
    for (let i = 0; i < local.indices.length; i += 3) {
      const a = 3 * local.indices[i],
        b = 3 * local.indices[i + 1],
        c = 3 * local.indices[i + 2];
      const normal = triangleNormal(mesh.positions, a, b, c);
      const packed = triangleNormal(local.positions, a, b, c);
      assert(
        normal[0] * packed[0] + normal[1] * packed[1] + normal[2] * packed[2] >
          0,
        "changed face direction " + id + ":" + i / 3,
      );
    }
    vertices += local.positions.length / 3;
    faces += local.indices.length / 3;
  }
  assert.equal(edges, 66);
  assert.equal(leaves, 62);
  assert.equal(vertices, 205_096);
  assert.equal(faces, 409_840);
  return {
    bloom: scene.bloom,
    organs: byId.size,
    edges,
    leaves,
    vertices,
    faces,
    maxWorldComponentError: error,
    maxComponentBound: bound,
  };
}

for (const bloom of [0, 0.5, 1]) {
  test(
    "nested position words, bounds and unchanged attributes at " + bloom,
    () => {
      const scene = evaluateRoseHierarchy({ bloom });
      console.log(
        JSON.stringify(checkHierarchy(scene, evaluateRose({ bloom }))),
      );
    },
  );
}

test("translation follows the real branch and leaves all other branches still", () => {
  const scene = evaluateRoseHierarchy({ bloom: 0.5 });
  const before = traverse(scene.root);
  const delta = 1 / 512;
  const reports = [];
  for (const target of [collarId, ...rachisIds]) {
    const carrier = before.get(target).node;
    const original = carrier.frame.translation[0];
    carrier.frame.translation[0] += delta;
    const moved = traverse(scene.root);
    const descendants = new Set(traverse(carrier).keys());
    let affected = 0,
      vertices = 0;
    for (const [id, old] of before) {
      const current = moved.get(id);
      assert.deepEqual(old.world.slice(1), current.world.slice(1), id);
      if (!descendants.has(id)) {
        assert.equal(current.world[0], old.world[0], id);
        continue;
      }
      affected++;
      const p = old.node.mesh.positions;
      vertices += p.length / 3;
      for (let i = 0; i < p.length; i += 3) {
        const displacement = current.world[0] + p[i] - (old.world[0] + p[i]);
        assert(Math.abs(displacement - delta) <= 1e-15, id + ":" + i);
      }
    }
    assert.equal(affected, target === collarId ? 48 : 6);
    assert.equal(vertices, target === collarId ? 167_480 : 10_614);
    reports.push({ target, affected, vertices });
    carrier.frame.translation[0] = original;
    assert.deepEqual(
      [...traverse(scene.root).values()].map((r) => r.world),
      [...before.values()].map((r) => r.world),
    );
  }
  console.log(JSON.stringify(reports));
});

test("flattening, a world-identical reparent, duplicate links and a cycle are not valid", () => {
  const pristine = evaluateRoseHierarchy();
  const source = evaluateRose();
  const copies = () => structuredClone(pristine);
  const flattened = copies();
  const flatNodes = [...traverse(flattened.root).values()]
    .slice(1)
    .map((r) => r.node);
  for (const child of flatNodes) child.children.length = 0;
  flattened.root.children = flatNodes;
  assert.throws(() => checkHierarchy(flattened, source), /child order/);

  const reparented = copies();
  const originals = traverse(reparented.root);
  const candidates = [...originals.values()].filter(
    (r) => r.node.role === "leaflet",
  );
  const pair = candidates
    .flatMap((r) =>
      rachisIds
        .filter((id) => id !== r.parent)
        .map((id) => [r, originals.get(id)]),
    )
    .find(([before, target]) =>
      xyz.every((k) =>
        Object.is(
          target.world[k] + (before.world[k] - target.world[k]),
          before.world[k],
        ),
      ),
    );
  assert(pair, "need a real exact-compensation pair");
  const [before, target] = pair;
  const from = originals.get(before.parent).node;
  from.children.splice(from.children.indexOf(before.node), 1);
  before.node.parent = target.node.id;
  before.node.attachment.carrier = target.node.id;
  before.node.frame.translation = xyz.map(
    (k) => before.world[k] - target.world[k],
  );
  target.node.children.push(before.node);
  target.node.children.sort((a, b) => (a.id < b.id ? -1 : Number(a.id > b.id)));
  assert.deepEqual(
    traverse(reparented.root).get(before.node.id).world,
    before.world,
  );
  assert.throws(
    () => checkHierarchy(reparented, source),
    /child order|actual parent/,
  );

  const duplicated = copies();
  duplicated.root.children.push(structuredClone(duplicated.root.children[0]));
  assert.throws(() => checkHierarchy(duplicated, source), /repeated child/);

  const cyclic = copies();
  cyclic.root.children[0].children.push(cyclic.root);
  assert.throws(() => checkHierarchy(cyclic, source), /repeated child vcavqwu/);
});

test("stored words, accessor bounds, orientation and transform are falsifiable", () => {
  const pristine = evaluateRoseHierarchy();
  const source = evaluateRose();
  const mutate = (fn, reason) => {
    const candidate = structuredClone(pristine);
    const { node } = traverse(candidate.root).get(collarId);
    fn(node);
    assert.throws(() => checkHierarchy(candidate, source), reason);
  };
  mutate((n) => {
    n.frame.translation[1] *= 2;
  }, /local frame/);
  mutate((n) => {
    n.frame.rotationXYZW = [0, 0, Math.sin(0.22), Math.cos(0.22)];
  }, /baked tilt/);
  mutate((n) => {
    n.mesh.bounds.max[0] += 0.003;
  }, /local bounds/);
  mutate((n) => {
    const q = n.mesh.indices;
    [q[0], q[1]] = [q[1], q[0]];
  }, /indices/);
  mutate((n) => {
    const p = new Uint32Array(n.mesh.positions.buffer);
    p[0] ^= 1;
    n.mesh.bounds = bounding(n.mesh.positions);
  }, /local word/);
  mutate((n) => {
    n.mesh.uv[0] = 0.625;
  }, /uv/);
  const other = evaluateRoseHierarchy();
  const a = traverse(pristine.root).get("hmgrasv").node;
  const b = traverse(other.root).get("hmgrasv").node;
  a.frame.translation[0] += 0.1;
  a.attachment.carrier = "different";
  a.symmetry.member = 19;
  a.mesh.positions.fill(0);
  a.mesh.normals.fill(0);
  a.mesh.uv.fill(0);
  a.mesh.indices.fill(0);
  a.mesh.bounds.min.fill(0);
  assert.notDeepEqual(a, b);
  checkHierarchy(other, source);
});

test("only the authored seed and discrete poses are accepted", () => {
  for (const options of [
    { seed: 1235 },
    { bloom: 0.25 },
    { bloom: NaN },
    { bloom: "1" },
    null,
    [],
  ]) {
    assert.throws(
      () => evaluateRoseHierarchy(options),
      /rose study options|Use seed/,
    );
  }
});
