import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  lstat,
  mkdir,
  readFile,
  realpath,
  stat,
  writeFile,
} from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

type Native = ReturnType<
  typeof import("../../../../../packages/geometry/src/tulip/original-stamens/index.mjs").buildTulipOriginalStamens
>;

const sourceCommit = "68977ab19f78e21c0127bdcc89adea9ec66da6f6";
const sourceTree = "packages/geometry/src/tulip";
const stage = "stamens-original-R4";
const authoredUnit = "authored-R";
const blenderBuild = {
  role: "local-candidate",
  version: [4, 5, 18],
  buildHash: "4b433dc91dcc",
};
const sourceSchema = "lc.tulip-r4-pilot/1";
const readbackSchema = "lc.tulip-r4-blender-readback/1";
const vertices = 16_731;
const faces = 33_458;
const edges = 50_187;
const ownerPrefix = "tulip-original/";
const stemOwner = ownerPrefix + "stem";
const receptacleOwner = ownerPrefix + "receptacle";
const cutOwner = ownerPrefix + "planting-cut";
const expectedSeams = [
  ["leaf/lower", 32, stemOwner],
  ["leaf/upper", 30, stemOwner],
  ["tepal/outer/0", 8, receptacleOwner],
  ["tepal/outer/1", 8, receptacleOwner],
  ["tepal/outer/2", 8, receptacleOwner],
  ["tepal/inner/0", 8, receptacleOwner],
  ["tepal/inner/1", 8, receptacleOwner],
  ["tepal/inner/2", 8, receptacleOwner],
  ["pistil", 32, receptacleOwner],
  ["stamen/0", 6, receptacleOwner],
  ["stamen/1", 6, receptacleOwner],
  ["stamen/2", 6, receptacleOwner],
  ["stamen/3", 6, receptacleOwner],
  ["stamen/4", 6, receptacleOwner],
  ["stamen/5", 6, receptacleOwner],
] as const;

const help = `Original above-ground Tulip R4: local, static Blender transfer and readback.

Usage:
  pnpm exec tsx tests/evidence/tickets/SPC-TULIP-MASTER/original-r4-blender-pilot/pilot.mts --blender <executable> --blender-role local-candidate --output <new-directory> [--source-sha256 <hex>]

--blender           Path to the installed local Blender 4.5.18 executable (4b433dc91dcc).
--blender-role      Must be local-candidate; this is not the approved 4.3.2 baseline.
--output            A nonexistent directory outside this checkout, with an existing parent.
--source-sha256     Optional expected SHA-256 of the exact generated neutral-r4.json bytes.
--help              Show this usage.

Uses the exact ${sourceCommit} native geometry. Saves and
reopens tulip-r4.blend in separate factory/headless processes, with autoexec off.
neutral-r4.json, the blend, readback.json, renders/, and pilot-receipt.json are
local-only. A failed run may leave partial outputs; use a new directory to retry.
`;

const exec = promisify(execFile);

async function requirePinnedSource(checkout: string) {
  await exec(
    "git",
    [
      "diff",
      "--quiet",
      "--no-ext-diff",
      "--no-textconv",
      sourceCommit,
      "--",
      sourceTree,
    ],
    {
      cwd: checkout,
    },
  ).catch((error: Error) => {
    throw new Error(
      `Native Tulip source must match ${sourceCommit}: ${error.message}`,
    );
  });
  const { stdout } = await exec(
    "git",
    ["ls-files", "--others", "--directory", "--", sourceTree],
    {
      cwd: checkout,
    },
  );
  assert.equal(
    stdout,
    "",
    "untracked files could override pinned native Tulip modules",
  );
}

