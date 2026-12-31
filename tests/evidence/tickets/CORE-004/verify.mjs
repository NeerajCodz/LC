import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const base = "b989cc7757e0e108570841719d5faa00b9ac2a8d";
const root = realpathSync(
  fileURLToPath(new URL("../../../../", import.meta.url)),
);
const evidence = fileURLToPath(new URL("./", import.meta.url));
const graphEvidence = "tests/evidence/tickets/CORE-001";
const sceneEvidence = "tests/evidence/tickets/CORE-002";
const compiled = [
  ["packages/core/package.json", "node_modules/@lc/core/package.json"],
  ["packages/core/dist/index.js", "node_modules/@lc/core/dist/index.js"],
  [
    "packages/core/dist/authored-scene/index.js",
    "node_modules/@lc/core/dist/authored-scene/index.js",
  ],
  ["examples/workspace-consumer/package.json", "consumer/package.json"],
  [
    "examples/workspace-consumer/dist/authored-proof.js",
    "consumer/dist/authored-proof.js",
  ],
];
const inputFiles = {
  "fan-v1.json":
    "9f023e43d4b878ce5f28c71a150a318167f30dec249b466deda83d02e06d44c3",
  "fan-v1.bin":
    "b678c7b517c485eaa10cc5f298b6319de98acc20188a11df2fdf5dbc7425b8d9",
  "fan-v2.json":
    "6939afb238e0e7fd26626e0bad899b469e2b9ec8b736932b2b51f150890145a1",
  "fan-v2.bin":
    "95bc7291b7e63438ab1f2908603256f75f64346a2854e9a39d2448037e8b3b22",
};
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const bytes = (path) => readFileSync(join(root, path));
const json = (path) => JSON.parse(bytes(path).toString("utf8"));
const pinMap = (paths) =>
  Object.fromEntries(paths.map((p) => [p, sha256(bytes(p))]));
const asInput = (text, payload) => ({
  text,
  base64: payload.toString("base64"),
});

function pinnedBytes(contents, expected, path, checkoutText) {
  let actual = sha256(contents);
  if (actual !== expected && checkoutText) {
    // Only designated text inputs can have Git checkout line endings.
    contents = Buffer.from(
      contents.toString("latin1").replaceAll("\r\n", "\n"),
      "latin1",
    );
    actual = sha256(contents);
  }
  assert.equal(actual, expected, path);
  return contents;
}

function isolatedEnv() {
  // Windows can require SystemRoot to start native executables. No PATH,
  // package loader, preload, working-directory environment, or user profile.
  return process.platform === "win32" && process.env.SystemRoot
    ? { SystemRoot: process.env.SystemRoot }
    : {};
}

function regularCopy(src, dst) {
  assert.ok(lstatSync(src).isFile(), "staged source must be a regular file");
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, dst);
}

function shellless(command, args, cwd, env = isolatedEnv()) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  assert.equal(
    result.status,
    0,
    result.stderr || result.stdout || String(result.signal),
  );
  return result;
}

