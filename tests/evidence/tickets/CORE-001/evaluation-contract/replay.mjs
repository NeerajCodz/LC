/** Deterministic source-executed CPU evidence; no browser or scientific calibration. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { defineEvaluation } from "./contract.mts";
import { createFixtureInstance } from "./instance-witness.mts";
import {
  definition,
  legacyDefinition,
  input,
  prior,
  REV,
} from "./fixtures.mjs";
import {
  anchoredHeadCluster,
  specimenClusterPoint,
  hashString,
  seededRandom,
  toolchain,
  lock,
} from "./frozen-oracle.mjs";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const close = (actual, expected) =>
  actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) <= 1e-12));
export function buildReceipt() {
  const d = defineEvaluation(definition()),
    unknown = defineEvaluation(legacyDefinition());
  assert.equal(unknown.graph.calibration.status, "unknown");
  const identity = {
      position: [0, 0.1, 0],
      rotation: [0, 0, 0],
      scale: 1,
      nod: 0,
    },
    nonidentity = anchoredHeadCluster(Math.PI / 2, 0.1, 2, 0);
  const identityPoint = specimenClusterPoint(identity, [0.02, 0.01, 0]);
  close(identityPoint, [0.02, 0.11, 0]);
  const nonidentityPoint = specimenClusterPoint(
    nonidentity,
    [0.02, 0.01, 0.03],
  );
  close(nonidentityPoint, [0.04, 0.14, -0.18]);
  const recovered = [
    nonidentityPoint[0] / 2,
    (nonidentityPoint[2] + 0.2) / 2,
    -(nonidentityPoint[1] - 0.2) / 2,
  ];
  close(recovered, [0.02, 0.01, 0.03]);
  const inserted = specimenClusterPoint(nonidentity, [0, 0.1, 0]);
  close(inserted, [0, 0.2, 0]);
  const vectors = prior.vectors.map((v) => {
    const seed = hashString(v.input),
      random = seededRandom(seed),
      uint32 = Array.from({ length: 3 }, () => random() * 4294967296);
    assert.equal(seed, v.seed);
    assert.deepEqual(uint32, v.uint32);
    return { input: v.input, seed, uint32 };
  });
  const seed = {
    algorithm: "frozen-mulberry32",
    hash: "fnv1a-utf16-code-units",
    namespace: "legacy-raw",
    sourceRevision: REV,
    input: "petal",
  };
  const order = { kind: "ordinal-organ-id" },
    a = createFixtureInstance(d, "plant/A", seed, order),
    b = createFixtureInstance(d, "plant/B", seed, order);
  const sequence = [
    input(),
    input({
      elapsedSeconds: 0.125,
      deltaSeconds: 0.125,
      stage: "opening",
      bloom: 0.25,
    }),
    input({
      elapsedSeconds: 0.25,
      deltaSeconds: 0.125,
      stage: "opening",
      bloom: 0.75,
    }),
  ];
  const run = sequence.map((x) => a.step(x));
  b.step(input({ instanceId: "plant/B" }));
  const bBefore = b.snapshot();
  a.reset();
  const replay = sequence.map((x) => a.step(x));
  assert.deepEqual(replay, run);
  assert.deepEqual(b.snapshot(), bBefore);
  const reordered = definition();
  reordered.graph.nodes.reverse();
  const reorderedRun = createFixtureInstance(
    defineEvaluation(reordered),
    "plant/A",
    seed,
    order,
  ).step(input());
  assert.deepEqual(reorderedRun, run[0]);
  const legacyOrder = {
    kind: "legacy-traversal",
    organIds: ["o-22", "o-10", "o-21"],
  };
  const legacy = createFixtureInstance(d, "plant/A", seed, legacyOrder).step(
    input(),
  );
  assert.notDeepEqual(legacy.draws, run[0].draws);
  return {
    schemaVersion: "core001-evaluation-receipt-1",
    scope:
      "Evidence-local CORE-001 Task A; not a production evaluator or full issue-51 acceptance",
    frozenSource: REV,
    actualPrivateCore: lock.coreConsumer.revision,
    sourceLockSha256: sha(
      readFileSync(new URL("./source-lock.json", import.meta.url)),
    ),
    toolchain,
    definitions: { synthetic: d, sourceBoundProbe: unknown },
    frames: {
      coordinateFrame: "RH_Y_UP_Z_FRONT",
      tolerance: 1e-12,
      syntheticSI: {
        description: "Constructed 0.10 m head offset, not a measured plant",
        cluster: identity,
        local: [0.02, 0.01, 0],
        parent: identityPoint,
        inverse: identityPoint.map((v, i) => v - identity.position[i]),
      },
      nonidentitySourceProbe: {
        description:
          "Synthetic probe through actual frozen source; unknown physical scale",
        cluster: nonidentity,
        local: [0.02, 0.01, 0.03],
        parent: nonidentityPoint,
        analyticInverse: recovered,
        localAnchor: [0, 0.1, 0],
        preservedHeadAnchor: inserted,
      },
    },
    rng: {
      mode: "legacy-raw",
      vectors,
      newCanonicalNamespace: "unsupported; no hidden prefix or alternate hash",
      ordinalTraversalIs:
        "new declared enumeration, not frozen generator traversal parity",
    },
    instanceWitness: {
      definitionShared: true,
      seed,
      order,
      run,
      resetReplayEqual: true,
      otherInstanceUnchanged: true,
      otherInstanceSnapshot: b.snapshot(),
      reorderedGraphSameFirstFrame: true,
      explicitLegacyTraversal: legacy,
    },
    limitations: [
      "Definitions are synthetic, not reconstructed real species graphs.",
      "The source-bound probe preserves unknown scale and four null conversion/reference/uncertainty fields; executing V1 math cannot establish meters.",
      "Stage/bloom/growth/pose/constraints are validated authored targets, not biological timing or an implemented solver.",
      "Ordinal traversal and explicit legacy traversal are separate; whole-generator tie/traversal parity is not asserted.",
      "The test observer is synchronous witness instrumentation, not serialized API.",
      "No browser/GPU, portable sampler, full engine/reset implementation, rights, namespace, publication or other gate acceptance.",
    ],
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const text = JSON.stringify(buildReceipt(), null, 2) + "\n";
  if (process.argv[2] === "--check") {
    assert.equal(
      readFileSync(new URL("./receipt.json", import.meta.url), "utf8"),
      text,
    );
    console.log("CORE-001 Task A receipt byte-identical");
  } else process.stdout.write(text);
}
