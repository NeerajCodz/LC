import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [url, output] = process.argv.slice(2);
const preview = await import(url);
const fixture = readFileSync(
  new URL("fresh-wedge.json", import.meta.url),
  "utf8",
);
for (const name of ["window", "document", "HTMLCanvasElement", "GPUDevice"]) {
  assert.equal(globalThis[name], undefined);
}
const artifact = await preview.writeBundledSyntheticScene(fixture);
const scene = await preview.readBundledSyntheticScene(
  artifact.descriptorJson,
  artifact.bytes,
);
assert.deepEqual(scene.serialize(), artifact);
writeFileSync(join(output, "fixture.scene.json"), artifact.descriptorJson);
writeFileSync(join(output, "fixture.bin"), artifact.bytes);
const hash = (b) => createHash("sha256").update(b).digest("hex");
console.log(
  JSON.stringify({
    descriptorSha256: hash(artifact.descriptorJson),
    payloadSha256: hash(artifact.bytes),
    definitionId: JSON.parse(artifact.descriptorJson).definition.definitionId,
    organIds: scene.graph.nodes.map((n) => n.id),
    placementKey: scene.placementKey,
    coordinateFrame: scene.graph.coordinateFrame,
    units: scene.graph.units,
    vertexCount: 4,
    triangleCount: 2,
    anchorInParent: scene.anchor.parentPosition,
  }),
);
