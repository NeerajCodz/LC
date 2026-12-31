import assert from "node:assert/strict";
import { createLocalObjectStore } from "../../packages/registry/src/local-object-store.js";
import { openLocalReleasePointer } from "../../packages/registry/src/local-release-pointer.js";
import { createLocalReleaseTransaction } from "../../packages/registry/src/local-release-transaction.js";
import { readSelectedLocalArtifact } from "../../packages/registry/src/read-selected-local-artifact.js";
import type { CompatibilityOptions } from "../../packages/registry/src/resolve-compatible.js";
import type { PublishedArtifactRequest } from "../../packages/registry/src/resolve-published.js";

const [
  objectsRoot,
  manifestsRoot,
  pointerRoot,
  requestJson,
  compatibilityJson,
] = process.argv.slice(2);
assert.ok(
  objectsRoot &&
    manifestsRoot &&
    pointerRoot &&
    requestJson &&
    compatibilityJson,
);
const request: PublishedArtifactRequest = JSON.parse(requestJson);
const compatibility: CompatibilityOptions = JSON.parse(compatibilityJson);
const maxObjectBytes = 64 * 1024;
const [objects, manifests] = await Promise.all([
  createLocalObjectStore({ root: objectsRoot, maxObjectBytes }),
  createLocalObjectStore({ root: manifestsRoot, maxObjectBytes }),
]);
const pointer = openLocalReleasePointer({ root: pointerRoot });
try {
  const release = createLocalReleaseTransaction({
    objects,
    manifests,
    pointer,
  });
  const result = await readSelectedLocalArtifact({
    release,
    objects,
    request,
    compatibility,
  });
  assert.equal(result.status, "resolved");
  console.log(JSON.stringify({ ...result, bytes: Array.from(result.bytes) }));
} finally {
  pointer.close();
}
