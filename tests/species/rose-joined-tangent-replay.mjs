import { createHash } from "node:crypto";
import { lstat, open, readFile, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";

const profile = "lc-rose-joined-static-opaque-chart-tangent-experimental/1";
const receiptFormat = "lc-rose-joined-chart-tangent-glb-source/1";
const baselineProfile = "lc-rose-joined-static-opaque/1";
const baselineGlb = "rose-open-static.glb";
const receiptFile = "source.json";
const candidateGlb = "rose-open-static-chart-tangent.glb";
const baselineAddress = {
  glbSha256: "139a9a6e3339faa967b6fe8fad337478c9b35917599ce7ba03533841b6de3cc2",
  sourceReceiptSha256: "55b32c0e8cfb4d4884c545126b8eba274b3f3edabe26f4ffc140e3a97bc35845",
};
const baselineBytes = 12_208_428;
const inputBlendSha256 = "2e3eaebbda66fbe617807905efabff84500f2e214dda00cc93a8548420dcf703";
const geometrySha256 = "ba5d56d0a7fb2927e5c09c7a2950521fa65248d5bb0bd4b440e5c1495bfbce84";
const stemId = "vcavqwu";
const collarId = "hwlptqr";
const toolchain = { validator: "2.0.0-dev.3.10", three: "0.185.0", threeRevision: "185" };
const limits = { glbBytes: 80 * 2 ** 20, receiptBytes: 2 ** 20, matrix: 5e-8, material: 1e-6,
  tangentComponent: 2e-7, unitAndOrthogonal: 2e-6 };
const priorFields = {
  POSITION: ["position", "VEC3", 3], NORMAL: ["normal", "VEC3", 3],
  TEXCOORD_0: ["uv", "VEC2", 2], TEXCOORD_1: ["uv1", "VEC2", 2], COLOR_0: ["color", "VEC3", 3],
};
const candidateFields = { ...priorFields, TANGENT: ["tangent", "VEC4", 4] };
const usage = "Usage: node rose-joined-tangent-replay.mjs --baseline-dir ABSOLUTE_DIRECTORY --glb ABSOLUTE.glb --source-receipt ABSOLUTE.json --source-receipt-sha256 SHA256 --three-module ABSOLUTE_THREE_PACKAGE_JSON --validator ABSOLUTE_VALIDATOR_INDEX";
const decoder = new TextDecoder("utf-8", { fatal: true });
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isDigest = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const integer = (value, low, high) => Number.isSafeInteger(value) && value >= low && value <= high;
const archiveMarker = ({ name, extras }) => /original stem source|crown joint sources/i.test(name ?? "") ||
  extras?.lc_source_organ_id !== undefined || extras?.lc_source_role !== undefined;

function need(condition, code, message, details) {
  if (!condition) throw Object.assign(new Error(message), { code, details });
}

function exact(actual, expected, code, message) {
  need(isDeepStrictEqual(actual, expected), code, message);
}

async function requirePrivateDirectory(directory, label) {
  for (let parent = directory; ; parent = dirname(parent)) {
    const git = await lstat(join(parent, ".git")).catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    need(!git, "path", `${label} GLB and receipt must be outside Git checkouts`);
    if (dirname(parent) === parent) break;
  }
}

async function privatePair(glbPath, receiptPath) {
  const [glb, receipt] = await Promise.all([realpath(glbPath), realpath(receiptPath)]);
  const directory = dirname(glb);
  need(basename(glbPath) === candidateGlb && basename(glb) === candidateGlb &&
    basename(receiptPath) === receiptFile && basename(receipt) === receiptFile &&
    dirname(receipt) === directory, "path", "expected the named candidate GLB and source.json in one private directory");
  await requirePrivateDirectory(directory, "candidate");
  return [glb, receipt];
}

async function boundedRead(path, maxBytes) {
  need((await lstat(path)).isFile(), "path", `${path}: expected a regular file`);
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    need(integer(size, 1, maxBytes), "size", `${path}: input exceeds the byte limit or is empty`);
    const bytes = Buffer.allocUnsafe(size);
    for (let offset = 0; offset < size;) {
      const { bytesRead } = await file.read(bytes, offset, size - offset, offset);
      need(bytesRead > 0, "size", `${path}: input was truncated while reading`);
      offset += bytesRead;
    }
    need((await file.stat()).size === size, "size", `${path}: input length changed while reading`);
    return bytes;
  } finally {
    await file.close();
  }
}

