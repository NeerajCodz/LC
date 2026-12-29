import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const profile = "lc-rose-joined-static-opaque/1";
const sourceFormat = "lc-rose-joined-glb-source/1";
const inputBlendSha256 =
  "2e3eaebbda66fbe617807905efabff84500f2e214dda00cc93a8548420dcf703";
const toolchain = {
  blender: "4.5.18 LTS",
  blenderBuild: "4b433dc91dcc",
  gltfAddon: "4.5.51",
  validator: "2.0.0-dev.3.10",
  three: "0.185.0",
  threeRevision: "185",
};
const stemId = "vcavqwu";
const collarId = "hwlptqr";
const archiveName = "Rose · Original stem source";
const uvLayers = ["LC Chart", "LC Botanical"];
const attributes = {
  POSITION: ["position", "VEC3", 3],
  NORMAL: ["normal", "VEC3", 3],
  TEXCOORD_0: ["uv", "VEC2", 2],
  TEXCOORD_1: ["uv1", "VEC2", 2],
  COLOR_0: ["color", "VEC3", 3],
};
const limits = {
  positionM: 5e-8,
  matrix: 5e-8,
  uv: 1e-7,
  normalLength: 2e-6,
  color: 1e-6,
  material: 1e-6,
  normalOrientation: 1e-16,
  uvOrientation: 1e-12,
  volumeAbsoluteM3: 1e-16,
  volumeRelative: 1e-7,
};
const negativeCodes = new Map([
  ["receipt-byte", "receipt-digest"],
  ["glb-byte", "glb-digest"],
  ["validator", "khronos"],
  ["wrong-parent", "parent"],
  ["archive", "archive"],
  ["collar-mesh", "collar"],
  ["material-order", "material-order"],
  ["bounds", "bounds"],
  ["winding", "winding"],
  ["uv-orientation", "uv-orientation"],
]);
const usage = `Usage: node rose-joined-glb-replay.mjs --glb ABSOLUTE.glb --source-receipt ABSOLUTE.json --source-receipt-sha256 SHA256 --validator ABSOLUTE_VALIDATOR_INDEX [--three-module ABSOLUTE_THREE_PACKAGE_JSON] [--negative ${[...negativeCodes.keys()].join("|")}]`;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isDigest = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

class Refusal extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function need(condition, code, message, details) {
  if (!condition) throw new Refusal(code, message, details);
}

function sameList(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length &&
    expected.every((value, i) => value === actual[i]);
}

function close(actual, expected, tolerance) {
  return Number.isFinite(actual) && Number.isFinite(expected) &&
    Math.abs(actual - expected) <= tolerance;
}

function compareVector(actual, expected, tolerance, code, label) {
  if (!Array.isArray(expected) || actual.length !== expected.length ||
    !actual.every((value, i) => close(value, expected[i], tolerance))) {
    throw new Refusal(code, `${label}: component mismatch`, { actual, expected });
  }
}

function bounds(width) {
  return { min: Array(width).fill(Infinity), max: Array(width).fill(-Infinity) };
}

function extend(box, axis, value) {
  box.min[axis] = Math.min(box.min[axis], value);
  box.max[axis] = Math.max(box.max[axis], value);
}

function merge(into, box) {
  for (let i = 0; i < box.min.length; i++) {
    extend(into, i, box.min[i]);
    extend(into, i, box.max[i]);
  }
}

function compareBounds(actual, expected, tolerance, code, label) {
  compareVector(actual.min, expected?.min, tolerance, code, `${label} min`);
  compareVector(actual.max, expected?.max, tolerance, code, `${label} max`);
}

function requireEmbeddedCore(value) {
  for (const [key, member] of Object.entries(value)) {
    // Custom properties are not glTF resource references or extensions.
    if (key === "extras") continue;
    need(key !== "uri" && key !== "extensions", "profile",
      "resource URIs and extension objects are forbidden in the static GLB");
    if (member !== null && typeof member === "object") requireEmbeddedCore(member);
  }
}

