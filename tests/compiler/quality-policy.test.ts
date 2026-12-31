import assert from "node:assert/strict";
import test from "node:test";
import type { Quality } from "../../lib/flowers/types";
import {
  getCandidateQualityPolicy,
  type CandidateQualityPolicy,
} from "../../packages/compiler/src/quality-policy.js";

function dimensions(policy: CandidateQualityPolicy) {
  return [
    policy.geometry,
    policy.textures,
    policy.physics,
    policy.rendering,
    policy.animation,
    policy.distribution,
  ] as const;
}

const RUNTIME_DIMENSIONS = {
  overview: [
    "sealed-major-organs",
    "shared-filtered-fields",
    "ambient-bounded-shared-contact",
    "realtime-distant-tissue",
    "rooted-ambient",
    "shared-runtime-resources",
  ],
  low: [
    "adaptive-anatomical-floors",
    "filtered-organ-maps",
    "limited-focused-contact",
    "realtime-mobile-tissue",
    "simple-bloom",
    "constrained-runtime-delivery",
  ],
  medium: [
    "per-organ-detail",
    "per-organ-texel-density",
    "selective-contact",
    "realtime-portable-pbr",
    "standard-lifecycle",
    "portable-runtime-derivative",
  ],
  high: [
    "fine-visible-anatomy",
    "view-relevant-detail",
    "detailed-focused-contact",
    "realtime-advanced-tissue",
    "interactive-lifecycle",
    "focused-runtime-derivative",
  ],
  ultra: [
    "macro-geometry-and-displacement",
    "selective-tiles-or-streaming",
    "higher-resolution-cages-when-verified",
    "realtime-macro-tissue",
    "interactive-lifecycle",
    "selective-streaming-derivative",
  ],
} satisfies Record<Quality, readonly string[]>;

const DERIVATIVE_VALIDATION = {
  status: "unvalidated",
  source: "immutable-reviewed-revision",
  master: "immutable-reviewed-revision",
  anatomy: "required-organs-and-landmarks",
  comparison: "master-in-declared-views-and-poses",
};

test("each public web tier explicitly selects its own revision-1 runtime recipe", () => {
  for (const tier of Object.keys(RUNTIME_DIMENSIONS) as Quality[]) {
    const policy = getCandidateQualityPolicy(tier, "runtime");
    assert.equal(policy.id, tier);
    assert.equal(policy.scope, "runtime");
    assert.equal(policy.revision, 1);
    assert.deepEqual(dimensions(policy), RUNTIME_DIMENSIONS[tier]);
    assert.deepEqual(policy.validation, DERIVATIVE_VALIDATION);
  }
});

test("cinematic is an offline derivative, while master is editable and requires independent review before lock", () => {
  const cinematic = getCandidateQualityPolicy("cinematic", "production");
  const master = getCandidateQualityPolicy("master", "production");
  assert.equal(cinematic.id, "cinematic");
  assert.equal(master.id, "master");
  assert.equal(cinematic.scope, "production");
  assert.equal(master.scope, "production");
  assert.equal(cinematic.revision, 1);
  assert.equal(master.revision, 1);
  assert.deepEqual(dimensions(cinematic), [
    "full-evaluated-detail",
    "offline-detail-maps",
    "offline-simulation",
    "offline-macro-shading",
    "rig-and-baked-caches",
    "offline-production-derivative",
  ]);
  assert.deepEqual(dimensions(master), [
    "editable-high-precision",
    "editable-high-precision-fields",
    "editable-evidence-justified-solver",
    "offline-reference-shading",
    "editable-lifecycle",
    "immutable-master-revision",
  ]);
  assert.deepEqual(cinematic.validation, DERIVATIVE_VALIDATION);
  assert.deepEqual(master.validation, {
    status: "unvalidated",
    source: "immutable-reviewed-revision",
    master: "independent-review-before-lock",
    anatomy: "required-organs-and-landmarks",
    comparison: "source-evidence-in-reference-views-and-poses",
  });
});

test("scope is mandatory and tier selection never substitutes a different fidelity", () => {
  assert.throws(
    () => {
      // @ts-expect-error A production-only tier cannot be selected for runtime.
      getCandidateQualityPolicy("cinematic", "runtime");
    },
    { name: "RangeError", message: /runtime.*cinematic/ },
  );
  assert.throws(
    () => {
      // @ts-expect-error Master is not a web quality tier.
      getCandidateQualityPolicy("master", "runtime");
    },
    { name: "RangeError", message: /runtime.*master/ },
  );
  assert.throws(
    () => {
      // @ts-expect-error Runtime tiers cannot select production policies.
      getCandidateQualityPolicy("ultra", "production");
    },
    { name: "RangeError", message: /production.*ultra/ },
  );
  assert.throws(
    () => {
      // @ts-expect-error Source is a deliverable kind, not a tier in either scope.
      getCandidateQualityPolicy("source", "production");
    },
    { name: "RangeError", message: /production.*source/ },
  );
  assert.throws(
    () => {
      // @ts-expect-error No scope is implied by the tier name.
      getCandidateQualityPolicy("high");
    },
    { name: "RangeError", message: /scope/ },
  );

  for (const id of ["source", "auto", "constructor"]) {
    assert.throws(
      () =>
        Reflect.apply(getCandidateQualityPolicy, undefined, [id, "runtime"]),
      RangeError,
    );
  }
  assert.throws(
    () =>
      Reflect.apply(getCandidateQualityPolicy, undefined, ["high", "browser"]),
    RangeError,
  );
  assert.throws(
    () =>
      Reflect.apply(getCandidateQualityPolicy, undefined, [
        ["high"],
        "runtime",
      ]),
    TypeError,
  );
});

test("one consumer cannot rewrite the selected revision or validation requirements", () => {
  const policy = getCandidateQualityPolicy("high", "runtime");
  assert.equal(Reflect.set(policy, "revision", 2), false);
  assert.equal(Reflect.set(policy, "geometry", "sealed-major-organs"), false);
  assert.equal(Reflect.set(policy.validation, "master", "not-required"), false);
  assert.equal(Reflect.set(policy.validation, "status", "validated"), false);

  const selectedAgain = getCandidateQualityPolicy("high", "runtime");
  assert.equal(selectedAgain.revision, 1);
  assert.deepEqual(dimensions(selectedAgain), RUNTIME_DIMENSIONS.high);
  assert.deepEqual(
    getCandidateQualityPolicy("cinematic", "production").validation,
    DERIVATIVE_VALIDATION,
  );
});
