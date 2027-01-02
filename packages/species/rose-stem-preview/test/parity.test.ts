import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { after, test } from "node:test";
import type { BufferGeometry, Matrix4, Mesh, Vector3 } from "three";
import {
  evaluatePetalPose,
  type Petal,
} from "../../../geometry/src/sealed-petal/index.mjs";
import { createLegacyRoseStemPreview } from "../index.js";
import { sampleLegacyRoseLeafletBlade } from "../leaflet.mjs";
import { runFrozenStem, three } from "./frozen-oracle.js";

const qualities = ["overview", "low", "medium", "high", "ultra"] as const;
const oracles = qualities.map((quality) => runFrozenStem(quality));
after(() => oracles.forEach((oracle) => oracle.dispose()));

function close(
  actual: ArrayLike<number>,
  expected: ArrayLike<number>,
  epsilon: number,
  label: string,
) {
  assert.equal(actual.length, expected.length, `${label} length`);
  for (let i = 0; i < expected.length; i++) {
    assert.ok(
      Number.isFinite(actual[i]) &&
        Math.abs(actual[i] - expected[i]) <= epsilon,
      `${label}[${i}]: ${actual[i]} vs ${expected[i]} (tolerance ${epsilon})`,
    );
  }
}

function attribute(geometry: BufferGeometry, name: string) {
  return geometry.getAttribute(name).array;
}

const bladeChannels = [
  "position",
  "normal",
  "foldedPosition",
  "foldedNormal",
  "color",
  "uv",
  "index",
] as const;

function compareBlade(blade: Petal, geometry: BufferGeometry, label: string) {
  assert.deepEqual(Object.keys(geometry.attributes).sort(), [
    "color",
    "normal",
    "position",
    "uv",
  ]);
  assert.deepEqual(Object.keys(geometry.morphAttributes).sort(), [
    "normal",
    "position",
  ]);
  assert.equal(geometry.morphTargetsRelative, false);
  const { position: foldedPositions, normal: foldedNormals } =
    geometry.morphAttributes;
  assert.equal(foldedPositions?.length, 1);
  assert.equal(foldedNormals?.length, 1);
  const channels = {
    position: geometry.getAttribute("position"),
    normal: geometry.getAttribute("normal"),
    foldedPosition: foldedPositions![0],
    foldedNormal: foldedNormals![0],
    color: geometry.getAttribute("color"),
    uv: geometry.getAttribute("uv"),
    index: geometry.getIndex(),
  };

  for (const key of bladeChannels) {
    const expected = channels[key];
    const field = `${label} ${key}`;
    assert.ok(expected instanceof three.BufferAttribute, field);
    assert.equal(
      expected.itemSize,
      key === "index" ? 1 : key === "uv" ? 2 : 3,
      field,
    );
    assert.equal(expected.normalized, false, field);
    if (key === "foldedPosition" || key === "foldedNormal")
      assert.equal(expected.name, "", field);
    const source = expected.array;
    const actual = blade[key];
    assert.equal(actual.constructor, source.constructor, field);
    assert.equal(
      Buffer.compare(
        Buffer.from(actual.buffer, actual.byteOffset, actual.byteLength),
        Buffer.from(source.buffer, source.byteOffset, source.byteLength),
      ),
      0,
      `${field} bytes`,
    );
  }
}

function signedUvArea({ index, uv }: Petal, offset: number) {
  const a = 2 * index[offset];
  const b = 2 * index[offset + 1];
  const c = 2 * index[offset + 2];
  return (
    (uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) -
    (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1])
  );
}

function closeVector(
  actual: Vector3,
  expected: Vector3,
  tolerance: number,
  label: string,
) {
  if (!(actual.distanceToSquared(expected) <= tolerance ** 2))
    assert.fail(`${label}: ${actual.toArray()} vs ${expected.toArray()}`);
}

function compareCpuPoses(blade: Petal, mesh: Mesh, sites: readonly number[]) {
  const weights = mesh.morphTargetInfluences!;
  const initialWeight = weights[0];
  const openNormal = mesh.geometry.getAttribute("normal");
  const foldedNormal = mesh.geometry.morphAttributes.normal![0];
  const expected = new three.Vector3();
  const actual = new three.Vector3();
  const folded = new three.Vector3();
  try {
    for (const weight of [0, 0.25, 0.5, 0.75, 1]) {
      const pose = evaluatePetalPose(blade, weight);
      weights[0] = weight;
      for (const site of sites) {
        const label = `weight ${weight}, vertex ${site}`;
        mesh.getVertexPosition(site, expected);
        actual.fromArray(pose.position, 3 * site);
        closeVector(actual, expected, 1e-12, `${label} position`);

        // Three exposes no Mesh.getVertexNormal counterpart. Blend the native
        // absolute normal attributes with Three's CPU vector math, not a shader.
        expected
          .fromBufferAttribute(openNormal, site)
          .lerp(folded.fromBufferAttribute(foldedNormal, site), weight)
          .normalize();
        actual.fromArray(pose.normal, 3 * site);
        closeVector(actual, expected, 1e-12, `${label} direction`);
      }
    }
  } finally {
    weights[0] = initialWeight;
  }
}