function readGlb(bytes) {
  const magic = 0x46546c67;
  need(bytes.length >= 28 && bytes.readUInt32LE(0) === magic &&
    bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length &&
    bytes.readUInt32LE(16) === 0x4e4f534a,
  "container", "expected an exact GLB 2 container");
  const jsonEnd = 20 + bytes.readUInt32LE(12);
  need(jsonEnd % 4 === 0 && jsonEnd + 8 <= bytes.length,
    "container", "invalid GLB JSON chunk length");
  const bin = jsonEnd + 8;
  const binSize = bytes.readUInt32LE(jsonEnd);
  need(bytes.readUInt32LE(jsonEnd + 4) === 0x004e4942 && binSize % 4 === 0 &&
    bin + binSize === bytes.length, "container", "expected one final embedded BIN chunk");
  const json = JSON.parse(bytes.toString("utf8", 20, jsonEnd));
  need(json.asset?.version === "2.0" &&
    json.asset.generator === `Khronos glTF Blender I/O v${toolchain.gltfAddon}` &&
    json.buffers?.length === 1 && json.buffers[0].uri === undefined &&
    Number.isSafeInteger(json.buffers[0].byteLength) &&
    json.buffers[0].byteLength > 0 && json.buffers[0].byteLength <= binSize &&
    binSize - json.buffers[0].byteLength <= 3,
  "profile", "expected the pinned Blender exporter and only an embedded geometry buffer");
  for (const key of ["extensionsUsed", "extensionsRequired", "images", "textures",
    "samplers", "animations", "skins", "cameras"]) {
    need(json[key] === undefined || (Array.isArray(json[key]) && !json[key].length),
      "profile", `outside the extension-free static profile: ${key}`);
  }
  requireEmbeddedCore(json);
  return { json, bin };
}

async function loadTools(options) {
  const validatorEntry = await realpath(options.validator);
  const validatorDir = dirname(validatorEntry);
  const validatorPackage = JSON.parse(await readFile(join(validatorDir, "package.json")));
  need(validatorPackage.name === "gltf-validator" && validatorPackage.version === toolchain.validator &&
    validatorEntry === join(validatorDir, validatorPackage.main ?? "index.js"),
  "toolchain", `expected Khronos gltf-validator ${toolchain.validator} package entry`);
  const validator = createRequire(import.meta.url)(validatorEntry);
  need(typeof validator.version === "function" && validator.version() === toolchain.validator &&
    typeof validator.validateBytes === "function",
  "toolchain", `expected Khronos gltf-validator ${toolchain.validator} at runtime`);

  const threePath = options["three-module"] ?? join(
    dirname(fileURLToPath(import.meta.resolve("three"))), "..", "package.json",
  );
  const packagePath = await realpath(threePath);
  const pkg = JSON.parse(await readFile(packagePath));
  need(basename(packagePath) === "package.json" && pkg.name === "three" &&
    pkg.version === toolchain.three, "toolchain", `expected Three ${toolchain.three} package.json`);
  const threeDir = dirname(packagePath);
  const [three, { GLTFLoader }] = await Promise.all([
    import(pathToFileURL(join(threeDir, "build", "three.module.js")).href),
    import(pathToFileURL(join(threeDir, "examples", "jsm", "loaders", "GLTFLoader.js")).href),
  ]);
  need(three.REVISION === toolchain.threeRevision && typeof GLTFLoader === "function",
    "toolchain", `expected actual Three GLTFLoader r${toolchain.threeRevision}`);
  return { validator, three, GLTFLoader };
}

function readSource(bytes) {
  const source = JSON.parse(bytes);
  need(source.format === sourceFormat && source.profile === profile &&
    source.status === "exported" && source.units === "m" && source.frame === "RH_Y_UP_Z_FRONT" &&
    source.inputBlendSha256 === inputBlendSha256 &&
    source.blender?.version === toolchain.blender &&
    source.blender.buildHash === toolchain.blenderBuild &&
    source.blender.gltfAddonVersion === toolchain.gltfAddon &&
    isDigest(source.glb?.sha256) && Number.isSafeInteger(source.glb.byteLength) &&
    source.layout?.primitiveMode === 4 && source.layout.sharedAccessors === false &&
    sameList(source.layout.attributes, Object.keys(attributes)) &&
    sameList(source.layout.uvLayers, uvLayers) && source.layout.tangentPolicy === "omitted" &&
    source.nodes?.length === 67, "source", "incompatible pinned welded Rose source receipt");
  const expected = new Map(source.nodes.map((node) => [node.id, node]));
  const stem = expected.get(stemId);
  const collar = expected.get(collarId);
  need(expected.size === source.nodes.length && stem?.parentId === null && stem.mesh &&
    collar?.parentId === stemId && collar.mesh === null &&
    source.nodes.filter((node) => node.mesh === null).length === 1,
  "source", "source must contain the welded stem and its one geometry-free collar owner");
  need(source.excludedSurfaces?.length === 2 && source.excludedSurfaces.some((surface) =>
    surface.surface === "original-stem" && surface.name === archiveName && surface.ownerId === stemId) &&
    source.excludedSurfaces.some((surface) =>
      surface.surface === "original-collar" && surface.name === collar.name && surface.ownerId === collarId),
  "source", "source receipt must distinguish the two excluded surfaces from the empty owner");
  return { source, expected };
}

