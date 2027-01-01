import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { endianness } from "node:os";

const MAGIC = "LCROSE01";
const HEADER_BYTES = 12;
const MAX_METADATA_BYTES = 64 * 1024;
const PAYLOAD_BYTES = 11_932_544;
const SCHEMA = "lc-rose-evaluated-candidate/1";
const ENTRY = "@lc/species/rose";
const PACKAGE = "@lc/species";
const VERSION = "0.0.0-preview.1";
const SEED = 1234;
const BLOOM = { bud: 0, opening: 0.5, open: 1 };
const SOURCE_MODULES = [
  "dist/rose/sdk-entry.mjs",
  "dist/rose/index.mjs",
  "dist/rose/head.mjs",
  "dist/rose/vegetation.mjs",
  "dist/rose/graph.mjs",
];
// The original Rose pose topology is fixed: organ count, vertices, indices,
// optional linear RGB, and carrier role. Neither layout nor order is inferred
// from geometry heuristics.
const ROLES = {
  stem: [1, 5774, 34560, true, null],
  rachis: [3, 924, 5472, true, "stem"],
  leaflet: [15, 1938, 11616, true, "rachis"],
  collar: [1, 686, 4104, false, "stem"],
  sepal: [5, 1254, 7512, false, "collar"],
  petal: [42, 3822, 22920, false, "collar"],
};
const ROLE_NAMES = Object.keys(ROLES);
const ORGAN_ID = /^[a-z]{7}$/;
const ORIGIN = [0, 0, 0];
const SOURCE_FORMAT = "lc-rose-study/1";
const FRAME = "RH_Y_UP_Z_FRONT";
const NATIVE_LE = endianness() === "LE";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const aligned = (n) => (n + 3) & ~3;
const inUnitRange = (v) => v >= 0 && v <= 1;
const xyz = (v) => Array.isArray(v) && v.length === 3 &&
  Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
const sameXYZ = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

function invalid(detail) {
  throw new Error(`Invalid authored Rose candidate: ${detail}`);
}

function requireRose(ok, detail) {
  if (!ok) invalid(detail);
}

async function fingerprintSource() {
  const entry = import.meta.resolve(ENTRY);
  const root = new URL("../../", entry);
  const manifestBytes = await readFile(new URL("package.json", root));
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  const entryPath = SOURCE_MODULES[0];
  requireRose(manifest?.name === PACKAGE && manifest.private === true &&
    manifest.version === VERSION && manifest.exports?.["./rose"]?.import === `./${entryPath}` &&
    entry === new URL(entryPath, root).href,
  `install the private ${PACKAGE}@${VERSION} Rose evaluator`);

  // Hash the emitted runtime closure, not TS declarations, build paths, or a
  // nominal revision detached from what is installed.
  const files = { "package.json": sha256(manifestBytes) };
  for (const path of SOURCE_MODULES) files[path] = sha256(await readFile(new URL(path, root)));
  return { package: PACKAGE, version: manifest.version, entry: ENTRY, files };
}