function audit(source: Native) {
  assert.equal(source.stage, stage);
  assert.equal(source.units, authoredUnit);
  assert.deepEqual(source.taxon, {
    name: "Tulipa gesneriana",
    wfo: "wfo-0000743525",
  });
  assert.equal(source.root.kind, "above-ground-shoot-datum");
  assert.equal(source.root.belowGround, "not-modeled");
  assert.deepEqual(
    source.head.ports,
    [],
    "temporary closure ports are not R4 organs",
  );
  const { position, index, vertexIds, vertexOwners, faceIds, faceOwners } =
    source;
  assert.ok(
    position instanceof Float32Array && position.length === 3 * vertices,
  );
  assert.ok(index instanceof Uint16Array && index.length === 3 * faces);
  assert.ok(position.every(Number.isFinite), "non-finite native coordinate");

  const joinOwners = new Set(expectedSeams.map(([name]) => ownerPrefix + name));
  const owners = new Set([stemOwner, receptacleOwner, cutOwner, ...joinOwners]);
  const ownerCounts: Record<string, number> = {};
  function checkIds(
    ids: string[],
    custody: string[],
    count: number,
    marker: string,
  ) {
    assert.equal(ids.length, count);
    assert.equal(custody.length, count);
    assert.equal(new Set(ids).size, count, `duplicate ${marker} identity`);
    assert.deepEqual(
      new Set(custody),
      owners,
      `incorrect ${marker} owner families`,
    );
    for (const [i, id] of ids.entries()) {
      const prefix = `${custody[i]}/${marker}/`;
      assert.ok(
        id.startsWith(prefix) && id.length > prefix.length,
        `wrong owner for ${id}`,
      );
      if (marker === "f")
        ownerCounts[custody[i]] = (ownerCounts[custody[i]] ?? 0) + 1;
    }
  }
  checkIds(vertexIds, vertexOwners, vertices, "v");
  checkIds(faceIds, faceOwners, faces, "f");

  const directed = new Map<number, number>();
  const key = (a: number, b: number) => a * vertices + b;
  const parent = Int32Array.from({ length: vertices }, (_, i) => i);
  const find = (i: number) => {
    while (i !== parent[i]) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  let components = vertices;
  const connect = (a: number, b: number) => {
    const x = find(a);
    const y = find(b);
    if (x !== y) {
      parent[x] = y;
      components--;
    }
  };
  let volume6 = 0;
  const side = (a: number, b: number, face: number) => {
    const k = key(a, b);
    assert.ok(!directed.has(k), `duplicate directed edge ${a} -> ${b}`);
    directed.set(k, face);
  };
  for (let f = 0; f < faces; f++) {
    const i = 3 * f;
    const a = index[i],
      b = index[i + 1],
      c = index[i + 2];
    assert.ok(
      a < vertices &&
        b < vertices &&
        c < vertices &&
        a !== b &&
        b !== c &&
        c !== a,
      `invalid vertex indices in ${faceIds[f]}`,
    );
    side(a, b, f);
    side(b, c, f);
    side(c, a, f);
    connect(a, b);
    connect(a, c);
    const x = 3 * a,
      y = 3 * b,
      z = 3 * c;
    const [ax, ay, az] = [position[x], position[x + 1], position[x + 2]];
    const [bx, by, bz] = [position[y], position[y + 1], position[y + 2]];
    const [cx, cy, cz] = [position[z], position[z + 1], position[z + 2]];
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az;
    const vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    assert.ok(
      nx !== 0 || ny !== 0 || nz !== 0,
      `collapsed Float32 face ${faceIds[f]}`,
    );
    // Positive-determinant Y-up to Z-up conversion preserves oriented volume.
    volume6 += ax * nx + ay * ny + az * nz;
  }
  assert.equal(components, 1, "native shell is not one connected component");
  assert.equal(directed.size, 2 * edges);
  const signedVolume = volume6 / 6;
  assert.ok(
    Number.isFinite(signedVolume) && signedVolume > 0,
    "native winding is not outward",
  );

  const seams = [
    ...source.leaves.map(({ owner, root: { rim, edges } }) => ({
      owner,
      rim,
      edges,
    })),
    ...[
      ...source.tepals,
      ...source.innerTepals,
      source.pistil,
      ...source.stamens,
    ].map(({ owner, rim, edges }) => ({ owner, rim, edges })),
  ];
  assert.equal(seams.length, expectedSeams.length);
  const seamEdgeCounts: Record<string, number> = {};
  const witnessed = new Set<number>();
  for (const [i, [name, count, retainedOwner]] of expectedSeams.entries()) {
    const { owner, rim, edges: mates } = seams[i];
    assert.equal(owner, ownerPrefix + name);
    assert.equal(rim.length, count, `wrong rim size for ${owner}`);
    assert.equal(mates.length, count, `missing rim face pairs for ${owner}`);
    assert.equal(new Set(rim).size, count, `repeated rim point for ${owner}`);
    seamEdgeCounts[owner] = count;
    for (const [j, a] of rim.entries()) {
      const b = rim[(j + 1) % count];
      const inserted = directed.get(key(a, b));
      const retained = directed.get(key(b, a));
      assert.ok(
        inserted !== undefined && retained !== undefined,
        `open rim for ${owner}`,
      );
      assert.equal(
        vertexOwners[a],
        retainedOwner,
        `wrong rim point custody for ${owner}`,
      );
      assert.equal(
        faceOwners[inserted],
        owner,
        `wrong inserted face custody for ${owner}`,
      );
      assert.equal(
        faceOwners[retained],
        retainedOwner,
        `wrong retained face custody for ${owner}`,
      );
      assert.equal(
        faceIds[inserted],
        mates[j].insertedFace,
        `wrong inserted face for ${owner}`,
      );
      assert.equal(
        faceIds[retained],
        mates[j].retainedFace,
        `wrong retained face for ${owner}`,
      );
      const undirected = key(Math.min(a, b), Math.max(a, b));
      assert.ok(
        !witnessed.has(undirected),
        `repeated seam witness for ${owner}`,
      );
      witnessed.add(undirected);
    }
  }
  for (const [k, f] of directed) {
    const a = Math.floor(k / vertices),
      b = k % vertices;
    const opposite = directed.get(key(b, a));
    assert.ok(opposite !== undefined, `unpaired directed edge ${a} -> ${b}`);
    if (a > b) continue;
    const left = faceOwners[f],
      right = faceOwners[opposite];
    if (left !== right && (joinOwners.has(left) || joinOwners.has(right))) {
      assert.ok(witnessed.has(k), `unwitnessed owner boundary ${a} -> ${b}`);
    }
  }
  return {
    seams,
    mesh: {
      vertices,
      faces,
      edges,
      components,
      signedVolume,
      ownerCounts,
      seamEdgeCounts,
    },
  };
}

function encode(
  source: Native,
  seams: ReturnType<typeof audit>["seams"],
): string {
  const fields = JSON.stringify({
    schema: sourceSchema,
    stage,
    authoredUnit,
    triangles: Array.from(source.index),
    vertexIds: source.vertexIds,
    vertexOwners: source.vertexOwners,
    faceIds: source.faceIds,
    faceOwners: source.faceOwners,
    seams,
  });
  // The native values already have Float32 precision. Preserve -0 through Python's JSON decoder.
  const xyz = Array.from(source.position, (p) =>
    Object.is(p, -0) ? "-0.0" : String(p),
  );
  return `${fields.slice(0, -1)},"positions":[${xyz.join(",")}]}\n`;
}

async function digestFile(path: string, signature?: Buffer): Promise<string> {
  const info = await lstat(path);
  assert.ok(info.isFile() && info.size > 0, `not a generated file: ${path}`);
  let offset = 0;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) {
    if (signature && offset < signature.length) {
      const count = Math.min(chunk.length, signature.length - offset);
      assert.ok(
        chunk
          .subarray(0, count)
          .equals(signature.subarray(offset, offset + count)),
        `wrong file signature: ${path}`,
      );
      offset += count;
    }
    hash.update(chunk);
  }
  if (signature)
    assert.equal(offset, signature.length, `truncated file signature: ${path}`);
  return hash.digest("hex");
}

