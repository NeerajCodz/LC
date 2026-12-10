import assert from "node:assert/strict";
import test from "node:test";
import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from "three";
import * as preview from "../index";
import type { LegacyRoseHeadLayoutPreview, LegacyRoseHeadPose } from "../index";
import {
  evaluateFrozenHead,
  noise,
  revision,
  type OracleWhorl,
} from "./frozen-oracle";

function build(
  seed?: number,
  quality?: "overview" | "low" | "medium" | "high" | "ultra",
): LegacyRoseHeadLayoutPreview {
  const builder = Reflect.get(preview, "createLegacyRoseHeadLayoutPreview");
  assert.equal(typeof builder, "function", "missing head-local builder");
  const result = builder(seed, quality);
  assert.ok(result, "builder must return a reusable layout");
  return result;
}
function assertPoseMatrix(pose: LegacyRoseHeadPose) {
  // Independent real Three composition from returned TRS verifies the exposed
  // quaternion, not only a correct matrix accompanied by incorrect TRS.
  const expected = new Matrix4().compose(
    new Vector3(...pose.translation),
    new Quaternion(...pose.rotation),
    new Vector3(...pose.scale),
  );
  for (let i = 0; i < 16; i++)
    assert.ok(
      Math.abs(pose.matrix[i] - expected.elements[i]) <= 2e-15,
      `TRS matrix element ${i}`,
    );
}
function assertMatches(
  layout: LegacyRoseHeadLayoutPreview,
  bloom: number,
  whorls: OracleWhorl[],
) {
  const sampled = layout.sample(bloom);
  assert.equal(sampled.length, 42);
  let global = 0;
  for (const [layerIndex, whorl] of whorls.entries()) {
    for (let local = 0; local < whorl.layer.count; local++, global++) {
      const placement = layout.placements[global],
        pose = sampled[global];
      assert.equal(placement.sourceLayerIndex, layerIndex);
      assert.equal(placement.sourcePetalIndex, local);
      assert.equal(placement.shellIndex, layerIndex);
      assert.deepEqual(
        Float32Array.from(pose.matrix),
        whorl.matrices.slice(local * 16, (local + 1) * 16),
        `matrix layer=${layerIndex} petal=${local} bloom=${bloom}`,
      );
      assert.equal(
        Math.fround(pose.foldedWeight),
        whorl.weights[local],
        `signed folded weight layer=${layerIndex} petal=${local}`,
      );
      assert.deepEqual(
        Float32Array.from(placement.color),
        whorl.colors.slice(local * 3, (local + 1) * 3),
      );
      assertPoseMatrix(pose);
    }
  }
}
const blooms = [0, 0.15, 0.5, 1];
for (const seed of [undefined, 0, 1607, 0xffffffff]) {
  for (const bloom of blooms) {
    test(`42 actual callback matrices/colors/weights: base=${seed ?? "FNV(rose)"}, bloom=${bloom}`, () => {
      const layout = build(seed, "overview");
      const oracle = evaluateFrozenHead(bloom, "overview", seed);
      try {
        assertMatches(layout, bloom, oracle.whorls);
      } finally {
        oracle.dispose();
      }
    });
  }
}
for (const quality of ["overview", "low", "medium", "high", "ultra"] as const) {
  test(`six reusable shell bindings retain actual geometry and wrapped-seed placement at ${quality}`, () => {
    const layout = build(0xffffffff, quality);
    const oracle = evaluateFrozenHead(0.5, quality, 0xffffffff);
    try {
      assert.equal(layout.shells.length, 6);
      assert.equal(new Set(layout.shells.map((s) => s.buffers)).size, 6);
      assert.deepEqual(
        layout.shells.map((s) => s.seed),
        [4294967295, 126, 253, 380, 507, 634],
      );
      assertMatches(layout, 0.5, oracle.whorls);
      for (const [i, shell] of layout.shells.entries()) {
        assert.equal(shell.sourceLayerIndex, i);
        assert.equal(shell.quality, quality);
        const geometry = oracle.whorls[i].geometry;
        const buffers = shell.buffers;
        assert.deepEqual(
          buffers.positions,
          geometry.getAttribute("position").array,
        );
        assert.deepEqual(
          buffers.normals,
          geometry.getAttribute("normal").array,
        );
        assert.deepEqual(buffers.colors, geometry.getAttribute("color").array);
        assert.deepEqual(buffers.uvs, geometry.getAttribute("uv").array);
        assert.deepEqual(buffers.indices, geometry.getIndex()!.array);
        const closedPosition = geometry.morphAttributes.position?.[0];
        const closedNormal = geometry.morphAttributes.normal?.[0];
        assert.ok(closedPosition);
        assert.ok(closedNormal);
        assert.deepEqual(buffers.closedPositions, closedPosition.array);
        assert.deepEqual(buffers.closedNormals, closedNormal.array);
        assert.equal(buffers.sourceLayerIndex, i);
      }
    } finally {
      oracle.dispose();
    }
  });
}
test("rest is explicitly the no-motion full-bloom TRS, not a clamped morph endpoint", () => {
  const layout = build(undefined, "overview");
  assert.equal(layout.sourceRevision, revision);
  assert.equal(layout.coordinateSpace, "head-local");
  assert.equal(layout.units, "legacy-unmeasured");
  assert.equal(layout.baseSeed, noise.hashString("rose"));
  const poses = layout.sample(1);
  assert.deepEqual(
    layout.placements.map((p) => p.rest),
    poses,
  );
  assert.ok(
    poses.some((p) => p.foldedWeight < 0),
    "full bloom must retain negative folded weights",
  );
  assert.ok(poses.some((p) => p.foldedWeight > 0));
  assert.ok(poses.every((p) => p.openness === 1));
  assert.ok(
    layout.sample(0).every((p) => p.foldedWeight === 1 && p.openness === 0),
  );
});
test("noncommuting Ry Rx Rz order is not an XYZ Euler triple", () => {
  const pose = build(undefined, "overview").sample(0.5)[0];
  const random = noise.seededRandom(272766982);
  const theta = 0.2 + (random() - 0.5) * 0.12;
  random();
  random();
  const tilt = (random() - 0.5) * 0.12,
    twist = (random() - 0.5) * 0.17;
  const object = new Object3D();
  object.rotation.set(0, theta, 0);
  object.rotateX(-0.12 + (1.29 + 0.12 + tilt) * pose.openness);
  object.rotateZ(twist * (0.2 + 0.8 * pose.openness));
  for (let i = 0; i < 4; i++)
    assert.ok(
      Math.abs(pose.rotation[i] - object.quaternion.toArray()[i]) < 1e-15,
    );
  const wrong = new Quaternion().setFromEuler(
    new Euler(
      -0.12 + (1.29 + 0.12 + tilt) * pose.openness,
      theta,
      twist * (0.2 + 0.8 * pose.openness),
      "XYZ",
    ),
  );
  assert.ok(
    wrong.angleTo(new Quaternion(...pose.rotation)) > 0.05,
    "chosen case discriminates rotation order",
  );
});
test("placement stream restarts, rather than consuming the geometry stream's two draws", () => {
  const layout = build(1607, "overview"),
    poses = layout.sample(1);
  const random = noise.seededRandom(1607);
  random();
  random();
  const wrongTheta = 0.2 + (random() - 0.5) * 0.12;
  assert.ok(
    Math.abs(poses[0].translation[0] - Math.sin(wrongTheta) * 0.16) > 1e-5,
  );
  const oracle = evaluateFrozenHead(1, "overview", 1607);
  try {
    assertMatches(layout, 1, oracle.whorls);
  } finally {
    oracle.dispose();
  }
});
test("fresh outputs do not make later samples depend on caller mutations", () => {
  const layout = build(1607, "overview");
  const expected = layout.sample(0.5);
  const changed = layout.sample(0.5);
  changed[0].matrix[0] = 99;
  layout.placements[0].rest.matrix[0] = 99;
  layout.shells[0].buffers.positions[0] = 99;
  assert.deepEqual(layout.sample(0.5), expected);
  assert.notEqual(build(1607, "overview").shells[0].buffers.positions[0], 99);
});
test("bounded seed, quality and bloom reject malformed inputs without legacy coercion", () => {
  for (const seed of [-1, 2 ** 32, 1.5, NaN, Infinity, "1607", null]) {
    assert.throws(() => build(seed as number, "overview"), RangeError);
  }
  for (const quality of ["", "HIGH", "__proto__", 1, null]) {
    assert.throws(() => build(0, quality as "high"), RangeError);
  }
  const layout = build(0, "overview");
  for (const bloom of [-0.01, 1.01, NaN, Infinity, "0.5", null, undefined]) {
    assert.throws(() => layout.sample(bloom as number), RangeError);
  }
});
test("omitted options use the FNV Rose seed and high quality", () => {
  const layout = build();
  assert.equal(layout.baseSeed, 272766982);
  assert.equal(layout.quality, "high");
  assert.deepEqual(
    layout.shells.map((s) => s.buffers.rows),
    [64, 64, 64, 64, 64, 64],
  );
});
