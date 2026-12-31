import assert from "node:assert/strict";
import type * as BorageSource from "../../../../components/flowers/borage/borageGeometry.js";
import type * as SpecimenSource from "../../../../lib/three/specimenModel.js";
import type * as BatchSource from "../../../../lib/three/surfaceBatch.js";
import type * as PoseSource from "../../../../lib/three/surfaceBatchPose.js";
import type * as Three from "three";
import {
  frozenCheckout, frozenThreeRoot, manifest, readFrozenSources, withFrozenModules,
} from "./frozen-checkout.mjs";

const external = process.env.BORAGE_FROZEN_CHECKOUT;
const root = external === undefined
  ? new URL("../../../../", import.meta.url)
  : await frozenCheckout(external);
const frozenBytes = await readFrozenSources(root, manifest.sha256, external !== undefined);
const threeRoot = await frozenThreeRoot(root, external !== undefined);

// Dynamic imports follow the hash/version guards: this is the real frozen evaluator,
// not a second transcription of the new buffer sampler.
const { borage, specimen, batch, pose, three } = external !== undefined
  ? await withFrozenModules(root, frozenBytes, threeRoot, async (source, three) => ({
    borage: await source<typeof BorageSource>("components/flowers/borage/borageGeometry.ts"),
    specimen: await source<typeof SpecimenSource>("lib/three/specimenModel.ts"),
    batch: await source<typeof BatchSource>("lib/three/surfaceBatch.ts"),
    pose: await source<typeof PoseSource>("lib/three/surfaceBatchPose.ts"),
    three: await three<typeof Three>("three"),
  }))
  : {
    borage: await import("../../../../components/flowers/borage/borageGeometry.js"),
    batch: await import("../../../../lib/three/surfaceBatch.js"),
    pose: await import("../../../../lib/three/surfaceBatchPose.js"),
    three: await import("three"),
    specimen: await import("../../../../lib/three/specimenModel.js"),
  };
const { BORAGE_MODEL, BORAGE_STALKS, borageCymeAxis } = borage;
const { specimenClusterPoint } = specimen;
const { createSurfaceBatch, surfaceBatchGroups } = batch;
const { createSurfaceBatchPoses, surfaceBatchVertex, surfaceBatchNormal } = pose;
const {
  BufferGeometry, Euler, Float32BufferAttribute, Vector3, Matrix3, Matrix4, Object3D,
} = three;

export const frozenOracleSources = {
  BORAGE_MODEL,
  BORAGE_STALKS,
  borageCymeAxis,
  specimenClusterPoint,
  three: { Euler, Matrix3, Matrix4, Vector3 },
};

export const sourceOrdinals = [0, 1, 4, 7, 10, 13] as const;
export type Quality = "overview" | "low" | "medium" | "high" | "ultra";
export function oracle(quality: Quality, bloom: number) {
  const { shells, poseAt, dispose } = createOracleBatch(quality, sourceOrdinals);
  try {
    poseAt(bloom);
    return shells;
  } finally {
    dispose();
  }
}

