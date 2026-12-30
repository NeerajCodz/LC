import assert from "node:assert/strict";
import { test } from "node:test";
import { oracleClusterOrgans, oracleSceneSurfaceSamples } from "./oracle.mjs";

// These imports follow the legacy source and Three version guards in oracle.mts.
const { BORAGE_MODEL, BORAGE_STALKS } =
  await import("../../../../components/flowers/borage/borageGeometry.js");
const emittedEntry = process.env.BORAGE_PREVIEW_MODULE;
const previewEntry = new URL(
  emittedEntry || "../../src/borage/legacy-corolla-preview/index.mts",
  import.meta.url,
);
const extension = emittedEntry ? "mjs" : "mts";
const previous: typeof import("../../src/borage/legacy-corolla-preview/index.mjs") =
  await import(previewEntry.href);
const calyx: typeof import("../../src/borage/legacy-corolla-preview/calyx.mjs") =
  await import(new URL(`calyx.${extension}`, previewEntry).href);
const reproductive: typeof import("../../src/borage/legacy-corolla-preview/reproductive.mjs") =
  await import(new URL(`reproductive.${extension}`, previewEntry).href);
const dedicated: typeof import("../../src/borage/legacy-corolla-preview/dedicated-cyme.mjs") =
  await import(new URL(`dedicated-cyme.${extension}`, previewEntry).href);
const evaluate = dedicated.evaluateBorageDedicatedCymePreview;

const surfaceFields = [
  "columns", "rows", "bloomStart", "openWeight", "index", "uv", "color",
  "tissueSide", "position", "normal", "closedPosition", "closedNormal",
] as const;
const bristleName = "borage calyx bristle hair";

function assertAuthoredFields(actual: object, source: object, id: string) {
  for (const key of Object.getOwnPropertyNames(source)) {
    assert.ok(Object.hasOwn(actual, key), `${id}/missing ${key}`);
    if (key !== "sample") {
      assert.deepEqual(
        Reflect.get(actual, key),
        Reflect.get(source, key),
        `${id}/${key}`,
      );
    }
  }
}

