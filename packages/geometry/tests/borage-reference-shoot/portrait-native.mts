// Private review: run with node --import tsx and absolute local paths.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildBorageReferencePortrait } from "../../src/borage/reference-shoot/portrait.mjs";
import { buildBorageReferencePortraitBristles } from "../../src/borage/reference-shoot/portrait-bristles.mjs";

const { values } = parseArgs({
  options: {
    blender: { type: "string" }, "artifact-root": { type: "string" }, output: { type: "string" },
    "foliage-insertion": { type: "boolean", default: false },
  },
});
const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

function localAbsolute(path: string | undefined, flag: string) {
  if (!path || !isAbsolute(path) || /^(?:\\\\|\/\/)/.test(path))
    throw new Error(`Pass an absolute local path to --${flag}`);
  return path;
}

function existing(path: string, flag: string) {
  return localAbsolute(realpathSync(path), flag);
}

const blender = existing(localAbsolute(values.blender, "blender"), "blender");
const root = existing(localAbsolute(values["artifact-root"], "artifact-root"), "artifact-root");
const destination = resolve(localAbsolute(values.output, "output"));
const parent = existing(dirname(destination), "output");
const output = join(parent, basename(destination));
if (relative(root, parent) || !relative(root, output))
  throw new Error("--output must be a new direct child of --artifact-root");
const fromCheckout = relative(realpathSync(file("../../../../")), output);
if (!isAbsolute(fromCheckout) && fromCheckout !== ".." && !fromCheckout.startsWith(`..${sep}`))
  throw new Error("Write native Borage diagnostics outside the checkout");

const portrait = buildBorageReferencePortrait({ precision: "float32" });
const { roots, bends, tips, radii, faceIndices, barycentric, regions } = buildBorageReferencePortraitBristles(portrait);
const script = file("./portrait-native.py");
const shared = file("../borage-reference-bristles/reference-bristles-native.py");
const sources = {
  driver: hash(readFileSync(file("./portrait-native.mts"))),
  recipe: hash(readFileSync(script)),
  sharedRecipe: hash(readFileSync(shared)),
  portraitBuilder: hash(readFileSync(file("../../src/borage/reference-shoot/portrait.mts"))),
  carrierBuilder: hash(readFileSync(file("../../src/borage/reference-shoot/index.mts"))),
  branches: hash(readFileSync(file("../../src/borage/reference-shoot/branches.mts"))),
  pedicelBuilder: hash(readFileSync(file("../../src/borage/reference-shoot/pedicels.mts"))),
  pedicelSites: hash(readFileSync(file("../../src/borage/reference-shoot/inflorescences.mts"))),
  foliageBuilder: hash(readFileSync(file("../../src/borage/reference-shoot/foliage.mts"))),
  bristleBuilder: hash(readFileSync(file("../../src/borage/reference-shoot/portrait-bristles.mts"))),
};
const metadata = {
  schema: "lc-private-borage-reference-portrait-v1",
  condition: "neutral",
  precision: portrait.precision,
  foliageInsertion: values["foliage-insertion"],
  bristleSeed: "FNV-1a-style UTF-16 owner/chart, forced odd, then xorshift32",
  sources,
  donors: {
    matureFaceIdsSha256: hash(JSON.stringify(portrait.matureDonor.faceIds)),
    youngFaceIdsSha256: hash(JSON.stringify(portrait.youngDonor.faceIds)),
  },
  heads: portrait.heads.map(({ id, cymeId, owner, stage, mount, faceStart, faceCount }) => ({
    id, cymeId, owner, stage, mount, faceStart, faceCount,
  })),
  carrier: {
    trunkSections: portrait.carrier.trunk.sections,
    cymes: portrait.carrier.cymes.map(({ id, landmark }) => ({ id, landmark })),
    attachments: portrait.carrier.attachments,
    pedicels: portrait.carrier.pedicels.map(({ id, cymeId, owner, root, sections }) => ({
      id, cymeId, owner, collarOwner: root.collarOwner, sections,
    })),
    foliage: portrait.carrier.foliage,
  },
};
const mesh = {
  indexWidth: portrait.index.BYTES_PER_ELEMENT,
  referencePositionSha256: hash(Buffer.from(portrait.referencePosition.buffer,
    portrait.referencePosition.byteOffset, portrait.referencePosition.byteLength)),
  vertexIds: portrait.vertexIds,
  faceIds: portrait.faceIds,
  faceOwners: portrait.faceOwners,
  faceRoles: portrait.faceRoles,
};

// Preserve signed zero when serializing the indexed geometry and the pinned
// native recipe's flat control-point, radius, face and barycentric streams.
function streams(values: Record<string, ArrayLike<number>>) {
  return Object.entries(values).map(([name, xs]) =>
    `,${JSON.stringify(name)}:[${Array.from(xs, (x) => Object.is(x, -0) ? "-0.0" : String(x)).join(",")}]`,
  ).join("");
}

const archive = [
  JSON.stringify(metadata).slice(0, -1), ',"mesh":', JSON.stringify(mesh).slice(0, -1),
  streams({ position: portrait.position, normals: portrait.normals, index: portrait.index }),
  '},"bristles":', JSON.stringify({ regions }).slice(0, -1),
  streams({ roots, bends, tips, radii, faceIndices, barycentric }), "}}\n",
].join("");
const input = join(output, "portrait-neutral.json");
const logPath = join(output, "native-blender.log");
mkdirSync(output);
writeFileSync(input, archive, { flag: "wx" });
const log = openSync(logPath, "wx");
try {
  const result = spawnSync(blender, [
    "-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
    "--python", script, "--", input, hash(archive),
  ], { stdio: ["ignore", log, log], windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`Native Blender failed (${result.status ?? result.signal}); see ${logPath}`);
} finally {
  closeSync(log);
}
console.log(join(output, "review.json"));
