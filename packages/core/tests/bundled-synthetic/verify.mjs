import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = fileURLToPath(new URL("./", import.meta.url));
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const compiler =
  process.argv[2] ||
  join(root, "packages/core/node_modules/@typescript/native/bin/tsc");
const off = mkdtempSync(join(tmpdir(), "lc-nominal-proof-"));
const node = process.execPath;
const pythonExecutable = process.env.LC_BUNDLED_SYNTHETIC_PYTHON ?? "python3";

function run(program, args, env) {
  const r = spawnSync(program, args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  if (r.error) throw r.error;
  assert.equal(r.status, 0, String(r.stderr) + String(r.stdout));
  return r.stdout;
}

try {
  assert.equal(
    run(node, [resolve(compiler), "--version"]).trim(),
    "Version 7.0.2",
  );
  run(node, [
    resolve(compiler),
    "-p",
    "packages/core/tsconfig.test.json",
    "--noEmit",
  ]);
  const out = join(off, "emitted");
  mkdirSync(out);
  writeFileSync(join(out, "package.json"), '{"type":"module"}\n');
  run(node, [
    resolve(compiler),
    "-p",
    "packages/core/tsconfig.json",
    "--outDir",
    out,
  ]);

  writeFileSync(
    join(out, "declaration-consumer.mts"),
    readFileSync(join(here, "declaration-consumer.mts.txt")),
  );
  writeFileSync(
    join(out, "tsconfig.consumer.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022"],
        types: [],
        module: "NodeNext",
        moduleResolution: "NodeNext",
        strict: true,
        noEmit: true,
        noUncheckedIndexedAccess: true,
        exactOptionalPropertyTypes: true,
      },
      files: ["declaration-consumer.mts"],
    }),
  );
  run(node, [resolve(compiler), "-p", join(out, "tsconfig.consumer.json")]);
  console.log(
    "Strict emitted declaration consumer (ES2022, types:[], no DOM) passed.",
  );

  const moduleUrl = pathToFileURL(join(out, "bundled-synthetic.js")).href;
  const statuses = run(
    node,
    ["--test", join(here, "bundled-synthetic.test.mjs")],
    { LC_BUNDLED_SYNTHETIC_MODULE: moduleUrl },
  );
  process.stdout.write(statuses);
  const [a, b] = ["a", "b"].map((name) => {
    const dest = join(off, name);
    mkdirSync(dest);
    const observed = JSON.parse(
      run(node, [join(here, "emit.mjs"), moduleUrl, dest]),
    );
    return { dest, observed };
  });
  assert.deepEqual(a.observed, b.observed);
  for (const name of ["fixture.scene.json", "fixture.bin"]) {
    assert.deepEqual(
      readFileSync(join(a.dest, name)),
      readFileSync(join(b.dest, name)),
    );
  }
  const python = JSON.parse(
    run(pythonExecutable, [
      "-B",
      join(here, "oracle.py"),
      join(a.dest, "fixture.scene.json"),
      join(a.dest, "fixture.bin"),
      join(here, "fresh-wedge.json"),
    ]),
  );
  assert.deepEqual(python, a.observed);
  console.log(
    "Two clean Node processes produced byte-identical descriptor/payload; independent Python struct/hashlib witness matched:",
  );
  console.log(JSON.stringify(python));
} finally {
  rmSync(off, { recursive: true, force: true });
}