test("all frozen surface and organ slots are ordered, uniquely named and resolved to their actual owner frames", () => {
  const quality = "overview";
  const bloom = 0.25;
  const snapshot = evaluate(quality, bloom);
  const original = previous.evaluateBorageCymePreview(quality, bloom);
  const { clusters, surfaces, organs } = snapshot;
  assert.equal(snapshot.coordinateSpace, "borage-head-local");
  assert.equal(snapshot.localCoordinateSpace, "owner-cluster-local");
  assert.equal(snapshot.units, "legacy-authored-units-unresolved");
  assert.equal(snapshot.quality, quality);
  assert.equal(snapshot.bloom, bloom);
  assert.equal(clusters.length, 7);
  assert.deepEqual(clusters, original.clusters, "existing rigid frames unchanged");
  assert.deepEqual(
    clusters.map(({ sourceClusterOrdinal, id, kind }) => [sourceClusterOrdinal, id, kind]),
    BORAGE_MODEL.clusters.map((_, i) => [
      i,
      `borage-preview/cluster/${i}`,
      i === 0 ? "cyme" : i < 5 ? "mature" : "young",
    ]),
    "actual frozen frame order",
  );
  assert.equal(surfaces.length, 96);
  assert.equal(organs.length, 138);
  assert.deepEqual(
    surfaces.map(({ sourceSurfaceOrdinal, id, ownerId }) => [sourceSurfaceOrdinal, id, ownerId]),
    BORAGE_MODEL.surfaces.map(({ cluster }, i) => [
      i, `borage-preview/surface/${i}`, clusters[cluster].id,
    ]),
    "actual V1 surface order, including the interleaved lobe triples",
  );
  assert.deepEqual(
    organs.map(({ sourceOrganOrdinal, id, ownerId }) => [sourceOrganOrdinal, id, ownerId]),
    BORAGE_MODEL.organs.map(({ cluster }, i) => [
      i,
      `borage-preview/${i < BORAGE_STALKS.length ? "stalk" : "organ"}/${i}`,
      clusters[cluster].id,
    ]),
    "actual V1 organ order, including hairs interleaved with stamens",
  );
  const ids = [...clusters, ...surfaces, ...organs].map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length, "no ID shared by two source slots");

  const stalks = [snapshot.axis, ...snapshot.pedicels, ...snapshot.bracts];
  const priorStalks = [original.axis, ...original.pedicels, ...original.bracts];
  assert.equal(stalks.length, 10);
  assert.deepEqual(stalks, organs.filter(({ ownerId }) => ownerId === clusters[0].id));
  for (const [ordinal, ref] of BORAGE_STALKS.entries()) {
    const stalk = stalks[ordinal];
    assert.equal(stalk.sourceOrganOrdinal, ordinal);
    assert.equal(stalk.kind, ordinal === 0 ? "axis" : ordinal <= 6 ? "pedicel" : "bract");
    assertAuthoredFields(stalk, ref, stalk.id);
    assertAuthoredFields(stalk, priorStalks[ordinal], stalk.id);
  }
  assert.deepEqual(
    snapshot.pedicels.map(({ tipClusterId, points }) => [tipClusterId, points.at(-1)]),
    clusters.slice(1).map(({ id, position }) => [id, position]),
    "all six path tips still resolve to their mounted flower frames",
  );

  for (const frame of clusters.slice(1)) {
    const ordinal = frame.sourceClusterOrdinal;
    const localCorolla = previous.evaluateBorageClusterCorollaPreview(quality, bloom, ordinal);
    const localCalyx = calyx.evaluateBorageCalyxPreview(quality, bloom, ordinal);
    const localReproductive = reproductive.evaluateBorageReproductivePreview(ordinal);
    const localSurfaces = new Map(
      [...localCorolla.surfaces, ...localCalyx.surfaces].map((s) => [s.sourceSurfaceOrdinal, s]),
    );
    const ownedSurfaces = surfaces.filter(({ ownerId }) => ownerId === frame.id);
    assert.deepEqual(
      ownedSurfaces.map(({ sourceSurfaceOrdinal }) => sourceSurfaceOrdinal),
      BORAGE_MODEL.surfaces.flatMap(({ cluster }, i) => cluster === ordinal ? [i] : []),
      `${frame.id}/ordered corolla, scale and calyx union`,
    );
    assert.equal(ownedSurfaces.length, 16);
    for (const shell of ownedSurfaces) {
      const n = shell.sourceSurfaceOrdinal;
      const source = BORAGE_MODEL.surfaces[n];
      const local = localSurfaces.get(n);
      assert.ok(local, shell.id);
      assertAuthoredFields(shell, source, shell.id);
      assert.equal(shell.periodic, source.periodic ?? false, `${shell.id}/seam type`);
      for (const field of surfaceFields) {
        assert.deepEqual(shell[field], local[field], `${shell.id}/${field} in the original local grid`);
      }
      for (const stage of [0, 0.37, 1]) {
        assert.deepEqual(
          shell.sample(0.23, 0.61, stage),
          source.sample(0.23, 0.61, stage),
          `${shell.id}/authored sampler in its own frame at ${stage}`,
        );
      }
    }

    const ownedOrgans = organs.filter(({ ownerId }) => ownerId === frame.id);
    const sourceOrgans = oracleClusterOrgans(ordinal);
    assert.deepEqual(
      ownedOrgans.map(({ sourceOrganOrdinal }) => sourceOrganOrdinal),
      sourceOrgans.map(({ sourceOrganOrdinal }) => sourceOrganOrdinal),
      `${frame.id}/ordered reproductive and bristle union`,
    );
    assert.deepEqual(
      ownedOrgans.filter(({ kind }) => kind === "reproductive").map(({ id }) => id),
      localReproductive.organs.map(({ id }) => id),
      `${frame.id}/17 reproductive descriptors`,
    );
    assert.deepEqual(
      ownedOrgans.filter(({ kind }) => kind === "bristle").map(({ id }) => id),
      localCalyx.bristles.map(({ id }) => id),
      `${frame.id}/${frame.kind === "young" ? 3 : 5} bristle descriptors`,
    );
    for (const [i, { organ: source }] of sourceOrgans.entries()) {
      const organ = ownedOrgans[i];
      assertAuthoredFields(organ, source, organ.id);
      if (source.name === bristleName) {
        assert.ok(organ.kind === "bristle", organ.id);
        const local = localCalyx.bristles.find(({ id }) => id === organ.id);
        assert.ok(local, organ.id);
        assertAuthoredFields(organ, local, organ.id);
        const carrier = surfaces[organ.carrierSurfaceOrdinal];
        assert.equal(carrier.id, organ.carrierSurfaceId, organ.id);
        assert.equal(carrier.ownerId, frame.id, organ.id);
        assert.equal(carrier.role, "calyx", organ.id);
        assert.deepEqual(organ.points[0], carrier.sample(...organ.rootUV, 1), organ.id);
        assert.deepEqual(organ.foldedPoints[0], carrier.sample(...organ.rootUV, 0), organ.id);
      } else {
        assert.equal(organ.kind, "reproductive", organ.id);
        const local = localReproductive.organs.find(({ id }) => id === organ.id);
        assert.ok(local, organ.id);
        assertAuthoredFields(organ, local, organ.id);
      }
    }
  }
  assert.equal(organs.filter(({ kind }) => kind === "reproductive").length, 102);
  assert.equal(organs.filter(({ kind }) => kind === "bristle").length, 26);

  for (const shell of original.firstCorolla.surfaces) {
    const actual = surfaces[shell.sourceSurfaceOrdinal];
    assert.deepEqual(actual.evaluatedPosition, shell.position, `${shell.id}/existing head positions`);
    assert.deepEqual(actual.evaluatedNormal, shell.normal, `${shell.id}/existing head normals`);
  }
});

