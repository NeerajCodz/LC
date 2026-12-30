// Private evidence: run with node --import tsx and absolute local paths.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildBorageReferenceBristles } from "../../src/borage/reference-bristles/index.mjs";

const pinnedArchive = "b6f1872d8602a98458ab3e5a26ff95870b4a5748a448a856d50a8bbf077c7da7";
const pinnedRevision = "51f06b7553d60832f01c3f1b175fa5243f1f4ee2";
const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const { values } = parseArgs({
  options: {
    blender: { type: "string" },
    baseline: { type: "string" },
    "artifact-root": { type: "string" },
    output: { type: "string" },
  },
});

function localAbsolute(path: string | undefined, flag: string): string {
  if (!path || !isAbsolute(path) || /^(?:\\\\|\/\/)/.test(path))
    throw new Error(`Pass an absolute local path to --${flag}`);
  return path;
}

function existing(flag: keyof typeof values) {
  return localAbsolute(realpathSync(localAbsolute(values[flag], flag)), flag);
}

const blender = existing("blender");
const baseline = localAbsolute(realpathSync(join(existing("baseline"), "remaining-cyme-bracts.json")), "baseline");
const root = existing("artifact-root");
const destination = resolve(localAbsolute(values.output, "output"));
const parent = localAbsolute(realpathSync(dirname(destination)), "output");
const output = join(parent, basename(destination));
if (relative(root, parent) || !relative(root, output))
  throw new Error("--output must be a new direct child of --artifact-root");
const checkout = realpathSync(fileURLToPath(new URL("../../../../", import.meta.url)));
const fromCheckout = relative(checkout, output);
if (!isAbsolute(fromCheckout) && fromCheckout !== ".." && !fromCheckout.startsWith(`..${sep}`))
  throw new Error("Write native Borage diagnostics outside the checkout");

const original = readFileSync(baseline);
if (hash(original) !== pinnedArchive) throw new Error("Refusing altered static all-bract geometry");
const mesh = JSON.parse(original.toString("utf8")) as {
  vertexIds: string[];
  vertexOwners: string[];
  faceIds: string[];
  faceOwners: string[];
  referencePosition: number[];
  position: number[];
  index: number[];
};
const { regions, ...samples } = buildBorageReferenceBristles({
  ...mesh,
  referencePosition: Float64Array.from(mesh.referencePosition),
  position: Float32Array.from(mesh.position),
  index: Uint16Array.from(mesh.index),
});
const script = fileURLToPath(new URL("./reference-bristles-native.py", import.meta.url));
const metadata = {
  schema: "lc-private-borage-reference-bristles-v1",
  baseRevision: pinnedRevision,
  baselineSha256: pinnedArchive,
  builder: "buildBorageReferenceBristles",
  driverSha256: hash(readFileSync(fileURLToPath(import.meta.url))),
  recipeSha256: hash(readFileSync(script)),
  regions,
};
const archive = [
  JSON.stringify(metadata).slice(0, -1),
  ...Object.entries(samples).map(
    ([name, xs]) => `,${JSON.stringify(name)}:[${Array.from(xs, (x) => (Object.is(x, -0) ? "-0.0" : String(x))).join(",")}]`,
  ),
  "}\n",
].join("");
const input = join(output, "reference-bristles.json");
const logPath = join(output, "native-blender.log");
mkdirSync(output);
writeFileSync(input, archive, { flag: "wx" });
const log = openSync(logPath, "wx");
try {
  const result = spawnSync(
    blender,
    [
      "-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
      "--python", script, "--", baseline, input, hash(archive),
    ],
    { stdio: ["ignore", log, log], windowsHide: true },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`Native Blender failed (${result.status ?? result.signal}); see ${logPath}`);
} finally {
  closeSync(log);
}
console.log(join(output, "review.json"));
