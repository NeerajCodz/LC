import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { FrontSide } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const usage =
  "Usage: node tests/species/rose-glb-replay.mjs --input PACKED_DIR --glb LOCAL.glb";
const profile = "lc-rose-static-glb-diagnostic/2";
const limits = {
  positionM: 5e-8,
  basis: 1e-7,
  normalLength: 3e-6,
  // Stock Blender rounds both directions to four decimal places, then
  // renormalizes NORMAL only. Bound each vector's rounding by sqrt(3) * 5e-5.
  tangentLength: 9e-5,
  tangentNormalDot: 1.8e-4,
  normalDotMin: 0.9999,
  uv: 1e-7,
  colorLinear: 3e-7,
};
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function require(condition, message) {
  if (!condition) throw new Error(message);
}

function readGlb(glb) {
  require(glb.length >= 28 &&
    glb.readUInt32LE(0) === 0x46546c67 &&
    glb.readUInt32LE(4) === 2 &&
    glb.readUInt32LE(8) === glb.length, "expected an exact GLB 2 container");
  const end = 20 + glb.readUInt32LE(12);
  require(glb.readUInt32LE(16) === 0x4e4f534a &&
    end % 4 === 0 &&
    end + 8 <= glb.length, "invalid GLB JSON chunk");
  const json = JSON.parse(glb.toString("utf8", 20, end));
  const size = glb.readUInt32LE(end);
  require(glb.readUInt32LE(end + 4) === 0x004e4942 &&
    end + 8 + size === glb.length &&
    size % 4 === 0 &&
    json.buffers?.length === 1 &&
    json.buffers[0].uri === undefined &&
    json.buffers[0].byteLength <= size &&
    size - json.buffers[0].byteLength <=
      3, "expected one embedded geometry buffer and no external resources");
  for (const key of [
    "extensionsUsed",
    "extensionsRequired",
    "images",
    "textures",
    "animations",
    "skins",
    "cameras",
  ]) {
    require(!json[key]
      ?.length, `outside the core static color-only profile: ${key}`);
  }
  return json;
}

function packedView(bytes, organ, field, unsigned = false) {
  const { offset, count } = organ.buffers[field];
  require(Number.isSafeInteger(offset) &&
    offset >= 0 &&
    offset % 4 === 0 &&
    Number.isSafeInteger(count) &&
    count > 0 &&
    offset + count * 4 <=
      bytes.length, `${organ.id}: invalid packed ${field} span`);
  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, count * 4);
  return unsigned
    ? (i) => view.getUint32(i * 4, true)
    : (i) => view.getFloat32(i * 4, true);
}

function checkBasis(matrix, label) {
  const e = matrix.elements;
  for (let i = 0; i < 12; i++) {
    require(Math.abs(e[i] - (i % 5 === 0 ? 1 : 0)) <=
      limits.basis, `${label}: changed basis or scale`);
  }
  require(e[15] === 1, `${label}: non-affine transform`);
}

function checkAttribute(geometry, name, size, count, id) {
  const attribute = geometry.getAttribute(name);
  require(attribute?.itemSize === size &&
    attribute.count === count, `${id}: invalid ${name} attribute`);
  return attribute;
}

