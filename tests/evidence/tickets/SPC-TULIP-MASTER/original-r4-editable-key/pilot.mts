import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const sourceCommit = "8fcd0d01d8b6dd7132c3b0ff57efc465e066c87d";
const neutralCommit = "68977ab19f78e21c0127bdcc89adea9ec66da6f6";
const neutralSha256 = "f03b971ab83f8386062f45e76f980ebfed1d39e8780cf7fe0686a53f81151c98";
const blender = { role: "local-candidate", version: [4, 5, 18], buildHash: "4b433dc91dcc" };
const paths = [
  "packages/geometry/src/tulip",
  "packages/geometry/tests/tulip-original-rooted",
  "packages/geometry/tests/tulip-original-inner-whorl",
  "packages/geometry/tests/tulip-original-stamens/contacts.test.mts",
  "tests/evidence/tickets/SPC-TULIP-MASTER/original-r4-blender-pilot",
];
const exec = promisify(execFile);

const help = `Original Tulip R4: one private editable relative key, sampled only.

Usage:
  pnpm exec tsx tests/evidence/tickets/SPC-TULIP-MASTER/original-r4-editable-key/pilot.mts --blender <exe> --blender-role local-candidate --output <new-directory>

Use Windows Blender 4.5.18 (${blender.buildHash}), not the approved baseline.
Output must be a new local directory outside Git checkouts with an existing parent.
Pins #640 at ${sourceCommit} and the original static R4 neutral digest.
Creates private neutral and key inputs, a .blend, a fresh evaluated readback, and a
sample receipt. No renders, animation, lifecycle or calibrated physical scale.
A refusal can leave partial private output; use a new directory to retry.
`;

const hash = (text: string | Buffer) => createHash("sha256").update(text).digest("hex");

async function requirePinnedSource(checkout: string) {
  try {
    await exec("git", ["diff", "--quiet", "--no-ext-diff", "--no-textconv", sourceCommit, "--", ...paths], { cwd: checkout });
  } catch (cause) {
    throw new Error(`Native source, oracles and static pilot must match ${sourceCommit}`, { cause });
  }
  const { stdout } = await exec("git", ["ls-files", "--others", "--", ...paths], { cwd: checkout });
  assert.equal(stdout, "", "untracked files could override a pinned source or oracle");
}

function local(path: string) {
  assert.ok(!/^[\\/]{2}/.test(path), "network and device paths are not allowed");
  return path;
}

async function privateDirectory(checkout: string, requested: string) {
  const absolute = resolve(local(requested));
  const parent = local(await realpath(dirname(absolute)));
  const out = join(parent, basename(absolute));
  const rel = relative(checkout, out);
  assert.ok(rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel),
    "--output must be outside this checkout");
  for (let d = parent; ; d = dirname(d)) {
    try {
      await lstat(join(d, ".git"));
      throw new Error("--output must be outside Git checkouts");
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause;
    }
    if (d === dirname(d)) break;
  }
  return out;
}

function runBlender(exe: string, directory: string, command: "create" | "readback", keySha256: string) {
  const script = fileURLToPath(new URL("./blender-key.py", import.meta.url));
  return new Promise<void>((done, fail) => {
    const child = spawn(exe, [
      "--background", "--factory-startup", "--disable-autoexec", "--offline-mode",
      "--python-exit-code", "1", "--python", script, "--", command,
      "--directory", directory, "--key-sha256", keySha256, "--blender-role", blender.role,
    ], { cwd: directory, shell: false, windowsHide: true, stdio: ["ignore", "inherit", "inherit"] });
    child.once("error", fail);
    child.once("close", (code, signal) => {
      if (code === 0) done();
      else fail(new Error(`Blender ${command} refused (${signal ?? `exit ${code}`})`));
    });
  });
}

async function blendDigest(path: string) {
  const info = await lstat(path);
  assert.ok(info.isFile() && info.size > 7, "missing or invalid local Blender file");
  const sha = createHash("sha256");
  let first = true;
  for await (const chunk of createReadStream(path)) {
    if (first) {
      assert.equal(chunk.subarray(0, 7).toString("ascii"), "BLENDER", "bad .blend signature");
      first = false;
    }
    sha.update(chunk);
  }
  assert.ok(!first, "empty local Blender file");
  return sha.digest("hex");
}

function record(raw: unknown, label: string) {
  assert.ok(raw !== null && typeof raw === "object" && !Array.isArray(raw), `invalid ${label}`);
  return raw as Record<string, unknown>;
}