function distance(buffer: Float32Array, offset: number, point: readonly number[]) {
  return Math.hypot(
    buffer[offset] - point[0],
    buffer[offset + 1] - point[1],
    buffer[offset + 2] - point[2],
  );
}

for (const [quality, bloom] of [
  ["overview", 0], ["overview", 0.25], ["low", 0.61], ["low", 1],
] as const) {
  test(`${quality}/${bloom}: placed shells sample the rigid Three scene before the substrate transform`, () => {
    const { surfaces } = evaluate(quality, bloom);
    const samples = oracleSceneSurfaceSamples(quality, bloom);
    assert.equal(samples.length, 96 * 3);
    const seen = new Set<number>();
    const youngControls = new Set<number>();
    // Scene pose matrices are packed as Float32 before mixing/placement. The
    // CPU snapshot rounds the flower-local morph before applying its frame.
    const poseRoundoff = 2e-7;
    for (const sample of samples) {
      const { sourceSurfaceOrdinal, vertexIndex, headPosition, headNormal, mountedPosition } =
        sample;
      const shell = surfaces[sourceSurfaceOrdinal];
      const context = `${shell.id}/vertex ${vertexIndex}`;
      const offset = 3 * vertexIndex;
      seen.add(sourceSurfaceOrdinal);
      assert.ok(
        distance(shell.evaluatedPosition, offset, headPosition) <= poseRoundoff,
        `${context}/Three head position`,
      );
      assert.ok(
        distance(shell.evaluatedNormal, offset, headNormal) <= poseRoundoff,
        `${context}/Three head normal`,
      );
      if (shell.cluster >= 5 && shell.role === "tube" && vertexIndex === 0) {
        assert.ok(
          distance(shell.evaluatedPosition, offset, mountedPosition) > 1,
          `${context}/world position must not pass as head-local`,
        );
        youngControls.add(shell.cluster);
      }
    }
    assert.equal(seen.size, 96, "every source shell sampled in the real batch path");
    assert.deepEqual([...youngControls], [5, 6]);
  });
}
