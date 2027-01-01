import { createHash } from "node:crypto";
import { loadAuthoredRose, validateRoseWinding } from "./rose-candidate.mjs";

const HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const FLOAT = 5126;
const UNSIGNED_SHORT = 5123;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;

const align4 = (n) => (n + 3) & ~3;
const inUnitRange = (n) => n >= 0 && n <= 1;

function invalid(id, detail) {
  throw new Error(`Invalid authored Rose GLB: ${id} ${detail}`);
}

function projectGlb({ meshes, materials, graph }) {
  const roots = [];
  const document = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: roots }],
    nodes: [],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [],
  };
  const nodeIndexes = new Map();
  const materialIndexes = new Map();
  let byteLength = 0;
  function addPlane(count, components, componentType, componentBytes, type, target) {
    const bufferView = document.bufferViews.length;
    const byteOffset = align4(byteLength);
    const planeBytes = count * components * componentBytes;
    document.bufferViews.push({ buffer: 0, byteOffset, byteLength: planeBytes, target });
    byteLength = byteOffset + planeBytes;
    return document.accessors.push({ bufferView, componentType, count, type }) - 1;
  }

  for (const [i, mesh] of meshes.entries()) {
    const { id, parent, role, material, vertexCount, indexCount, anchor, parentTranslation, bounds, whorl, slot } = mesh;
    const { lineage, attachment, symmetry } = graph.nodes[i];
    document.nodes.push({
      name: id,
      mesh: i,
      translation: parentTranslation,
      extras: {
        lc_role: role,
        lc_lineage: lineage,
        lc_attachment: attachment,
        lc_symmetry: symmetry,
        lc_whorl: whorl,
        lc_slot: slot,
      },
    });
    if (parent === null) roots.push(i);
    else (document.nodes[nodeIndexes.get(parent)].children ??= []).push(i);
    nodeIndexes.set(id, i);

    let materialIndex = materialIndexes.get(material);
    if (materialIndex === undefined) {
      materialIndex = document.materials.push({
        name: material,
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0,
          roughnessFactor: materials[material].roughness,
        },
        alphaMode: "OPAQUE",
        doubleSided: false,
      }) - 1;
      materialIndexes.set(material, materialIndex);
    }

    const POSITION = addPlane(vertexCount, 3, FLOAT, 4, "VEC3", ARRAY_BUFFER);
    const NORMAL = addPlane(vertexCount, 3, FLOAT, 4, "VEC3", ARRAY_BUFFER);
    const COLOR_0 = addPlane(vertexCount, 3, FLOAT, 4, "VEC3", ARRAY_BUFFER);
    const indices = addPlane(indexCount, 1, UNSIGNED_SHORT, 2, "SCALAR", ELEMENT_ARRAY_BUFFER);
    // Subtracting the same anchor component and rounding to Float32 are
    // monotone, so verified source extrema project to the stored extrema.
    const min = bounds.min.map((v, k) => Math.fround(v - anchor[k]));
    const max = bounds.max.map((v, k) => Math.fround(v - anchor[k]));
    if (!min.every(Number.isFinite) || !max.every(Number.isFinite)) invalid(id, "has nonfinite local bounds");
    Object.assign(document.accessors[POSITION], { min, max });
    document.meshes.push({
      primitives: [{ attributes: { POSITION, NORMAL, COLOR_0 }, indices, material: materialIndex, mode: 4 }],
    });
  }
  document.buffers.push({ byteLength });
  return document;
}

function writeMesh(view, document, primitive, mesh, { base, tip }) {
  const { positions, normals, uv, colors, indices, anchor, bounds, id } = mesh;
  const { POSITION, NORMAL, COLOR_0 } = primitive.attributes;
  const offset = (accessor) => document.bufferViews[document.accessors[accessor].bufferView].byteOffset;
  const positionStart = offset(POSITION);
  const normalStart = offset(NORMAL);
  const colorStart = offset(COLOR_0);
  const indexStart = offset(primitive.indices);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const gradient = colors ? null : tip.map((value, k) => value - base[k]);
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 2) {
    const v = uv[j + 1];
    if (!inUnitRange(uv[j]) || !inUnitRange(v)) invalid(id, "has out-of-range UVs");
    const nx = normals[i], ny = normals[i + 1], nz = normals[i + 2];
    if (!(Math.abs(nx * nx + ny * ny + nz * nz - 1) <= 1e-5)) invalid(id, "has a non-unit normal");
    for (let k = 0; k < 3; k++) {
      const p = positions[i + k];
      if (!Number.isFinite(p)) invalid(id, "has a nonfinite position");
      min[k] = Math.min(min[k], p);
      max[k] = Math.max(max[k], p);
      // Geometry is rooted in the evaluator, with orientation already baked.
      const byteOffset = 4 * (i + k);
      view.setFloat32(positionStart + byteOffset, p - anchor[k], true);
      view.setFloat32(normalStart + byteOffset, normals[i + k], true);
      // Native V is a pigment scalar, not a usable exported texture chart.
      const c = colors ? colors[i + k] : base[k] + gradient[k] * v;
      if (!inUnitRange(c)) invalid(id, "has out-of-range RGBs");
      view.setFloat32(colorStart + byteOffset, c, true);
    }
  }
  for (let k = 0; k < 3; k++) {
    if (min[k] !== bounds.min[k] || max[k] !== bounds.max[k]) invalid(id, "has inconsistent source bounds");
  }

  const vertexCount = positions.length / 3;
  for (let i = 0; i < indices.length; i++) {
    const index = indices[i];
    if (index >= vertexCount) invalid(id, "has an index outside its vertex plane");
    view.setUint16(indexStart + 2 * i, index, true);
  }
  // Translation preserves winding; verify it after rounding the local coordinates.
  validateRoseWinding(view, id, positionStart, normalStart, indexStart, indices.length, 2);
}

/** Encode the original open pose as a self-contained opaque, vertex-colored GLB. */
export async function buildOpenRoseGlb() {
  const { sample, descriptor } = await loadAuthoredRose("open");
  const document = projectGlb(descriptor);
  const json = JSON.stringify(document);
  const jsonBytes = Buffer.byteLength(json, "utf8");
  const jsonStart = HEADER_BYTES + CHUNK_HEADER_BYTES;
  const binHeader = jsonStart + align4(jsonBytes);
  const binStart = binHeader + CHUNK_HEADER_BYTES;
  const binBytes = align4(document.buffers[0].byteLength);
  // The BIN chunk and plane padding start zeroed; each plane is written once
  // directly into its final location in the GLB.
  const bytes = Buffer.alloc(binStart + binBytes);
  bytes.write("glTF", 0, "ascii");
  bytes.writeUInt32LE(2, 4);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(binHeader - jsonStart, HEADER_BYTES);
  bytes.writeUInt32LE(JSON_CHUNK, HEADER_BYTES + 4);
  bytes.write(json, jsonStart, jsonBytes, "utf8");
  bytes.fill(0x20, jsonStart + jsonBytes, binHeader);
  bytes.writeUInt32LE(binBytes, binHeader);
  bytes.writeUInt32LE(BIN_CHUNK, binHeader + 4);

  const view = new DataView(bytes.buffer, bytes.byteOffset + binStart, binBytes);
  for (let i = 0; i < sample.meshes.length; i++) {
    const mesh = sample.meshes[i];
    writeMesh(view, document, document.meshes[i].primitives[0], mesh, sample.materials[mesh.material]);
  }
  return { bytes, sha256: createHash("sha256").update(bytes).digest("hex"), source: descriptor.source };
}