function runBlender(exe: string, script: string, cwd: string, args: string[]) {
  return new Promise<void>((done, fail) => {
    const child = spawn(
      exe,
      [
        "--background",
        "--factory-startup",
        "--disable-autoexec",
        "--offline-mode",
        "--python-exit-code",
        "1",
        "--python",
        script,
        "--",
        ...args,
      ],
      {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "inherit", "inherit"],
      },
    );
    child.once("error", fail);
    child.once("close", (code, signal) => {
      if (code === 0) done();
      else
        fail(
          new Error(`Blender ${args[0]} failed (${signal ?? `exit ${code}`})`),
        );
    });
  });
}

function record(raw: unknown, label: string): Record<string, unknown> {
  assert.ok(
    raw !== null && typeof raw === "object" && !Array.isArray(raw),
    `expected ${label} object`,
  );
  return raw as Record<string, unknown>;
}

async function verifyReadback(
  raw: unknown,
  expected: ReturnType<typeof audit>["mesh"],
  sourceSha256: string,
  blendSha256: string,
  renderDir: string,
) {
  const receipt = record(raw, "receipt");
  assert.equal(receipt.schema, readbackSchema);
  const blender = record(receipt.blender, "Blender build");
  assert.equal(blender.role, blenderBuild.role);
  assert.deepEqual(blender.version, blenderBuild.version);
  assert.equal(blender.buildHash, blenderBuild.buildHash);
  assert.equal(
    receipt.sourceSha256,
    sourceSha256,
    "readback source digest mismatch",
  );
  assert.equal(
    receipt.blendSha256,
    blendSha256,
    "readback blend digest mismatch",
  );
  const mesh = record(receipt.mesh, "reopened mesh");
  const { signedVolume, ...counts } = expected;
  for (const [name, value] of Object.entries(counts)) {
    assert.deepEqual(
      mesh[name],
      value,
      `reopened ${name} differs from native R4`,
    );
  }
  const volume = mesh.signedVolume;
  assert.ok(
    typeof volume === "number" &&
      Number.isFinite(volume) &&
      volume > 0 &&
      Math.abs(volume - signedVolume) <= 1e-9 * Math.max(1, signedVolume),
    "reopened oriented volume differs from native Float32 R4",
  );
  for (const name of [
    "exactFloat32Positions",
    "exactOrderedTriangles",
    "exactPointIds",
    "exactPointOwners",
    "exactFaceIds",
    "exactFaceOwners",
    "exactSeamWitnesses",
  ])
    assert.equal(mesh[name], true, `reopened ${name} did not match native R4`);

  const renderRows: unknown = receipt.renders;
  assert.ok(
    Array.isArray(renderRows) && renderRows.length === 2,
    "expected two reopened renders",
  );
  const byCamera = new Map(
    renderRows.map((raw: unknown) => {
      const row = record(raw, "render");
      return [row.camera, row] as const;
    }),
  );
  const signatures = {
    png: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    exr: Buffer.from([0x76, 0x2f, 0x31, 0x01]),
  };
  const renders = [];
  for (const camera of ["whole-plant", "head-macro"] as const) {
    const row = byCamera.get(camera);
    assert.ok(row, `missing ${camera} readback render`);
    assert.equal(row.mode, "CYCLES_CPU");
    const files = record(row.files, `${camera} files`);
    const verified = {} as Record<
      keyof typeof signatures,
      { name: string; sha256: string }
    >;
    for (const format of ["png", "exr"] as const) {
      const name = `${camera}.${format}`;
      const file = record(files[format], name);
      assert.equal(file.name, name);
      const sha256 = await digestFile(
        join(renderDir, name),
        signatures[format],
      );
      assert.equal(file.sha256, sha256, `${name} digest mismatch`);
      verified[format] = { name, sha256 };
    }
    renders.push({ camera, mode: "CYCLES_CPU", files: verified });
  }
  return { signedVolume: volume, renders };
}

