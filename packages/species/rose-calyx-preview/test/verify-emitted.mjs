import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const tsc = join(
  dirname(require.resolve("@typescript/native/package.json")),
  "bin/tsc",
);
const output = mkdtempSync(join(tmpdir(), "lc-rose-calyx-emitted-"));
try {
  execFileSync(
    process.execPath,
    [
      tsc,
      "--project",
      join(here, "../tsconfig.runtime.json"),
      "--outDir",
      output,
    ],
    { stdio: "inherit" },
  );

  const collar = {};
  runInNewContext(readFileSync(join(output, "collar.js"), "utf8"), {
    exports: collar,
  });
  const previewModule = {};
  const imports = [];
  runInNewContext(readFileSync(join(output, "index.js"), "utf8"), {
    exports: previewModule,
    require(name) {
      imports.push(name);
      assert.equal(name, "./collar");
      return collar;
    },
  });
  assert.deepEqual(imports, ["./collar"]);
  for (const quality of ["overview", "low", "medium", "high", "ultra"]) {
    const preview = previewModule.createLegacyRoseCalyxPreview(quality);
    assert.equal(preview.collar.position.length, 602 * 3);
    assert.equal(preview.collar.indices.length, 1200 * 3);
    assert.equal(preview.sepals.length, 5);
    assert.equal(preview.sepalPrototype.quality, quality);
    assert.equal(preview.sepalPrototype.geometryStatus, "not-generated");
  }
  console.log(
    "Emitted calyx runs for all 5 tiers with only its neutral local module",
  );
} finally {
  rmSync(output, { recursive: true, force: true });
}
