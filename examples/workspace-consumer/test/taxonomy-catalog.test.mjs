import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("taxonomy resolves only its private metadata export to built ESM", async () => {
  const specifier = "@lc/taxonomy/preview/catalog";
  const linked = fileURLToPath(import.meta.resolve(specifier));
  const expected = fileURLToPath(
    new URL("../../../packages/taxonomy/dist/catalog.js", import.meta.url),
  );
  assert.equal(realpathSync(linked), realpathSync(expected));

  const { authoredCatalog, lookupAuthoredSpecimen } = await import(specifier);
  assert(Object.isFrozen(authoredCatalog));
  assert.equal(
    lookupAuthoredSpecimen("rose"),
    authoredCatalog.find(({ slug }) => slug === "rose"),
  );
  assert.equal(lookupAuthoredSpecimen("Rose"), null);
  assert.equal(lookupAuthoredSpecimen("fixture-target-only"), null);
  assert.equal(lookupAuthoredSpecimen("wfo-0000512325"), null);
  for (const path of [
    "@lc/taxonomy",
    "@lc/taxonomy/src/catalog.ts",
    "@lc/taxonomy/dist/catalog.js",
    "@lc/taxonomy/preview/catalog-views",
  ]) {
    await assert.rejects(import(path), {
      code: "ERR_PACKAGE_PATH_NOT_EXPORTED",
    });
  }
});

test("an emitted TypeScript consumer looks up frozen authored labels and searches them", async () => {
  const { probeTaxonomyCatalog } = await import("../dist/taxonomy-proof.js");
  const { specimen, matches } = probeTaxonomyCatalog(
    "rose",
    " Rosa × hybrida ",
  );
  assert.deepEqual(specimen, {
    kind: "authored",
    slug: "rose",
    displayName: "Rose",
    authoredScientificLabel: "Rosa × hybrida",
    authoredFamilyLabel: "Rosaceae",
    entrypoint: {
      kind: "legacy-v1-module",
      path: "components/flowers/rose/Rose.tsx",
      exportName: "Rose",
    },
  });
  assert(Object.isFrozen(specimen) && Object.isFrozen(specimen.entrypoint));
  assert.deepEqual(matches, [specimen]);
});
