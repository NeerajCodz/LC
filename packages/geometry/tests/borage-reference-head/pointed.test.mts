import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageOriginalCymeBracts } from "../../src/borage/first-cyme-bract/index.mjs";
import { extractBorageReferenceMatureHead } from "../../src/borage/reference-head/mature.mjs";
import { prepareBorageReferencePointedContour } from "../../src/borage/reference-head/pointed.mjs";
import { referencePedicels } from "../../src/borage/reference-shoot/inflorescences.mjs";

test("preparing all mounted contour variants leaves the exact slot-1 donor untouched", () => {
  const donor = extractBorageReferenceMatureHead(buildBorageOriginalCymeBracts());
  const original = structuredClone(donor);
  const prepareSite = prepareBorageReferencePointedContour(donor);
  for (const { id, stage } of referencePedicels) if (stage === "mature") prepareSite(id);
  assert.deepEqual(donor, original);
});