function compareMesh(object, organ, bytes, origin, palette, bounds) {
  const { id, buffers } = organ;
  const { geometry, material, matrixWorld } = object;
  require(object.isMesh &&
    !object.isSkinnedMesh &&
    !Array.isArray(material), `${id}: expected a single mesh primitive`);
  require(material.isMeshStandardMaterial &&
    material.vertexColors &&
    material.side === FrontSide &&
    !material.transparent &&
    material.opacity === 1 &&
    material.metalness === 0 &&
    Math.abs(material.roughness - palette.roughness) <= 1e-6 &&
    material.color.r === 1 &&
    material.color.g === 1 &&
    material.color.b === 1, `${id}: imported portable opaque PBR material`);
  require(Object.keys(geometry.morphAttributes).length ===
    0, `${id}: unexpected morph targets`);
  const count = geometry.getAttribute("position")?.count;
  require(count >= buffers.positions.count / 3 &&
    count <=
      buffers.triangles.count, `${id}: invalid exported split vertex count`);
  const position = checkAttribute(geometry, "position", 3, count, id);
  const normal = checkAttribute(geometry, "normal", 3, count, id);
  const tangent = checkAttribute(geometry, "tangent", 4, count, id);
  const chart = checkAttribute(geometry, "uv", 2, count, id);
  const botanical = checkAttribute(geometry, "uv1", 2, count, id);
  const color = checkAttribute(geometry, "color", 3, count, id);
  const index = geometry.getIndex();
  require(index?.itemSize === 1 &&
    index.count === buffers.triangles.count &&
    index.count % 3 === 0, `${id}: changed indexed corner count`);
  require(buffers.normals.count === buffers.positions.count &&
    buffers.chartUv.count === 2 * index.count &&
    buffers.botanicalUv.count === 2 * index.count &&
    (!buffers.pigment ||
      buffers.pigment.count ===
        buffers.positions.count), `${id}: incompatible source attributes`);
  const sourceIndex = packedView(bytes, organ, "triangles", true);
  const sourcePosition = packedView(bytes, organ, "positions");
  const sourceNormal = packedView(bytes, organ, "normals");
  const sourceChart = packedView(bytes, organ, "chartUv");
  const sourceBotanical = packedView(bytes, organ, "botanicalUv");
  const sourcePigment = buffers.pigment && packedView(bytes, organ, "pigment");
  const e = matrixWorld.elements;
  const visited = new Uint8Array(count);
  const metrics = {
    maxLocalCornerErrorM: 0,
    maxWorldCornerErrorM: 0,
    minNormalDot: 1,
    maxNormalLengthError: 0,
    maxTangentLengthError: 0,
    maxTangentNormalDot: 0,
    maxChartUvError: 0,
    maxBotanicalUvError: 0,
    maxColorErrorLinear: 0,
    tangentSignsOppositeStoredUv: 0,
  };
  let chartSign = 0;
  for (let i = 0; i < index.count; i++) {
    // The Blender exporter deduplicates and renumbers full corner tuples per
    // material. With one material it retains triangle and corner order, not
    // the physical vertex indices. Dereference both index streams separately.
    const j = index.getX(i);
    const k = 3 * sourceIndex(i);
    if (
      !Number.isInteger(j) ||
      j < 0 ||
      j >= count ||
      k + 2 >= buffers.positions.count
    )
      throw new Error(`${id}: bad index at corner ${i}`);
    visited[j] = 1;
    const sx = sourcePosition(k),
      sy = sourcePosition(k + 1),
      sz = sourcePosition(k + 2);
    const x = position.getX(j),
      y = position.getY(j),
      z = position.getZ(j);
    const wx = x * e[0] + y * e[4] + z * e[8] + e[12];
    const wy = x * e[1] + y * e[5] + z * e[9] + e[13];
    const wz = x * e[2] + y * e[6] + z * e[10] + e[14];
    metrics.maxLocalCornerErrorM = Math.max(
      metrics.maxLocalCornerErrorM,
      Math.hypot(x - sx, y - sy, z - sz),
    );
    metrics.maxWorldCornerErrorM = Math.max(
      metrics.maxWorldCornerErrorM,
      Math.hypot(
        wx - (sx + origin[0]),
        wy - (sy + origin[1]),
        wz - (sz + origin[2]),
      ),
    );
    bounds.min[0] = Math.min(bounds.min[0], wx);
    bounds.min[1] = Math.min(bounds.min[1], wy);
    bounds.min[2] = Math.min(bounds.min[2], wz);
    bounds.max[0] = Math.max(bounds.max[0], wx);
    bounds.max[1] = Math.max(bounds.max[1], wy);
    bounds.max[2] = Math.max(bounds.max[2], wz);

    const nx = normal.getX(j),
      ny = normal.getY(j),
      nz = normal.getZ(j);
    const snx = sourceNormal(k),
      sny = sourceNormal(k + 1),
      snz = sourceNormal(k + 2);
    const normalLength = Math.hypot(nx, ny, nz);
    metrics.maxNormalLengthError = Math.max(
      metrics.maxNormalLengthError,
      Math.abs(normalLength - 1),
    );
    metrics.minNormalDot = Math.min(
      metrics.minNormalDot,
      (nx * snx + ny * sny + nz * snz) /
        (normalLength * Math.hypot(snx, sny, snz)),
    );
    const tx = tangent.getX(j),
      ty = tangent.getY(j),
      tz = tangent.getZ(j),
      sign = tangent.getW(j);
    metrics.maxTangentLengthError = Math.max(
      metrics.maxTangentLengthError,
      Math.abs(Math.hypot(tx, ty, tz) - 1),
    );
    metrics.maxTangentNormalDot = Math.max(
      metrics.maxTangentNormalDot,
      Math.abs(tx * nx + ty * ny + tz * nz),
    );
    if (sign !== 1 && sign !== -1)
      throw new Error(`${id}: invalid tangent sign at corner ${i}`);

    const uvOffset = 2 * i;
    const u = chart.getX(j),
      v = chart.getY(j);
    const t = sourceBotanical(uvOffset + 1);
    metrics.maxChartUvError = Math.max(
      metrics.maxChartUvError,
      Math.abs(u - sourceChart(uvOffset)),
      Math.abs(v - (1 - sourceChart(uvOffset + 1))),
    );
    metrics.maxBotanicalUvError = Math.max(
      metrics.maxBotanicalUvError,
      Math.abs(botanical.getX(j) - sourceBotanical(uvOffset)),
      Math.abs(botanical.getY(j) - (1 - t)),
    );
    if (i % 3 === 0) {
      const b = index.getX(i + 1),
        c = index.getX(i + 2);
      chartSign = Math.sign(
        (chart.getX(b) - u) * (chart.getY(c) - v) -
          (chart.getX(c) - u) * (chart.getY(b) - v),
      );
      const au = sourceChart(uvOffset),
        av = sourceChart(uvOffset + 1);
      const bu = sourceChart(uvOffset + 2),
        bv = sourceChart(uvOffset + 3);
      const cu = sourceChart(uvOffset + 4),
        cv = sourceChart(uvOffset + 5);
      const sourceSign = Math.sign(
        (bu - au) * (cv - av) - (cu - au) * (bv - av),
      );
      if (!chartSign || chartSign !== -sourceSign)
        throw new Error(
          `${id}: flipped incorrectly or collapsed chart at face ${i / 3}`,
        );
    }
    metrics.tangentSignsOppositeStoredUv += Number(sign !== chartSign);
    const r = sourcePigment
      ? sourcePigment(k)
      : palette.base[0] + t * (palette.tip[0] - palette.base[0]);
    const g = sourcePigment
      ? sourcePigment(k + 1)
      : palette.base[1] + t * (palette.tip[1] - palette.base[1]);
    const b = sourcePigment
      ? sourcePigment(k + 2)
      : palette.base[2] + t * (palette.tip[2] - palette.base[2]);
    metrics.maxColorErrorLinear = Math.max(
      metrics.maxColorErrorLinear,
      Math.abs(color.getX(j) - r),
      Math.abs(color.getY(j) - g),
      Math.abs(color.getZ(j) - b),
    );
  }
  require(!visited.includes(0), `${id}: unreferenced exported vertex`);
  require(metrics.maxLocalCornerErrorM <= limits.positionM &&
    metrics.maxWorldCornerErrorM <= limits.positionM &&
    metrics.maxNormalLengthError <= limits.normalLength &&
    metrics.minNormalDot >= limits.normalDotMin &&
    metrics.maxTangentLengthError <= limits.tangentLength &&
    metrics.maxTangentNormalDot <= limits.tangentNormalDot &&
    metrics.maxChartUvError <= limits.uv &&
    metrics.maxBotanicalUvError <= limits.uv &&
    metrics.maxColorErrorLinear <=
      limits.colorLinear, `${id}: ordered corner replay outside limits: ${JSON.stringify(metrics)}`);
  require(metrics.tangentSignsOppositeStoredUv ===
    0, `${id}: ${metrics.tangentSignsOppositeStoredUv} tangent signs disagree with stored TEXCOORD_0`);
  return { vertices: count, triangles: index.count / 3, metrics };
}