function parseGlb(bytes) {
  need(bytes.length >= 28 && bytes.readUInt32LE(0) === 0x46546c67 &&
    bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length &&
    bytes.readUInt32LE(16) === 0x4e4f534a, "container", "expected an exact GLB 2 container");
  const binHeader = 20 + bytes.readUInt32LE(12);
  need(binHeader % 4 === 0 && binHeader + 8 <= bytes.length &&
    bytes.readUInt32LE(binHeader + 4) === 0x004e4942, "container", "expected JSON followed by an embedded BIN chunk");
  const binOffset = binHeader + 8;
  const binSize = bytes.readUInt32LE(binHeader);
  need(binSize % 4 === 0 && binOffset + binSize === bytes.length,
    "container", "expected the BIN chunk to end exactly at EOF");
  const json = JSON.parse(decoder.decode(bytes.subarray(20, binHeader)));
  const length = json.buffers?.[0]?.byteLength;
  need(integer(length, binSize - 3, binSize) && length > 0 && Array.isArray(json.accessors) &&
    Array.isArray(json.bufferViews), "container", "expected addressable embedded geometry data");
  exact(json.buffers, [{ byteLength: length }], "container", "expected only one embedded buffer");
  return { json, data: new DataView(bytes.buffer, bytes.byteOffset + binOffset, length) };
}

function sceneMetadata(json) {
  const scene = {
    ...json,
    meshes: json.meshes.map((mesh) => ({
      ...mesh,
      primitives: mesh.primitives.map((primitive) => {
        const metadata = { ...primitive };
        delete metadata.attributes;
        delete metadata.indices;
        return metadata;
      }),
    })),
  };
  delete scene.accessors;
  delete scene.bufferViews;
  delete scene.buffers;
  return scene;
}

function readAccessor({ json, data }, id, name, type, width, candidate, used) {
  const accessor = json.accessors[id];
  const view = json.bufferViews[accessor?.bufferView];
  const index = type === "SCALAR";
  const component = accessor?.componentType;
  const size = index ? { 5121: 1, 5123: 2, 5125: 4 }[component] : 4;
  const stride = width * size;
  const offset = view?.byteOffset ?? 0;
  const count = accessor?.count;
  need(integer(id, 0, json.accessors.length - 1) && accessor.type === type &&
    integer(accessor.bufferView, 0, json.bufferViews.length - 1) &&
    view?.buffer === 0 && size > 0 && (index ? (!candidate || component === 5123) : component === 5126) &&
    !accessor.normalized && !accessor.sparse && (accessor.byteOffset ?? 0) === 0 && view.byteStride === undefined &&
    integer(count, 1, Math.floor(data.byteLength / stride)) &&
    integer(offset, 0, data.byteLength - count * stride) && offset % 4 === 0 &&
    view.byteLength === count * stride, "accessor", `${name}: expected a tight in-bounds ${type} accessor`);
  if (candidate) {
    need(!used.accessors.has(id) && !used.views.has(accessor.bufferView) &&
      Object.keys(accessor).every((key) => ["bufferView", "byteOffset", "componentType", "type", "count", "min", "max"].includes(key)) &&
      Object.keys(view).every((key) => ["buffer", "byteOffset", "byteLength", "target"].includes(key)),
    "accessor", `${name}: unexpected shared candidate accessor, view, or layout metadata`);
    used.accessors.add(id);
    used.views.set(accessor.bufferView, [offset, offset + view.byteLength]);
  }
  return { data, offset, count, stride, component };
}