async function main() {
  const { values } = parseArgs({ options: {
    blender: { type: "string" }, "blender-role": { type: "string" },
    output: { type: "string" }, help: { type: "boolean" },
  } });
  if (values.help) {
    process.stdout.write(help);
    return;
  }
  assert.ok(values.blender && values.output, "--blender and --output are required (see --help)");
  assert.equal(values["blender-role"], blender.role, "--blender-role must be local-candidate");
  assert.equal(process.platform, "win32", "this proof pins the Windows Blender build");
  const checkout = await realpath(fileURLToPath(new URL("../../../../../", import.meta.url)));
  const exe = local(await realpath(resolve(local(values.blender))));
  assert.ok((await stat(exe)).isFile(), "--blender must name the executable file");
  const directory = await privateDirectory(checkout, values.output);
  await requirePinnedSource(checkout);
  const study = await import("./sample-audit.mjs");
  const source = study.prepareSource();
  assert.equal(hash(source.neutral), neutralSha256, "historical R4 neutral SHA-256 mismatch");
  await mkdir(directory);
  const original = study.auditSource(source);
  const fields = JSON.stringify({
    schema: "lc.tulip-r4-editable-key-source/1", sourceCommit, neutralSha256,
    key: study.keyName, weights: study.weights, protectedIndices: source.protectedIndices,
  });
  const keySource = `${fields.slice(0, -1)},"positions":${study.floatJson(source.target.position)}}\n`;
  const keySha256 = hash(keySource);
  const receipts = { flag: "wx" };
  await Promise.all([
    writeFile(join(directory, "neutral-r4.json"), source.neutral, receipts),
    writeFile(join(directory, "key-source.json"), keySource, receipts),
  ]);
  await runBlender(exe, directory, "create", keySha256);
  const blend = join(directory, "tulip-r4-cup-inward-2.blend");
  const blendSha256 = await blendDigest(blend);
  await runBlender(exe, directory, "readback", keySha256);
  const bytes = await readFile(join(directory, "key-readback.json"));
  const reopened = record(JSON.parse(bytes.toString("utf8")), "Blender readback");
  assert.equal(reopened.schema, "lc.tulip-r4-editable-key-readback/1");
  assert.deepEqual(reopened.blender, blender);
  assert.equal(reopened.sourceCommit, sourceCommit);
  assert.equal(reopened.neutralSha256, neutralSha256);
  assert.equal(reopened.keySha256, keySha256);
  assert.equal(reopened.blendSha256, blendSha256);
  assert.equal(await blendDigest(blend), blendSha256, "readback must not rewrite the study");
  for (const field of ["exactStoredBasis", "exactStoredTarget", "exactOrderedTopology",
    "exactOrderedIdentities", "exactSeamWitnesses", "noAnimationData"])
    assert.equal(reopened[field], true, `reopen did not establish ${field}`);
  const mesh = record(reopened.mesh, "Blender readback mesh");
  assert.equal(mesh.vertices, study.vertices);
  assert.equal(mesh.faces, study.faces);
  assert.equal(mesh.edges, study.edges);
  assert.equal(mesh.components, 1);
  assert.deepEqual(mesh.seamEdgeCounts, source.seamEdgeCounts);
  const basisVolume = original.find((row) => row.weight === 0)!.float32.topology.volume;
  const volume = mesh.signedVolume;
  assert.ok(typeof volume === "number" && Number.isFinite(volume) && volume > 0 &&
    Math.abs(volume - basisVolume) <= 1e-9 * Math.max(1, basisVolume),
    "saved mesh oriented volume differs from the native Basis");
  const evaluated = reopened.samples;
  assert.ok(Array.isArray(evaluated) && evaluated.length === original.length, "wrong evaluated sample count");
  const samples = original.map((sample, i) => {
    const row = record(evaluated[i], "evaluated sample");
    assert.equal(row.weight, sample.weight, "evaluated weights differ or are out of order");
    return {
      weight: sample.weight, nativeFloat64: sample.float64, nativeFloat32: sample.float32,
      blenderFloat32: study.auditEvaluated(source, sample, row.positions),
    };
  });
  const receipt = {
    schema: "lc.tulip-r4-editable-key-receipt/1", scope: "private local sampled relative key only",
    sourceCommit, neutralCommit, neutralSha256, keySha256, blender, blendSha256,
    readbackSha256: hash(bytes), stage: study.stage, authoredUnit: study.authoredUnit,
    coordinateTransform: "(x, y, z) -> (x, -z, y) without unit scale",
    basis: "R4", relativeKey: study.keyName, protectedVertices: source.protectedIndices.length,
    seamWitnesses: Object.keys(source.seamEdgeCounts).length, mesh,
    verification: "Exactly stored Float32 Basis and target blocks; saved weight zero; no action, drivers or timeline. Fresh evaluated meshes match ordered triangles, edges, identities and seam custody. All sampled precisions use the existing facet and section thresholds and closed dyadic contact rules. Reused contact classifications cover only an identical pair of indexed triangles in a previously checked stream.",
    samples,
    limitations: "These five weights make no assertion between samples. Authored-R is uncalibrated. No lifecycle, motion, measured appearance, portable export, or acceptance claim.",
  };
  const text = `${JSON.stringify(receipt, null, 2)}\n`;
  await writeFile(join(directory, "receipt.json"), text, receipts);
  process.stdout.write(`Private sampled Tulip key verified at ${study.weights.join(", ")}. Receipt SHA-256: ${hash(text)}\n`);
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