function localPath(path: string): string {
  assert.ok(
    !/^[\\/]{2}/.test(path),
    "network and device paths are not allowed",
  );
  return path;
}

async function main() {
  const { values } = parseArgs({
    options: {
      blender: { type: "string" },
      "blender-role": { type: "string" },
      output: { type: "string" },
      "source-sha256": { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    process.stdout.write(help);
    return;
  }
  assert.ok(
    values.blender && values.output,
    "--blender and --output are required (see --help)",
  );
  assert.equal(
    values["blender-role"],
    blenderBuild.role,
    "--blender-role must be local-candidate",
  );
  const pinnedDigest = values["source-sha256"];
  if (pinnedDigest !== undefined)
    assert.match(pinnedDigest, /^[a-f0-9]{64}$/i, "invalid --source-sha256");
  const checkout = await realpath(
    fileURLToPath(new URL("../../../../../", import.meta.url)),
  );
  const exe = localPath(await realpath(resolve(localPath(values.blender))));
  assert.ok(
    (await stat(exe)).isFile(),
    "--blender must name the executable file",
  );
  const requested = resolve(localPath(values.output));
  const out = join(
    localPath(await realpath(dirname(requested))),
    basename(requested),
  );
  const rel = relative(checkout, out);
  assert.ok(
    rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel),
    "--output must be outside this checkout",
  );

  await requirePinnedSource(checkout);
  const { buildTulipOriginalStamens } =
    await import("../../../../../packages/geometry/src/tulip/original-stamens/index.mjs");
  const source = buildTulipOriginalStamens();
  const { seams, mesh } = audit(source);
  const neutral = encode(source, seams);
  const sourceSha256 = createHash("sha256").update(neutral).digest("hex");
  if (pinnedDigest !== undefined)
    assert.equal(
      sourceSha256,
      pinnedDigest.toLowerCase(),
      "native source digest mismatch",
    );

  // Non-recursive mkdir is also the exclusive reservation of every output path.
  await mkdir(out);
  const sourcePath = join(out, "neutral-r4.json");
  const blendPath = join(out, "tulip-r4.blend");
  const readbackPath = join(out, "readback.json");
  const renderDir = join(out, "renders");
  await writeFile(sourcePath, neutral, { flag: "wx" });
  const script = fileURLToPath(new URL("./blender-pilot.py", import.meta.url));
  const args = [
    "--source",
    sourcePath,
    "--blend",
    blendPath,
    "--source-sha256",
    sourceSha256,
    "--blender-role",
    blenderBuild.role,
  ];
  await runBlender(exe, script, out, ["create", ...args]);
  const blendSha256 = await digestFile(blendPath);
  await runBlender(exe, script, out, [
    "readback",
    ...args,
    "--receipt",
    readbackPath,
    "--render-dir",
    renderDir,
  ]);

  assert.equal(
    await digestFile(sourcePath),
    sourceSha256,
    "neutral bytes changed during the pilot",
  );
  assert.equal(
    await digestFile(blendPath),
    blendSha256,
    "saved blend changed during readback",
  );
  const reopened: unknown = JSON.parse(await readFile(readbackPath, "utf8"));
  const { signedVolume, renders } = await verifyReadback(
    reopened,
    mesh,
    sourceSha256,
    blendSha256,
    renderDir,
  );
  const verifiedPath = join(out, "pilot-receipt.json");
  await writeFile(
    verifiedPath,
    JSON.stringify(
      {
        schema: "lc.tulip-r4-blender-pilot/1",
        scope: "local-investigative-static-r4-only",
        sourceCommit,
        stage,
        authoredUnit,
        axisTransform: "(x,y,z) -> (x,-z,y)",
        blender: blenderBuild,
        source: { name: basename(sourcePath), sha256: sourceSha256 },
        blend: { name: basename(blendPath), sha256: blendSha256 },
        readback: {
          name: basename(readbackPath),
          sha256: await digestFile(readbackPath),
        },
        mesh: { ...mesh, signedVolume, nativeSignedVolume: mesh.signedVolume },
        renders,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log(`Verified original Tulip R4 readback: ${verifiedPath}`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