function readPrimitive(glb, primitive, fields, label, candidate = false, used) {
  need((primitive.mode ?? 4) === 4 && Object.keys(primitive.attributes).length === Object.keys(fields).length,
    "attributes", `${label}: unexpected attribute count or primitive mode`);
  const rows = Object.fromEntries(Object.entries(fields).map(([key, [name, type, width]]) => [name,
    readAccessor(glb, primitive.attributes[key], `${label} ${key}`, type, width, candidate, used)]));
  const index = readAccessor(glb, primitive.indices, `${label} indices`, "SCALAR", 1, candidate, used);
  need(index.count % 3 === 0 && Object.values(rows).every(({ count }) => count === rows.position.count) &&
    (!candidate || rows.position.count <= index.count), "attributes", `${label}: incompatible row or triangle counts`);
  return { rows, index };
}

function indexAt({ data, offset, stride }, i) {
  const at = offset + i * stride;
  return stride === 2 ? data.getUint16(at, true) : stride === 4 ? data.getUint32(at, true) : data.getUint8(at);
}

function comparePriorCorners(original, candidate, label) {
  const originalRows = Object.values(original.rows);
  const candidateRows = Object.keys(original.rows).map((name) => candidate.rows[name]);
  const usedRows = new Uint8Array(candidate.rows.position.count);
  need(original.index.count === candidate.index.count, "triangles", `${label}: changed indexed triangle count`);
  for (let i = 0; i < original.index.count; i++) {
    const a = indexAt(original.index, i), b = indexAt(candidate.index, i);
    if (a >= original.rows.position.count || b >= usedRows.length) {
      need(false, "triangles", `${label}: index outside the attribute rows at corner ${i}`);
    }
    usedRows[b] = 1;
    for (let f = 0; f < originalRows.length; f++) {
      const from = originalRows[f], to = candidateRows[f];
      const fromOffset = from.offset + a * from.stride, toOffset = to.offset + b * to.stride;
      for (let word = 0; word < from.stride; word += 4) {
        if (from.data.getUint32(fromOffset + word, true) !== to.data.getUint32(toOffset + word, true)) {
          need(false, "corner-words", `${label}: ${Object.keys(priorFields)[f]} word ${word / 4} changed at corner ${i}`);
        }
      }
    }
  }
  need(!usedRows.includes(0), "triangles", `${label}: candidate has unreferenced attribute rows`);
}