function cases(originalText, originalBytes) {
  function row(name, code, path, mutate) {
    const d = JSON.parse(originalText);
    const input = {
      bytes: Buffer.from(originalBytes),
      rehash: false,
    };
    mutate(d, input);
    if (input.rehash) d.snapshot.buffer.sha256 = sha256(input.bytes);
    const text = JSON.stringify(d);
    return {
      name,
      code,
      path,
      inputHashes: { descriptor: sha256(text), payload: sha256(input.bytes) },
      ...asInput(text, input.bytes),
    };
  }
  return [
    row("version", "version", "$.schemaVersion", (d) => {
      d.schemaVersion = 3;
    }),
    row(
      "layout stride",
      "layout",
      "$.snapshot.meshes[0].views.position.stride",
      (d) => {
        d.snapshot.meshes[0].views.position.stride += 4;
      },
    ),
    row(
      "attribute count",
      "layout",
      "$.snapshot.meshes[0].views.normal.count",
      (d) => {
        d.snapshot.meshes[0].views.normal.count--;
      },
    ),
    row(
      "truncated payload",
      "length",
      "$.snapshot.buffer.byteLength",
      (_d, input) => {
        input.bytes = input.bytes.subarray(0, input.bytes.length - 1);
      },
    ),
    row("stale hash", "checksum", "$.snapshot.buffer.sha256", (_d, input) => {
      input.bytes[0] ^= 1;
    }),
    row(
      "rehashed NaN",
      "nonfinite",
      "$.snapshot.meshes[0].views.position",
      (d, input) => {
        input.bytes.writeFloatLE(
          NaN,
          d.snapshot.meshes[0].views.position.offset,
        );
        input.rehash = true;
      },
    ),
    row(
      "rehashed out-of-range index",
      "index-range",
      "$.snapshot.meshes[0].views.indices",
      (d, input) => {
        input.bytes.writeUInt16LE(
          65535,
          d.snapshot.meshes[0].views.indices.offset,
        );
        input.rehash = true;
      },
    ),
    row(
      "rehashed repeated index",
      "degenerate",
      "$.snapshot.meshes[0].views.indices",
      (d, input) => {
        const { offset } = d.snapshot.meshes[0].views.indices;
        input.bytes.writeUInt16LE(input.bytes.readUInt16LE(offset), offset + 2);
        input.rehash = true;
      },
    ),
    row("unsupported axes", "coordinates", "$.graph.coordinateFrame", (d) => {
      d.graph.coordinateFrame = "LH_Z_UP";
    }),
    row(
      "unknown legacy scale advertised as metres",
      "units",
      "$.graph.units.length",
      (d) => {
        d.graph.units.length = "source-unit";
      },
    ),
  ];
}

function runReference(stage) {
  const folder = join(stage, "reference");
  const noise = "lib/three/noise.ts";
  const sourceLock = json(
    graphEvidence + "/evaluation-contract/source-lock.json",
  );
  const expectedNoise = sourceLock.sources[noise].sha256;
  assert.ok(
    lstatSync(join(root, noise)).isFile(),
    "staged source must be a regular file",
  );
  const noiseBytes = pinnedBytes(bytes(noise), expectedNoise, noise, true);
  regularCopy(join(evidence, "reference.mjs"), join(folder, "reference.mjs"));
  writeFileSync(join(folder, "package.json"), '{"type":"module"}\n', {
    flag: "wx",
  });
  writeFileSync(join(folder, "noise.ts"), noiseBytes, { flag: "wx" });
  regularCopy(
    join(root, graphEvidence, "seed-order-fixtures.json"),
    join(folder, "vectors.json"),
  );
  const args = ["--no-global-search-paths", "reference.mjs"];
  const first = shellless(process.execPath, args, folder);
  const repeat = shellless(process.execPath, args, folder);
  assert.equal(first.stderr, "");
  assert.equal(first.stdout, repeat.stdout);
  const report = JSON.parse(first.stdout);
  assert.equal(report.sourceSha256, expectedNoise);
  return {
    report,
    sourceLockSha256: sha256(
      bytes(graphEvidence + "/evaluation-contract/source-lock.json"),
    ),
  };
}

