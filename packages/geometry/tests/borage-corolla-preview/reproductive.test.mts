import assert from "node:assert/strict";
import { test } from "node:test";
import { oracleClusterOrgans } from "./oracle.mjs";

const emittedEntry = process.env.BORAGE_PREVIEW_MODULE;
const previewEntry = new URL(
  emittedEntry || "../../src/borage/legacy-corolla-preview/index.mts",
  import.meta.url,
);
const extension = emittedEntry ? "mjs" : "mts";
const reproductive: typeof import("../../src/borage/legacy-corolla-preview/reproductive.mjs") =
  await import(new URL(`reproductive.${extension}`, previewEntry).href);
const calyx: typeof import("../../src/borage/legacy-corolla-preview/calyx.mjs") =
  await import(new URL(`calyx.${extension}`, previewEntry).href);
const evaluate = reproductive.evaluateBorageReproductivePreview;
type Organ = ReturnType<typeof evaluate>["organs"][number];

const clusters = [1, 2, 3, 4, 5, 6] as const;
const stamenRoles = ["filament", "appendage", "anther"] as const;
const bristleName = "borage calyx bristle hair";

for (const ordinal of clusters) {
  test(`cluster ${ordinal}: preserves all 17 ordered frozen reproductive descriptors`, () => {
    const preview = evaluate(ordinal);
    const frozen = oracleClusterOrgans(ordinal).filter(
      ({ organ }) => organ.name !== bristleName,
    );
    const ownerId = `borage-preview/cluster/${ordinal}`;
    assert.equal(preview.cluster.id, ownerId);
    assert.equal(preview.cluster.sourceClusterOrdinal, ordinal);
    assert.equal(preview.cluster.kind, ordinal >= 5 ? "young" : "mature");
    assert.equal(
      preview.coordinateSpace,
      ordinal === 1 ? "first-mature-flower-local" : "borage-flower-local",
    );
    assert.equal(preview.units, "legacy-authored-units-unresolved");
    assert.equal(frozen.length, 17);
    assert.equal(preview.organs.length, frozen.length);

    for (const [index, { organ, sourceOrganOrdinal }] of frozen.entries()) {
      const actual = preview.organs[index];
      const id = `borage-preview/organ/${sourceOrganOrdinal}`;
      const role = index < 15 ? stamenRoles[index % 3] : index === 15 ? "style" : "ovary";
      const expected = { ...organ, id, sourceOrganOrdinal, ownerId, role };
      assert.deepEqual(
        Object.getOwnPropertyNames(actual).sort(),
        Object.getOwnPropertyNames(expected).sort(),
        `${id}/authored field presence (including own undefined fields)`,
      );
      assert.deepEqual(actual, expected, `${id}/frozen descriptor`);
    }
  });
}

function foldedPoints(organ: Organ) {
  assert.ok("foldedPoints" in organ && organ.foldedPoints, `${organ.id}/folded path`);
  return organ.foldedPoints;
}

test("young stamens open 4% from the mature folded path, with a distinct style and static ovary", () => {
  const mature = evaluate(1).organs;
  const matureStyle = mature[15];
  assert.ok(matureStyle.points[2][1] > foldedPoints(matureStyle)[2][1]);

  for (const ordinal of [5, 6]) {
    const young = evaluate(ordinal).organs;
    for (let i = 0; i < 15; i++) {
      const organ = young[i];
      const matureOrgan = mature[i];
      const folded = foldedPoints(organ);
      assert.deepEqual(folded, foldedPoints(matureOrgan), `${organ.id}/folded path`);
      for (const [j, point] of organ.points.entries()) {
        assert.ok(point[1] > folded[j][1] && point[1] < matureOrgan.points[j][1],
          `${organ.id}/point ${j} opens upward but stays below mature open`);
        for (const axis of [0, 1, 2] as const) {
          const youngDelta = point[axis] - folded[j][axis];
          const matureDelta = matureOrgan.points[j][axis] - folded[j][axis];
          // Subtracting separately rounded endpoint coordinates incurs roundoff.
          assert.ok(
            Math.abs(youngDelta - 0.04 * matureDelta) <= 1e-15,
            `${organ.id}/point ${j}/axis ${axis}: 4% of mature opening`,
          );
        }
      }
    }

    const style = young[15];
    const foldedStyle = foldedPoints(style);
    assert.deepEqual(foldedStyle, foldedPoints(matureStyle));
    assert.deepEqual(style.points[2], foldedStyle[2], `${style.id}/fixed stigma tip`);
    assert.ok(style.points[0][1] > foldedStyle[0][1], `${style.id}/moving base`);
    assert.ok(style.points[1][1] > foldedStyle[1][1], `${style.id}/moving midsection`);
    assert.deepEqual(young[16].points, mature[16].points, `${young[16].id}/static ovary`);
  }
});

test("all 26 calyx bristles retain their own ordered source slots outside the reproductive sets", () => {
  const bristleIds = new Set<string>();
  for (const ordinal of clusters) {
    const frozen = oracleClusterOrgans(ordinal);
    const { organs } = evaluate(ordinal);
    const { bristles } = calyx.evaluateBorageCalyxPreview("overview", 0, ordinal);
    assert.deepEqual(
      bristles.map(({ id, sourceOrganOrdinal, name, cluster }) => ({
        id, sourceOrganOrdinal, name, cluster,
      })),
      frozen
        .filter(({ organ }) => organ.name === bristleName)
        .map(({ organ, sourceOrganOrdinal }) => ({
          id: `borage-preview/organ/${sourceOrganOrdinal}`,
          sourceOrganOrdinal,
          name: organ.name,
          cluster: organ.cluster,
        })),
      `cluster ${ordinal}/bristles keep their identities and relative order`,
    );
    assert.deepEqual(
      [...organs, ...bristles]
        .sort((a, b) => a.sourceOrganOrdinal - b.sourceOrganOrdinal)
        .map(({ id, sourceOrganOrdinal }) => [id, sourceOrganOrdinal]),
      frozen.map(({ sourceOrganOrdinal }) => [
        `borage-preview/organ/${sourceOrganOrdinal}`,
        sourceOrganOrdinal,
      ]),
      `cluster ${ordinal}/reproduction and bristles partition the frozen slots`,
    );
    for (const { id } of bristles) bristleIds.add(id);
  }
  assert.equal(bristleIds.size, 26, "globally distinct bristle IDs");
});