function matrix(expected: Matrix4, actual: Float64Array, label: string) {
  close(actual, expected.elements, 3e-15, label);
}

function landmarks(
  expected: Matrix4,
  actual: Float64Array,
  points: readonly (readonly [number, number, number])[],
  label: string,
) {
  const actualMatrix = new three.Matrix4().fromArray(actual);
  for (const p of points) {
    close(
      new three.Vector3(...p).applyMatrix4(actualMatrix).toArray(),
      new three.Vector3(...p).applyMatrix4(expected).toArray(),
      3e-15,
      `${label} @ ${p.join(",")}`,
    );
  }
}

test("the real Stem frame changes all three mounted sprigs", () => {
  for (const oracle of oracles) {
    assert.equal(oracle.afterFrame.length, 3);
    for (let i = 0; i < 3; i++) {
      const before = oracle.beforeFrame[i];
      const after = oracle.afterFrame[i];
      assert.equal(
        before.nodeToStem.elements[12],
        0,
        "JSX node is on the stem axis",
      );
      assert.ok(
        after.nodeToStem.elements[12] > 0.05,
        "evaluated node follows the bowed stem",
      );
      assert.equal(before.sprigToNode.elements[5], 1, "JSX sprig has no pitch");
      assert.ok(after.sprigToNode.elements[5] < 0.6, "evaluated sprig tilts out");
      assert.equal(after.leaflets.length, 5);
    }
  }
});

test("the indexed mature Rose stem preserves all vertices, normals, UVs and uncapped triangles", () => {
  const { stem, units } = createLegacyRoseStemPreview();
  assert.equal(units, "legacy-unmeasured");
  assert.equal(stem.positions.length / 3, 319);
  assert.equal(stem.indices.length / 3, 560);
  assert.ok(
    stem.positions instanceof Float32Array &&
      stem.normals instanceof Float32Array,
  );
  assert.ok(
    stem.uvs instanceof Float32Array && stem.indices instanceof Uint16Array,
  );
  // Stem geometry and frame are independent of the LeafSprig quality prop.
  const oracle = oracles[3];
  close(
    stem.positions,
    attribute(oracle.stem, "position"),
    0,
    "stem positions",
  );
  close(
    stem.normals,
    attribute(oracle.stem, "normal"),
    2e-7,
    "evaluated stem normals",
  );
  close(stem.uvs, attribute(oracle.stem, "uv"), 0, "stem UVs");
  assert.deepEqual(stem.indices, oracle.stem.getIndex()!.array);
});

test("the single shared Rose rachis preserves profiles, both caps and linear vertex colors", () => {
  const { rachis } = createLegacyRoseStemPreview();
  assert.equal(rachis.positions.length / 3, 212);
  assert.equal(rachis.indices.length / 3, 420);
  for (const oracle of oracles) {
    for (const sprig of oracle.afterFrame) {
      const expected = sprig.rachis;
      close(
        rachis.positions,
        attribute(expected, "position"),
        2e-8,
        "rachis positions",
      );
      close(
        rachis.normals,
        attribute(expected, "normal"),
        3e-7,
        "rachis normals",
      );
      close(
        rachis.colors,
        attribute(expected, "color"),
        2e-8,
        "linear rachis colors",
      );
      assert.deepEqual(rachis.indices, expected.getIndex()!.array);
    }
  }
});

test("all 3 evaluated sprigs and 15 ordered leaflet mounts preserve the real hierarchy", () => {
  const { sprigs } = createLegacyRoseStemPreview();
  assert.equal(sprigs.length, 3);
  for (const oracle of oracles) {
    for (const [i, sprig] of sprigs.entries()) {
      const expected = oracle.afterFrame[i];
      assert.equal(sprig.leaflets.length, 5, `sprig ${i} mounts`);
      matrix(expected.nodeToStem, sprig.nodeToStem, `node ${i}`);
      matrix(expected.sprigToNode, sprig.sprigToNode, `sprig local ${i}`);
      matrix(expected.rachisToStem, sprig.toStem, `rachis ${i}`);
      landmarks(
        expected.rachisToStem,
        sprig.toStem,
        [
          [0, 0, 0],
          [0, 0.56, 0.02],
          [0.004, 0.18, 0.01],
        ],
        `rachis ${i}`,
      );
      for (const [j, leaf] of sprig.leaflets.entries()) {
        matrix(
          expected.leaflets[j].localToSprig,
          leaf.localToSprig,
          `leaf local ${i}/${j}`,
        );
        matrix(expected.leaflets[j].toStem, leaf.toStem, `leaf ${i}/${j}`);
      }
    }
  }
});

