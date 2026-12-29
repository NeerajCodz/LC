// Run from the checkout with `node --import tsx` and the five absolute paths
// below. Writes diagnostics only, outside the checkout; no .blend.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildBorageFirstCymeBract } from "../../src/borage/first-cyme-bract/index.mjs";

const { values } = parseArgs({
  options: {
    blender: { type: "string" },
    "artifact-root": { type: "string" },
    "prior-recipe": { type: "string" },
    "prior-receipt": { type: "string" },
    output: { type: "string" },
  },
});

function absolute(flag: keyof typeof values) {
  const path = values[flag];
  if (!path || !isAbsolute(path)) throw new Error(`Pass an absolute local path to --${flag}`);
  return path;
}

const blender = realpathSync(absolute("blender"));
const artifactRoot = realpathSync(absolute("artifact-root"));
const destination = resolve(absolute("output"));
const parent = realpathSync(dirname(destination));
const output = join(parent, basename(destination));
if (relative(artifactRoot, parent) !== "" || relative(artifactRoot, output) === "")
  throw new Error("--output must be a new direct child of --artifact-root");

const checkout = realpathSync(fileURLToPath(new URL("../../../../", import.meta.url)));
const fromCheckout = relative(checkout, output);
if (!isAbsolute(fromCheckout) && fromCheckout !== ".." && !fromCheckout.startsWith(`..${sep}`))
  throw new Error("Write native Borage diagnostics outside the checkout");

function pinnedBytes(flag: "prior-recipe" | "prior-receipt", expected: string) {
  const bytes = readFileSync(absolute(flag));
  if (createHash("sha256").update(bytes).digest("hex") !== expected)
    throw new Error(`Refusing unmatched #605 native proof input: --${flag}`);
  return bytes;
}

// Provenance: #605 comment 8145150897 and the exact private template that
// produced its pinned, intact-mesh camera and variant receipt.
const priorReceipt = "63fe848eaad3af30f8e0bb4951c73476d3d58a7d0bb98f11aed4e0539ff6d7dd";
pinnedBytes("prior-receipt", priorReceipt);
const recipeBytes = pinnedBytes(
  "prior-recipe",
  "eca016ba3747b5563401b8a994d256497843176660e11e8b4c7aeac2515afc12",
);

const mesh = buildBorageFirstCymeBract();
const { owner, axisOwner, rim, rings, tip, source, unmeshedBracts, retiredFaceIds } = mesh.firstCymeBract;
const edgeKey = (a: number, b: number) => Math.min(a, b) * mesh.vertexIds.length + Math.max(a, b);
const seam = rim.map((a, j) => {
  const b = rim[(j + 1) % rim.length];
  return { vertices: [a, b], ids: [mesh.vertexIds[a], mesh.vertexIds[b]], incidents: [] as { faceId: string; owner: string; from: number; to: number }[] };
});
const lookup = new Map(seam.map((edge) => [edgeKey(edge.vertices[0], edge.vertices[1]), edge]));
for (const [f, faceId] of mesh.faceIds.entries()) {
  for (let j = 0; j < 3; j++) {
    const from = mesh.index[3 * f + j], to = mesh.index[3 * f + (j + 1) % 3];
    lookup.get(edgeKey(from, to))?.incidents.push({ faceId, owner: mesh.faceOwners[f], from, to });
  }
}
for (const { vertices: [a, b], incidents } of seam) {
  if (incidents.length !== 2 || !incidents.some((x) => x.owner === owner && x.from === a && x.to === b) ||
    !incidents.some((x) => x.owner === axisOwner && x.from === b && x.to === a))
    throw new Error("Unexpected indexed insertion in native input");
}
const metadata = {
  schema: "lc-private-borage-first-cyme-bract-v1",
  source: "buildBorageFirstCymeBract()",
  parent: "88ade27726fe80dbb437b467d1f9f26d26f22582",
  priorReceipt,
  inheritedAxis: axisOwner,
  firstPedicel: "borage-preview/stalk/1",
  firstCollar: "borage-fork/collar/0-1",
  bract: { owner, source, unmeshedBracts, retiredFaceIds, rim, rings, tip, seam },
  vertexIds: mesh.vertexIds,
  vertexOwners: mesh.vertexOwners,
  faceIds: mesh.faceIds,
  faceOwners: mesh.faceOwners,
};
function numbers(xs: Float64Array | Float32Array | Uint16Array) {
  return Array.from(xs, (x) => Object.is(x, -0) ? "-0.0" : String(x)).join(",");
}
mkdirSync(output);
const input = join(output, "first-cyme-bract.json");
writeFileSync(input, [
  JSON.stringify(metadata).slice(0, -1),
  `,"referencePosition":[${numbers(mesh.referencePosition)}]`,
  `,"position":[${numbers(mesh.position)}]`,
  `,"index":[${numbers(mesh.index)}]}\n`,
].join(""), { flag: "wx" });
const script = fileURLToPath(new URL("./first-cyme-bract-native.py", import.meta.url));
const stagedRecipe = join(output, ".verified-parent-render-views.py");
const logPath = join(output, "native-blender.log");
// Stage the verified bytes, not the caller's path, so Blender imports exactly
// what was hashed even if the original file changes before the subprocess.
writeFileSync(stagedRecipe, recipeBytes, { flag: "wx" });
try {
  const log = openSync(logPath, "wx");
  try {
    const result = spawnSync(blender, [
      "-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
      "--python", script, "--", stagedRecipe, input,
    ], { stdio: ["ignore", log, log], windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0)
      throw new Error(`Native Blender failed (${result.status ?? result.signal}); see ${logPath}`);
  } finally {
    closeSync(log);
  }
} finally {
  unlinkSync(stagedRecipe);
}
console.log(join(output, "views", "review.json"));
