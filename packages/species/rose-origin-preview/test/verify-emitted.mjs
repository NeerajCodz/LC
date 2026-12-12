import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { evaluateFrozenRose } from "./frozen-oracle.ts";
import { compare } from "./compare.ts";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const temp = mkdtempSync(resolve(tmpdir(), "lc-rose-origin-"));
try {
  const tsc = resolve(root, "node_modules/@typescript/native/bin/tsc");
  execFileSync(
    process.execPath,
    [
      tsc,
      "-p",
      resolve(
        root,
        "packages/species/rose-origin-preview/tsconfig.runtime.json",
      ),
      "--outDir",
      temp,
    ],
    { cwd: root, stdio: "pipe" },
  );
  const paths = [
    "species/rose-origin-preview/index.js",
    "species/rose-head-layout-preview/index.js",
    "species/rose-stem-preview/index.js",
    "species/rose-calyx-preview/index.js",
    "species/rose-calyx-preview/collar.js",
    "geometry/src/rose/legacy-shell-preview/index.js",
  ];
  const allowed = new Set(paths.map((p) => resolve(temp, p))),
    cache = new Map();
  const load = (path) => {
    assert.ok(allowed.has(path), `unapproved emitted import ${path}`);
    if (cache.has(path)) return cache.get(path);
    const exports = {};
    cache.set(path, exports);
    const code = readFileSync(path, "utf8");
    assert.doesNotMatch(
      code,
      /\b(?:window|document|process|Buffer|React|THREE)\b|node:/,
      "runtime must be ES-only",
    );
    const sandbox = {
      exports,
      require: (name) => {
        assert.ok(name.startsWith("."), `external runtime import ${name}`);
        return load(resolve(dirname(path), name + ".js"));
      },
    };
    runInNewContext(
      `if(typeof process!=='undefined'||typeof window!=='undefined'||typeof document!=='undefined'||typeof Buffer!=='undefined')throw Error('host leakage');\n${code}`,
      sandbox,
      { filename: path },
    );
    return exports;
  };
  const build = load(resolve(temp, paths[0])).createLegacyRoseOriginPreview;
  assert.throws(
    () => build({ scale: 1e308, stem: false, quality: "overview" }),
    (error) => error?.name === "RangeError",
    "emitted runtime must reject overflow in hidden-stem axis metadata",
  );
  const extremeHeadLocal = build({
    scale: 1e308,
    stem: false,
    coordinateSpace: "head-local",
    quality: "overview",
  });
  assert.ok(
    Object.values(extremeHeadLocal.frames).every((values) =>
      values.every(Number.isFinite),
    ),
  );
  assert.ok(
    extremeHeadLocal.instances.every((value) =>
      value.matrix.every(Number.isFinite),
    ),
  );
  assert.ok(
    extremeHeadLocal.instances.every((value) =>
      value.matrix.every(Number.isFinite),
    ),
  );
  assert.ok(
    [...extremeHeadLocal.bounds.min, ...extremeHeadLocal.bounds.max].every(
      Number.isFinite,
    ),
  );
  let cases = 0;
  const pose = {
    position: [1.3, -2.7, 4.2],
    rotation: [0.31, -0.47, 0.83],
    scale: 1.7,
  };
  for (const rooted of [false, true])
    for (const coordinateSpace of ["world", "head-local"])
      for (const transform of [{}, pose])
        for (const [stem, leaves] of [
          [true, true],
          [true, false],
          [false, true],
          [false, false],
        ]) {
          const options = {
            ...transform,
            rooted,
            coordinateSpace,
            stem,
            leaves,
            quality: "overview",
          };
          const oracle = evaluateFrozenRose(options);
          try {
            compare(build(options), oracle);
            cases++;
          } finally {
            oracle.dispose();
          }
        }
  for (const quality of ["low", "medium", "high", "ultra"])
    for (const coordinateSpace of ["world", "head-local"]) {
      const options = { ...pose, rooted: true, quality, coordinateSpace };
      const oracle = evaluateFrozenRose(options);
      try {
        compare(build(options), oracle);
        cases++;
      } finally {
        oracle.dispose();
      }
    }
  writeFileSync(
    resolve(temp, "consumer.ts"),
    `import { createLegacyRoseOriginPreview } from './species/rose-origin-preview/index';
const p=createLegacyRoseOriginPreview({rooted:true,coordinateSpace:'head-local',quality:'overview'});
const unit:'legacy-unmeasured'=p.units;
const revision:'mature-support-bodies-v1'=p.assemblyRevision;
const matrix:Float64Array=p.instances[0].matrix;
// @ts-expect-error no motion/bloom sampling in mature assembly
createLegacyRoseOriginPreview({bloom:0.5});
// @ts-expect-error not a metric conversion or nonuniform-scale API
createLegacyRoseOriginPreview({scale:[1,2,3]});
// @ts-expect-error unknown origins are not silently coerced
createLegacyRoseOriginPreview({coordinateSpace:'camera'});
// @ts-expect-error superseded transform-only metadata is not this assembly revision
p.transformOnly;
// @ts-expect-error support prototype is now available mesh data, not unresolved
p.unresolvedSepalPrototype;
void [unit,revision,matrix];\n`,
  );
  writeFileSync(
    resolve(temp, "consumer.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022"],
        types: [],
        module: "NodeNext",
        moduleResolution: "NodeNext",
        strict: true,
        noEmit: true,
      },
      include: ["consumer.ts"],
    }),
  );
  execFileSync(process.execPath, [tsc, "-p", resolve(temp, "consumer.json")], {
    cwd: root,
    stdio: "pipe",
  });
  console.log(
    `Emitted ES-only runtime: ${cases} actual-source cases; ${cache.size} allowlisted neutral modules; declarations verified.`,
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