function createOracleBatch(quality: Quality, ordinals: readonly number[]) {
  // No cluster poses: the local endpoints and the unpressed CPU morph are
  // both in the authored flower's coordinates. Sample each V1 shell once.
  const batch = createSurfaceBatch(
    ordinals.map((index) => ({ surface: BORAGE_MODEL.surfaces[index], index })),
    undefined,
    quality,
  );
  const array = (name: string) => batch.getAttribute(name).array as Float32Array;
  const tissueSide = array("tissueSide");
  const bloomStarts = array("lcBloomStart");
  const indices = batch.index!.array;
  const evaluatedPosition = new Float32Array(3 * tissueSide.length);
  const evaluatedNormal = new Float32Array(evaluatedPosition.length);

  let firstVertex = 0;
  let firstIndex = 0;
  const shells = ordinals.map((sourceSurfaceOrdinal) => {
    const surface = BORAGE_MODEL.surfaces[sourceSurfaceOrdinal];
    // Each batch part contributes one outer and one inner vertex run, then
    // the merge appends the next part with its indices offset.
    const inner = tissueSide.indexOf(-1, firstVertex);
    const nextVertex = inner + (inner - firstVertex);
    let nextIndex = firstIndex;
    while (nextIndex < indices.length && indices[nextIndex] < nextVertex)
      nextIndex++;
    const index = new Uint16Array(nextIndex - firstIndex);
    for (let i = firstIndex; i < nextIndex; i++)
      index[i - firstIndex] = indices[i] - firstVertex;

    const view = (buffer: Float32Array, stride: number) =>
      buffer.subarray(firstVertex * stride, nextVertex * stride);
    const shell = {
      sourceSurfaceOrdinal,
      name: surface.name,
      role: surface.role,
      periodic: surface.periodic ?? false,
      thickness: surface.thickness,
      bloomStart: bloomStarts[firstVertex],
      index,
      uv: view(array("uv"), 2),
      color: view(array("color"), 3),
      tissueSide: view(tissueSide, 1),
      position: view(array("position"), 3),
      normal: view(array("normal"), 3),
      closedPosition: view(array("lcClosedPosition"), 3),
      closedNormal: view(array("lcClosedNormal"), 3),
      evaluatedPosition: view(evaluatedPosition, 3),
      evaluatedNormal: view(evaluatedNormal, 3),
    };
    firstVertex = nextVertex;
    firstIndex = nextIndex;
    return shell;
  });
  assert.equal(firstVertex, tissueSide.length, "frozen batch vertex partition");
  assert.equal(firstIndex, indices.length, "frozen batch index partition");

  const target = new Vector3();
  const matrix = new Matrix4();
  const normalMatrix = new Matrix3();
  const uniforms = {
    uBatchBloom: { value: 0 },
    uBatchPressure: { value: 0 },
  };
  return {
    shells,
    poseAt(bloom: number) {
      uniforms.uBatchBloom.value = bloom;
      for (let i = 0; i < tissueSide.length; i++) {
        surfaceBatchVertex(batch, i, uniforms, target, matrix).toArray(
          evaluatedPosition,
          i * 3,
        );
        surfaceBatchNormal(batch, i, uniforms, target, normalMatrix).toArray(
          evaluatedNormal,
          i * 3,
        );
      }
    },
    dispose: () => batch.dispose(),
  };
}

function calyxSurfaceOrdinals(cluster: number) {
  return BORAGE_MODEL.surfaces.flatMap((surface, ordinal) =>
    surface.cluster === cluster &&
    (surface.name === "white notched borage faucal scale" ||
      surface.name === "hairy persistent borage calyx lobe")
      ? [ordinal]
      : [],
  );
}

export function oracleCalyxSurfaces(quality: Quality, cluster: number) {
  return createOracleWeightedBatch(quality, calyxSurfaceOrdinals(cluster));
}

export function oracleClusterCorolla(quality: Quality, cluster: number) {
  const ordinals = BORAGE_MODEL.surfaces.flatMap((surface, ordinal) =>
    surface.cluster === cluster &&
    (surface.role === "tube" ||
      surface.name === "pointed borage star corolla lobe")
      ? [ordinal]
      : [],
  );
  return createOracleWeightedBatch(quality, ordinals);
}

function createOracleWeightedBatch(
  quality: Quality,
  ordinals: readonly number[],
) {
  const batch = createOracleBatch(quality, ordinals);
  // Only this coefficient probe uses unit pressure, to recover the real CPU
  // folded and open weights without reproducing the implementation's easing.
  const probe = new BufferGeometry();
  const start = new Float32BufferAttribute([0], 1);
  probe.setAttribute("lcBloomStart", start);
  probe.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
  probe.setAttribute(
    "lcClosedPosition",
    new Float32BufferAttribute([1, 0, 0], 3),
  );
  probe.setAttribute(
    "lcPressedPosition",
    new Float32BufferAttribute([0, 1, 0], 3),
  );
  const uniforms = {
    uBatchBloom: { value: 0 },
    uBatchPressure: { value: 1 },
  };
  const target = new Vector3();
  const matrix = new Matrix4();
  const surfaces = batch.shells.map((shell) => {
    // The first positive v in the real UVs starts row two, even for a
    // periodic tube whose first row never reaches u=1.
    const nextRowV = shell.uv.findIndex((value, i) => i % 2 === 1 && value > 0);
    const stride = (nextRowV - 1) / 2;
    return {
      descriptor: BORAGE_MODEL.surfaces[shell.sourceSurfaceOrdinal],
      shell,
      columns: stride - (shell.periodic ? 0 : 1),
      rows: shell.uv.length / (4 * stride) - 1,
      openWeight: 0,
      closedWeight: 0,
    };
  });
  return {
    surfaces,
    poseAt(bloom: number) {
      batch.poseAt(bloom);
      uniforms.uBatchBloom.value = bloom;
      for (const reference of surfaces) {
        start.setX(0, reference.shell.bloomStart);
        const { x, y } = surfaceBatchVertex(probe, 0, uniforms, target, matrix);
        reference.closedWeight = x;
        reference.openWeight = y;
      }
    },
    dispose() {
      probe.dispose();
      batch.dispose();
    },
  };
}

