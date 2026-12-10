import assert from "node:assert/strict";
import { test } from "node:test";
import { createLegacyRoseOriginPreview as build } from "../index";

for (const [stem, leaves, meshes, geometries, oldCount] of [
  [true, true, 67, 11, 47],
  [true, false, 49, 9, 44],
  [false, true, 48, 8, 43],
  [false, false, 48, 8, 43],
] as const)
  test(`body coverage and preserved old index prefix ${stem}/${leaves}`, () => {
    const r = build({ stem, leaves, quality: "overview" });
    assert.equal(r.assemblyRevision, "mature-support-bodies-v1");
    assert.equal(r.supersedesAssemblyRevision, "mature-transform-only-preview");
    assert.equal(r.instances.length, meshes);
    assert.equal(r.geometries.length, geometries);
    assert.ok(!("transformOnly" in r));
    assert.ok(!("unresolvedSepalPrototype" in r));
    assert.equal(r.instances[42].source.kind, "collar");
    if (stem) assert.equal(r.instances[43].source.kind, "stem");
    if (stem && leaves)
      for (let i = 0; i < 3; i++)
        assert.deepEqual(r.instances[44 + i].source, {
          kind: "rachis",
          sourceSprigIndex: i,
        });
    const sepals = r.instances.slice(oldCount, oldCount + 5);
    assert.deepEqual(
      sepals.map((i) => i.source),
      Array.from({ length: 5 }, (_, sourceSepalIndex) => ({
        kind: "sepal",
        sourceSepalIndex,
      })),
    );
    const leaflets = r.instances.slice(oldCount + 5);
    assert.deepEqual(
      leaflets.map((i) => i.source),
      stem && leaves
        ? Array.from({ length: 15 }, (_, i) => ({
            kind: "leaflet",
            sourceSprigIndex: Math.floor(i / 5),
            sourceLeafletIndex: i % 5,
          }))
        : [],
    );
    assert.equal(new Set(sepals.map((i) => i.geometryIndex)).size, 1);
    assert.equal(r.geometries[sepals[0].geometryIndex].supportKind, "sepal");
    assert.equal(r.geometries[sepals[0].geometryIndex].sourceSeed, 32);
    if (leaflets.length) {
      assert.equal(new Set(leaflets.map((i) => i.geometryIndex)).size, 1);
      assert.notEqual(sepals[0].geometryIndex, leaflets[0].geometryIndex);
      assert.equal(
        r.geometries[leaflets[0].geometryIndex].supportKind,
        "leaf-blade",
      );
      assert.equal(r.geometries[leaflets[0].geometryIndex].sourceSeed, 73);
    }
    assert.ok([...sepals, ...leaflets].every((i) => i.foldedWeight === 0));
    const oldVisits = r.instances
      .slice(0, oldCount)
      .reduce(
        (n, i) => n + r.geometries[i.geometryIndex].positions.length / 3,
        0,
      );
    const sepalVisits =
      (5 * r.geometries[sepals[0].geometryIndex].positions.length) / 3;
    const leafVisits = leaflets.length
      ? (15 * r.geometries[leaflets[0].geometryIndex].positions.length) / 3
      : 0;
    assert.equal(r.bounds.vertexCount, oldVisits + sepalVisits + leafVisits);
  });

test("old petal/collar/stem/rachis geometry indices stay in their original order", () => {
  const r = build({ quality: "overview" });
  assert.deepEqual(
    r.instances.slice(0, 47).map((i) => i.geometryIndex),
    [
      ...[7, 8, 7, 8, 7, 5].flatMap((count, layer) => Array(count).fill(layer)),
      6,
      7,
      8,
      8,
      8,
    ],
  );
  assert.deepEqual(
    r.instances.slice(47).map((i) => i.geometryIndex),
    [...Array(5).fill(9), ...Array(15).fill(10)],
  );
});

test("prior asymmetric finite extreme pose remains finite with appended support bodies", () => {
  const r = build({
    scale: 8.25e307,
    position: [1.3, -2.7, 4.2],
    rotation: [0.31, -0.47, 0.83],
    quality: "overview",
  });
  assert.equal(r.instances.length, 67);
  assert.ok(
    Object.values(r.frames).every((values) => values.every(Number.isFinite)),
  );
  assert.ok(
    r.instances.every((instance) => instance.matrix.every(Number.isFinite)),
  );
  assert.ok([...r.bounds.min, ...r.bounds.max].every(Number.isFinite));
});