export function runDetached() {
  const stage = realpathSync(mkdtempSync(join(tmpdir(), "lc-core004-")));
  try {
    const fromRepo = relative(root, stage);
    assert.ok(
      fromRepo === ".." ||
        fromRepo.startsWith(".." + sep) ||
        isAbsolute(fromRepo),
      "detached stage must be outside the checkout",
    );
    const detached = join(stage, "detached");
    for (const [source, target] of compiled)
      regularCopy(join(root, source), join(detached, target));
    regularCopy(join(evidence, "driver.mjs"), join(detached, "driver.mjs"));
    writeFileSync(join(detached, "planted-renderer.mjs"), 'import "three";\n', {
      flag: "wx",
    });
    const raw = new Map();
    for (const [file, expected] of Object.entries(inputFiles)) {
      const contents = bytes(sceneEvidence + "/fixtures/" + file);
      raw.set(
        file,
        pinnedBytes(contents, expected, file, file.endsWith(".json")),
      );
    }
    const reference = runReference(stage);
    const legacy = json(graphEvidence + "/legacy-unit-map.json").legacy;
    const text = raw.get("fan-v1.json").toString("utf8");
    const payload = raw.get("fan-v1.bin");
    writeFileSync(
      join(detached, "input.json"),
      JSON.stringify({
        original: asInput(text, payload),
        expected: asInput(
          raw.get("fan-v2.json").toString("utf8"),
          raw.get("fan-v2.bin"),
        ),
        seeds: reference.report.vectors,
        legacy,
        cases: cases(text, payload),
      }),
      { flag: "wx" },
    );
    const args = [
      "--no-global-search-paths",
      "--no-strip-types",
      "driver.mjs",
      "plant",
    ];
    const first = shellless(process.execPath, args, detached);
    const repeat = shellless(process.execPath, args, detached);
    assert.equal(first.stderr, "");
    assert.equal(
      first.stdout,
      repeat.stdout,
      "fresh isolated processes must replay exactly",
    );
    const report = JSON.parse(first.stdout);
    return {
      ...report,
      detachedRepeat: {
        processCount: 2,
        exact: true,
        stdoutSha256: sha256(first.stdout),
      },
      reference,
      fixtureHashes: inputFiles,
      stagedHashes: Object.fromEntries(
        compiled.map(([, target]) => [
          target,
          sha256(readFileSync(join(detached, target))),
        ]),
      ),
    };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

function crossReader() {
  // The existing CORE-002 verifier invokes its standard-library Python
  // witness from the current checkout. This is NOT part of the detached JS graph.
  const env = { ...isolatedEnv(), PATH: process.env.PATH, TMPDIR: tmpdir() };
  const python = process.platform === "win32" ? "python" : "python3";
  const pythonVersion = shellless(
    python,
    ["--version"],
    root,
    env,
  ).stdout.trim();
  assert.match(pythonVersion, /^Python 3\./);
  const argv = [
    "--no-global-search-paths",
    "--no-strip-types",
    sceneEvidence + "/verify.mjs",
    python,
  ];
  const result = shellless(process.execPath, argv, root, env);
  assert.equal(result.stderr, "");
  const report = JSON.parse(result.stdout);
  const expected = json(sceneEvidence + "/invalid-cases.json");
  assert.equal(expected.length, 30);
  assert.deepEqual(
    report.negatives.map(({ name, code, path }) => ({ name, code, path })),
    expected.map(({ name, code, path }) => ({ name, code, path })),
  );
  assert.equal(report.migration.pythonReadActualNodeOutput, true);
  assert.equal(report.migration.retainedAttributeBytes, 636);
  return {
    mode: report.mode,
    argv,
    pythonVersion,
    replaySha256: sha256(result.stdout),
    cases: report.negatives,
    migratedOutputRereadInPython: true,
  };
}

function captureWorkspace() {
  const env = {
    ...isolatedEnv(),
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: tmpdir(),
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1",
  };
  const runner = process.platform === "win32" ? "corepack.cmd" : "corepack";
  const cli = ["pnpm@10.28.2"];
  const version = shellless(
    runner,
    [...cli, "--version"],
    root,
    env,
  ).stdout.trim();
  assert.equal(version, "10.28.2");
  const commands = ["v2:typecheck", "v2:test", "v2:consumer", "v2:boundaries"];
  // Verified relevant scope, not an application/browser substitute.
  const checks = commands.map((task) => {
    shellless(runner, [...cli, "run", task], root, env);
    return { command: "corepack pnpm@10.28.2 run " + task, exit: 0 };
  });
  const compilerVersion = shellless(
    runner,
    [...cli, "--filter", "@lc/core", "exec", "tsc", "--version"],
    root,
    env,
  ).stdout.trim();
  assert.match(compilerVersion, /\b7\.0\.2\b/);
  return { pnpm: version, compilerVersion, checks };
}

function writeReceipts() {
  const workspace = captureWorkspace();
  const result = runDetached();
  const cross = crossReader();
  const shared = { baseCommit: base, fixtureHashes: result.fixtureHashes };
  const reports = {
    "node-import-trace.json": {
      ...shared,
      ...result.trace,
      detachedRepeat: result.detachedRepeat,
      stagedHashes: result.stagedHashes,
      scope:
        "Emitted package graph only. Harness I/O, source reference and Python are separate.",
    },
    "coordinate-transform-fixtures.json": {
      ...shared,
      ...result.coordinate,
      originalSummary: result.originalSummary,
      migratedSummary: result.migratedSummary,
      migrationMatchesGoldenBytes: result.bytesEqual,
      scope:
        "Synthetic fan coordinates and explicit fixture-host weights/rotation, not optical, runtime or physical animation evidence.",
    },
    "seed-order-results.json": {
      ...shared,
      ...result.seed,
      sourceReference: result.reference,
      detachedRepeat: result.detachedRepeat,
      scope:
        "Legacy-raw reference sampled in a separate process. Verified draws drive an explicit host fixture, not a general Math API, automatic recipe execution, or cross-backend parity claim.",
    },
    "malformed-buffer-results.json": {
      ...shared,
      detachedPackage: result.malformed,
      separateCore002Replay: cross,
    },
    "verification-metadata.json": {
      ...shared,
      sourceMap: pinMap([
        "packages/core/package.json",
        "packages/core/src/index.ts",
        "packages/core/src/authored-scene/index.ts",
        "examples/workspace-consumer/package.json",
        "examples/workspace-consumer/src/authored-proof.ts",
        "examples/workspace-consumer/test/authored-detached.test.mjs",
        "examples/workspace-consumer/test/authored-export.test.mjs",
        "packages/core/tsconfig.json",
        "examples/workspace-consumer/tsconfig.json",
        "tsconfig.base.json",
        "pnpm-lock.yaml",
        "scripts/v2-workspace/boundary-manifest.json",
        "scripts/v2-workspace/check.mjs",
        "scripts/v2-workspace/check.test.mjs",
        "lib/three/noise.ts",
        graphEvidence + "/evaluation-contract/source-lock.json",
        graphEvidence + "/seed-order-fixtures.json",
        graphEvidence + "/legacy-unit-map.json",
        sceneEvidence + "/verify.mjs",
        sceneEvidence + "/invalid-cases.json",
        "packages/core/python/lc_authored_scene.py",
        "tests/evidence/tickets/CORE-004/driver.mjs",
        "tests/evidence/tickets/CORE-004/reference.mjs",
        "tests/evidence/tickets/CORE-004/verify.mjs",
      ]),
      stagedHashes: result.stagedHashes,
      toolchain: {
        node: process.version,
        platform: process.platform,
        architecture: process.arch,
        pnpm: workspace.pnpm,
        typescript: workspace.compilerVersion,
        detachedFlags: result.trace.flags,
        python: cross.pythonVersion,
      },
      workspace: workspace.checks,
      separateCore002Replay: {
        argv: cross.argv,
        exit: 0,
        checkedCases: cross.cases.length,
        replaySha256: cross.replaySha256,
      },
      scope:
        "Core private import/numerics only. No app build, visual, rendering, physics, external format, SDK, publication, or broader QA acceptance.",
    },
  };
  for (const [file, report] of Object.entries(reports))
    writeFileSync(join(evidence, file), JSON.stringify(report, null, 2) + "\n");
  process.stdout.write(
    JSON.stringify({
      receipts: Object.keys(reports),
      detached: result.detachedRepeat,
      core002: cross.replaySha256,
    }) + "\n",
  );
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  if (process.argv.length === 3 && process.argv[2] === "--write-receipts")
    writeReceipts();
  else if (process.argv.length === 2)
    process.stdout.write(JSON.stringify(runDetached(), null, 2) + "\n");
  else throw new Error("Usage: node verify.mjs [--write-receipts]");
}
