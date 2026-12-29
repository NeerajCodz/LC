import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseInstanceId, parseOrganId, placementKey } from "@lc/core/preview";
import { verifyStaticDerivation } from "../dist/static-derivation-proof.js";

const fixtures = new URL(
  "../../../tests/evidence/tickets/CORE-002/fixtures/",
  import.meta.url,
);
const input = {
  descriptor: readFileSync(new URL("fan-v2.json", fixtures), "utf8"),
  payload: readFileSync(new URL("fan-v2.bin", fixtures)),
};
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const select = (instanceId, organId) => ({
  placementId: placementKey(parseInstanceId(instanceId), parseOrganId(organId)),
  organId,
});
const selector = select("left", "stem");
const recipeRevision = 1;

test("the compiled witness verifies the frozen v2 fan's static stalk in organ-local space", async () => {
  // Pin the tracked descriptor independently of Git's checkout line endings.
  // The job below still protects the exact descriptor text passed to Core.
  assert.equal(
    sha256(input.descriptor.replaceAll("\r\n", "\n")),
    "6939afb238e0e7fd26626e0bad899b469e2b9ec8b736932b2b51f150890145a1",
  );
  const job = {
    schema: "static-derivation-job/1",
    descriptorSha256: sha256(input.descriptor),
    payloadSha256: "95bc7291b7e63438ab1f2908603256f75f64346a2854e9a39d2448037e8b3b22",
    payloadByteLength: 696,
    selector: { placementId: '["left","stem"]', organId: "stem" },
    recipe: "static-core-sample/1",
    recipeRevision,
    backend: "cpu",
  };
  const receipt = await verifyStaticDerivation(input, selector, recipeRevision);
  assert.deepEqual(receipt, {
    job,
    jobSha256: sha256(JSON.stringify(job)),
    observations: {
      meshId: "stalk",
      vertexCount: 4,
      indexCount: 6,
      triangleCount: 2,
      triangle: [0, 2, 1],
      tangent: [-1, 0, 0, -1],
      organRole: "axis",
      materialId: "green",
      bounds: { min: [-0.0078125, 0, 0], max: [0.0078125, 0.25, 0] },
    },
    claim: "cpu-organ-local-static-sample",
  });
  assert.deepEqual(
    await verifyStaticDerivation(input, selector, recipeRevision, receipt),
    receipt,
  );
  assert.equal(sha256(input.payload), job.payloadSha256);
});

test("a recipe revision or descriptor-only material change makes the old receipt stale", async () => {
  const prior = await verifyStaticDerivation(input, selector, recipeRevision);
  const nextRevision = recipeRevision + 1;
  const revised = await verifyStaticDerivation(input, selector, nextRevision);
  assert.notEqual(revised.jobSha256, prior.jobSha256);
  assert.deepEqual(revised.observations, prior.observations);
  await assert.rejects(
    verifyStaticDerivation(input, selector, nextRevision, prior),
    { message: "Static derivation job mismatch" },
  );

  // Change only green's valid roughness, retaining the exact binary companion.
  const changed = {
    ...input,
    descriptor: input.descriptor.replace('"roughness": 0.75', '"roughness": 0.5'),
  };
  const rematerialized = await verifyStaticDerivation(changed, selector, recipeRevision);
  assert.notEqual(rematerialized.job.descriptorSha256, prior.job.descriptorSha256);
  assert.equal(rematerialized.job.payloadSha256, prior.job.payloadSha256);
  assert.deepEqual(rematerialized.observations, prior.observations);
  assert.notEqual(rematerialized.jobSha256, prior.jobSha256);
  await assert.rejects(
    verifyStaticDerivation(changed, selector, recipeRevision, prior),
    { message: "Static derivation job mismatch" },
  );
});

test("the frozen descriptor rejects a corrupt payload even with its prior receipt", async () => {
  const prior = await verifyStaticDerivation(input, selector, recipeRevision);
  const payload = Buffer.from(input.payload);
  payload[0] ^= 1;
  await assert.rejects(
    verifyStaticDerivation({ ...input, payload }, selector, recipeRevision, prior),
    { code: "checksum", path: "$.snapshot.buffer.sha256" },
  );
});

test("missing and mismatched selectors cannot fall back to a mesh", async () => {
  await assert.rejects(
    verifyStaticDerivation(input, select("left", "missing"), recipeRevision),
    { message: "Static derivation organ not found" },
  );
  for (const wrong of [select("missing", "stem"), { ...selector, organId: "fan" }]) {
    await assert.rejects(verifyStaticDerivation(input, wrong, recipeRevision), {
      message: "Static derivation placement not found",
    });
  }
  await assert.rejects(
    verifyStaticDerivation(input, select("left", "fan"), recipeRevision),
    { message: "Static derivation requires a static mesh" },
  );
});

test("the correct job address does not excuse tampered expected fields", async () => {
  const prior = await verifyStaticDerivation(input, selector, recipeRevision);
  await assert.rejects(
    verifyStaticDerivation(input, selector, recipeRevision, {
      ...prior,
      job: { ...prior.job, recipeRevision: recipeRevision + 1 },
    }),
    { message: "Static derivation job mismatch" },
  );
  await assert.rejects(
    verifyStaticDerivation(input, selector, recipeRevision, {
      ...prior,
      observations: { ...prior.observations, triangle: [0, 1, 2] },
    }),
    { message: "Static derivation receipt mismatch" },
  );
});

test("two fresh Node processes produce byte-identical receipts for the same frozen inputs", async () => {
  const probe = `
    import { readFileSync } from "node:fs";
    import { verifyStaticDerivation } from "./dist/static-derivation-proof.js";
    const { descriptor, payload, selector, recipeRevision } = JSON.parse(readFileSync(0, "utf8"));
    const receipt = await verifyStaticDerivation(
      { descriptor, payload: Buffer.from(payload, "base64") }, selector, recipeRevision,
    );
    process.stdout.write(JSON.stringify(receipt));
  `;
  const args = ["--input-type=module", "--eval", probe];
  const options = {
    cwd: new URL("../", import.meta.url),
    input: JSON.stringify({
      descriptor: input.descriptor,
      payload: input.payload.toString("base64"),
      selector,
      recipeRevision,
    }),
    timeout: 10_000,
  };
  const receipt = await verifyStaticDerivation(input, selector, recipeRevision);
  const first = execFileSync(process.execPath, args, options);
  const second = execFileSync(process.execPath, args, options);
  assert.deepEqual(first, Buffer.from(JSON.stringify(receipt)));
  assert.deepEqual(second, first);
});
