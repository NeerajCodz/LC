// Local evidence only: run from the checkout with node --import tsx and absolute paths.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildBorageOriginalCymeBracts } from "../../src/borage/first-cyme-bract/index.mjs";

const parentCommit = "d9e2f2746c7ce3acd6b28287a4fed4eed780547c";
const pins = {
  "prior-archive": "9552e521880919037ad11459ebf0d77051bbbcbc5ce37ef9367298414e5432fd",
  "prior-receipt": "2f73289232b5481e9cd7d478d1c7d410551d7db48c0c106e2575a580bed78279",
  "prior-recipe": "eca016ba3747b5563401b8a994d256497843176660e11e8b4c7aeac2515afc12",
} as const;
const hash = (content: string | Buffer) => createHash("sha256").update(content).digest("hex");
const { values } = parseArgs({
  options: {
    blender: { type: "string" },
    "artifact-root": { type: "string" },
    "prior-archive": { type: "string" },
    "prior-receipt": { type: "string" },
    "prior-recipe": { type: "string" },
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

function pinned(flag: keyof typeof pins) {
  const bytes = readFileSync(existing(flag));
  if (hash(bytes) !== pins[flag]) throw new Error(`Refusing altered #605 evidence: --${flag}`);
  return bytes;
}

const blender = existing("blender");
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

type FirstBract = ReturnType<typeof buildBorageOriginalCymeBracts>["firstCymeBract"];
const recipe = pinned("prior-recipe");
const receipt = JSON.parse(pinned("prior-receipt").toString("utf8")) as {
  views: { view: string; camera: { normal: number[]; up: number[] } }[];
};
const prior = JSON.parse(pinned("prior-archive").toString("utf8")) as {
  vertexIds: string[]; vertexOwners: string[]; faceIds: string[]; faceOwners: string[];
  position: number[]; referencePosition: number[]; index: number[];
  bract: Pick<FirstBract, "owner" | "source" | "rim" | "rings" | "tip" | "retiredFaceIds">;
};
const overview = receipt.views.find(({ view }) => view === "06-full-attached-overview");
if (!overview) throw new Error("Missing reviewed .14 overview orientation");

const mesh = buildBorageOriginalCymeBracts();
const bracts = [mesh.firstCymeBract, ...mesh.remainingCymeBracts];
const axis = "borage-preview/stalk/0";
const expected = [
  { station: 0.14, stalk: 7, chart: "wall", rows: [12, 13], sector: 7 },
  { station: 0.30, stalk: 8, chart: "distal", rows: [10, 11], sector: 6 },
  { station: 0.46, stalk: 9, chart: "middle", rows: [10, 11], sector: 7 },
] as const;
assert.equal(mesh.vertexIds.length, 46_948);
assert.equal(mesh.faceIds.length, 93_892);
assert.equal(bracts.length, expected.length);
const retired = new Map<string, string>();
const edgeKey = (a: number, b: number) => Math.min(a, b) * mesh.vertexIds.length + Math.max(a, b);
type Incident = { faceId: string; owner: string; from: number; to: number };
const lookup = new Map<number, Incident[]>();
const evidence = bracts.map(({ owner, axisOwner, source, rim, rings, tip, retiredFaceIds }, i) => {
  const { station, stalk, chart, rows, sector } = expected[i];
  assert.equal(owner, `borage-original/cyme/bract/${i}`);
  assert.equal(axisOwner, axis);
  assert.equal(source.axisT, station);
  assert.equal(source.id, `borage-preview/stalk/${stalk}`);
  const cuts = rows.flatMap((row) => ["a", "b"].map((side) => `${axis}/f/${chart}/${row}/${sector}/${side}`));
  assert.deepEqual([...retiredFaceIds].sort(), cuts);
  if (i === 0) {
    assert.deepEqual({ owner, source, rim, rings, tip, retiredFaceIds }, {
      owner: prior.bract.owner, source: prior.bract.source, rim: prior.bract.rim,
      rings: prior.bract.rings, tip: prior.bract.tip, retiredFaceIds: prior.bract.retiredFaceIds,
    });
  } else {
    for (const id of retiredFaceIds) retired.set(id, owner);
  }
  assert.equal(rim.length, 6);
  const seam = rim.map((a, j) => {
    const b = rim[(j + 1) % rim.length];
    const incidents: Incident[] = [];
    const key = edgeKey(a, b);
    if (lookup.has(key)) throw new Error("Overlapping native insertion edges");
    lookup.set(key, incidents);
    return { vertices: [a, b] as const, ids: [mesh.vertexIds[a], mesh.vertexIds[b]], incidents };
  });
  return {
    owner, axisOwner, source, rim, rings, tip, retiredFaceIds, seam,
    pedicel: `borage-preview/stalk/${i + 1}`, collar: `borage-fork/collar/0-${i + 1}`,
  };
});
for (const [i, id] of prior.vertexIds.entries()) {
  if (mesh.vertexIds[i] !== id || mesh.vertexOwners[i] !== prior.vertexOwners[i])
    throw new Error(`Inherited vertex identity changed: ${id}`);
}
for (const [old, next] of [[prior.position, mesh.position], [prior.referencePosition, mesh.referencePosition]] as const) {
  if (old.some((value, i) => !Object.is(value, next[i])))
    throw new Error("Inherited coordinate stream differs from the pinned .14 archive");
}
for (const [f, id] of mesh.faceIds.entries()) {
  const old = prior.faceIds[f], owner = mesh.faceOwners[f];
  if (old !== undefined) {
    const replacement = retired.get(old);
    if (replacement !== undefined) {
      if (owner !== replacement || id === old) throw new Error(`Invalid replacement of ${old}`);
      retired.delete(old);
    } else if (id !== old || owner !== prior.faceOwners[f] ||
      mesh.index[3 * f] !== prior.index[3 * f] || mesh.index[3 * f + 1] !== prior.index[3 * f + 1] ||
      mesh.index[3 * f + 2] !== prior.index[3 * f + 2]) {
      throw new Error(`Inherited face changed: ${old}`);
    }
  }
  for (let j = 0; j < 3; j++) {
    const from = mesh.index[3 * f + j], to = mesh.index[3 * f + (j + 1) % 3];
    lookup.get(edgeKey(from, to))?.push({ faceId: id, owner, from, to });
  }
}
if (retired.size) throw new Error("Missing expected cut in the pinned .14 assembly");
for (const { axisOwner, owner, seam } of evidence) {
  for (const { vertices: [a, b], incidents } of seam) {
    if (incidents.length !== 2 || !incidents.some((x) => x.owner === owner && x.from === a && x.to === b) ||
      !incidents.some((x) => x.owner === axisOwner && x.from === b && x.to === a))
      throw new Error(`Unexpected indexed insertion for ${owner}`);
  }
}

const metadata = {
  schema: "lc-private-borage-original-cyme-bracts-v1",
  source: "buildBorageOriginalCymeBracts()",
  parent: parentCommit,
  inputDigests: pins,
  overviewOrientation: { normal: overview.camera.normal, up: overview.camera.up },
  bracts: evidence,
  vertexIds: mesh.vertexIds,
  vertexOwners: mesh.vertexOwners,
  faceIds: mesh.faceIds,
  faceOwners: mesh.faceOwners,
};
function numbers(xs: Float64Array | Float32Array | Uint16Array) {
  return Array.from(xs, (x) => Object.is(x, -0) ? "-0.0" : String(x)).join(",");
}
const archive = [
  JSON.stringify(metadata).slice(0, -1),
  `,"referencePosition":[${numbers(mesh.referencePosition)}]`,
  `,"position":[${numbers(mesh.position)}]`,
  `,"index":[${numbers(mesh.index)}]}\n`,
].join("");
const digest = hash(archive);
const script = fileURLToPath(new URL("./remaining-cyme-bracts-native.py", import.meta.url));
const input = join(output, "remaining-cyme-bracts.json");
const stagedRecipe = join(output, ".verified-parent-render-views.py");
const logPath = join(output, "native-blender.log");
mkdirSync(output);
writeFileSync(input, archive, { flag: "wx" });
writeFileSync(stagedRecipe, recipe, { flag: "wx" });
try {
  const log = openSync(logPath, "wx");
  try {
    const result = spawnSync(blender, [
      "-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
      "--python", script, "--", stagedRecipe, input, digest,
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