async function validateKhronos(validator, bytes) {
  const report = await validator.validateBytes(bytes, {
    maxIssues: 0,
    externalResourceFunction: () => Promise.reject(new Error("external resources are forbidden")),
  });
  need(report.validatorVersion === toolchain.validator,
    "toolchain", "Khronos report did not originate from the pinned validator");
  need(report.issues.numErrors === 0, "khronos", "Khronos validation reported errors",
    report.issues.messages.filter(({ severity }) => severity === 0).slice(0, 8));
  return {
    version: report.validatorVersion,
    errors: report.issues.numErrors,
    warnings: report.issues.numWarnings,
    warningCodes: [...new Set(report.issues.messages.filter(({ severity }) => severity === 1)
      .map(({ code }) => code))].sort(),
    infos: report.issues.numInfos,
    hints: report.issues.numHints,
  };
}

function archiveMarker({ name, extras } = {}) {
  return /original stem source|crown joint sources/i.test(name ?? "") ||
    extras?.lc_source_organ_id !== undefined || extras?.lc_source_role !== undefined;
}

function checkMaterials(json, source) {
  const names = new Set();
  for (const def of json.materials ?? []) {
    const expected = Object.hasOwn(source.materials, def.name) && source.materials[def.name];
    const pbr = def.pbrMetallicRoughness;
    need(expected && !names.has(def.name) && pbr && !def.extensions &&
      !pbr.baseColorTexture && !pbr.metallicRoughnessTexture && !def.normalTexture &&
      !def.occlusionTexture && !def.emissiveTexture && !def.emissiveFactor &&
      (def.alphaMode ?? "OPAQUE") === expected.alphaMode && expected.alphaMode === "OPAQUE" &&
      (def.doubleSided ?? false) === expected.doubleSided && expected.doubleSided === false &&
      close(pbr.metallicFactor ?? 1, expected.metallicFactor, limits.material) &&
      close(pbr.roughnessFactor ?? 1, expected.roughnessFactor, limits.material),
    "material", `${def.name}: changed opaque untextured PBR material`);
    compareVector(pbr.baseColorFactor ?? [1, 1, 1, 1], expected.baseColorFactor,
      limits.material, "material", `${def.name} PBR base color`);
    names.add(def.name);
  }
  need(names.size === Object.keys(source.materials).length,
    "material", "GLB material set differs from the source receipt");
}