export function oracleClusterOrgans(cluster: number) {
  return BORAGE_MODEL.organs.flatMap((organ, sourceOrganOrdinal) =>
    organ.cluster === cluster ? [{ sourceOrganOrdinal, organ }] : [],
  );
}

export function oracleCalyxBristles(cluster: number) {
  const carriers = calyxSurfaceOrdinals(cluster).filter(
    (ordinal) => BORAGE_MODEL.surfaces[ordinal].role === "calyx",
  );
  const sourceOrganOrdinals = BORAGE_MODEL.organs.flatMap((organ, ordinal) =>
    organ.cluster === cluster && organ.name === "borage calyx bristle hair"
      ? [ordinal]
      : [],
  );
  return sourceOrganOrdinals.map((sourceOrganOrdinal, lobe) => {
    const carrierSurfaceOrdinal = carriers[lobe];
    // This UV is private to the frozen node's closure. Its real attachment
    // is checked against both frozen organ endpoints and the carrier sampler.
    const rootUV = [
      0.5,
      0.36 + ((lobe * 7 + (cluster - 1) * 3) % 5) * 0.08,
    ] as const;
    return {
      sourceOrganOrdinal,
      carrierSurfaceOrdinal,
      rootUV,
      organ: BORAGE_MODEL.organs[sourceOrganOrdinal],
      carrierSample: BORAGE_MODEL.surfaces[carrierSurfaceOrdinal].sample,
    };
  });
}

export function oracleSceneSurfaceSamples(quality: Quality, bloom: number) {
  // The rigid ambient scene uses cross-cluster batches with Float32 pose data.
  // The substrate/world parent is outside those head-local poses.
  const substrate = new Object3D();
  substrate.position.set(2, -1, 3);
  substrate.rotation.set(0.23, -0.51, 0.36);
  substrate.scale.setScalar(1.35);
  const head = new Object3D();
  substrate.add(head);

  const poses = createSurfaceBatchPoses(BORAGE_MODEL.clusters);
  const uniforms = {
    uBatchBloom: { value: bloom },
    uBatchPressure: { value: 0 },
    uBatchPoses: { value: poses.texture },
    uBatchHinge: { value: 0 },
  };
  const point = new Vector3();
  const matrix = new Matrix4();
  const normalMatrix = new Matrix3();
  try {
    return surfaceBatchGroups(BORAGE_MODEL, true).flatMap((group) => {
      const batch = createSurfaceBatch(
        group.entries,
        BORAGE_MODEL.clusters,
        quality,
      );
      try {
        const side = batch.getAttribute("tissueSide").array as Float32Array;
        let first = 0;
        const samples = group.entries.flatMap(({ index: sourceSurfaceOrdinal }) => {
          const inner = side.indexOf(-1, first);
          const count = 2 * (inner - first);
          assert.ok(count > 0, `frozen scene partition: ${sourceSurfaceOrdinal}`);
          const samples = [0, count / 2 - 1, count - 1].map((vertexIndex) => {
            const k = first + vertexIndex;
            const headPosition = surfaceBatchVertex(
              batch, k, uniforms, point, matrix,
            ).toArray();
            const mountedPosition = head.localToWorld(point).toArray();
            const headNormal = surfaceBatchNormal(
              batch, k, uniforms, point, normalMatrix,
            ).toArray();
            return {
              sourceSurfaceOrdinal,
              vertexIndex,
              headPosition,
              headNormal,
              mountedPosition,
            };
          });
          first += count;
          return samples;
        });
        assert.equal(first, side.length, "frozen scene vertex partition");
        return samples;
      } finally {
        batch.dispose();
      }
    });
  } finally {
    poses.texture.dispose();
  }
}

// A deliberately different path for the negative control. Analytic stage sampling
// must not be mistaken for the production endpoint-shell morph.
export function analyticLobePoint(stage: number) {
  return BORAGE_MODEL.surfaces[1].sample(0.5, 0.5, stage);
}
