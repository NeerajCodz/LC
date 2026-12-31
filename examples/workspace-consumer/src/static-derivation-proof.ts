/// <reference types="node" />

import { createHash } from "node:crypto";
import { isDeepStrictEqual, toUSVString } from "node:util";
import { parseInstanceId, placementKey, type Vector3 } from "@lc/core/preview";
import {
  readScene,
  type AuthoredSceneDescriptor,
} from "@lc/core/preview/authored-scene";

type Selector = Readonly<{ placementId: string; organId: string }>;
type DeclaredMesh = AuthoredSceneDescriptor["snapshot"]["meshes"][number];

type StaticJob = Readonly<{
  schema: "static-derivation-job/1";
  descriptorSha256: string;
  payloadSha256: string;
  payloadByteLength: number;
  selector: Selector;
  recipe: "static-core-sample/1";
  recipeRevision: number;
  backend: "cpu";
}>;

type StaticJobReceipt = Readonly<{
  job: StaticJob;
  jobSha256: string;
  observations: Readonly<{
    meshId: string;
    vertexCount: number;
    indexCount: number;
    triangleCount: number;
    triangle: Vector3;
    tangent: readonly [number, number, number, number];
    organRole: string;
    materialId: string;
    bounds: DeclaredMesh["bounds"];
  }>;
  claim: "cpu-organ-local-static-sample";
}>;

/** placementId is Core's canonical placementKey(instanceId, organId) string. */
export async function verifyStaticDerivation(
  input: { descriptor: string; payload: Uint8Array },
  selector: Selector,
  recipeRevision: number,
  expected?: StaticJobReceipt,
): Promise<StaticJobReceipt> {
  const { descriptor: text, payload } = input;
  const { descriptor, summary, meshes } = await readScene(text, payload);
  if (!Number.isSafeInteger(recipeRevision) || recipeRevision <= 0) {
    throw new Error(
      "Static derivation requires a positive safe-integer recipe revision",
    );
  }
  // UTF-8 must encode the exact input, not substitute replacement characters.
  if (toUSVString(text) !== text) {
    throw new Error("Static derivation descriptor is not exactly UTF-8 encodable");
  }

  const { placementId, organId } = selector;
  const organ = descriptor.graph.nodes.find(({ id }) => id === organId);
  if (!organ) throw new Error("Static derivation organ not found");
  // The instance's sparse pose overrides are not its placement inventory.
  const hasPlacement = descriptor.instances.some(
    ({ id }) => placementKey(parseInstanceId(id), organ.id) === placementId,
  );
  if (!hasPlacement) throw new Error("Static derivation placement not found");

  let declaredMesh: DeclaredMesh | undefined;
  for (const candidate of descriptor.snapshot.meshes) {
    if (candidate.organId !== organ.id) continue;
    if (declaredMesh) {
      throw new Error(
        "Static derivation requires exactly one mesh for the selected organ",
      );
    }
    declaredMesh = candidate;
  }
  if (!declaredMesh) {
    throw new Error(
      "Static derivation requires exactly one mesh for the selected organ",
    );
  }
  if (declaredMesh.motion.kind !== "static") {
    throw new Error("Static derivation requires a static mesh");
  }
  const meshId = declaredMesh.id;
  const mesh = meshes.find(({ id }) => id === meshId);
  if (!mesh) throw new Error("Static derivation selected mesh was not decoded");

  // This insertion order defines the versioned job encoding. Core has already
  // validated the checksum and exact length against its private payload copy.
  const job: StaticJob = Object.freeze({
    schema: "static-derivation-job/1",
    descriptorSha256: createHash("sha256").update(text, "utf8").digest("hex"),
    payloadSha256: summary.bufferSha256,
    payloadByteLength: descriptor.snapshot.buffer.byteLength,
    selector: Object.freeze({ placementId, organId }),
    recipe: "static-core-sample/1",
    recipeRevision,
    backend: "cpu",
  });
  const receipt: StaticJobReceipt = Object.freeze({
    job,
    jobSha256: createHash("sha256").update(JSON.stringify(job), "utf8").digest("hex"),
    observations: Object.freeze({
      meshId: mesh.id,
      vertexCount: mesh.vertexCount,
      indexCount: declaredMesh.views.indices.count,
      triangleCount: mesh.triangleCount,
      triangle: mesh.getTriangle(0),
      tangent: mesh.getVertex(0).tangent,
      organRole: organ.role,
      materialId: mesh.materialId,
      // Core verified these against every transformed organ-local rest position.
      bounds: declaredMesh.bounds,
    }),
    claim: "cpu-organ-local-static-sample",
  });
  if (expected !== undefined && !isDeepStrictEqual(expected, receipt)) {
    if (
      expected?.jobSha256 !== receipt.jobSha256 ||
      !isDeepStrictEqual(expected.job, job)
    ) {
      throw new Error("Static derivation job mismatch");
    }
    throw new Error("Static derivation receipt mismatch");
  }
  return receipt;
}
