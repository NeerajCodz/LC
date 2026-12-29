import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { tsImport } from "tsx/esm/api";

const emitted = process.env.LC_TAXONOMY_EMITTED === "1";
const subject = emitted
  ? await import("../dist/catalog.js")
  : await tsImport("../src/catalog.ts", import.meta.url);
const raw = emitted
  ? await import("../dist/generated/authored-catalog.js")
  : await tsImport("../src/generated/authored-catalog.ts", import.meta.url);

test("lists and selects private metadata without importing specimen implementation modules", () => {
  assert.equal(
    typeof subject.lookupAuthoredSpecimen,
    "function",
    "missing private metadata entrypoint",
  );
  const rose = subject.lookupAuthoredSpecimen("rose");
  assert.equal(rose.kind, "authored");
  assert.equal(rose.slug, "rose");
  assert.deepEqual(rose.entrypoint, {
    kind: "legacy-v1-module",
    path: "components/flowers/rose/Rose.tsx",
    exportName: "Rose",
  });
  assert.equal(typeof rose.authoredScientificLabel, "string");
  [
    "specimenId",
    "taxon",
    "geometry",
    "download",
    "artifact",
    "released",
  ].forEach((key) => assert(!(key in rose)));
  assert.equal(subject.lookupAuthoredSpecimen("Rose"), null);
  assert.equal(subject.lookupAuthoredSpecimen("rose "), null);
  assert.equal(subject.lookupAuthoredSpecimen("fixture-target-only"), null);
  assert.equal(
    new Set(subject.authoredCatalog.map(({ slug }) => slug)).size,
    subject.authoredCatalog.length,
  );
  assert.equal(
    subject.authoredCatalog.find(({ slug }) => slug === "rose"),
    rose,
  );
  assert(
    Object.isFrozen(rose) &&
      Object.isFrozen(rose.entrypoint) &&
      Object.isFrozen(subject.authoredCatalog),
  );
});

test("matches current V1 catalog membership, order, and authored labels", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=commonjs",
      "-e",
      `const { readCatalogMetadata } = require("./scripts/taxonomy/catalog-source.ts");
process.stdout.write(JSON.stringify(readCatalogMetadata(process.cwd())));`,
    ],
    { cwd: root, encoding: "utf8" },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || `signal: ${result.signal}`);
  assert.deepEqual(
    subject.authoredCatalog.map((row) => ({
      slug: row.slug,
      name: row.displayName,
      scientificName: row.authoredScientificLabel,
      family: row.authoredFamilyLabel,
    })),
    JSON.parse(result.stdout),
  );
});

test("restored V1 specimens are selectable and searchable as authored metadata", () => {
  const restored = [
    [
      "trillium",
      "Great White Trillium",
      "Trillium grandiflorum",
      "Melanthiaceae",
      "Trillium",
    ],
    ["datura", "Devil’s Trumpet", "Datura stramonium", "Solanaceae", "Datura"],
    ["allium", "Giant Allium", "Allium giganteum", "Amaryllidaceae", "Allium"],
    [
      "grevillea",
      "Rosemary Grevillea",
      "Grevillea rosmarinifolia",
      "Proteaceae",
      "Grevillea",
    ],
    [
      "calceolaria",
      "Yellow Slipperwort",
      "Calceolaria integrifolia",
      "Calceolariaceae",
      "Calceolaria",
    ],
  ];
  for (const [
    slug,
    displayName,
    authoredScientificLabel,
    authoredFamilyLabel,
    exportName,
  ] of restored) {
    assert.deepEqual(
      subject.lookupAuthoredSpecimen(slug),
      {
        kind: "authored",
        slug,
        displayName,
        authoredScientificLabel,
        authoredFamilyLabel,
        entrypoint: {
          kind: "legacy-v1-module",
          path: `components/flowers/${slug}/${exportName}.tsx`,
          exportName,
        },
      },
      slug,
    );
    assert(
      subject
        .searchAuthoredSpecimens(authoredScientificLabel)
        .some((row) => row.slug === slug),
      `missing search result for ${slug}`,
    );
  }
});

test("search uses authored labels, keeps stable source order, and bounds returned metadata", () => {
  assert.equal(
    typeof subject.searchAuthoredSpecimens,
    "function",
    "missing private search",
  );
  assert(
    subject
      .searchAuthoredSpecimens("  ROSA  ")
      .some(({ slug }) => slug === "rose"),
  );
  assert.deepEqual(subject.searchAuthoredSpecimens("  "), []);
  assert.deepEqual(
    subject.searchAuthoredSpecimens("e", 2),
    subject.authoredCatalog
      .filter((row) =>
        [
          row.slug,
          row.displayName,
          row.authoredScientificLabel,
          row.authoredFamilyLabel,
        ].some((field) => field.toLowerCase().includes("e")),
      )
      .slice(0, 2),
  );
  assert.throws(() => subject.searchAuthoredSpecimens("one", -1), RangeError);
});

test("raw authored tuples cannot be modified before a private catalog import", () => {
  assert(Object.isFrozen(raw.sourceRows));
  assert(raw.sourceRows.every(Object.isFrozen));
  assert.throws(() => {
    raw.sourceRows[0][0] = "untrusted-edit";
  }, TypeError);
});
