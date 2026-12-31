import assert from "node:assert/strict";
import { readFile, realpath, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const leaf = "@lc/species/rose/metadata";
const [metafilePath, entryPath, ...extra] = process.argv.slice(2);
assert.ok(
  metafilePath && entryPath && extra.length === 0,
  "Pass --write-entry <entry> or <metafile> <entry> from the detached host cwd",
);

if (metafilePath === "--write-entry") {
  await writeFile(
    entryPath,
    `import { roseStudyMetadata } from "${leaf}";\nexport const study = roseStudyMetadata;\n`,
  );
} else {
  const metadata = await import(leaf);
  assert.deepEqual(Object.keys(metadata), ["roseStudyMetadata"]);
  const { roseStudyMetadata } = metadata;
  assert.deepEqual(roseStudyMetadata, {
    slug: "rose",
    title: "Rose study",
    kind: "authored-study",
    seed: 1234,
    bloom: [0, 0.5, 1],
    motion: false,
    taxonIdentity: "unverified",
    distributionRights: "unresolved",
    publicArtifact: "not-established",
  });
  assert.ok(Object.isFrozen(roseStudyMetadata));
  assert.ok(Object.isFrozen(roseStudyMetadata.bloom));

  // Resolve the existing public Rose leaf without loading its evaluator.
  import.meta.resolve("@lc/species/rose");
  for (const specifier of [
    "@lc/species",
    "@lc/species/package.json",
    "@lc/species/rose/metadata.mjs",
    "@lc/species/dist/rose/metadata.mjs",
    "@lc/species/dist/rose/metadata.d.mts",
    "@lc/species/dist/rose/sdk-entry.mjs",
    "@lc/species/dist/rose/index.mjs",
    "@lc/species/dist/rose/head.mjs",
    "@lc/species/dist/rose/vegetation.mjs",
    "@lc/species/dist/rose/graph.mjs",
  ]) {
    assert.throws(
      () => import.meta.resolve(specifier),
      { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" },
      specifier,
    );
  }

  const metafile = JSON.parse(await readFile(metafilePath, "utf8"));
  const inputs = Object.keys(metafile.inputs);
  assert.equal(inputs.length, 2);
  const entryFile = await realpath(entryPath);
  const metadataFile = await realpath(fileURLToPath(import.meta.resolve(leaf)));
  const files = await Promise.all(inputs.map((input) => realpath(input)));
  const entryInput = inputs[files.indexOf(entryFile)];
  const metadataInput = inputs[files.indexOf(metadataFile)];
  assert.ok(entryInput, "The graph must contain the detached fixture entry");
  assert.ok(
    metadataInput,
    "The graph must contain the installed metadata leaf",
  );

  const imports = metafile.inputs[entryInput].imports;
  assert.equal(imports.length, 1);
  assert.equal(imports[0].path, metadataInput);
  assert.equal(imports[0].kind, "import-statement");
  assert.ok(!imports[0].external);
  assert.deepEqual(metafile.inputs[metadataInput].imports, []);

  const outputs = Object.values(metafile.outputs);
  assert.equal(outputs.length, 1);
  const [bundle] = outputs;
  assert.equal(bundle.entryPoint, entryInput);
  assert.deepEqual(bundle.imports, []);
  assert.deepEqual(Object.keys(bundle.inputs).sort(), inputs.sort());
  assert.ok(bundle.inputs[metadataInput].bytesInOutput > 0);
}