function projectDescriptor(sample, stage, bloom, source) {
  requireRose(sample?.format === SOURCE_FORMAT && sample.seed === SEED &&
    sample.bloom === bloom && sample.vegetation === true &&
    sample.frame === FRAME && sample.units === "m" &&
    typeof sample.subject === "string" && sample.subject.length > 0 &&
    xyz(sample.crownBase) && xyz(sample.axis) &&
    Array.isArray(sample.meshes) && sample.meshes.length === 67,
  "the installed evaluator did not return the requested rooted static pose");
  const { materials } = sample;
  requireRose(materials && Object.keys(materials).length === ROLE_NAMES.length, "missing Rose palette");
  for (const role of ROLE_NAMES) {
    const material = materials[role];
    requireRose(material && xyz(material.base) && material.base.every(inUnitRange) &&
      xyz(material.tip) && material.tip.every(inUnitRange) &&
      Number.isFinite(material.roughness) && inUnitRange(material.roughness) &&
      Number.isFinite(material.translucency) && inUnitRange(material.translucency),
    `invalid linear RGB material ${role}`);
  }

  requireRose(sample.graph, "missing organ graph");
  const { coordinateFrame, origin, units, calibration, nodes } = sample.graph;
  requireRose(coordinateFrame === FRAME && origin === "rooted" && units?.length === "m" &&
    units.angle === "rad" && units.time === "s" && calibration?.status === "synthetic" &&
    typeof calibration.reference === "string" && Array.isArray(nodes) && nodes.length === sample.meshes.length,
  "invalid rooted organ graph");
  const counts = Object.create(null);
  const seen = new Map();
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const meshes = sample.meshes.map((mesh, i) => {
    const { id, parent, role, material, anchor, parentTranslation, bounds, whorl, slot } = mesh;
    requireRose(typeof id === "string" && ORGAN_ID.test(id) && !seen.has(id) &&
      Object.hasOwn(ROLES, role) && material === role, `invalid organ identity or material at mesh ${i}`);
    const [, vertexCount, indexCount, hasColors, parentRole] = ROLES[role];
    const carrier = seen.get(parent);
    requireRose(parentRole === null ? parent === null : carrier?.role === parentRole,
      `invalid carrier for ${id}`);
    requireRose(xyz(anchor) && xyz(parentTranslation) && xyz(bounds?.min) && xyz(bounds?.max),
      `invalid anchor or bounds for ${id}`);
    const carrierAnchor = carrier ? carrier.anchor : ORIGIN;
    const node = nodes[i];
    const translation = node?.frame?.translation;
    const rotation = node?.frame?.rotationXYZW;
    requireRose(node?.id === id && node.parent === parent && node.role === role &&
      typeof node.lineage === "string" && xyz(translation) && sameXYZ(parentTranslation, translation) &&
      Array.isArray(rotation) && rotation.length === 4 && sameXYZ(rotation, ORIGIN) && rotation[3] === 1,
    `invalid graph frame for ${id}`);
    const attachment = node.attachment;
    requireRose(parent === null ? attachment === null && sameXYZ(anchor, ORIGIN) :
      attachment?.kind === "inserts-on" && attachment.carrier === parent &&
      Number.isFinite(attachment.axialFraction) && Number.isFinite(attachment.azimuthRad),
    `invalid insertion for ${id}`);
    for (let k = 0; k < 3; k++) {
      requireRose(anchor[k] - carrierAnchor[k] === parentTranslation[k] && bounds.min[k] <= bounds.max[k],
        `invalid rooted placement for ${id}`);
      min[k] = Math.min(min[k], bounds.min[k]);
      max[k] = Math.max(max[k], bounds.max[k]);
    }
    requireRose(role === "petal" ? Number.isInteger(whorl) && whorl >= 0 && whorl < 6 : whorl === undefined,
      `invalid whorl for ${id}`);
    requireRose(role === "petal" || role === "sepal" ? Number.isInteger(slot) && slot >= 0 &&
      slot < (role === "petal" ? 8 : 5) && typeof node.symmetry?.group === "string" &&
      ORGAN_ID.test(node.symmetry.group) && node.symmetry.member === slot :
      slot === undefined && node.symmetry === undefined,
    `invalid symmetry for ${id}`);

    requireRose(mesh.positions instanceof Float32Array && mesh.positions.length === 3 * vertexCount &&
      mesh.normals instanceof Float32Array && mesh.normals.length === 3 * vertexCount &&
      mesh.uv instanceof Float32Array && mesh.uv.length === 2 * vertexCount &&
      mesh.indices instanceof Uint32Array && mesh.indices.length === indexCount &&
      (hasColors ? mesh.colors instanceof Float32Array && mesh.colors.length === 3 * vertexCount :
        mesh.colors === undefined),
    `invalid authored channel layout for ${id}`);
    counts[role] = (counts[role] ?? 0) + 1;
    seen.set(id, mesh);
    return { id, parent, role, material, vertexCount, indexCount, hasColors,
      anchor, parentTranslation, bounds, whorl, slot };
  });
  for (const role of ROLE_NAMES) requireRose(counts[role] === ROLES[role][0], `invalid ${role} count`);

  return {
    schema: SCHEMA,
    species: "rose",
    seed: SEED,
    stage,
    bloom,
    quality: "authored-static",
    source,
    provenance: {
      kind: "local-authored",
      sourceFormat: SOURCE_FORMAT,
      subject: sample.subject,
      generatorRevision: 1,
      profileRevision: 1,
      // Reproducibility is scoped to this Node/V8 CPU runtime, not promised across runtimes.
      runtime: {
        name: "node", version: process.versions.node, v8: process.versions.v8,
        platform: process.platform, arch: process.arch, device: "cpu",
      },
    },
    crownBase: sample.crownBase,
    axis: sample.axis,
    bounds: { min, max },
    materials,
    graph: { coordinateFrame, origin, units, calibration, nodes },
    meshes,
  };
}

