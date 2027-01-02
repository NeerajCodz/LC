import assert from "node:assert/strict";
import { test } from "node:test";
import { oracleClusterCorolla, type Quality } from "./oracle.mjs";

const moduleUrl =
  process.env.BORAGE_PREVIEW_MODULE ??
  new URL("../../src/borage/legacy-corolla-preview/index.mts", import.meta.url)
    .href;
const runtime: typeof import("../../src/borage/legacy-corolla-preview/index.mjs") =
  await import(moduleUrl);
const evaluate = runtime.evaluateBorageClusterCorollaPreview;

const qualities: Quality[] = ["overview", "low", "medium", "high", "ultra"];
const clusters = [
  { ordinal: 1, young: false },
  { ordinal: 2, young: false },
  { ordinal: 3, young: false },
  { ordinal: 4, young: false },
  { ordinal: 5, young: true },
  { ordinal: 6, young: true },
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
const derivedFields = new Set<string>([
  "sourceSurfaceOrdinal",
  "columns",
  "rows",
  "bloomStart",
  "openWeight",
  ...shellAttributes,
]);

for (const { ordinal, young } of clusters) {
  for (const quality of qualities) {
    test(`${quality}/cluster ${ordinal}: preserves the six ordered frozen corolla shells and their unposed ambient morph`, (t) => {
      const frozen = oracleClusterCorolla(quality, ordinal);
      t.after(frozen.dispose);
      const sourceOrdinals = frozen.surfaces.map(
        ({ shell }) => shell.sourceSurfaceOrdinal,
      );
      const authoredKeys = frozen.surfaces.map(({ descriptor }) =>
        Object.getOwnPropertyNames(descriptor).sort(),
      );
      const blooms = new Set([0, 0.25, 0.5, 0.75, 1]);
      if (quality === "overview") {
        for (const { shell } of frozen.surfaces) {
          const start = shell.bloomStart;
          blooms.add(Math.max(0, start - 1e-5));
          blooms.add(start);
          blooms.add(start + 1e-5);
        }
      }

      for (const bloom of blooms) {
        const preview = evaluate(quality, bloom, ordinal);
        const frame = `${quality}/cluster ${ordinal}/bloom ${bloom}`;
        frozen.poseAt(bloom);
        assert.equal(preview.sourceClusterOrdinal, ordinal, `${frame}/owner`);
        assert.equal(
          preview.delay,
          frozen.surfaces[0].descriptor.delay,
          `${frame}/delay`,
        );
        assert.equal(preview.young, young, `${frame}/maturity`);
        assert.equal(
          preview.coordinateSpace,
          ordinal === 1 ? "first-mature-flower-local" : "borage-flower-local",
          `${frame}/coordinate space`,
        );
        assert.equal(preview.units, "legacy-authored-units-unresolved");
        assert.equal(preview.surfaces.length, 6, `${frame}/surface count`);
        assert.deepEqual(
          preview.surfaces.map((surface) => surface.sourceSurfaceOrdinal),
          sourceOrdinals,
          `${frame}/frozen global surface ordinals in order`,
        );
        for (const [i, reference] of frozen.surfaces.entries()) {
          const { descriptor, shell, columns, rows } = reference;
          const surface = preview.surfaces[i];
          const context = `${frame}/surface ${shell.sourceSurfaceOrdinal}`;
          assert.deepEqual(
            Object.getOwnPropertyNames(surface)
              .filter((key) => !derivedFields.has(key))
              .sort(),
            authoredKeys[i],
            `${context}/authored field presence`,
          );
          for (const key of authoredKeys[i]) {
            if (key !== "sample") {
              assert.deepEqual(
                Reflect.get(surface, key),
                Reflect.get(descriptor, key),
                `${context}/${key}`,
              );
            }
          }
          assert.deepEqual(
            [surface.columns, surface.rows],
            [columns, rows],
            `${context}/frozen UV grid`,
          );
          if (quality === "overview") {
            const lobeResolution = young ? 1 : 2;
            assert.deepEqual(
              [surface.columns, surface.rows],
              descriptor.role === "tube"
                ? [5, 1]
                : [lobeResolution, lobeResolution],
              `${context}/authored overview grid`,
            );
            if (bloom === 0) {
              for (const [u, v] of [
                [0.23, 0.61],
                [0.83, 0.27],
              ]) {
                for (const stage of [0, 0.37, 1]) {
                  assert.deepEqual(
                    surface.sample(u, v, stage),
                    descriptor.sample(u, v, stage),
                    `${context}/authored off-grid sample (${u}, ${v}, ${stage})`,
                  );
                }
              }
            }
          }
          assert.equal(
            surface.bloomStart,
            shell.bloomStart,
            `${context}/Float32 start`,
          );
          assert.equal(
            surface.openWeight,
            reference.openWeight,
            `${context}/open weight`,
          );
          assert.equal(
            1 - surface.openWeight,
            reference.closedWeight,
            `${context}/folded weight`,
          );
          for (const key of shellAttributes) {
            assert.deepEqual(surface[key], shell[key], `${context}/${key}`);
          }
        }
      }
    });
  }
}

test("selected corolla rejects unknown ordinals without defaulting or coercing", () => {
  for (const ordinal of [
    -1,
    0,
    1.5,
    7,
    NaN,
    Infinity,
    -Infinity,
    "1",
    [1],
    { valueOf: () => 1 },
    null,
    undefined,
  ]) {
    assert.throws(() => evaluate("overview", 0.5, ordinal as number), {
      name: "RangeError",
    });
  }
});

test("selected mature and young corollas reject unsupported bloom inputs", () => {
  for (const ordinal of [1, 6]) {
    for (const bloom of [
      NaN,
      Infinity,
      -Infinity,
      -Number.MIN_VALUE,
      1 + Number.EPSILON,
      "0.5",
      [0.5],
      null,
      undefined,
    ]) {
      assert.throws(() => evaluate("overview", bloom as number, ordinal), {
        name: "RangeError",
      });
    }
  }
});