async function main() {
  const { values } = parseArgs({
    options: {
      input: { type: "string" },
      glb: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) return void console.log(usage);
  require(values.input && values.glb, usage);
  const [glb, manifestBytes, geometryBytes, packageBytes, installedBytes] =
    await Promise.all([
      readFile(values.glb),
      readFile(join(values.input, "scene.json")),
      readFile(join(values.input, "geometry.bin")),
      readFile(new URL("../../package.json", import.meta.url)),
      readFile(new URL("../package.json", import.meta.resolve("three"))),
    ]);
  const threeVersion = JSON.parse(installedBytes).version;
  require(threeVersion ===
    JSON.parse(packageBytes).dependencies
      .three, "Three must match the root package pin");
  const packed = JSON.parse(manifestBytes);
  require(packed.format === "lc-rose-blender-study/1" &&
    packed.units === "m" &&
    packed.frame === "RH_Y_UP_Z_FRONT" &&
    packed.seed === 1234 &&
    [0, 0.5, 1].includes(packed.bloom) &&
    packed.organs.length === 67 &&
    packed.geometryBytes === geometryBytes.length &&
    packed.geometrySha256 ===
      sha256(geometryBytes), "incompatible or modified packed Rose source");
  const sourceSceneSha256 = sha256(manifestBytes);
  const manifest = readGlb(glb);
  require(manifest.asset?.version === "2.0" &&
    manifest.nodes?.length === packed.organs.length &&
    manifest.meshes?.length === packed.organs.length &&
    manifest.scenes?.length === 1 &&
    manifest.meshes.every(
      ({ primitives }) =>
        primitives.length === 1 &&
        (primitives[0].mode ?? 4) === 4 &&
        primitives[0].targets === undefined,
    ), "expected one static triangle mesh per organ and one scene");
  const buffer =
    glb.byteOffset === 0 && glb.byteLength === glb.buffer.byteLength
      ? glb.buffer
      : glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
  const result = await new GLTFLoader().parseAsync(buffer, "");
  require(result.animations.length === 0 &&
    result.scenes.length === 1, "unexpected animation or scene after import");
  const { scene } = result;
  const metadata = scene.userData;
  require(metadata.lc_glb_profile === profile &&
    metadata.lc_source_format === packed.format &&
    metadata.lc_source_frame === packed.frame &&
    metadata.lc_units === packed.units &&
    metadata.lc_seed === packed.seed &&
    metadata.lc_bloom === packed.bloom &&
    metadata.lc_geometry_sha256 === packed.geometrySha256 &&
    metadata.lc_source_scene_sha256 === sourceSceneSha256 &&
    /^[a-f0-9]{64}$/.test(metadata.lc_source_blend_sha256) &&
    /^\d+\.\d+\.\d+/.test(metadata.lc_blender_version) &&
    /^\d+\.\d+\.\d+$/.test(
      metadata.lc_gltf_addon_version,
    ), "GLB scene extras do not bind the packed pose and exporting toolchain");
  const owners = new Map();
  scene.traverse((object) => {
    if (object === scene) return;
    const { lc_organ_id: id } = object.userData;
    require(typeof id === "string" &&
      !owners.has(id), "missing or duplicate stable organ ID");
    owners.set(id, object);
  });
  require(scene.children.length === 1 &&
    owners.size ===
      packed.organs.length, "expected one Rose root and all mesh owners");
  scene.updateMatrixWorld(true);
  checkBasis(scene.matrixWorld, "scene root");
  require(scene.matrixWorld.elements
    .slice(12, 15)
    .every((value) => value === 0), "scene root changes the cut-base origin");
  const source = new Map(packed.organs.map((organ) => [organ.id, organ]));
  require(source.size === owners.size, "duplicate packed stable organ ID");
  const origins = new Map([[null, [0, 0, 0]]]);
  function sourceOrigin(id) {
    if (origins.has(id)) return origins.get(id);
    const organ = source.get(id);
    const parentOrigin = sourceOrigin(organ.parent);
    const origin = organ.translation.map((value, i) => value + parentOrigin[i]);
    origins.set(id, origin);
    return origin;
  }
  const boundsM = {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  };
  const roles = {};
  const metrics = {};
  let packedVertices = 0,
    glbVertices = 0,
    triangles = 0;
  for (const organ of packed.organs) {
    const object = owners.get(organ.id);
    require(object?.parent ===
      (organ.parent === null ? scene : owners.get(organ.parent)) &&
      object.userData.lc_role === organ.role &&
      object.userData.lc_lineage === organ.lineage &&
      isDeepStrictEqual(object.userData.lc_symmetry, organ.symmetry) &&
      isDeepStrictEqual(
        object.userData.lc_attachment ?? null,
        organ.attachment,
      ), `${organ.id}: direct parent link or organ extras differ`);
    checkBasis(object.matrix, organ.id);
    checkBasis(object.matrixWorld, organ.id);
    require(Math.hypot(
      ...organ.translation.map(
        (value, i) => value - object.matrix.elements[12 + i],
      ),
    ) <=
      limits.positionM, `${organ.id}: parent-local translation differs in the authored metre frame`);
    const replay = compareMesh(
      object,
      organ,
      geometryBytes,
      sourceOrigin(organ.id),
      packed.materials[organ.role],
      boundsM,
    );
    roles[organ.role] = (roles[organ.role] ?? 0) + 1;
    packedVertices += organ.buffers.positions.count / 3;
    glbVertices += replay.vertices;
    triangles += replay.triangles;
    for (const [key, value] of Object.entries(replay.metrics)) {
      if (key.startsWith("min"))
        metrics[key] = Math.min(metrics[key] ?? 1, value);
      else if (key.startsWith("max"))
        metrics[key] = Math.max(metrics[key] ?? 0, value);
      else metrics[key] = (metrics[key] ?? 0) + value;
    }
  }
  const glbSha256 = sha256(glb);
  console.log(
    JSON.stringify({
      status: "passed",
      stage: "Three ordered-corner structural replay",
      review: "unreviewed static pose",
      profile,
      nodeVersion: process.version,
      threeVersion,
      glbGenerator: manifest.asset.generator,
      exportBlenderVersion: metadata.lc_blender_version,
      exportAddonVersion: metadata.lc_gltf_addon_version,
      glbSha256,
      glbBytes: glb.length,
      sourceBlendSha256: metadata.lc_source_blend_sha256,
      sourceSceneSha256,
      geometrySha256: packed.geometrySha256,
      bloom: packed.bloom,
      units: packed.units,
      frame: packed.frame,
      winding: "original CCW",
      boundsM,
      organs: owners.size,
      parentLinks: owners.size - 1,
      roles,
      packedVertices,
      glbVertices,
      triangles,
      metrics,
      limits,
      chart:
        "TEXCOORD_0 (V flipped); TEXCOORD_1 retains botanical coordinates (V flipped)",
      material:
        "Opaque core PBR, linear COLOR_0 and authored roughness; no translucent backlight mix",
      tangentUvAgreement: "agrees with stored chart orientation",
      textures: [],
      clips: [],
      khronosValidator: "not run by this tool",
      unsupported: [
        "calibrated optics",
        "interpolated bloom",
        "live wind/contact",
        "normal-map parity",
        "other portable profiles",
      ],
    }),
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