function verifyRaw(baseline, candidate, source) {
  const json = baseline.json;
  need(source.format === "lc-rose-joined-glb-source/1" && source.profile === baselineProfile &&
    source.inputBlendSha256 === inputBlendSha256 && source.sourceGeometrySha256 === geometrySha256 &&
    source.inputBytesUnchanged && source.status === "exported" && source.policy.private &&
    source.layout.tangentPolicy === "omitted" && source.units === "m" && source.frame === "RH_Y_UP_Z_FRONT" &&
    json.asset.version === "2.0" && json.asset.generator === `Khronos glTF Blender I/O v${source.blender.gltfAddonVersion}` &&
    json.scenes.length === 1 && json.scene === 0 && json.scenes[0].nodes.length === 1 &&
    json.scenes[0].extras.lc_glb_profile === baselineProfile &&
    json.scenes[0].extras.lc_source_blend_sha256 === inputBlendSha256 &&
    json.scenes[0].extras.lc_geometry_sha256 === geometrySha256,
  "baseline", "frozen GLB and native source provenance disagree");
  exact(source.excludedSurfaces, [
    { name: "Rose · Original stem source", ownerId: stemId, surface: "original-stem" },
    { name: "Rose · collar · hwlptqr", ownerId: collarId, surface: "original-collar" },
  ], "archive", "unexpected source archive exclusions");
  need(![...json.scenes, ...json.nodes, ...json.meshes].some(archiveMarker),
    "archive", "native archive present in the portable asset");
  exact(sceneMetadata(candidate.json), sceneMetadata(json), "scene",
    "scene, nodes, transforms, meshes, primitive order, or material metadata differs from the frozen GLB");
  const specs = new Map(source.nodes.map((node) => [node.id, node]));
  const parent = new Map([[json.scenes[0].nodes[0], null]]);
  const used = { accessors: new Set(), views: new Map() };
  const meshIds = new Set();
  const materialIds = new Set();
  for (const node of json.nodes) {
    for (const child of node.children ?? []) {
      need(!parent.has(child), "parent", "duplicate direct parent in the frozen scene");
      parent.set(child, node.extras.lc_organ_id);
    }
  }
  const counts = { nodes: json.nodes.length, meshes: json.meshes.length, parentLinks: parent.size - 1,
    primitives: 0, triangles: 0 };
  const nodes = json.nodes.map((def, nodeIndex) => {
    const id = def.extras.lc_organ_id;
    const spec = specs.get(id);
    need(spec && spec.name === def.name && spec.parentId === parent.get(nodeIndex) &&
      spec.role === def.extras.lc_role && spec.lineage === def.extras.lc_lineage,
    "baseline", `${id}: frozen owner does not match provenance`);
    if (id === collarId) {
      need(spec.mesh === null && def.mesh === undefined && spec.parentId === stemId && def.children.length > 0,
        "collar", "the original collar surface must be absent and its parent owner empty");
      return { def, spec, primitives: [] };
    }
    need(!meshIds.has(def.mesh), "scene", `${id}: expected a distinct owned mesh`);
    meshIds.add(def.mesh);
    const mesh = json.meshes[def.mesh];
    need(mesh?.primitives.length === spec.mesh.primitives.length &&
      (id !== stemId || (spec.parentId === null && spec.mesh.primitives.length === 2 &&
        spec.mesh.primitives.every(({ slot }, i) => slot === i))), "slots", `${id}: missing provenance material slots`);
    const primitives = mesh.primitives.map((original, p) => {
      const label = `${id} primitive ${p}`;
      const primitiveSpec = spec.mesh.primitives[p];
      need(primitiveSpec.primitiveIndex === p && json.materials[original.material].name === primitiveSpec.material,
        "slots", `${label}: material order differs from the provenance`);
      materialIds.add(original.material);
      const before = readPrimitive(baseline, original, priorFields, label);
      const after = readPrimitive(candidate, candidate.json.meshes[def.mesh].primitives[p], candidateFields, label, true, used);
      need(before.index.count === 3 * primitiveSpec.triangles, "triangles", `${label}: frozen provenance triangle count differs`);
      comparePriorCorners(before, after, label);
      counts.primitives++;
      counts.triangles += after.index.count / 3;
      return { label, geometry: after, material: primitiveSpec.material };
    });
    return { def, spec, primitives };
  });
  exact(counts, source.counts, "counts", "portable counts differ from frozen provenance");
  need(specs.size === nodes.length && new Set(nodes.map(({ spec }) => spec.id)).size === nodes.length &&
    meshIds.size === counts.meshes && materialIds.size === json.materials.length && materialIds.size === 6,
  "scene", "expected the same owned meshes and six assigned materials");
  need(used.accessors.size === candidate.json.accessors.length && used.views.size === candidate.json.bufferViews.length,
    "accessor", "unreferenced candidate accessor or buffer view");
  let end = 0;
  for (const [start, next] of [...used.views.values()].sort((a, b) => a[0] - b[0])) {
    need(start === Math.ceil(end / 4) * 4, "accessor", "overlapping candidate views or a non-alignment gap");
    end = next;
  }
  need(candidate.data.byteLength - end <= 3, "accessor", "unexpected trailing candidate geometry bytes");
  return { nodes, counts };
}