function checkContainerScene(json, expected, source) {
  need(Array.isArray(json.nodes) && Array.isArray(json.meshes) && json.scenes?.length === 1 &&
    (json.scene ?? 0) === 0, "scene", "expected only one static scene");
  need(!json.scenes.some(archiveMarker) && !json.nodes.some(archiveMarker) && !json.meshes.some(archiveMarker),
    "archive", "hidden native stem archive appears in the GLB");
  const parents = new Map(json.scenes[0].nodes?.map((index) => [index, null]));
  for (let i = 0; i < json.nodes.length; i++) {
    for (const child of json.nodes[i].children ?? []) {
      need(!parents.has(child), "parent", "multiple direct parents in the GLB");
      parents.set(child, json.nodes[i].extras?.lc_organ_id);
    }
  }
  need(json.nodes.length === expected.size, "scene", "extra or missing stable owner nodes");
  const raw = new Map();
  const usedMeshes = new Set();
  const usedMaterials = new Set();
  checkMaterials(json, source);
  for (let i = 0; i < json.nodes.length; i++) {
    const def = json.nodes[i];
    const meta = def.extras;
    const node = expected.get(meta?.lc_organ_id);
    need(node && !raw.has(node.id) && def.name === node.name && meta.lc_role === node.role &&
      meta.lc_lineage === node.lineage && def.camera === undefined && def.skin === undefined,
    "scene", `missing, duplicate or changed stable owner: ${def.name}`);
    need(parents.has(i) && parents.get(i) === node.parentId,
      "parent", `${node.id}: direct stable parent link differs`);
    raw.set(node.id, i);
    if (node.id === collarId) {
      need(def.mesh === undefined, "collar", `${collarId}: original collar surface was not omitted`);
      continue;
    }
    const primitives = json.meshes[def.mesh]?.primitives;
    need(primitives?.length === node.mesh.primitives.length,
      "material-order", `${node.id}: changed primitive count`);
    usedMeshes.add(def.mesh);
    for (let p = 0; p < primitives.length; p++) {
      const primitive = primitives[p];
      const spec = node.mesh.primitives[p];
      const label = `${node.id} primitive ${p}`;
      need(spec.primitiveIndex === p && json.materials[primitive.material]?.name === spec.material,
        "material-order", `${label}: expected source material slot ${spec.slot} (${spec.material})`);
      usedMaterials.add(primitive.material);
      need((primitive.mode ?? 4) === 4 && primitive.targets === undefined &&
        primitive.extensions === undefined && primitive.indices !== undefined &&
        Object.keys(primitive.attributes).length === Object.keys(attributes).length,
      "attributes", `${label}: expected indexed triangles and the exact static attributes`);
      for (const [key, [, type]] of Object.entries(attributes)) {
        const accessor = json.accessors[primitive.attributes[key]];
        need(accessor?.type === type && accessor.componentType === 5126 && !accessor.normalized &&
          !accessor.sparse, "attributes", `${label}: expected FLOAT ${type} ${key}`);
      }
    }
  }
  need(usedMeshes.size === json.meshes.length && usedMaterials.size === json.materials.length,
    "scene", "GLB contains an unowned mesh or unused material");
  return raw;
}

function compareMatrix(matrix, expected, label) {
  const e = matrix.elements;
  compareVector([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13],
    e[2], e[6], e[10], e[14], e[3], e[7], e[11], e[15]],
  expected, limits.matrix, "transform", label);
}

function orientationCounts() {
  return { positive: 0, negative: 0, zero: 0 };
}

function classify(counts, value, epsilon) {
  counts[value > epsilon ? "positive" : value < -epsilon ? "negative" : "zero"]++;
}

function compareOrientation(actual, expected, code, label) {
  need(expected && Object.keys(actual).every((key) => actual[key] === expected[key]),
    code, `${label}: triangle orientation differs`, { actual, expected });
}

