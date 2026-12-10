import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { Group } from "three";
import {
  actualLeafGroup,
  cannaNodes,
  cannaProfile,
  cannaStemLength,
  cannaSupport,
  cannaTilt,
  isolatedExports,
  makeCannaReplay,
  resolvedCannaWind,
  root,
} from "./oracle.mts";
import type * as Preview from "../../src/legacy-stem-leaf-frame-preview/index.js";

const emitted = process.env.LC_STEM_LEAF_EMITTED;
const candidatePath = resolve(
  root,
  "packages/physics/src/legacy-stem-leaf-frame-preview/index.ts",
);
const candidate = emitted
  ? isolatedExports<typeof Preview>(readFileSync(emitted, "utf8"))
  : existsSync(candidatePath)
    ? await import("../../src/legacy-stem-leaf-frame-preview/index.js")
    : undefined;

function evaluate(
  node: Preview.LegacyStemLeafNode,
  ordinal: number,
  pose: Preview.LegacyStemLeafPose,
) {
  assert.ok(
    candidate?.evaluateLegacyStemLeafFrame,
    "Neutral leaf carrier evaluator is not implemented",
  );
  return candidate.evaluateLegacyStemLeafFrame(node, ordinal, pose);
}
function pose(
  overrides: Partial<Preview.LegacyStemLeafPose> = {},
): Preview.LegacyStemLeafPose {
  return {
    stemLength: cannaStemLength,
    supportHeight: cannaSupport,
    leafTilt: cannaTilt,
    growth: 1,
    motion: { x: 0, z: 0, drop: 0 },
    scenePhaseSeconds: 0,
    bladeWind: 0,
    ...overrides,
  };
}
function candidateMatrix(frame: Preview.LegacyStemLeafFrame) {
  const group = new Group();
  group.position.set(...frame.position);
  group.rotation.set(...frame.rotationRadians, frame.rotationOrder);
  group.scale.setScalar(frame.uniformScale);
  group.updateMatrix();
  return group.matrix.toArray();
}
function compare(
  node: Preview.LegacyStemLeafNode,
  ordinal: number,
  state: Preview.LegacyStemLeafPose,
) {
  const actual = actualLeafGroup(node, ordinal, state);
  const result = evaluate(node, ordinal, state);
  assert.deepEqual(Array.from(result.position), actual.position.toArray());
  assert.deepEqual(Array.from(result.rotationRadians), [
    actual.rotation.x,
    actual.rotation.y,
    actual.rotation.z,
  ]);
  assert.equal(result.rotationOrder, actual.rotation.order);
  assert.equal(result.uniformScale, actual.scale.x);
  assert.deepEqual(candidateMatrix(result), actual.matrix.toArray());
  return result;
}

test("the four authored Canna leaf carriers match frozen raw TRS and local matrices at rest", () => {
  assert.equal(cannaNodes.length, 4);
  assert.equal(cannaTilt, 0.67);
  assert.equal(cannaProfile.flutter, 0.43);
  for (const [ordinal, node] of cannaNodes.entries()) {
    const frame = compare(node, ordinal, pose());
    assert.equal(frame.rotationOrder, "YXZ");
    assert.equal(frame.uniformScale, node.scale);
    assert.notDeepEqual(
      candidateMatrix({ ...frame, rotationOrder: "XYZ" }),
      candidateMatrix(frame),
    );
  }
});