async function loadTools(threeModule, validatorModule) {
  const [threePath, validatorPath] = await Promise.all([realpath(threeModule), realpath(validatorModule)]);
  const threeDir = dirname(threePath), validatorDir = dirname(validatorPath);
  const [threePkg, validatorPkg] = await Promise.all([threePath, join(validatorDir, "package.json")]
    .map(async (path) => JSON.parse(await readFile(path, "utf8"))));
  need(basename(threePath) === "package.json" && threePkg.name === "three" && threePkg.version === toolchain.three &&
    validatorPkg.name === "gltf-validator" && validatorPkg.version === toolchain.validator &&
    validatorPath === join(validatorDir, validatorPkg.main ?? "index.js"), "toolchain", "expected the pinned package entries");
  const validator = createRequire(import.meta.url)(validatorPath);
  const [three, { GLTFLoader }] = await Promise.all([
    import(pathToFileURL(join(threeDir, "build", "three.module.js")).href),
    import(pathToFileURL(join(threeDir, "examples", "jsm", "loaders", "GLTFLoader.js")).href),
  ]);
  need(three.REVISION === toolchain.threeRevision && typeof GLTFLoader === "function" &&
    typeof validator.version === "function" && validator.version() === toolchain.validator &&
    typeof validator.validateBytes === "function",
  "toolchain", "expected actual Three r185 and pinned Khronos validator runtimes");
  return { three, GLTFLoader, validator };
}

async function validateKhronos(validator, bytes) {
  const report = await validator.validateBytes(bytes, {
    maxIssues: 0,
    externalResourceFunction: () => Promise.reject(new Error("external resources are forbidden")),
  });
  need(report.validatorVersion === toolchain.validator && report.issues.numErrors === 0,
    "khronos", "exact candidate did not pass the pinned Khronos validator",
    report.issues.messages.filter(({ severity }) => severity === 0).slice(0, 8));
  const { numErrors, numWarnings, numInfos, numHints, messages } = report.issues;
  return { version: report.validatorVersion, errors: numErrors, warnings: numWarnings, infos: numInfos,
    hints: numHints, warningCodes: [...new Set(messages.filter(({ severity }) => severity === 1).map(({ code }) => code))].sort() };
}

function verifyDecodedWords(geometry, raw, label) {
  need(Object.keys(geometry.attributes).length === Object.keys(candidateFields).length &&
    Object.keys(geometry.morphAttributes).length === 0, "three-attributes", `${label}: expected exactly six attributes`);
  for (const [name, , width] of Object.values(candidateFields)) {
    const decoded = geometry.getAttribute(name);
    const row = raw.rows[name];
    need(decoded?.isBufferAttribute && decoded.array instanceof Float32Array && decoded.itemSize === width &&
      decoded.count === row.count && decoded.array.length === row.count * width && !decoded.normalized,
    "three-attributes", `${label}: Three did not materialize packed Float32 ${name}`);
    const words = new Uint32Array(decoded.array.buffer, decoded.array.byteOffset, decoded.array.length);
    for (let i = 0; i < words.length; i++) {
      if (words[i] !== row.data.getUint32(row.offset + i * 4, true)) {
        need(false, "three-words", `${label}: Three changed ${name} Float32 word ${i}`);
      }
    }
  }
  const index = geometry.getIndex();
  need(index?.isBufferAttribute && index.array instanceof Uint16Array && index.itemSize === 1 &&
    index.count === raw.index.count && !index.normalized, "three-attributes", `${label}: changed Three index shape`);
  for (let i = 0; i < index.count; i++) {
    if (index.array[i] !== indexAt(raw.index, i)) need(false, "three-words", `${label}: changed Three index at corner ${i}`);
  }
  return index.array;
}