function comparePrimitive(object, spec, expected, label, three) {
  const { geometry, material, matrixWorld } = object;
  const { color, metalness, roughness, opacity } = material;
  need(object.isMesh && !object.isSkinnedMesh && !Array.isArray(material) &&
    material.name === spec.material && material.isMeshStandardMaterial &&
    material.vertexColors && material.side === three.FrontSide && !material.transparent &&
    material.alphaTest === 0 && !material.map && !material.normalMap &&
    close(opacity, expected.baseColorFactor[3], limits.material) &&
    close(metalness, expected.metallicFactor, limits.material) &&
    close(roughness, expected.roughnessFactor, limits.material),
  "material", `${label}: Three did not import the expected vertex-colored opaque material`);
  compareVector([color.r, color.g, color.b], expected.baseColorFactor.slice(0, 3),
    limits.material, "material", `${label} Three base color`);
  const vertices = geometry.getAttribute("position")?.count;
  need(vertices > 0 && Object.keys(geometry.attributes).length === Object.keys(attributes).length &&
    Object.keys(geometry.morphAttributes).length === 0, "attributes", `${label}: changed attributes`);
  for (const [name, , width] of Object.values(attributes)) {
    const attribute = geometry.getAttribute(name);
    need(attribute?.itemSize === width && attribute.count === vertices && !attribute.normalized,
      "attributes", `${label}: wrong Three ${name} attribute width or count`);
  }
  const index = geometry.getIndex();
  need(index?.itemSize === 1 && index.count > 0 && index.count === spec.triangles * 3,
    "triangles", `${label}: indexed triangle count changed`);

  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = [geometry.getAttribute("uv"), geometry.getAttribute("uv1")];
  const pigment = geometry.getAttribute("color");
  const local = bounds(3);
  const world = bounds(3);
  const uvBounds = [bounds(2), bounds(2)];
  const colorBounds = bounds(3);
  const normalLengths = [Infinity, -Infinity];
  const winding = orientationCounts();
  const uvOrientation = [orientationCounts(), orientationCounts()];
  const points = [new three.Vector3(), new three.Vector3(), new three.Vector3()];
  const worldPoint = new three.Vector3();
  const edge = new three.Vector3();
  const cross = new three.Vector3();
  const normalSum = new three.Vector3();
  const corners = [0, 0, 0];
  let volume6 = 0;
  for (let i = 0; i < index.count; i += 3) {
    normalSum.set(0, 0, 0);
    for (let c = 0; c < 3; c++) {
      const j = index.getX(i + c);
      if (!Number.isInteger(j) || j < 0 || j >= vertices) {
        throw new Refusal("triangles", `${label}: index outside the decoded vertex list`);
      }
      corners[c] = j;
      const point = points[c].fromBufferAttribute(position, j);
      worldPoint.copy(point).applyMatrix4(matrixWorld);
      extend(local, 0, point.x);
      extend(local, 1, point.y);
      extend(local, 2, point.z);
      extend(world, 0, worldPoint.x);
      extend(world, 1, worldPoint.y);
      extend(world, 2, worldPoint.z);
      const nx = normal.getX(j), ny = normal.getY(j), nz = normal.getZ(j);
      normalSum.x += nx;
      normalSum.y += ny;
      normalSum.z += nz;
      const length = Math.hypot(nx, ny, nz);
      normalLengths[0] = Math.min(normalLengths[0], length);
      normalLengths[1] = Math.max(normalLengths[1], length);
      extend(colorBounds, 0, pigment.getX(j));
      extend(colorBounds, 1, pigment.getY(j));
      extend(colorBounds, 2, pigment.getZ(j));
    }
    const [a, b, c] = points;
    cross.subVectors(b, a).cross(edge.subVectors(c, a));
    classify(winding, cross.dot(normalSum), limits.normalOrientation);
    volume6 += a.dot(cross.crossVectors(b, c));
    for (let layer = 0; layer < uv.length; layer++) {
      const chart = uv[layer];
      const au = chart.getX(corners[0]), av = chart.getY(corners[0]);
      const bu = chart.getX(corners[1]), bv = chart.getY(corners[1]);
      const cu = chart.getX(corners[2]), cv = chart.getY(corners[2]);
      extend(uvBounds[layer], 0, au);
      extend(uvBounds[layer], 0, bu);
      extend(uvBounds[layer], 0, cu);
      extend(uvBounds[layer], 1, av);
      extend(uvBounds[layer], 1, bv);
      extend(uvBounds[layer], 1, cv);
      classify(uvOrientation[layer], (bu - au) * (cv - av) - (cu - au) * (bv - av),
        limits.uvOrientation);
    }
  }
  compareBounds(local, spec.boundsM, limits.positionM, "bounds", `${label} local geometry`);
  compareBounds(world, spec.worldBoundsM, limits.positionM, "bounds", `${label} world geometry`);
  compareOrientation(winding, spec.winding, "winding", `${label} corner-normal alignment`);
  const volume = volume6 / 6;
  const expectedVolume = spec.winding.signedVolumeM3;
  need(close(volume, expectedVolume,
    Math.max(limits.volumeAbsoluteM3, Math.abs(expectedVolume) * limits.volumeRelative)),
  "winding", `${label}: signed volume witness differs`, { actual: volume, expected: expectedVolume });
  for (let layer = 0; layer < uv.length; layer++) {
    compareOrientation(uvOrientation[layer], spec.winding.uvOrientation[layer],
      "uv-orientation", `${label} ${uvLayers[layer]} stored UV winding`);
    compareBounds(uvBounds[layer], spec.uvBounds[layer], limits.uv, "uv-bounds",
      `${label} ${uvLayers[layer]} stored UV`);
  }
  compareVector(normalLengths, spec.normalLengthRange, limits.normalLength,
    "attributes", `${label} normal length range`);
  compareBounds(colorBounds, spec.colorBounds, limits.color, "attributes", `${label} linear vertex color`);
  return {
    local, world, vertices, triangles: index.count / 3,
    winding: { ...winding, signedVolumeM3: volume }, uvOrientation,
  };
}