for (const [tier, quality] of qualities.entries()) {
  test(`${quality}: one frozen leaflet blade matches the actual meshes at all 15 ordered mounts`, () => {
    const { beforeFrame, afterFrame } = oracles[tier];
    const { sprigs } = createLegacyRoseStemPreview();
    const blade = sampleLegacyRoseLeafletBlade(quality);
    const { columns, rows, vertices, seed } = blade.metadata;
    assert.equal(seed, 73);

    // The mirrored back skin and collapsed wall UVs are historical, not a
    // tangent-ready chart. The first wall follows both indexed skin blocks.
    const skinIndices = 6 * columns * rows;
    assert.ok(signedUvArea(blade, 0) > 0, "front UV orientation");
    assert.ok(signedUvArea(blade, skinIndices) < 0, "back UV orientation");
    for (let offset = 2 * skinIndices; offset < blade.index.length; offset += 3)
      assert.ok(
        signedUvArea(blade, offset) === 0,
        `collapsed wall UV triangle ${offset / 3}`,
      );

    // Root, asymmetric lateral margins, off-center interior on both skins,
    // and the opposite corner at the tip; actual stored vertices, not proxies.
    const stride = columns + 1;
    const half = vertices / 2;
    const interior = Math.floor(rows / 3) * stride + Math.floor(columns / 3);
    const sites = [
      0,
      Math.floor(rows * 0.4) * stride,
      Math.floor(rows * 0.6) * stride + columns,
      interior,
      half + interior,
      half - 1,
    ];
    const compared = new Set<BufferGeometry>();
    const mount = new three.Matrix4();
    const actual = new three.Vector3();
    const expected = new three.Vector3();
    assert.equal(sprigs.length, 3);
    for (const [i, sprig] of sprigs.entries()) {
      assert.equal(sprig.leaflets.length, 5);
      for (const [j, leaf] of sprig.leaflets.entries()) {
        const native = afterFrame[i].leaflets[j];
        const { geometry, morphTargetDictionary } = native.mesh;
        const label = `leaflet ${i}/${j}`;
        assert.deepEqual(morphTargetDictionary, { 0: 0 }, `${label} morph name`);
        assert.deepEqual(beforeFrame[i].leaflets[j].morphWeights, [0], `${label} initial weight`);
        assert.deepEqual(native.morphWeights, [0], `${label} evaluated weight`);
        // The five leaflets in a sprig reuse a geometry; compare every distinct
        // source geometry once so all repeats must equal the same prototype.
        if (!compared.has(geometry)) {
          compareBlade(blade, geometry, label);
          compared.add(geometry);
        }

        mount.fromArray(leaf.toStem);
        const nativePosition = geometry.getAttribute("position");
        const nativeFolded = geometry.morphAttributes.position![0];
        for (const [key, channel] of [
          ["position", nativePosition],
          ["foldedPosition", nativeFolded],
        ] as const) {
          for (const site of sites) {
            actual.fromArray(blade[key], 3 * site).applyMatrix4(mount);
            expected
              .fromBufferAttribute(channel, site)
              .applyMatrix4(native.toStem);
            closeVector(
              actual,
              expected,
              3e-15,
              `${label} ${key}[${site}] in stem space`,
            );
          }
        }
      }
    }
    // Only the CPU comparison drives a weight. The source leaf stayed open
    // through the captured Stem frame; these are not samples of an animation.
    compareCpuPoses(blade, afterFrame[0].leaflets[0].mesh, sites);
  });
}

test("separate leaflet samples own all seven mutable channels", () => {
  const first = sampleLegacyRoseLeafletBlade("overview");
  const second = sampleLegacyRoseLeafletBlade("overview");
  for (const key of bladeChannels) {
    assert.notEqual(first[key].buffer, second[key].buffer, key);
    const original = first[key][0];
    first[key][0] = original === 0 ? 1 : 0;
    assert.equal(second[key][0], original, key);
  }
});

test("the preview returns caller-owned buffers without sharing across builds", () => {
  const first = createLegacyRoseStemPreview();
  const second = createLegacyRoseStemPreview();
  first.stem.positions[0] = 444;
  first.rachis.colors[0] = 444;
  first.sprigs[0].toStem[0] = 444;
  first.sprigs[0].leaflets[0].localToSprig[0] = 444;
  assert.notEqual(second.stem.positions[0], 444);
  assert.notEqual(second.rachis.colors[0], 444);
  assert.notEqual(second.sprigs[0].toStem[0], 444);
  assert.notEqual(second.sprigs[0].leaflets[0].localToSprig[0], 444);
  assert.notEqual(first.sprigs[1].leaflets[0].localToSprig[0], 444);
});