// Positions and chart UV are the actual stored Float32 words (compared above),
// not authoring UVs; normals and tangents are the materialized Three arrays.
export function verifyChartTangents(position, uv, normal, tangent, indices, label) {
  let positiveW = 0, negativeW = 0, oppositeFacing = 0;
  for (let face = 0; face < indices.length; face += 3) {
    const ai = indices[face], bi = indices[face + 1], ci = indices[face + 2];
    const a = ai * 3, b = bi * 3, c = ci * 3;
    const abx = position[b] - position[a], aby = position[b + 1] - position[a + 1];
    const abz = position[b + 2] - position[a + 2], acx = position[c] - position[a];
    const acy = position[c + 1] - position[a + 1], acz = position[c + 2] - position[a + 2];
    const au = uv[ai * 2], av = uv[ai * 2 + 1];
    const bu = uv[bi * 2] - au, bv = uv[bi * 2 + 1] - av;
    const cu = uv[ci * 2] - au, cv = uv[ci * 2 + 1] - av;
    const det = bu * cv - bv * cu;
    if (!Number.isFinite(det) || det === 0) need(false, "chart", `${label}: singular stored chart at triangle ${face / 3}`);
    const s = Math.sign(det);
    // Keep the determinant sign; only omit its positive magnitude.
    const ux = s * (abx * cv - acx * bv), uy = s * (aby * cv - acy * bv), uz = s * (abz * cv - acz * bv);
    const vx = s * (acx * bu - abx * cu), vy = s * (acy * bu - aby * cu), vz = s * (acz * bu - abz * cu);
    const fx = aby * acz - abz * acy, fy = abz * acx - abx * acz, fz = abx * acy - aby * acx;
    for (let k = face; k < face + 3; k++) {
      const i = indices[k] * 3, j = indices[k] * 4;
      const nx = normal[i], ny = normal[i + 1], nz = normal[i + 2];
      const tx = tangent[j], ty = tangent[j + 1], tz = tangent[j + 2], w = tangent[j + 3];
      const facing = nx * fx + ny * fy + nz * fz;
      if (!Number.isFinite(facing) || facing === 0) need(false, "chart", `${label}: zero or invalid face facing at corner ${k}`);
      const bitangentTowardV = w * ((ny * tz - nz * ty) * vx + (nz * tx - nx * tz) * vy + (nx * ty - ny * tx) * vz);
      if (!(bitangentTowardV > 0) || w !== s * Math.sign(facing)) {
        need(false, "bitangent", `${label}: signed cross(N,T) does not represent increasing stored V at corner ${k}`);
      }
      const alongNormal = (ux * nx + uy * ny + uz * nz) / (nx * nx + ny * ny + nz * nz);
      const px = ux - alongNormal * nx, py = uy - alongNormal * ny, pz = uz - alongNormal * nz;
      const length = Math.sqrt(px * px + py * py + pz * pz);
      if (!(Math.max(Math.abs(tx - px / length), Math.abs(ty - py / length), Math.abs(tz - pz / length)) <= limits.tangentComponent &&
        Math.abs(tx * tx + ty * ty + tz * tz - 1) <= limits.unitAndOrthogonal &&
        Math.abs(tx * nx + ty * ny + tz * nz) <= limits.unitAndOrthogonal)) {
        need(false, "tangent", `${label}: tangent XYZ disagrees with projected increasing stored U at corner ${k}`);
      }
      if (w > 0) positiveW++; else negativeW++;
      if (facing < 0) oppositeFacing++;
    }
  }
  return { positiveW, negativeW, oppositeFacing };
}

function matchMatrix(matrix, expected) {
  return expected.every((value, i) => Math.abs(matrix.elements[(i % 4) * 4 + (i >> 2)] - value) <= limits.matrix);
}