async function replay(bytes, source, expected, tools) {
  const { json } = readGlb(bytes);
  const khronos = await validateKhronos(tools.validator, bytes);
  const raw = checkContainerScene(json, expected, source);
  const buffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const loader = new tools.GLTFLoader();
  const result = await loader.parseAsync(buffer, "");
  const { scene, parser } = result;
  need(result.scenes.length === 1 && result.animations.length === 0 && scene.children.length === 1,
    "scene", "unexpected scenes, clips or roots after Three load");
  const owners = new Map();
  const primitiveOrOwner = new Set([scene]);
  scene.traverse((object) => {
    if (object === scene) return;
    const assoc = parser.associations.get(object);
    if (assoc?.nodes === undefined) return;
    const id = object.userData.lc_organ_id;
    need(expected.has(id) && raw.get(id) === assoc.nodes && !owners.has(id),
      "scene", "Three loaded a missing, renumbered or duplicate stable owner");
    owners.set(id, object);
    primitiveOrOwner.add(object);
  });
  need(owners.size === expected.size, "scene", "changed reachable stable IDs after Three load");
  scene.updateMatrixWorld(true);
  const world = bounds(3);
  const meshes = [];
  let totalPrimitives = 0;
  let triangles = 0;
  let decodedVertices = 0;
  for (const node of source.nodes) {
    const object = owners.get(node.id);
    const spec = node.mesh;
    const def = json.nodes[raw.get(node.id)];
    need(object.parent === (node.parentId === null ? scene : owners.get(node.parentId)),
      "parent", `${node.id}: Three changed a direct stable parent link`);
    need(object.userData.lc_role === node.role && object.userData.lc_lineage === node.lineage,
      "scene", `${node.id}: Three changed owner role or lineage`);
    compareMatrix(object.matrix, node.localMatrix, `${node.id} direct-parent local matrix`);
    compareMatrix(object.matrixWorld, node.worldMatrix, `${node.id} world matrix`);
    if (spec === null) {
      need(!object.isMesh && object.children.length > 0 &&
        object.children.every((child) => parser.associations.get(child)?.nodes !== undefined),
      "collar", `${collarId}: Three did not preserve the geometry-free parent`);
      continue;
    }
    const loaded = object.children.filter((child) => parser.associations.get(child)?.nodes === undefined);
    const primitives = object.isMesh ? [object] : loaded;
    need(primitives.length === spec.primitives.length && (!object.isMesh || loaded.length === 0),
      "material-order", `${node.id}: Three changed owner primitive structure`);
    const local = bounds(3);
    const meshWorld = bounds(3);
    const order = [];
    for (const [p, primitive] of primitives.entries()) {
      const assoc = parser.associations.get(primitive);
      need(assoc?.meshes === def.mesh && assoc.primitives === p &&
        (primitive === object || primitive.children.length === 0),
      "material-order", `${node.id}: Three changed primitive order or ancestry`);
      primitiveOrOwner.add(primitive);
      const primitiveSpec = spec.primitives[p];
      const geometry = comparePrimitive(primitive, primitiveSpec, source.materials[primitiveSpec.material],
        `${node.id} primitive ${p}`, tools.three);
      merge(local, geometry.local);
      merge(meshWorld, geometry.world);
      triangles += geometry.triangles;
      decodedVertices += geometry.vertices;
      order.push({
        primitiveIndex: p,
        slot: primitiveSpec.slot,
        material: primitive.material.name,
        triangles: geometry.triangles,
        winding: geometry.winding,
        uvOrientation: geometry.uvOrientation,
      });
    }
    compareBounds(local, spec.boundsM, limits.positionM, "bounds", `${node.id} local geometry`);
    compareBounds(meshWorld, spec.worldBoundsM, limits.positionM, "bounds", `${node.id} world geometry`);
    merge(world, meshWorld);
    totalPrimitives += order.length;
    meshes.push({ id: node.id, boundsM: local, worldBoundsM: meshWorld, primitives: order });
  }
  scene.traverse((object) => {
    need(primitiveOrOwner.has(object) && !archiveMarker({ name: object.userData.name, extras: object.userData }),
      "scene", "unexpected Three scene object or native archive");
  });
  compareBounds(world, source.boundsM, limits.positionM, "bounds", "aggregate world geometry");
  const counts = {
    nodes: owners.size,
    meshes: meshes.length,
    parentLinks: owners.size - 1,
    primitives: totalPrimitives,
    triangles,
  };
  need(Object.entries(counts).every(([key, count]) => source.counts?.[key] === count),
    "scene", "decoded object or triangle totals differ from the source receipt",
    { actual: counts, expected: source.counts });
  return {
    khronos,
    boundsM: world,
    counts,
    emptyCollarId: collarId,
    hiddenArchive: "absent",
    decodedVertices,
    meshes,
  };
}