function writeChannel(bytes, offset, channel) {
  const end = offset + channel.byteLength;
  bytes.set(new Uint8Array(channel.buffer, channel.byteOffset, channel.byteLength), offset);
  if (!NATIVE_LE) bytes.subarray(offset, end).swap32();
  return end;
}

function validateUnitChannel(view, start, end, id, channel) {
  for (let i = start; i < end; i += 4) {
    if (!inUnitRange(view.getFloat32(i, true))) {
      invalid(`${id} has out-of-range ${channel}`);
    }
  }
}

function normalDot(view, i, x, y, z) {
  return x * view.getFloat32(i, true) + y * view.getFloat32(i + 4, true) +
    z * view.getFloat32(i + 8, true);
}

/** Validate native CCW triangles against the stored positions and vertex normals. */
export function validateRoseWinding(view, id, positions, normals, indices, indexCount, indexBytes) {
  const readIndex = indexBytes === 2
    ? (offset) => view.getUint16(offset, true)
    : (offset) => view.getUint32(offset, true);
  const end = indices + indexCount * indexBytes;
  const positionBytes = normals - positions;
  for (let i = indices; i < end; i += 3 * indexBytes) {
    const a = readIndex(i) * 12;
    const b = readIndex(i + indexBytes) * 12;
    const c = readIndex(i + 2 * indexBytes) * 12;
    if (a >= positionBytes || b >= positionBytes || c >= positionBytes) {
      invalid(`${id} has an index outside its vertex plane`);
    }
    const ax = view.getFloat32(positions + a, true);
    const ay = view.getFloat32(positions + a + 4, true);
    const az = view.getFloat32(positions + a + 8, true);
    const ux = view.getFloat32(positions + b, true) - ax;
    const uy = view.getFloat32(positions + b + 4, true) - ay;
    const uz = view.getFloat32(positions + b + 8, true) - az;
    const vx = view.getFloat32(positions + c, true) - ax;
    const vy = view.getFloat32(positions + c + 4, true) - ay;
    const vz = view.getFloat32(positions + c + 8, true) - az;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (!(normalDot(view, normals + a, x, y, z) > 0 && normalDot(view, normals + b, x, y, z) > 0 &&
      normalDot(view, normals + c, x, y, z) > 0)) {
      invalid(`${id} has a degenerate or miswound triangle`);
    }
  }
}