async function replayThree(tools, bytes, raw, source) {
  const buffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { scene, scenes, animations, parser } = await new tools.GLTFLoader().parseAsync(buffer, "");
  need(scenes.length === 1 && scene === scenes[0] && animations.length === 0 && scene.children.length === 1,
    "three-scene", "unexpected decoded scenes, clips, or roots");
  const owners = new Map();
  const ownersById = new Map();
  const objects = new Set([scene]);
  scene.traverse((object) => {
    const id = parser.associations.get(object)?.nodes;
    need(!archiveMarker({ name: object.userData.name, extras: object.userData }), "archive", "Three imported an archive");
    if (id === undefined) return;
    need(raw.nodes[id]?.spec.id === object.userData.lc_organ_id && !owners.has(id),
      "three-scene", "Three changed a stable owner identity");
    owners.set(id, object);
    ownersById.set(object.userData.lc_organ_id, object);
    objects.add(object);
  });
  need(owners.size === raw.nodes.length, "three-scene", "unreachable Three owners");
  let decodedVertices = 0, positiveW = 0, negativeW = 0, oppositeFacing = 0;
  scene.updateMatrixWorld(true);
  for (const [nodeIndex, { def, spec, primitives }] of raw.nodes.entries()) {
    const owner = owners.get(nodeIndex);
    const children = owner.children.filter((child) => parser.associations.get(child)?.nodes !== undefined);
    exact(children.map((child) => parser.associations.get(child).nodes), def.children ?? [], "three-scene",
      `${spec.id}: changed ordered owner children`);
    need(owner.userData.name === spec.name && owner.userData.lc_role === spec.role &&
      owner.userData.lc_lineage === spec.lineage &&
      owner.parent === (spec.parentId === null ? scene : ownersById.get(spec.parentId)) &&
      matchMatrix(owner.matrix, spec.localMatrix) && matchMatrix(owner.matrixWorld, spec.worldMatrix),
    "three-scene", `${spec.id}: changed decoded owner or transform`);
    const parts = owner.children.filter((child) => parser.associations.get(child)?.nodes === undefined);
    const meshes = owner.isMesh ? [owner] : parts;
    need((!owner.isMesh || parts.length === 0) && meshes.length === primitives.length,
      "three-scene", `${spec.id}: changed primitive layout or empty collar`);
    for (const [p, mesh] of meshes.entries()) {
      const primitive = primitives[p];
      const { label, geometry: exactGeometry, material: name } = primitive;
      const { geometry, material } = mesh;
      const assoc = parser.associations.get(mesh);
      const expected = source.materials[name];
      const close = (value, target) => Math.abs(value - target) <= limits.material;
      need(mesh.isMesh && !mesh.isSkinnedMesh && assoc?.meshes === def.mesh && assoc.primitives === p &&
        (mesh === owner || (mesh.children.length === 0 && matchMatrix(mesh.matrixWorld, spec.worldMatrix))),
      "three-scene", `${label}: changed primitive association or transform`);
      need(material?.isMeshStandardMaterial && material.name === name && material.vertexColors &&
        material.side === tools.three.FrontSide && !material.transparent && material.alphaTest === 0 &&
        !material.map && !material.normalMap && close(material.opacity, expected.baseColorFactor[3]) &&
        close(material.metalness, expected.metallicFactor) && close(material.roughness, expected.roughnessFactor) &&
        [material.color.r, material.color.g, material.color.b].every((value, i) => close(value, expected.baseColorFactor[i])),
      "three-material", `${label}: changed decoded opaque PBR material`);
      const indices = verifyDecodedWords(geometry, exactGeometry, label);
      const frames = verifyChartTangents(geometry.attributes.position.array, geometry.attributes.uv.array,
        geometry.attributes.normal.array, geometry.attributes.tangent.array, indices, label);
      decodedVertices += geometry.attributes.tangent.count;
      positiveW += frames.positiveW;
      negativeW += frames.negativeW;
      oppositeFacing += frames.oppositeFacing;
      objects.add(mesh);
    }
  }
  scene.traverse((object) => need(objects.has(object), "three-scene", "unexpected decoded scene object"));
  need(positiveW + negativeW === raw.counts.triangles * 3, "three-tangent", "not all indexed corners supplied a signed frame");
  return { decodedVertices, corners: positiveW + negativeW, positiveW, negativeW, oppositeFacing };
}

