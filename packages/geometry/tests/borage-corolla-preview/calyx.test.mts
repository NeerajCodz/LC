import assert from "node:assert/strict";
import { test } from "node:test";
import {
  oracleCalyxBristles,
  oracleCalyxSurfaces,
  type Quality,
} from "./oracle.mjs";

const emittedCorolla = process.env.BORAGE_PREVIEW_MODULE;
const calyxModule = emittedCorolla
  ? new URL("calyx.mjs", new URL(emittedCorolla, import.meta.url))
  : new URL("../../src/borage/legacy-corolla-preview/calyx.mts", import.meta.url);
const runtime: typeof import("../../src/borage/legacy-corolla-preview/calyx.mjs") =
  await import(calyxModule.href);
const evaluate = runtime.evaluateBorageCalyxPreview;

const qualities: Quality[] = ["overview", "low", "medium", "high", "ultra"];
const blooms = [0, 0.003, 0.016, 0.25, 0.5, 0.75, 1];
const clusters = [
  { ordinal: 1, delay: 0, bristles: [13, 17, 21, 25, 29] },
  { ordinal: 2, delay: 0.03, bristles: [35, 39, 43, 47, 51] },
  { ordinal: 3, delay: 0.06, bristles: [57, 61, 65, 69, 73] },
  { ordinal: 4, delay: 0.09, bristles: [79, 83, 87, 91, 95] },
  { ordinal: 5, delay: 0.12, bristles: [101, 105, 109] },
  { ordinal: 6, delay: 0.14, bristles: [121, 125, 129] },
] as const;
const shellAttributes = [
  "index",
  "uv",
  "color",
  "tissueSide",
  "position",
  "normal",
  "closedPosition",
  "closedNormal",
  "evaluatedPosition",
  "evaluatedNormal",
] as const;
const previewSurfaceFields = new Set<string>([
  "id",
  "sourceSurfaceOrdinal",
  "columns",
  "rows",
  "bloomStart",
  "openWeight",
  ...shellAttributes,
]);
const previewBristleFields = new Set([
  "id",
  "sourceOrganOrdinal",
  "carrierSurfaceId",
  "carrierSurfaceOrdinal",
  "rootUV",
]);

function assertAuthoredFields(
  actual: object,
  expected: object,
  previewFields: ReadonlySet<string>,
  context: string,
) {
  const expectedKeys = Object.getOwnPropertyNames(expected).sort();
  assert.deepEqual(
    Object.getOwnPropertyNames(actual)
      .filter((key) => !previewFields.has(key))
      .sort(),
    expectedKeys,
    `${context}/authored field presence`,
  );
  for (const key of expectedKeys) {
    // Compare sampler outputs, not the identity of the two implementations.
    if (key !== "sample") {
      assert.deepEqual(
        Reflect.get(actual, key),
        Reflect.get(expected, key),
        `${context}/${key}`,
      );
    }
  }
}