// Observe the encoded bytes, independently of the source array views used to
// write them. A valid Rose can have reversed and zero-area UV triangles.
function validatePayload(bytes, meshes) {
  const metadataBytes = bytes.readUInt32LE(8);
  const metadataEnd = HEADER_BYTES + metadataBytes;
  let start = HEADER_BYTES + aligned(metadataBytes);
  requireRose(bytes.toString("ascii", 0, 8) === MAGIC && metadataBytes > 0 &&
    metadataBytes <= MAX_METADATA_BYTES && bytes.length === start + PAYLOAD_BYTES,
  "incorrect candidate framing");
  for (let i = metadataEnd; i < start; i++) requireRose(bytes[i] === 0, "nonzero metadata padding");

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const min = [0, 0, 0];
  const max = [0, 0, 0];
  for (const { id, vertexCount, indexCount, hasColors, bounds } of meshes) {
    const normals = start + 12 * vertexCount;
    const uv = normals + 12 * vertexCount;
    const indices = uv + 8 * vertexCount;
    const colors = indices + 4 * indexCount;
    const end = colors + (hasColors ? 12 * vertexCount : 0);
    requireRose(end <= bytes.length, `truncated planes for ${id}`);
    min.fill(Infinity);
    max.fill(-Infinity);
    for (let i = 0; i < 12 * vertexCount; i += 12) {
      for (let k = 0; k < 3; k++) {
        const p = view.getFloat32(start + i + 4 * k, true);
        if (!Number.isFinite(p)) invalid(`${id} has a nonfinite position`);
        min[k] = Math.min(min[k], p);
        max[k] = Math.max(max[k], p);
      }
      const nx = view.getFloat32(normals + i, true);
      const ny = view.getFloat32(normals + i + 4, true);
      const nz = view.getFloat32(normals + i + 8, true);
      if (!(Math.abs(nx * nx + ny * ny + nz * nz - 1) <= 1e-5)) {
        invalid(`${id} has a non-unit normal`);
      }
    }
    requireRose(sameXYZ(min, bounds.min) && sameXYZ(max, bounds.max), `serialized bounds differ for ${id}`);
    validateUnitChannel(view, uv, indices, id, "UVs");
    if (hasColors) validateUnitChannel(view, colors, end, id, "RGBs");
    validateRoseWinding(view, id, start, normals, indices, indexCount, 4);
    start = end;
  }
  requireRose(start === bytes.length, "trailing bytes outside the mesh planes");
}

/** Load and admit the installed, original rooted Rose before projecting any format. */
export async function loadAuthoredRose(stage) {
  if (typeof stage !== "string" || !Object.hasOwn(BLOOM, stage)) {
    throw new RangeError("Use a Rose stage of bud, opening, or open");
  }
  const source = await fingerprintSource();
  const { evaluateRose } = await import("@lc/species/rose");
  requireRose(typeof evaluateRose === "function", "missing original Rose evaluator");
  const bloom = BLOOM[stage];
  const sample = evaluateRose({ seed: SEED, bloom });
  const descriptor = projectDescriptor(sample, stage, bloom, source);
  return { sample, descriptor };
}

/**
 * Encode an original rooted Rose pose in the private candidate envelope.
 * @param {'bud'|'opening'|'open'} stage
 * @returns {Promise<{bytes: Uint8Array, payloadSha256: string, sha256: string}>}
 */
export async function buildRoseCandidate(stage) {
  const { sample, descriptor } = await loadAuthoredRose(stage);

  // Reserve the fixed-size digest suffix so the payload is copied only once,
  // directly into its final aligned position.
  const prefix = `${JSON.stringify(descriptor).slice(0, -1)},"payloadSha256":"`;
  const prefixBytes = Buffer.byteLength(prefix, "utf8");
  const metadataBytes = prefixBytes + 64 + 2; // SHA-256 hex plus closing quote and brace
  requireRose(metadataBytes <= MAX_METADATA_BYTES, "metadata exceeds 64 KiB");
  const payloadOffset = HEADER_BYTES + aligned(metadataBytes);
  const bytes = Buffer.allocUnsafe(payloadOffset + PAYLOAD_BYTES);
  bytes.write(MAGIC, 0, "ascii");
  bytes.writeUInt32LE(metadataBytes, 8);
  bytes.write(prefix, HEADER_BYTES, prefixBytes, "utf8");
  bytes.fill(0, HEADER_BYTES + metadataBytes, payloadOffset);

  let offset = payloadOffset;
  for (const mesh of sample.meshes) {
    offset = writeChannel(bytes, offset, mesh.positions);
    offset = writeChannel(bytes, offset, mesh.normals);
    offset = writeChannel(bytes, offset, mesh.uv);
    offset = writeChannel(bytes, offset, mesh.indices);
    if (mesh.colors) offset = writeChannel(bytes, offset, mesh.colors);
  }
  requireRose(offset === bytes.length, "incorrect serialized payload size");
  validatePayload(bytes, descriptor.meshes);
  const payloadSha256 = sha256(bytes.subarray(payloadOffset));
  bytes.write(`${payloadSha256}"}`, HEADER_BYTES + prefixBytes, "ascii");
  return { bytes, payloadSha256, sha256: sha256(bytes) };
}