// Negative cases never write files. Byte cases go through the original address
// gates; semantic cases fork addressed bytes and independently replay the fork.
function packJson(bytes, json, bin) {
  const encoded = Buffer.from(JSON.stringify(json));
  const jsonSize = Math.ceil(encoded.length / 4) * 4;
  const out = Buffer.alloc(28 + jsonSize + bytes.length - bin);
  bytes.copy(out, 0, 0, 20);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(jsonSize, 12);
  out.fill(0x20, 20, 20 + jsonSize);
  encoded.copy(out, 20);
  bytes.copy(out, 20 + jsonSize, bin - 8);
  return out;
}

function mutate(bytes, name, source) {
  const { json, bin } = readGlb(bytes);
  const stem = json.nodes.findIndex((node) => node.extras?.lc_organ_id === stemId);
  const collar = json.nodes.findIndex((node) => node.extras?.lc_organ_id === collarId);
  const primitives = json.meshes[json.nodes[stem].mesh].primitives;
  let first = primitives[0];
  if (name === "uv-orientation") {
    // Reflect a chart with an asymmetric sign count so the negative does
    // not depend on incidental UV parity in the first material primitive.
    first = undefined;
    for (const owner of source.nodes) {
      const row = owner.mesh?.primitives.find(({ winding }) => {
        const { positive, negative } = winding.uvOrientation[0];
        return positive !== negative;
      });
      if (!row) continue;
      const node = json.nodes.find(({ extras }) => extras?.lc_organ_id === owner.id);
      first = json.meshes[node.mesh].primitives[row.primitiveIndex];
      break;
    }
    need(first, "negative-setup", "no indexed chart with an asymmetric orientation witness");
  }
  if (name === "wrong-parent") {
    json.nodes[stem].children = json.nodes[stem].children.filter((index) => index !== collar);
    json.scenes[0].nodes.push(collar);
  } else if (name === "archive") {
    json.scenes[0].nodes.push(json.nodes.length);
    json.nodes.push({ name: archiveName, extras: { lc_source_organ_id: stemId } });
  } else if (name === "collar-mesh") {
    json.nodes[collar].mesh = json.nodes[stem].mesh;
  } else if (name === "material-order") {
    need(primitives.length > 1, "negative-setup", "welded stem has no material order to reverse");
    primitives.reverse();
  } else if (name === "validator") {
    // Required in glTF even with valid binary positions; only Khronos can
    // refuse at this stage, before any source/Three semantic comparison.
    delete json.accessors[first.attributes.POSITION].min;
  } else {
    bytes = Buffer.from(bytes);
    const accessor = json.accessors[name === "winding" ? first.indices :
      first.attributes[name === "bounds" ? "POSITION" : "TEXCOORD_0"]];
    const view = json.bufferViews[accessor.bufferView];
    const offset = bin + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    if (name === "winding") {
      const width = { 5121: 1, 5123: 2, 5125: 4 }[accessor.componentType];
      need(width && !view.byteStride && accessor.count % 3 === 0,
        "negative-setup", "expected tightly packed triangle indices");
      for (let face = 0; face < accessor.count; face += 3) {
        const b = offset + (face + 1) * width;
        const c = b + width;
        const value = bytes.readUIntLE(b, width);
        bytes.writeUIntLE(bytes.readUIntLE(c, width), b, width);
        bytes.writeUIntLE(value, c, width);
      }
      return bytes;
    }
    need(accessor.componentType === 5126, "negative-setup", "expected FLOAT accessor");
    const width = name === "bounds" ? 3 : 2;
    const stride = view.byteStride ?? width * 4;
    if (name === "bounds") {
      for (let i = 0; i < accessor.count; i++) {
        for (let axis = 0; axis < width; axis++) {
          const at = offset + i * stride + axis * 4;
          bytes.writeFloatLE(bytes.readFloatLE(at) * 1.125, at);
        }
      }
      accessor.min = accessor.min.map((value) => Math.fround(value * 1.125));
      accessor.max = accessor.max.map((value) => Math.fround(value * 1.125));
    } else {
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < accessor.count; i++) {
        const u = bytes.readFloatLE(offset + i * stride);
        min = Math.min(min, u);
        max = Math.max(max, u);
      }
      for (let i = 0; i < accessor.count; i++) {
        const at = offset + i * stride;
        bytes.writeFloatLE(min + max - bytes.readFloatLE(at), at);
      }
    }
  }
  return packJson(bytes, json, bin);
}