test("uses actual #613 spring states and independent, externally resolved scene phase and blade wind", () => {
  const replay = makeCannaReplay({ observedSeconds: 10, bloom: 1, growth: 0 });
  let sawSignedMotion = false;
  let sawResidualWithNoFlutter = false;
  for (let tick = 1; tick <= 360; tick++) {
    const reducedMotion = tick >= 300;
    const state = replay.advance({
      observedSeconds: 10 + tick / 120,
      bloom: 1 - tick / 720,
      growth: Math.min(1, tick / 241),
      targetX: 0.1 * Math.sin(tick / 19),
      targetZ: -0.14 * Math.cos(tick / 51),
      reducedMotion,
    });
    const motion = {
      x: state.motion.x,
      z: state.motion.z,
      drop: state.motion.drop,
    };
    const bladeWind = resolvedCannaWind(0.7, reducedMotion);
    assert.equal(bladeWind, reducedMotion ? 0 : 0.7 * 0.43);
    const scenePhaseSeconds = 0.271 + tick * 0.019;
    const separate = pose({
      growth: state.growth,
      motion,
      bladeWind,
      scenePhaseSeconds,
    });
    sawSignedMotion ||= motion.x < 0 || motion.z < 0;
    for (const [ordinal, node] of cannaNodes.entries()) {
      const frame = compare(node, ordinal, separate);
      if (reducedMotion) {
        assert.equal(frame.rotationRadians[0], cannaTilt);
        sawResidualWithNoFlutter ||= motion.x !== 0 || motion.z !== 0;
      }
      if (tick === 119 && ordinal === 2) {
        const newPhase = compare(node, ordinal, {
          ...separate,
          scenePhaseSeconds: 4.12,
        });
        const newWind = compare(node, ordinal, {
          ...separate,
          bladeWind: -0.2,
        });
        const wrongClock = evaluate(node, ordinal, {
          ...separate,
          scenePhaseSeconds: state.simulatedSeconds,
        });
        assert.deepEqual(newPhase.position, frame.position);
        assert.deepEqual(newWind.position, frame.position);
        assert.notEqual(newPhase.rotationRadians[0], frame.rotationRadians[0]);
        assert.notEqual(newWind.rotationRadians[0], frame.rotationRadians[0]);
        assert.notEqual(
          wrongClock.rotationRadians[0],
          frame.rotationRadians[0],
        );
        assert.notEqual(
          evaluate(node, 0, separate).rotationRadians[0],
          frame.rotationRadians[0],
        );
        assert.notEqual(frame.position[1], state.motion.headY);
        assert.notEqual(
          evaluate(node, ordinal, { ...separate, growth: state.bloom })
            .position[1],
          frame.position[1],
        );
      }
    }
  }
  assert.ok(sawSignedMotion && sawResidualWithNoFlutter);
});

test("preserves growth and scale floors, leaf tilt fallback and support-boundary behavior", () => {
  const fixture = {
    t: 0.73,
    angle: -0.4,
    offset: [-0.16, 0.08, 0.12] as const,
  };
  const wind = { x: -0.2, z: 0.12, drop: 0.07 };
  for (const growth of [0, 0.02, 0.03, 0.15, 0.1755, 0.5, 1]) {
    const state = pose({
      growth,
      supportHeight: 0.73,
      leafTilt: undefined,
      motion: wind,
      bladeWind: 0.8,
      scenePhaseSeconds: 0.8,
    });
    for (const t of [0, 0.73, 0.73 + 1e-5, 1]) {
      const node = { ...fixture, t };
      const result = compare(node, 3, state);
      assert.equal(result.rotationOrder, "XYZ");
      if (growth <= 0.15) assert.equal(result.uniformScale, 0.03);
      if (t <= 0.73) {
        const still = compare(node, 3, {
          ...state,
          motion: { x: 0, z: 0, drop: 0 },
        });
        assert.deepEqual(result.position, still.position);
      } else {
        assert.notDeepEqual(
          result.position,
          evaluate(node, 3, { ...state, motion: { x: 0, z: 0, drop: 0 } })
            .position,
        );
      }
    }
  }
  const zeroTilt = compare(fixture, 4, pose({ leafTilt: 0 }));
  assert.equal(zeroTilt.rotationOrder, "YXZ");
  assert.equal(zeroTilt.rotationRadians[0], 0);
});

