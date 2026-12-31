import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createContext, SourceTextModule } from "node:vm";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const output = mkdtempSync(join(tmpdir(), "lc-rose-emitted-"));
try {
  execFileSync(
    process.execPath,
    [
      join(
        dirname(require.resolve("@typescript/native/package.json")),
        "bin/tsc",
      ),
      "--project",
      join(here, "tsconfig.runtime.json"),
      "--outDir",
      output,
    ],
    { stdio: "inherit" },
  );
  // Only the emitted ES modules are available to the VM. No host globals or
  // dynamic import callback are supplied, and the linker never calls Node's resolver.
  const root = pathToFileURL(output + sep);
  const context = createContext();
  const modules = new Map();
  function load(url) {
    assert.ok(url.href.startsWith(root.href), `module outside emit: ${url}`);
    let loaded = modules.get(url.href);
    if (!loaded) {
      loaded = new SourceTextModule(readFileSync(url, "utf8"), {
        context,
        identifier: url.href,
      });
      modules.set(url.href, loaded);
    }
    return loaded;
  }
  const entry = "rose/legacy-shell-preview/index.js";
  const preview = load(new URL(entry, root));
  await preview.link((specifier, parent) => {
    assert.match(
      specifier,
      /^(?:\.\/|\.\.\/)[^?#\\]*\.m?js$/,
      `expected relative emitted import in ${parent.identifier}`,
    );
    return load(new URL(specifier, parent.identifier));
  });
  await preview.evaluate();
  const { createLegacyRoseShellPreview } = preview.namespace;
  const { legacyShell, roseLayers } = await import("./oracle.ts");
  let comparisons = 0;

  function bytes(view) {
    return Buffer.from(view.buffer, view.byteOffset, view.byteLength);
  }

  function compare(layer, quality, seed) {
    const actual = createLegacyRoseShellPreview(layer, seed, quality);
    const expected = legacyShell(roseLayers[layer].profile, seed, quality);
    try {
      assert.equal(actual.sourceLayerIndex, layer);
      for (const [name, reference] of [
        ["positions", expected.getAttribute("position").array],
        ["normals", expected.getAttribute("normal").array],
        ["uvs", expected.getAttribute("uv").array],
        ["colors", expected.getAttribute("color").array],
        ["indices", expected.getIndex().array],
        ["closedPositions", expected.morphAttributes.position[0].array],
        ["closedNormals", expected.morphAttributes.normal[0].array],
      ]) {
        assert.deepEqual(
          bytes(actual[name]),
          bytes(reference),
          `${layer}/${quality}/${seed}/${name}`,
        );
      }
      comparisons++;
    } finally {
      expected.dispose();
    }
  }

  for (let layer = 0; layer < 6; layer++) {
    for (const quality of ["overview", "low", "medium", "high", "ultra"]) {
      for (const seed of [0, 1607, 0x80000000, 0xffffffff]) {
        compare(layer, quality, seed);
      }
    }
  }
  compare(0, "overview", -0);
  compare(-0, "overview", 1607);
  writeFileSync(
    join(output, "consumer.ts"),
    `
import { createLegacyRoseShellPreview, type LegacyRoseShellBuffers } from "./${entry}";
const shell: LegacyRoseShellBuffers = createLegacyRoseShellPreview(0, 1607, "ultra");
const position: number = shell.positions[0];
const normal: Float32Array = shell.closedNormals;
const indices: Uint16Array = shell.indices;
const units: "legacy-unmeasured" = shell.coordinateSpace;
// @ts-expect-error only legacy quality values are accepted
createLegacyRoseShellPreview(0, 1607, "maximum");
// @ts-expect-error seeds must be numeric
createLegacyRoseShellPreview(0, "1607");
// @ts-expect-error source layer selectors must be numeric
createLegacyRoseShellPreview("rose", 1607);
void [position, normal, indices, units];
`,
  );
  writeFileSync(
    join(output, "consumer.tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022"],
        types: [],
        module: "ES2022",
        moduleResolution: "Bundler",
        strict: true,
        noEmit: true,
      },
      files: ["consumer.ts"],
    }),
  );
  execFileSync(
    process.execPath,
    [
      join(
        dirname(require.resolve("@typescript/native/package.json")),
        "bin/tsc",
      ),
      "--project",
      join(output, "consumer.tsconfig.json"),
    ],
    { stdio: "inherit" },
  );
  console.log(
    `Emitted ES2022-only runtime: ${comparisons} frozen-oracle comparisons; 7 buffers each, byte-exact; no external runtime imports.`,
  );
} finally {
  rmSync(output, { recursive: true, force: true });
}
