// Explicit opt-in evidence replay: an emitted Node reader and a separate
// standard-library Python reader consume the four pinned raw fixture files.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  migrateScene,
  readScene,
} from "../../../../packages/core/dist/authored-scene/index.js";

if (process.argv.length > 3) {
  throw new Error("Usage: node verify.mjs [python-executable]");
}
const python =
  process.argv[2] ?? (process.platform === "win32" ? "python" : "python3");
const reader = fileURLToPath(
  new URL(
    "../../../../packages/core/python/lc_authored_scene.py",
    import.meta.url,
  ),
);
const fixtures = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const parseLocal = (name) =>
  JSON.parse(readFileSync(new URL(`./${name}`, import.meta.url), "utf8"));
const digest = (value) => createHash("sha256").update(value).digest("hex");

function callPython(operation, descriptor, payload, options = {}) {
  const args = ["-I", "-B", reader, operation, descriptor, payload];
  if (operation === "migrate") args.push("2");
  const result = spawnSync(python, args, {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (options.failure) {
    assert.equal(result.status, 1, "invalid Python call must fail");
    assert.equal(result.stdout, "", "invalid Python call returned usable data");
    return JSON.parse(result.stderr);
  }
  assert.equal(result.status, 0, result.stderr || String(result.signal));
  assert.equal(result.stderr, "", "unexpected Python diagnostics");
  return JSON.parse(result.stdout);
}

function original(version) {
  const name = `fan-v${version}`;
  const known = pin.versions[String(version)];
  let descriptorBytes = readFileSync(fixtures(`${name}.json`));
  let descriptorDigest = digest(descriptorBytes);
  if (descriptorDigest !== known.descriptorSha256) {
    // A Git checkout can expand LF to CRLF. Undo only that byte-level
    // conversion on the golden descriptor, and require its canonical hash.
    descriptorBytes = Buffer.from(
      descriptorBytes.toString("latin1").replaceAll("\r\n", "\n"),
      "latin1",
    );
    descriptorDigest = digest(descriptorBytes);
  }
  assert.equal(
    descriptorDigest,
    known.descriptorSha256,
    "golden descriptor changed",
  );
  const bytes = readFileSync(fixtures(`${name}.bin`));
  assert.equal(digest(bytes), known.payloadSha256, "golden payload changed");
  assert.equal(
    bytes.byteLength,
    known.byteLength,
    "golden payload length changed",
  );
  const text = descriptorBytes.toString("utf8");
  return {
    descriptor: JSON.parse(text),
    text,
    bytes,
    files: writeCase(name, descriptorBytes, bytes),
  };
}

async function nodeDiagnostic(action) {
  try {
    await action();
  } catch (error) {
    assert.equal(typeof error?.code, "string");
    assert.equal(typeof error?.path, "string");
    return { code: error.code, path: error.path };
  }
  throw new Error("A malformed fixture returned a usable Node snapshot");
}

function recordCount(d, area, size) {
  if (area === "instances") {
    const template = d.instances[0];
    d.instances = Array.from({ length: size }, (_, i) => ({
      ...template,
      id: `instance-${i}`,
      poses: [],
    }));
    return;
  }
  const list = area === "materials" ? d.materials : d.graph.nodes;
  const template = area === "materials" ? list[0] : list[1];
  for (let i = list.length; i < size; i++) {
    const element = { ...template, id: `extra-${i}` };
    if (area !== "materials") element.lineage = `study/extra-${i}`;
    list.push(element);
  }
}

const BINARY_CAP = 16 * 1024 * 1024;
function binarySpan(d, over) {
  const first = d.snapshot.meshes[0];
  let offset = 0;
  // Step over the cap in the final u16 index view alone. At the cap the
  // descriptor passes layout planning but is deliberately paired with the
  // small fixture buffer, so neither reader decodes a large test payload.
  d.snapshot.meshes = Array.from({ length: 4 }, (_, i) => {
    const n = i < 3 ? 65_536 : 47_101;
    const k = i < 3 ? 196_608 : over ? 99 : 96;
    const views = Object.fromEntries(
      [
        ["position", "f32", 3, n],
        ["normal", "f32", 3, n],
        ["tangent", "f32", 4, n],
        ["uv", "f32", 2, n],
        ["color", "f32", 4, n],
        ["indices", "u16", 1, k],
      ].map(([key, type, components, count]) => {
        const stride = components * (type === "u16" ? 2 : 4);
        const view = { type, components, offset, count, stride };
        offset += stride * count;
        return [key, view];
      }),
    );
    return { ...first, id: `sized-${i}`, views };
  });
  d.snapshot.buffer.byteLength = offset;
  assert.equal(offset, BINARY_CAP + (over ? 6 : 0));
}

function groupedEndpoint(d, b, scale) {
  const { offset, stride } = d.snapshot.meshes[1].views.deltaPosition;
  b.writeFloatLE(0, offset + stride);
  b.writeFloatLE(3 / 32, offset + 2 * stride);
  b.writeFloatLE(2 ** -100, offset + 2 * stride + 8);
  const t = d.snapshot.sourceToLocal;
  t[0] = scale;
  t[12] = 0.1;
  t[14] = 1;
  for (const mesh of d.snapshot.meshes) {
    const p = mesh.views.position;
    const x = Array.from(
      { length: p.count },
      (_, i) => scale * b.readFloatLE(p.offset + i * p.stride) + 0.1,
    );
    mesh.bounds.min[0] = Math.min(...x);
    mesh.bounds.max[0] = Math.max(...x);
    mesh.bounds.min[2] = mesh.bounds.max[2] = 1;
  }
  const rest = [
    [0, 0, 0],
    [1 / 16, 1 / 32, 0],
    [1 / 32, 1 / 16, 0],
  ];
  const delta = [
    [0, 0, 0],
    [0, 0, 0],
    [3 / 32, 0, 2 ** -100],
  ];
  const transform = ([x, y, z], direction = false) => [
    scale * x + (direction ? 0 : 0.1),
    2 * y,
    z + (direction ? 0 : 1),
  ];
  const add = (a, c) => a.map((value, i) => value + c[i]);
  const direct = rest.map((p, i) => transform(add(p, delta[i])));
  const grouped = rest.map((p, i) =>
    add(transform(p), transform(delta[i], true)),
  );
  const crossZ = ([a, b, c]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const directCross = crossZ(direct);
  const groupedCross = crossZ(grouped);
  assert.equal(groupedCross === 0, scale === -0.1);
  assert.equal(directCross === 0, scale === -0.2);
  return { grouped, directCross, groupedCross };
}

function mutant(test, base) {
  const d = structuredClone(base.descriptor);
  let b = Buffer.from(base.bytes);
  const { position, indices, normal } = d.snapshot.meshes[0].views;
  const editIndex = (offset, value) =>
    indices.type === "u16"
      ? b.writeUInt16LE(value, offset)
      : b.writeUInt32LE(value, offset);
  let rehash = false;
  switch (test.operation) {
    case "unsupported-version":
      d.schemaVersion = 3;
      break;
    case "truncate":
      b = b.subarray(0, -1);
      break;
    case "corrupt-byte":
      b[0] ^= 1;
      break;
    case "position-stride":
      position.stride += 4;
      break;
    case "normal-count":
      normal.count -= 1;
      break;
    case "nan-position":
      b.writeUInt32LE(0x7fc00000, position.offset);
      rehash = true;
      break;
    case "excess-index":
      editIndex(indices.offset, position.count);
      rehash = true;
      break;
    case "repeat-index":
      editIndex(indices.offset + indices.stride, 0);
      rehash = true;
      break;
    case "collinear":
      b.writeFloatLE(0, position.offset + 2 * position.stride + 4);
      rehash = true;
      break;
    case "graph-axes":
      d.graph.coordinateFrame = "LH_Z_UP_Y_FRONT";
      break;
    case "singular-transform":
      d.snapshot.sourceToLocal[0] = 0;
      break;
    case "uncalibrated-metres":
      d.graph.origin = "legacy-head";
      d.graph.calibration = {
        status: "unknown",
        sourceReference: "Constructed unknown-scale counterexample",
        metersPerSourceUnit: null,
        dimensionalReference: null,
        uncertaintyMeters: null,
        legacyToSI: null,
      };
      break;
    case "changing-topology":
      d.snapshot.meshes[1].motion.topology = "changing";
      break;
    case "nonlinear-data-map":
      d.materials[1].textures[1].encoding = "srgb";
      break;
    case "source-endpoint-collapse":
    case "local-endpoint-collapse": {
      const { offset, stride } = d.snapshot.meshes[1].views.deltaPosition;
      const exactSource = test.operation === "source-endpoint-collapse";
      const epsilon = exactSource ? 0 : 2 ** -23;
      b.writeFloatLE(0, offset + stride);
      b.writeFloatLE(3 / 32 + epsilon, offset + 2 * stride);
      const t = d.snapshot.sourceToLocal;
      t[0] = exactSource ? -0.13 : -1;
      t[12] = exactSource ? 0.1 : 2 ** 40;
      const localX = (x) => t[0] * x + t[12];
      for (const item of d.snapshot.meshes) {
        const view = item.views.position;
        const x = Array.from({ length: view.count }, (_, i) =>
          localX(b.readFloatLE(view.offset + i * view.stride)),
        );
        item.bounds.min[0] = Math.min(...x);
        item.bounds.max[0] = Math.max(...x);
      }
      // Verify the counterexample actually distinguishes the source endpoint
      // from rounded local evaluation before invoking either reader.
      const sourceCross = (1 / 16) * (1 / 16) - (1 / 32) * (1 / 8 + epsilon);
      const localCross =
        (localX(1 / 16) - localX(0)) * (1 / 8) -
        (1 / 16) * (localX(1 / 8 + epsilon) - localX(0));
      assert.equal(sourceCross === 0, exactSource);
      assert.equal(localCross === 0, !exactSource);
      rehash = true;
      break;
    }
    case "absent-attachment":
      d.graph.nodes[1].attachment = null;
      break;
    case "root-for-head":
      d.anchors.head = { organId: "stem", point: [0, 0, 0] };
      break;
    case "outside-seed-domain":
      d.recipe.seed = 2 ** 32;
      break;
    case "scheme-like-ref":
      d.materials[1].textures[0].ref = "study:green";
      break;
    case "overlong-id":
      d.instances[0].id = "🌸".repeat(65);
      break;
    case "outside-anchor-tolerance":
      d.graph.nodes[1].frame.translation[0] = 64;
      d.anchors.head.point[0] = 64 + 5e-10;
      break;
    case "grouped-endpoint-collapse":
      groupedEndpoint(d, b, -0.1);
      rehash = true;
      break;
    case "amplified-tangent": {
      const tangent = d.snapshot.meshes[0].views.tangent;
      b.writeFloatLE(1e-6, tangent.offset + 8);
      d.snapshot.sourceToLocal[10] = 100;
      rehash = true;
      break;
    }
    case "instances-over-record-bound":
      recordCount(d, "instances", 257);
      break;
    case "materials-over-record-bound":
      recordCount(d, "materials", 257);
      break;
    case "organ-nodes-over-record-bound":
      recordCount(d, "organIds", 257);
      break;
    case "binary-layout-at-cap-short-payload":
      binarySpan(d, false);
      break;
    case "binary-layout-over-cap":
      binarySpan(d, true);
      break;
    case "duplicate-json-key":
      return {
        text: base.text.replace(/^\{/u, '{"schemaVersion":2,'),
        bytes: b,
      };
    default:
      throw new Error(`Unknown fixture mutation: ${test.operation}`);
  }
  if (rehash) d.snapshot.buffer.sha256 = digest(b);
  return { text: JSON.stringify(d), bytes: b };
}

function geometryWitness(fixture, decoded) {
  // Independent arithmetic for the one pinned matrix/poses, not a second
  // generic renderer or a substitute for V2's future headless evaluation.
  const { anchors, graph, instances, snapshot } = fixture.descriptor;
  const { position, normal, tangent, deltaPosition, indices } =
    snapshot.meshes[1].views;
  const bytes = fixture.bytes;
  const vector = (view, i) =>
    Array.from({ length: view.components }, (_, c) =>
      bytes.readFloatLE(view.offset + i * view.stride + c * 4),
    );
  assert.deepEqual(
    snapshot.sourceToLocal,
    [-1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  );
  assert.deepEqual(snapshot.meshes[1].motion, {
    kind: "shape-key",
    target: "flare",
    topology: "stable",
  });
  const indexAt = (i) =>
    indices.type === "u16"
      ? bytes.readUInt16LE(indices.offset + i * indices.stride)
      : bytes.readUInt32LE(indices.offset + i * indices.stride);
  const sourceFace = [indexAt(0), indexAt(1), indexAt(2)];
  // Reflection flips the winding. Restore the oriented face in local space.
  const localFace = [sourceFace[0], sourceFace[2], sourceFace[1]];
  const localPoint = (i, shapeWeight) => {
    const base = vector(position, i);
    const delta = vector(deltaPosition, i);
    return [-1, 2, 1].map(
      (scale, axis) => (base[axis] + shapeWeight * delta[axis]) * scale || 0,
    );
  };
  const subtract = (a, b) => a.map((component, i) => component - b[i]);
  // Intentionally different from the stage's .5 / 1 bloom metadata:
  // this specimen file declares no bloom-to-shape driving policy.
  const selectedShapeWeights = [0.25, 0.75];
  const [o, a, b] = localFace.map((i) =>
    localPoint(i, selectedShapeWeights[0]),
  );
  const [u, v] = [subtract(a, o), subtract(b, o)];
  const cross = [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const sourceNormal = vector(normal, 1);
  const localNormal = [
    -sourceNormal[0] || 0,
    sourceNormal[1] / 2,
    sourceNormal[2],
  ];
  const sourceTangent = vector(tangent, 1);
  const localTangent = [
    -sourceTangent[0],
    2 * sourceTangent[1],
    sourceTangent[2],
    -sourceTangent[3],
  ];
  assert.equal(
    cross.reduce((sum, value, i) => sum + value * localNormal[i], 0) > 0,
    true,
  );
  assert.deepEqual(localNormal, [0, 0, 1]);
  assert.deepEqual(localTangent, [-1, 0, 0, -1]);
  assert.deepEqual(
    graph.nodes.find(({ id }) => id === anchors.head.organId).frame.translation,
    anchors.head.point,
  );
  const selectedWorldPositions = instances.map((instance, i) => {
    const pose = instance.poses[0].frame;
    const local = localPoint(1, selectedShapeWeights[i]);
    assert.deepEqual(pose.rotationXYZW, i === 0 ? [0, 0, 0, 1] : [0, 1, 0, 0]);
    const posed = i === 0 ? local : [-local[0], local[1], -local[2]];
    return posed.map(
      (component, axis) =>
        component + pose.translation[axis] + instance.frame.translation[axis],
    );
  });
  assert.deepEqual(selectedWorldPositions, [
    [-0.31640625, 0.3125, 0],
    [0.32421875, 0.3125, 0],
  ]);
  const cleanZeros = (values) =>
    values.map((value) => (value === 0 ? 0 : value));
  const blade = decoded.meshes.find(({ id }) => id === "blade");
  assert.equal(blade.organId, "fan");
  assert.equal(blade.materialId, "coral");
  assert.equal(blade.vertexCount, 5);
  assert.equal(blade.triangleCount, 3);
  const first = blade.getVertex(1);
  assert.deepEqual(blade.getTriangle(0), localFace);
  assert.deepEqual(cleanZeros(first.position), localPoint(1, 0));
  assert.deepEqual(cleanZeros(first.normal), localNormal);
  assert.deepEqual(cleanZeros(first.tangent), localTangent);
  assert.deepEqual(cleanZeros(first.deltaPosition), [-1 / 64, 0, 0]);
  assert.deepEqual(first.uv, [1, 0.5]);
  assert.deepEqual(first.color, [1, 0.625, 0.5, 1]);
  return {
    sourceFace,
    localFace,
    localNormal,
    localTangent,
    selectedShapeWeights,
    selectedWorldPositions,
    nodeDecodedAccessorAgrees: true,
  };
}

function sourceEvidence() {
  const core = new URL("../../../../packages/core/", import.meta.url);
  const source = new URL("src/authored-scene/", core);
  const moduleNames = readdirSync(source)
    .filter((name) => name.endsWith(".ts"))
    .sort();
  const paths = [
    "src/index.ts",
    ...moduleNames.map((name) => `src/authored-scene/${name}`),
    "test/authored-scene.test.mjs",
    "python/lc_authored_scene.py",
    "tests/authored_scene/test_reader.py",
  ];
  const version = spawnSync(
    python,
    ["-I", "-B", "-c", "import platform; print(platform.python_version())"],
    {
      encoding: "utf8",
      windowsHide: true,
    },
  );
  if (version.error) throw version.error;
  assert.equal(version.status, 0);
  return {
    node: process.version,
    python: version.stdout.trim(),
    files: paths.map((path) => ({
      path: `packages/core/${path}`,
      sha256: digest(readFileSync(new URL(path, core))),
    })),
  };
}

const pin = parseLocal("binary-layout-fixture.json");

const temp = mkdtempSync(join(tmpdir(), "lc-core002-verification-"));
function writeCase(name, text, bytes) {
  const json = join(temp, `${name}.json`);
  const bin = join(temp, `${name}.bin`);
  writeFileSync(json, text);
  writeFileSync(bin, bytes);
  return [json, bin];
}
try {
  const v1 = original(1);
  const v2 = original(2);
  const readResults = [];
  const decoded = [];
  for (const fixture of [v1, v2]) {
    const v = fixture.descriptor.schemaVersion;
    const known = pin.versions[String(v)];
    const expected = {
      schemaVersion: v,
      definitionId: "study/fan",
      organIds: ["fan", "stem"],
      instanceIds: ["left", "right"],
      meshIds: ["blade", "stalk"],
      materialIds: ["coral", "green"],
      vertexCount: 9,
      indexCount: 15,
      lengthUnit: "m",
      coordinateFrame: "RH_Y_UP_Z_FRONT",
      bufferSha256: known.payloadSha256,
    };
    const scene = await readScene(fixture.text, fixture.bytes);
    const node = scene.summary;
    decoded.push(scene);
    const py = callPython("read", ...fixture.files);
    assert.deepEqual(node, expected);
    assert.deepEqual(py, node);
    readResults.push(expected);
  }

  // Both implementations start from v1, not from handbuilt v2 output. Compare
  // to an independently built v2, then re-read Node's actual returned payload.
  const migrated = await migrateScene(v1.text, v1.bytes, 2);
  assert.deepEqual(migrated.unsupported, []);
  assert.deepEqual(migrated.descriptor, v2.descriptor);
  assert.deepEqual(Buffer.from(migrated.bytes), v2.bytes);
  const second = await migrateScene(v1.text, v1.bytes, 2);
  assert.deepEqual(second, migrated, "Node migration is not deterministic");
  const pyMigrated = callPython("migrate", ...v1.files);
  assert.deepEqual(callPython("migrate", ...v1.files), pyMigrated);
  assert.deepEqual(pyMigrated, {
    descriptor: migrated.descriptor,
    bytes: v2.bytes.toString("hex"),
    unsupported: [],
  });
  const actualFiles = writeCase(
    "live-migration",
    JSON.stringify(migrated.descriptor),
    Buffer.from(migrated.bytes),
  );
  assert.deepEqual(callPython("read", ...actualFiles), readResults[1]);

  let retainedAttributeBytes = 0;
  for (const [i, sourceMesh] of v1.descriptor.snapshot.meshes.entries()) {
    for (const [name, view] of Object.entries(sourceMesh.views)) {
      if (name === "indices") continue;
      const target = migrated.descriptor.snapshot.meshes[i].views[name];
      const bytes = view.count * view.stride;
      assert.deepEqual(
        v1.bytes.subarray(view.offset, view.offset + bytes),
        Buffer.from(migrated.bytes).subarray(
          target.offset,
          target.offset + bytes,
        ),
      );
      retainedAttributeBytes += bytes;
    }
  }

  const unsupportedText = JSON.stringify({
    ...v1.descriptor,
    legacyFields: { phaseCoefficient: 0.375 },
  });
  const expectedUnsupported = {
    descriptor: null,
    bytes: null,
    unsupported: [
      { path: "$.legacyFields.phaseCoefficient", code: "ambiguous-time" },
    ],
  };
  assert.deepEqual(
    await migrateScene(unsupportedText, v1.bytes, 2),
    expectedUnsupported,
  );
  assert.deepEqual(
    callPython(
      "migrate",
      ...writeCase("unavailable", unsupportedText, v1.bytes),
    ),
    expectedUnsupported,
  );

  const lossy = structuredClone(v1.descriptor);
  lossy.instances[0].timeMs = Number.MAX_SAFE_INTEGER;
  const lossyText = JSON.stringify(lossy);
  const lossyFiles = writeCase("lossy-time", lossyText, v1.bytes);
  // The source remains a valid readable v1. Refuse only the lossy edge.
  assert.deepEqual(
    (await readScene(lossyText, v1.bytes)).summary,
    readResults[0],
  );
  assert.deepEqual(callPython("read", ...lossyFiles), readResults[0]);
  const expectedLossy = {
    descriptor: null,
    bytes: null,
    unsupported: [{ path: "$.instances[0].timeMs", code: "lossy-time" }],
  };
  assert.deepEqual(await migrateScene(lossyText, v1.bytes, 2), expectedLossy);
  assert.deepEqual(callPython("migrate", ...lossyFiles), expectedLossy);

  const generic = structuredClone(v1.descriptor);
  generic.recipe.namespace = "study/alternate-declarative-namespace";
  generic.recipe.dependencies.push({
    id: "study/supplemental-grid",
    version: "2.1",
  });
  generic.anchors.head.point[0] = 1e-12;
  const genericText = JSON.stringify(generic);
  const genericOutput = await migrateScene(genericText, v1.bytes, 2);
  assert.deepEqual(genericOutput.unsupported, []);
  assert.deepEqual(genericOutput.descriptor.recipe, generic.recipe);
  assert.deepEqual(genericOutput.descriptor.anchors, generic.anchors);
  assert.deepEqual(
    callPython("migrate", ...writeCase("generic", genericText, v1.bytes)),
    {
      descriptor: genericOutput.descriptor,
      bytes: Buffer.from(genericOutput.bytes).toString("hex"),
      unsupported: [],
    },
  );
  const genericLiveText = JSON.stringify(genericOutput.descriptor);
  assert.deepEqual(
    callPython(
      "read",
      ...writeCase(
        "generic-live",
        genericLiveText,
        Buffer.from(genericOutput.bytes),
      ),
    ),
    (await readScene(genericLiveText, genericOutput.bytes)).summary,
  );

  const budget = 65_536;
  const repeatInstances = (fixture, number) => {
    const copy = structuredClone(fixture.descriptor);
    for (let i = 0; i < number; i++) {
      const extra = structuredClone(copy.instances[0]);
      extra.id = `garden/rhizome/showcase/red-fan/flower-specimen/axis/${i}`;
      copy.instances.push(extra);
    }
    return copy;
  };
  const outputBudgetFailure = {
    descriptor: null,
    bytes: null,
    unsupported: [{ path: "$", code: "output-budget" }],
  };
  const budgetSource = JSON.stringify(repeatInstances(v1, 228));
  const budgetTarget = JSON.stringify(repeatInstances(v2, 228));
  assert.ok(budgetSource.length <= budget && budgetTarget.length > budget);
  assert.deepEqual(
    (await readScene(budgetSource, v1.bytes)).summary,
    callPython("read", ...writeCase("budget-read", budgetSource, v1.bytes)),
  );
  assert.deepEqual(
    await migrateScene(budgetSource, v1.bytes, 2),
    outputBudgetFailure,
  );
  assert.deepEqual(
    callPython("migrate", ...writeCase("budget-over", budgetSource, v1.bytes)),
    outputBudgetFailure,
  );

  const exactSource = repeatInstances(v1, 220);
  const exactTarget = repeatInstances(v2, 220);
  const padding = budget - JSON.stringify(exactTarget).length;
  const pad = "🌸".repeat(Math.floor(padding / 2)) + "x".repeat(padding % 2);
  exactSource.graph.calibration.reference += pad;
  exactTarget.graph.calibration.reference += pad;
  const exactText = JSON.stringify(exactSource);
  const exactMigrated = await migrateScene(exactText, v1.bytes, 2);
  assert.deepEqual(exactMigrated.unsupported, []);
  assert.deepEqual(exactMigrated.descriptor, exactTarget);
  const exactLiveText = JSON.stringify(exactMigrated.descriptor);
  const exactLiveBytes = Buffer.from(exactMigrated.bytes);
  assert.equal(exactLiveText.length, budget);
  assert.ok(Buffer.byteLength(exactLiveText, "utf8") > budget);
  assert.deepEqual(
    callPython("migrate", ...writeCase("budget-exact", exactText, v1.bytes)),
    {
      descriptor: exactMigrated.descriptor,
      bytes: exactLiveBytes.toString("hex"),
      unsupported: [],
    },
  );
  assert.deepEqual(
    callPython(
      "read",
      ...writeCase("budget-exact-live", exactLiveText, exactLiveBytes),
    ),
    (await readScene(exactLiveText, exactMigrated.bytes)).summary,
  );
  exactSource.graph.calibration.reference += "x";
  exactTarget.graph.calibration.reference += "x";
  const oneOverText = JSON.stringify(exactSource);
  assert.ok(oneOverText.length <= budget);
  assert.equal(JSON.stringify(exactTarget).length, budget + 1);
  assert.deepEqual(
    await migrateScene(oneOverText, v1.bytes, 2),
    outputBudgetFailure,
  );
  assert.deepEqual(
    callPython(
      "migrate",
      ...writeCase("budget-one-over", oneOverText, v1.bytes),
    ),
    outputBudgetFailure,
  );

  const decodedEndpoint = structuredClone(v1.descriptor);
  const endpointBytes = Buffer.from(v1.bytes);
  const endpointGeometry = groupedEndpoint(
    decodedEndpoint,
    endpointBytes,
    -0.2,
  );
  decodedEndpoint.snapshot.buffer.sha256 = digest(endpointBytes);
  const endpointText = JSON.stringify(decodedEndpoint);
  const endpointSource = await readScene(endpointText, endpointBytes);
  const endpointMigrated = await migrateScene(endpointText, endpointBytes, 2);
  assert.deepEqual(endpointMigrated.unsupported, []);
  const endpointLiveText = JSON.stringify(endpointMigrated.descriptor);
  const endpointTarget = await readScene(
    endpointLiveText,
    endpointMigrated.bytes,
  );
  assert.deepEqual(
    callPython(
      "migrate",
      ...writeCase("returned-local", endpointText, endpointBytes),
    ),
    {
      descriptor: endpointMigrated.descriptor,
      bytes: Buffer.from(endpointMigrated.bytes).toString("hex"),
      unsupported: [],
    },
  );
  assert.deepEqual(
    callPython(
      "read",
      ...writeCase(
        "returned-local-live",
        endpointLiveText,
        Buffer.from(endpointMigrated.bytes),
      ),
    ),
    endpointTarget.summary,
  );
  for (const result of [endpointSource, endpointTarget]) {
    const endpoints = [0, 1, 2].map((i) => {
      const v = result.meshes[1].getVertex(i);
      return v.position.map((point, axis) => point + v.deltaPosition[axis]);
    });
    assert.deepEqual(endpoints, endpointGeometry.grouped);
  }

  const recordBounds = [];
  for (const [area, summaryKey] of [
    ["instances", "instanceIds"],
    ["materials", "materialIds"],
    ["organIds", "organIds"],
  ]) {
    const recordDescriptor = structuredClone(v1.descriptor);
    recordCount(recordDescriptor, area, 256);
    const recordText = JSON.stringify(recordDescriptor);
    assert.ok(recordText.length <= budget);
    const observed = (await readScene(recordText, v1.bytes)).summary;
    assert.equal(observed[summaryKey].length, 256);
    assert.deepEqual(
      callPython("read", ...writeCase(`max-${area}`, recordText, v1.bytes)),
      observed,
    );
    recordBounds.push({ collection: summaryKey, maxAccepted: 256 });
  }

  const rawTangent = structuredClone(v1.descriptor);
  const tangentBytes = Buffer.from(v1.bytes);
  tangentBytes.writeFloatLE(
    1e-6,
    rawTangent.snapshot.meshes[0].views.tangent.offset + 8,
  );
  rawTangent.snapshot.buffer.sha256 = digest(tangentBytes);
  const tangentText = JSON.stringify(rawTangent);
  const tolerantTangent = await readScene(tangentText, tangentBytes);
  assert.deepEqual(
    callPython(
      "read",
      ...writeCase("tolerated-tangent", tangentText, tangentBytes),
    ),
    tolerantTangent.summary,
  );
  const tangentSourceError = tangentBytes.readFloatLE(
    rawTangent.snapshot.meshes[0].views.tangent.offset + 8,
  );
  const enlargedLocalDot =
    (100 * tangentSourceError) / Math.hypot(1, 100 * tangentSourceError);
  assert.ok(tangentSourceError < 1e-5 && enlargedLocalDot > 1e-5);

  const negatives = [];
  for (const [i, test] of parseLocal("invalid-cases.json").entries()) {
    const { text, bytes } = mutant(test, test.fixture === 1 ? v1 : v2);
    const expected = { code: test.code, path: test.path };
    const node = await nodeDiagnostic(() => readScene(text, bytes));
    const py = callPython("read", ...writeCase(`bad-${i}`, text, bytes), {
      failure: true,
    });
    assert.deepEqual(node, expected, test.name);
    assert.deepEqual(py, node, test.name);
    negatives.push({
      name: test.name,
      baseFixtureVersion: test.fixture,
      descriptorSha256: digest(text),
      payloadSha256: digest(bytes),
      ...expected,
    });
  }

  assert.equal(retainedAttributeBytes, 636);
  const output = {
    mode: "live-emitted-node-python",
    sources: sourceEvidence(),
    fixtures: readResults,
    representativeTransform: geometryWitness(v2, decoded[1]),
    migration: {
      from: 1,
      to: 2,
      supportedOutputMatchesIndependentGolden: true,
      sourceBytes: v1.bytes.byteLength,
      targetBytes: v2.bytes.byteLength,
      retainedAttributeBytes,
      pythonReadActualNodeOutput: true,
      unsupportedWithoutOutput: [
        ...expectedUnsupported.unsupported,
        ...expectedLossy.unsupported,
      ],
    },
    acceptedGenericSemantics: {
      namespace: generic.recipe.namespace,
      extraDependency: generic.recipe.dependencies.at(-1),
      headAnchorX: generic.anchors.head.point[0],
      bothMigratedAndReadBack: true,
    },
    outputBudget: {
      units: "UTF-16 code units",
      declaredLimit: budget,
      validSourceAboveTargetBudget: {
        sourceUnits: budgetSource.length,
        targetUnits: budgetTarget.length,
      },
      exactLimit: {
        sourceUnits: exactText.length,
        targetUnits: exactLiveText.length,
        targetUtf8Bytes: Buffer.byteLength(exactLiveText, "utf8"),
        bothReadBack: true,
      },
      oneUnitOver: { sourceUnits: oneOverText.length, targetUnits: budget + 1 },
      refusedWithoutOutput: outputBudgetFailure.unsupported,
    },
    localEndpointControl: {
      acceptedScale: -0.2,
      rejectedScale: -0.1,
      directCross: endpointGeometry.directCross,
      decodedCross: endpointGeometry.groupedCross,
      decodedV1AndV2Endpoints: endpointGeometry.grouped,
      actualMigratedOutputReadInPython: true,
    },
    recordBounds,
    tangentControl: {
      toleratedSourceDot: tangentSourceError,
      rejectedLocalDot: enlargedLocalDot,
      tolerance: 1e-5,
    },
    binarySpanControl: {
      cap: BINARY_CAP,
      shortActualPayload: v1.bytes.length,
      excessDeclaredBytes: 6,
    },
    negatives,
  };
  process.stdout.write(JSON.stringify(output, null, 2) + "\n");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