function requireReceiptAddress(actual, pinned) {
  need(actual === pinned, "receipt-digest",
    "source receipt bytes do not match the independently supplied SHA-256");
}

function requireGlbAddress(bytes, digest, expected) {
  need(bytes.length === expected.byteLength && digest === expected.sha256,
    "glb-digest", "exact GLB bytes do not match the pinned source receipt");
}

async function main() {
  const { values } = parseArgs({
    options: {
      glb: { type: "string" },
      "source-receipt": { type: "string" },
      "source-receipt-sha256": { type: "string" },
      validator: { type: "string" },
      "three-module": { type: "string" },
      negative: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) return void console.log(usage);
  need([values.glb, values["source-receipt"], values.validator].every((path) => path && isAbsolute(path)) &&
    (values["three-module"] === undefined || isAbsolute(values["three-module"])) &&
    isDigest(values["source-receipt-sha256"]) &&
    (values.negative === undefined || negativeCodes.has(values.negative)), "command", usage);
  const [glb, receipt] = await Promise.all([readFile(values.glb), readFile(values["source-receipt"])]);
  const sourceReceiptSha256 = sha256(receipt);
  const receiptPin = values["source-receipt-sha256"];
  requireReceiptAddress(sourceReceiptSha256, receiptPin);
  const { source, expected } = readSource(receipt);
  const glbSha256 = sha256(glb);
  requireGlbAddress(glb, glbSha256, source.glb);
  const address = { profile, inputBlendSha256, sourceReceiptSha256, glbSha256, glbBytes: glb.length };
  try {
    let bytes = glb;
    if (values.negative === "receipt-byte") {
      const modifiedSha256 = createHash("sha256").update(receipt).update(" ").digest("hex");
      requireReceiptAddress(modifiedSha256, receiptPin);
    } else if (values.negative === "glb-byte") {
      bytes = Buffer.from(glb);
      bytes[bytes.length - 1] ^= 1;
      requireGlbAddress(bytes, sha256(bytes), source.glb);
    } else if (values.negative) {
      bytes = mutate(bytes, values.negative, source);
    }
    const tools = await loadTools(values);
    const result = await replay(bytes, source, expected, tools);
    need(!values.negative, "negative-accepted", `negative replay passed unexpectedly: ${values.negative}`);
    console.log(JSON.stringify({
      status: "passed",
      stage: "exact-byte Khronos and Three static replay",
      ...address,
      nodeVersion: process.version,
      units: source.units,
      frame: source.frame,
      toolchain,
      limits,
      ...result,
      scope: {
        coordinates: "right-handed Y-up metres; bounds recomputed from indexed positions, not accessor extrema",
        chart: `${uvLayers.join(" and ")} as TEXCOORD_0/1 with Blender's V flip; bounds and indexed orientation counts include collapsed faces, not a chart continuity or per-corner identity check`,
        tangents: "omitted; no transported tangent basis or normal-map parity claim",
        topology: "decoded triangle/material witnesses only; export splits corner tuples, and Three expands multi-primitive meshes into children. No raw topology identity or independent Blender reimport claim.",
      },
    }));
  } catch (error) {
    if (!(error instanceof Refusal) || !values.negative || error.code !== negativeCodes.get(values.negative)) throw error;
    console.log(JSON.stringify({ status: "passed", stage: "expected negative refusal", ...address,
      mutation: values.negative, refusal: error.code, message: error.message, details: error.details }));
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ status: "refused", reason: error.code ?? "runtime",
    message: error.message, details: error.details }));
  process.exitCode = 1;
});
