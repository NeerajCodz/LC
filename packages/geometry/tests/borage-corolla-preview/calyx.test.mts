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

for (const quality of qualities) {
  for (const bloom of blooms) {
    test(`${quality}/${bloom}: frozen scale and calyx shells in the ambient CPU morph`, () => {
      const { surfaces, coordinateSpace, units } = evaluate(quality, bloom);
      const expected = oracleCalyxSurfaces(quality, bloom);
      assert.equal(coordinateSpace, "first-mature-flower-local");
      assert.equal(units, "legacy-authored-units-unresolved");
      assert.deepEqual(
        surfaces.map(({ sourceSurfaceOrdinal }) => sourceSurfaceOrdinal),
        expected.map(({ shell }) => shell.sourceSurfaceOrdinal),
        "ordered frozen surface ordinals",
      );
      for (const [i, reference] of expected.entries()) {
        const surface = surfaces[i];
        const id = `borage-preview/surface/${reference.shell.sourceSurfaceOrdinal}`;
        const context = `${id}/${quality}/bloom=${bloom}`;
        assert.equal(surface.id, id, `${context}/id`);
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
          assert.deepEqual(
            surface[key],
            reference.shell[key],
            `${context}/${key}`,
          );
        }
        for (const stage of [0, 1] as const) {
          assert.deepEqual(
            surface.sample(0.33, 0.61, stage),
            reference.descriptor.sample(0.33, 0.61, stage),
            `${context}/off-grid sampler endpoint ${stage}`,
          );
        }
      }
    });
  }
}

test("five frozen calyx bristles preserve authored paths, radii and analytic endpoint roots", () => {
  const { bristles, surfaces, coordinateSpace, units } = evaluate(
    "overview",
    0.5,
  );
  const expected = oracleCalyxBristles();
  assert.equal(coordinateSpace, "first-mature-flower-local");
  assert.equal(units, "legacy-authored-units-unresolved");
  assert.deepEqual(
    bristles.map(({ sourceOrganOrdinal }) => sourceOrganOrdinal),
    expected.map(({ sourceOrganOrdinal }) => sourceOrganOrdinal),
    "ordered frozen bristle organ ordinals",
  );
  for (const [i, reference] of expected.entries()) {
    const bristle = bristles[i];
    const id = `borage-preview/organ/${reference.sourceOrganOrdinal}`;
    const carrierId = `borage-preview/surface/${reference.carrierSurfaceOrdinal}`;
    assert.equal(bristle.id, id, `${id}/id`);
    assert.equal(
      bristle.carrierSurfaceOrdinal,
      reference.carrierSurfaceOrdinal,
      `${id}/carrier ordinal`,
    );
    assert.equal(bristle.carrierSurfaceId, carrierId, `${id}/carrier ID`);
    assert.deepEqual(bristle.rootUV, reference.rootUV, `${id}/authored root UV`);
    const carrier = surfaces.find(
      (surface) => surface.id === bristle.carrierSurfaceId,
    );
    assert.ok(carrier, `${id}/missing calyx carrier ${carrierId}`);
    // These are direct sampler roots, not welded vertices or cage attachments.
    for (const [stage, key] of [
      [0, "foldedPoints"],
      [1, "points"],
    ] as const) {
      const context = `${id}/${carrierId}/${stage ? "open" : "folded"} root`;
      const root = bristle[key]?.[0];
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
      for (const other of surfaces) {
        if (other.role !== "calyx" || other === carrier) continue;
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