test("only the explicitly supplied phase, wind and three motion components are read", () => {
  const guard = () => {
    throw new Error("leaf evaluator must not inspect this field");
  };
  const state = pose({
    growth: 0.5,
    bladeWind: 0.43,
    scenePhaseSeconds: 1.637,
  });
  const decorated = {
    ...state,
    get bloom() {
      return guard();
    },
    get observedSeconds() {
      return guard();
    },
    get simulatedSeconds() {
      return guard();
    },
    motion: {
      ...state.motion,
      get headY() {
        return guard();
      },
    },
  };
  assert.deepEqual(
    evaluate(cannaNodes[1]!, 1, decorated),
    evaluate(cannaNodes[1]!, 1, state),
  );
});

test("rejects malformed controls or overflow without ever modifying inputs or a prior result", () => {
  const state = Object.freeze(
    pose({ motion: Object.freeze({ x: 0.17, z: -0.13, drop: 0.019 }) }),
  );
  const node = Object.freeze({
    ...cannaNodes[1]!,
    offset: Object.freeze([0.2, -0.1, 0.15] as const),
  });
  const result = evaluate(node, 1, state);
  const saved = structuredClone(result);
  const invalid: readonly [
    Preview.LegacyStemLeafNode,
    number,
    Preview.LegacyStemLeafPose,
    RegExp,
  ][] = [
    [{ ...node, t: -1 }, 1, state, /node\.t/],
    [{ ...node, angle: Infinity }, 1, state, /node\.angle/],
    [{ ...node, scale: 0 }, 1, state, /node\.scale/],
    [{ ...node, offset: [0, 0] as never }, 1, state, /node\.offset/],
    [{ ...node, offset: [0, NaN, 0] }, 1, state, /node\.offset/],
    [node, 1.25, state, /ordinal/],
    [node, Number.MAX_SAFE_INTEGER + 1, state, /ordinal/],
    [node, 1, { ...state, growth: 1.01 }, /growth/],
    [node, 1, { ...state, stemLength: 0 }, /stemLength/],
    [node, 1, { ...state, supportHeight: -0.01 }, /supportHeight/],
    [node, 1, { ...state, leafTilt: NaN }, /leafTilt/],
    [node, 1, { ...state, scenePhaseSeconds: -1 }, /scenePhaseSeconds/],
    [node, 1, { ...state, scenePhaseSeconds: Number.MAX_VALUE }, /pitch/],
    [node, 1, { ...state, bladeWind: Infinity }, /bladeWind/],
    [
      node,
      1,
      { ...state, motion: { ...state.motion, drop: NaN } },
      /motion\.drop/,
    ],
    [
      { ...node, t: 1, offset: [Number.MAX_VALUE, 0, 0] },
      1,
      { ...state, motion: { ...state.motion, x: Number.MAX_VALUE } },
      /position\.x/,
    ],
    [
      { ...node, t: 1, offset: [0, Number.MAX_VALUE, 0] },
      1,
      { ...state, stemLength: Number.MAX_VALUE, growth: 1 },
      /position\.y/,
    ],
  ];
  for (const [patchNode, ordinal, patchState, message] of invalid)
    assert.throws(() => evaluate(patchNode, ordinal, patchState), message);
  assert.deepEqual(structuredClone(result), saved);
  const fresh = evaluate(node, 1, state);
  assert.notEqual(fresh.position, result.position);
  assert.notEqual(fresh.rotationRadians, result.rotationRadians);
  assert.deepEqual(fresh, result);
});

test(
  "emitted candidate has no dependency or host access",
  { skip: !emitted },
  () => {
    assert.ok(emitted);
    const js = readFileSync(emitted, "utf8");
    assert.doesNotMatch(
      js,
      /\b(?:require|import)\s*\(|\b(?:document|window|process|globalThis|performance)\b/,
    );
    assert.throws(
      () => isolatedExports(js + ';require("three");'),
      /must not import/,
    );
    assert.throws(
      () => isolatedExports(js + ";void process;"),
      /process is not defined/,
    );
  },
);