for (const { ordinal, delay, bristles: bristleOrdinals } of clusters) {
  for (const quality of qualities) {
    test(`${quality}/cluster ${ordinal}: frozen scale and calyx shells in the ambient CPU morph`, (t) => {
      const frozen = oracleCalyxSurfaces(quality, ordinal);
      t.after(frozen.dispose);
      const surfaceOrdinals = frozen.surfaces.map(
        ({ shell }) => shell.sourceSurfaceOrdinal,
      );

      function check(bloom: number, selectCluster = ordinal !== 1) {
        const preview = selectCluster
          ? evaluate(quality, bloom, ordinal)
          : evaluate(quality, bloom);
        const { surfaces, bristles } = preview;
        const frame = `${quality}/cluster ${ordinal}/bloom=${bloom}`;
        frozen.poseAt(bloom);
        assert.deepEqual(
          Object.getOwnPropertyNames(preview).sort(),
          ["bloom", "bristles", "coordinateSpace", "quality", "surfaces", "units"],
          `${frame}/result fields`,
        );
        assert.equal(
          preview.coordinateSpace,
          ordinal === 1 ? "first-mature-flower-local" : "borage-flower-local",
          `${frame}/coordinate space`,
        );
        assert.equal(preview.units, "legacy-authored-units-unresolved");
        assert.equal(preview.quality, quality);
        assert.equal(preview.bloom, bloom);
        assert.equal(surfaces.length, 10, `${frame}/surface count`);
        assert.deepEqual(
          surfaces.map(({ sourceSurfaceOrdinal }) => sourceSurfaceOrdinal),
          surfaceOrdinals,
          `${frame}/ordered frozen surface ordinals`,
        );
        assert.deepEqual(
          bristles.map(({ sourceOrganOrdinal }) => sourceOrganOrdinal),
          bristleOrdinals,
          `${frame}/ordered frozen bristle organ ordinals`,
        );
        for (const [i, reference] of frozen.surfaces.entries()) {
          const surface = surfaces[i];
          const id = `borage-preview/surface/${reference.shell.sourceSurfaceOrdinal}`;
          const context = `${frame}/${id}`;
          const scale = i % 2 === 0;
          assert.equal(surface.id, id, `${context}/id`);
          assert.equal(surface.cluster, ordinal, `${context}/cluster`);
          assert.equal(surface.delay, delay, `${context}/authored delay`);
          assert.equal(surface.role, scale ? "petal" : "calyx", `${context}/role`);
          assertAuthoredFields(
            surface,
            reference.descriptor,
            previewSurfaceFields,
            context,
          );
          assert.deepEqual(
            [surface.columns, surface.rows],
            [reference.columns, reference.rows],
            `${context}/shell grid`,
          );
          if (quality === "overview")
            assert.deepEqual(
              [surface.columns, surface.rows],
              [1, scale || ordinal >= 5 ? 1 : 2],
              `${context}/authored overview grid`,
            );
          assert.equal(
            surface.bloomStart,
            reference.shell.bloomStart,
            `${context}/Float32 bloomStart`,
          );
          assert.equal(
            surface.openWeight,
            reference.openWeight,
            `${context}/CPU open weight`,
          );
          assert.equal(
            1 - surface.openWeight,
            reference.closedWeight,
            `${context}/CPU folded weight`,
          );
          for (const key of shellAttributes) {
            assert.deepEqual(surface[key], reference.shell[key], `${context}/${key}`);
          }
          if (bloom === 0 && !(ordinal === 1 && selectCluster)) {
            for (const stage of [0, 0.5, 1]) {
              assert.deepEqual(
                surface.sample(0.33, 0.61, stage),
                reference.descriptor.sample(0.33, 0.61, stage),
                `${context}/off-grid sampler at ${stage}`,
              );
            }
          }
        }
        return surfaces;
      }

      for (const bloom of blooms) check(bloom);
      if (quality === "overview") {
        if (ordinal === 1) {
          // The explicit first cluster must have the same old local contract.
          check(0.5, true);
        } else {
          // Between the first two absolute Float32 starts, one surface has
          // just begun opening while its neighbor is still fully folded.
          const [scale, calyx] = frozen.surfaces;
          const bloom = (scale.shell.bloomStart + calyx.shell.bloomStart) / 2;
          const [early, late] = check(bloom);
          assert.ok(early.openWeight > 0);
          assert.equal(late.openWeight, 0);
        }
      }
    });
  }

  test(`cluster ${ordinal}: ${bristleOrdinals.length} frozen calyx bristles preserve authored paths, radii and analytic endpoint roots`, () => {
    const { bristles, surfaces } = ordinal === 1
      ? evaluate("overview", 0.5)
      : evaluate("overview", 0.5, ordinal);
    const expected = oracleCalyxBristles(ordinal);
    assert.deepEqual(
      expected.map(({ sourceOrganOrdinal }) => sourceOrganOrdinal),
      bristleOrdinals,
      "actual V1 bristle ordinals",
    );
    assert.deepEqual(
      bristles.map(({ sourceOrganOrdinal }) => sourceOrganOrdinal),
      bristleOrdinals,
      "ordered frozen bristle organ ordinals",
    );
    const calyces = surfaces.filter(({ role }) => role === "calyx");
    assert.deepEqual(
      bristles.map(({ carrierSurfaceId }) => carrierSurfaceId),
      calyces.slice(0, bristleOrdinals.length).map(({ id }) => id),
      "young clusters omit the fourth and fifth carriers' bristles",
    );

    for (const [i, reference] of expected.entries()) {
      const bristle = bristles[i];
      const id = `borage-preview/organ/${reference.sourceOrganOrdinal}`;
      const carrierId = `borage-preview/surface/${reference.carrierSurfaceOrdinal}`;
      const carrier = calyces[i];
      assert.equal(bristle.id, id, `${id}/id`);
      assert.equal(bristle.cluster, ordinal, `${id}/cluster`);
      assert.equal(
        bristle.carrierSurfaceOrdinal,
        reference.carrierSurfaceOrdinal,
        `${id}/carrier ordinal`,
      );
      assert.equal(bristle.carrierSurfaceId, carrierId, `${id}/carrier ID`);
      assert.equal(carrier.id, carrierId, `${id}/selected carrier`);
      assert.deepEqual(bristle.rootUV, reference.rootUV, `${id}/authored root UV`);
      // These are sampler roots, not welded vertices or cage attachments.
      for (const [stage, key] of [
        [0, "foldedPoints"],
        [1, "points"],
      ] as const) {
        const context = `${id}/${carrierId}/${stage ? "open" : "folded"} root`;
        const root = bristle[key]?.[0];
        assert.deepEqual(root, reference.organ[key]?.[0], `${context}/authored organ`);
        assert.deepEqual(
          root,
          reference.carrierSample(...reference.rootUV, stage),
          `${context}/frozen sampler`,
        );
        assert.deepEqual(
          root,
          carrier.sample(...bristle.rootUV, stage),
          `${context}/preview sampler`,
        );
        for (const other of calyces) {
          if (other === carrier) continue;
          assert.notDeepEqual(
            root,
            other.sample(...bristle.rootUV, stage),
            `${context}/wrong carrier ${other.id}`,
          );
        }
      }
      assertAuthoredFields(bristle, reference.organ, previewBristleFields, id);
    }
  });
}

test("rejects unknown cluster ordinals without defaulting, truncating or coercing", () => {
  for (const invalid of [0, -1, 7, 2.5, NaN, Infinity, null, "1", [1]]) {
    assert.throws(() => evaluate("overview", 0.5, invalid as number), {
      name: "RangeError",
      message: "Unsupported Borage preview cluster ordinal",
    });
  }
});
