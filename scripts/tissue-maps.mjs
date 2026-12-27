// @ts-check
/** MAT-002 private reference bridge. No V1 viewer import or GPU fallback. */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { createRequire } from "node:module";
import { validateFixture } from "../tests/evidence/tickets/MAT-001/validate.mjs";

// Node loads the exact TypeScript source without depending on a build, a loader
// or a change to the application bundler's TypeScript extension policy.
/** @type {typeof import("../packages/materials/src/tissue-field.mts")} */
const { evaluateTissue, texelCenter } = createRequire(import.meta.url)(
  "../packages/materials/src/tissue-field.mts",
);
export { texelCenter };

/** @param {Uint8Array|string} bytes */
function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
/** @param {URL} url */
function sourceText(url) {
  return readFileSync(url, "utf8").replaceAll("\r\n", "\n");
}
/** @param {string} file @param {string} digest */
function pinned(file, digest) {
  const text = sourceText(new URL("../tests/evidence/tickets/MAT-001/" + file, import.meta.url));
  if (sha256(text) !== digest) throw new Error("MAT-001 source changed: " + file);
  return JSON.parse(text);
}
const source = {
  revision: "d0d365e56b837539a27552d880d9fbaa3a5e09e8",
  schemaVersion: "lc.tissue/1",
  schemaSha256: "d10f101512f9de048d615136fe7f4a0f8b53446153f8f5f45a4c91d548f8d172",
  fixtureSha256: "b33e06a9d10ccc50f249950720d696619011f7a2d9ac9845709f4d5d020b2885",
  evaluatorSha256: sha256(
    sourceText(new URL("../packages/materials/src/tissue-field.mts", import.meta.url)),
  ),
  writerSha256: sha256(sourceText(new URL(import.meta.url))),
  textHashConvention: "UTF-8, CRLF normalized to LF",
};
const schema = pinned("tissue-schema.json", source.schemaSha256);
const fixture = validateFixture(pinned("semantic-region-fixture.json", source.fixtureSha256), schema);

/** @template T @param {T} value @returns {T} */
function freezeTree(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

/**
 * @param {Parameters<typeof evaluateTissue>[0]} request
 * @param {Parameters<typeof evaluateTissue>[2]} [tile]
 */
export function generateTissueMaps(request, tile) {
  const {
    request: normalized,
    resolution,
    regions,
    channels,
    namespace,
    outputs,
  } = evaluateTissue(request, fixture.records, tile);
  const levels = outputs.map(({ width, height, mip, maps }) => ({
    mip,
    width,
    height,
    files: [...maps].map(([name, data]) => ({
      name,
      file: name + "." + mip + ".bin",
      byteLength: data.byteLength,
      sha256: sha256(new Uint8Array(data.buffer)),
    })),
  }));
  const manifest = freezeTree({
    version: "lc.tissue.maps/1",
    source,
    request: normalized,
    resolution,
    namespace,
    scope: "synthetic CPU reference only; no released assets or calibrated optics",
    coordinates: {
      domain: "undeformed anatomical organ UV [0,1]^2, U across and V base to tip",
      centers: "((x+0.5)/width, (y+0.5)/height)",
      rows: "+V, first row v=0 edge",
      columns: "+U",
      rectangles: "[u0,v0,u1,v1], half-open, outer edges clamped",
      tangent: "right-handed +X=+U, +Y=+V, +Z=outward on this side; no green inversion",
      wrap: "clamp-to-edge",
      alpha: "no packed alpha; only optional straight opacity; never thickness",
    },
    storage: "raw per-map, interleaved components, tightly packed row-major; little-endian multibyte",
    filtering: {
      mips: "floor-halved axes, min 1, direct box integral from anatomical field at each level",
      masks: "one independent linear fraction per ID; dominant ID alone can lose small regions",
      variation:
        "FNV-1a over UTF-16 namespace XOR uint32 request seed; smooth cubic lattice, correlated across regions; unresolved variation omitted",
    },
    missing:
      "Unknown fields do not emit measured values. Optional probe planes are constant authored encoding witnesses only, not overrides. No lightmaps.",
    gpu: {
      status: "not-run",
      comparison: "same nominal uncompressed channels on same grid only",
      absoluteTolerance: { linear: 1e-6, meters: 1e-9, srgbByte: 1, regionId: 0 },
    },
    regions,
    channels,
    levels,
  });
  /** @param {string} name @param {number} [mip] */
  function copy(name, mip = 0) {
    if (!Number.isSafeInteger(mip) || mip < 0 || mip >= outputs.length)
      throw new RangeError("unknown mip");
    const map = outputs[mip].maps.get(name);
    if (!map) throw new RangeError("unknown channel");
    return new Uint8Array(map.buffer.slice(0));
  }
  return Object.freeze({ manifest, copy });
}

/**
 * Fail closed: rebuild the contract from the versioned request, not supplied file
 * names or metadata. Replay binds descriptors and digests, not author identity.
 * @param {ReturnType<typeof generateTissueMaps>["manifest"]} manifest
 * @param {(name:string,mip:number)=>Uint8Array} read
 */
export function verifyTissueMaps(manifest, read) {
  const expected = generateTissueMaps(manifest.request).manifest;
  if (!isDeepStrictEqual(expected, manifest)) throw new Error("MAT-002 manifest mismatch");
  for (const level of expected.levels)
    for (const file of level.files) {
      const data = read(file.name, level.mip);
      if (
        !(data instanceof Uint8Array) ||
        data.byteLength !== file.byteLength ||
        sha256(data) !== file.sha256
      )
        throw new Error("MAT-002 byte mismatch: " + file.file);
    }
  return true;
}

/**
 * New directory only. A partial write has no completion manifest.
 * @param {Parameters<typeof generateTissueMaps>[0]} request
 * @param {string} directory
 */
export function writeTissueMaps(request, directory) {
  const { manifest, copy } = generateTissueMaps(request);
  mkdirSync(directory, { mode: 0o700 });
  const options = { flag: "wx", mode: 0o600 };
  for (const level of manifest.levels)
    for (const file of level.files) {
      writeFileSync(join(directory, file.file), copy(file.name, level.mip), options);
    }
  writeFileSync(join(directory, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", options);
  return manifest;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.length !== 4)
    throw new Error("usage: node scripts/tissue-maps.mjs recipe.json NEW_PRIVATE_DIRECTORY");
  writeTissueMaps(JSON.parse(readFileSync(process.argv[2], "utf8")), process.argv[3]);
}