async function main() {
  const { values } = parseArgs({ options: {
    "baseline-dir": { type: "string" }, glb: { type: "string" }, "source-receipt": { type: "string" },
    "source-receipt-sha256": { type: "string" }, "three-module": { type: "string" },
    validator: { type: "string" }, help: { type: "boolean" },
  } });
  if (values.help) return void console.log(usage);
  const { "baseline-dir": baselinePath, glb: candidatePath, "source-receipt": receiptPath,
    "source-receipt-sha256": receiptPin, "three-module": threePath, validator: validatorPath } = values;
  need([baselinePath, candidatePath, receiptPath, threePath, validatorPath].every((path) => path && isAbsolute(path)) &&
    isDigest(receiptPin), "command", usage);
  const [baselineDir, [glb, receipt]] = await Promise.all([
    realpath(baselinePath), privatePair(candidatePath, receiptPath),
  ]);
  await requirePrivateDirectory(baselineDir, "baseline");
  const [baseline, provenance, addressed] = await Promise.all([
    boundedRead(join(baselineDir, baselineGlb), baselineBytes),
    boundedRead(join(baselineDir, receiptFile), limits.receiptBytes), boundedRead(receipt, limits.receiptBytes),
  ]);
  need(baseline.length === baselineBytes && sha256(baseline) === baselineAddress.glbSha256 &&
    sha256(provenance) === baselineAddress.sourceReceiptSha256, "baseline-digest", "frozen baseline bytes or provenance changed");
  need(sha256(addressed) === receiptPin, "receipt-digest", "candidate receipt does not match its independent address");
  const source = JSON.parse(decoder.decode(provenance));
  exact(source.glb, { byteLength: baselineBytes, sha256: baselineAddress.glbSha256 },
    "baseline-digest", "frozen provenance does not address its GLB");
  const receiptJson = JSON.parse(decoder.decode(addressed));
  const { bytes, sha256: glbSha256 } = receiptJson.glb ?? {};
  need(integer(bytes, 28, limits.glbBytes) && isDigest(glbSha256), "receipt", "invalid candidate GLB address");
  exact(receiptJson, { format: receiptFormat, profile, baseline: baselineAddress,
    glb: { file: candidateGlb, bytes, sha256: glbSha256 } }, "receipt", "invalid candidate provenance");
  const candidate = await boundedRead(glb, bytes);
  need(candidate.length === bytes && sha256(candidate) === glbSha256, "glb-digest", "exact candidate GLB bytes differ from the receipt");
  const raw = verifyRaw(parseGlb(baseline), parseGlb(candidate), source);
  const tools = await loadTools(threePath, validatorPath);
  const khronos = await validateKhronos(tools.validator, candidate);
  const three = await replayThree(tools, candidate, raw, source);
  console.log(JSON.stringify({ status: "passed", profile, format: receiptFormat,
    baseline: { ...baselineAddress, glbBytes: baselineBytes, inputBlendSha256 },
    candidate: { glbSha256, sourceReceiptSha256: receiptPin, glbBytes: bytes },
    counts: { ...raw.counts, corners: three.corners },
    preserved: { priorIndexedCornerWords: Object.keys(priorFields), sceneHierarchyAndSlots: "exact",
      emptyCollarId: collarId, nativeArchive: "absent" },
    nodeVersion: process.version, toolchain, limits, khronos, three,
    limitations: {
      tangentBasis: "Stored TEXCOORD_0 chart-local derivatives, verified numerically; not MikkTSpace or tangent continuity.",
      shading: "Opaque untextured materials do not exercise normal mapping; no shading parity claim.",
      secondImporter: "Khronos validates the GLB; tangent materialization was verified only in Three.js.",
    },
  }));
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(JSON.stringify({ status: "refused", code: error.code ?? "runtime", message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }) }));
    process.exitCode = 1;
  });
}
