import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  readBundledSyntheticScene,
  writeBundledSyntheticScene,
} from "../dist/bundled-synthetic.js";

const fixtureUrl = new URL(
  "../tests/bundled-synthetic/fresh-wedge.json",
  import.meta.url,
);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

test("normal core build runs the internal bundled synthetic scene in Node", async () => {
  assert.equal(typeof globalThis.crypto?.subtle?.digest, "function");
  assert.equal(typeof globalThis.window, "undefined");
  assert.equal(typeof globalThis.document, "undefined");

  const artifact = await writeBundledSyntheticScene(
    readFileSync(fixtureUrl, "utf8"),
  );
  const descriptor = JSON.parse(artifact.descriptorJson);
  assert.equal(descriptor.definition.source, null);
  assert.equal(artifact.bytes.byteLength, 72);
  assert.equal(descriptor.buffer.sha256, sha256(artifact.bytes));

  const scene = await readBundledSyntheticScene(
    artifact.descriptorJson,
    artifact.bytes,
  );
  assert.deepEqual(scene.serialize(), artifact);
  assert.equal(scene.placementKey, '["loom/β","panel/δ"]');
  assert.deepEqual(scene.anchor.parentPosition, [0.25, 0.5, -0.125]);

  // Change a valid encoded position and refresh its authentic checksums.
  // The mesh must still agree with the unchanged included recipe.
  const altered = artifact.bytes.slice();
  const positions = descriptor.provenance.members.find(
    (member) => member.role === "evaluated-position",
  );
  assert.ok(positions);
  new DataView(altered.buffer).setFloat32(
    positions.byteOffset + positions.byteStride,
    0.75,
    true,
  );
  positions.sha256 = sha256(
    altered.subarray(
      positions.byteOffset,
      positions.byteOffset + positions.byteLength,
    ),
  );
  descriptor.buffer.sha256 = sha256(altered);
  await assert.rejects(
    readBundledSyntheticScene(JSON.stringify(descriptor), altered),
    { name: "BundledSyntheticSceneError", code: "recipe-mismatch" },
  );
});
