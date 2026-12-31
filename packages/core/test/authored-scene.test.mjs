import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

const loader = import("../dist/authored-scene/index.js").catch((error) => {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
  return {};
});
const api = async () => {
  const subject = await loader;
  assert.equal(
    typeof subject.readScene,
    "function",
    "readScene is not implemented",
  );
  assert.equal(
    typeof subject.migrateScene,
    "function",
    "migrateScene is not implemented",
  );
  return subject;
};
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const frame = (translation, rotationXYZW = [0, 0, 0, 1]) => ({
  translation,
  rotationXYZW,
});

// This independent, newly drawn fan study is a published-contract test, not a migrated V1 model.
function fixture(version = 1) {
  const components = {
    position: 3,
    normal: 3,
    tangent: 4,
    uv: 2,
    color: 4,
    deltaPosition: 3,
    indices: 1,
  };
  const specs = [
    {
      positions: [
        [-1 / 128, 0, 0],
        [1 / 128, 0, 0],
        [1 / 128, 1 / 8, 0],
        [-1 / 128, 1 / 8, 0],
      ],
      indices: [0, 1, 2, 0, 2, 3],
    },
    {
      positions: [
        [0, 0, 0],
        [1 / 16, 1 / 32, 0],
        [1 / 32, 1 / 16, 0],
        [-1 / 32, 1 / 16, 0],
        [-1 / 16, 1 / 32, 0],
      ],
      indices: [0, 1, 2, 0, 2, 3, 0, 3, 4],
    },
  ];
  const bytes = Buffer.alloc(version === 1 ? 666 : 696);
  let cursor = 0;
  const meshes = specs.map(({ positions, indices }, mesh) => {
    const views = {};
    const attributes = {
      position: positions,
      normal: positions.map(() => [0, 0, 1]),
      tangent: positions.map(() => [1, 0, 0, 1]),
      uv: positions.map(([x, y]) => [x + 0.5, y]),
      color: positions.map(() => [0.125, 0.25, 0.375, 1]),
      ...(mesh === 1
        ? {
            deltaPosition: [
              [0, 0, 0],
              [1 / 64, 0, 0],
              [0, 0, 0],
              [0, 0, 0],
              [-1 / 64, 0, 0],
            ],
          }
        : {}),
      indices: indices.map((i) => [i]),
    };
    for (const [key, rows] of Object.entries(attributes)) {
      const type = key === "indices" ? (version === 1 ? "u16" : "u32") : "f32";
      const width = type === "u16" ? 2 : 4;
      views[key] = {
        type,
        components: components[key],
        offset: cursor,
        count: rows.length,
        stride: components[key] * width,
      };
      for (const n of rows.flat()) {
        if (type === "f32") bytes.writeFloatLE(n, cursor);
        else if (type === "u16") bytes.writeUInt16LE(n, cursor);
        else bytes.writeUInt32LE(n, cursor);
        cursor += width;
      }
    }
    return {
      id: mesh ? "blade" : "stalk",
      organId: mesh ? "fan" : "stem",
      ...(version === 1
        ? { materialIndex: mesh }
        : { materialId: mesh ? "coral" : "green" }),
      bounds: mesh
        ? { min: [-1 / 16, 0, 0], max: [1 / 16, 1 / 8, 0] }
        : { min: [-1 / 128, 0, 0], max: [1 / 128, 1 / 4, 0] },
      motion: mesh
        ? { kind: "shape-key", target: "flare", topology: "stable" }
        : { kind: "static" },
      views,
    };
  });
  assert.equal(cursor, bytes.length);
  const descriptor = {
    format: "lc-authored-scene",
    schemaVersion: version,
    definitionId: "study/fan",
    source: null,
    graph: {
      schemaVersion: "core-preview-1",
      coordinateFrame: "RH_Y_UP_Z_FRONT",
      origin: "rooted",
      units: { length: "m", angle: "rad", time: "s" },
      calibration: {
        status: "synthetic",
        reference: "Constructed fan study, not observed",
      },
      nodes: [
        {
          id: "stem",
          role: "axis",
          lineage: "study/stem",
          parent: null,
          attachment: null,
          frame: frame([0, 0, 0]),
        },
        {
          id: "fan",
          role: "petal",
          lineage: "study/fan-petal",
          parent: "stem",
          attachment: {
            kind: "inserts-on",
            carrier: "stem",
            axialFraction: 1,
            azimuthRad: 0,
          },
          frame: frame([0, 0.25, 0]),
        },
      ],
    },
    recipe: {
      algorithm: "fan-polygon",
      version: 1,
      seed: 41,
      namespace: "study/fan",
      dependencies: [{ id: "graph", version: "core-preview-1" }],
      stemHeight: 0.25,
      halfWidth: 0.0625,
      petalHeight: 0.125,
    },
    anchors: {
      root: { organId: "stem", point: [0, 0, 0] },
      head: { organId: "fan", point: [0, 0.25, 0] },
    },
    materials: [
      {
        id: "green",
        baseColor: [0.125, 0.25, 0.375, 1],
        colorEncoding: "linear-srgb",
        roughness: 0.75,
        textures: [],
      },
      {
        id: "coral",
        baseColor: [1, 0.25, 0.125, 1],
        colorEncoding: "linear-srgb",
        roughness: 0.5,
        textures: [
          { role: "baseColor", ref: "study/pigment", encoding: "srgb" },
          { role: "roughness", ref: "study/surface", encoding: "linear" },
        ],
      },
    ],
    instances: ["left", "right"].map((id, i) => ({
      id,
      frame: frame([i ? 0.25 : -0.25, 0, 0]),
      stage: i ? "open" : "opening",
      bloom: i ? 1 : 0.5,
      growth: 1,
      ...(version === 1
        ? { timeMs: i ? 625 : 375 }
        : { timeSeconds: i ? 0.625 : 0.375 }),
      poses: [
        {
          organId: "fan",
          frame: frame([0, 0.25, 0], i ? [0, 1, 0, 0] : [0, 0, 0, 1]),
        },
      ],
    })),
    snapshot: {
      kind: "evaluated-master",
      space: "organ-local",
      matrixOrder: "column-major",
      sourceToLocal: [-1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      frontFace: "CCW",
      meshes,
      buffer: {
        byteLength: bytes.length,
        sha256: hash(bytes),
        littleEndian: true,
      },
    },
  };
  return { descriptor, bytes };
}
const encode = JSON.stringify;

test("reads the authored graph, materials, instances and evaluated mesh under both versions", async () => {
  const { readScene } = await api();
  for (const version of [1, 2]) {
    const { descriptor, bytes } = fixture(version);
    const actual = await readScene(encode(descriptor), bytes);
    assert.deepEqual(actual.summary, {
      schemaVersion: version,
      definitionId: "study/fan",
      organIds: ["fan", "stem"],
      instanceIds: ["left", "right"],
      meshIds: ["blade", "stalk"],
      materialIds: ["coral", "green"],
      vertexCount: 9,
      indexCount: 15,
      lengthUnit: "m",
      coordinateFrame: "RH_Y_UP_Z_FRONT",
      bufferSha256: hash(bytes),
    });
  }
});

test("converts an actual typed payload and maps references before sorting identity summaries", async () => {
  const { migrateScene, readScene } = await api();
  const original = fixture();
  const golden = fixture(2);
  const input = encode(original.descriptor);
  const a = await migrateScene(input, original.bytes, 2);
  const b = await migrateScene(input, original.bytes, 2);
  assert.deepEqual(a.descriptor, golden.descriptor);
  assert.deepEqual(Buffer.from(a.bytes), golden.bytes);
  assert.deepEqual(a.unsupported, []);
  assert.deepEqual(a, b);
  assert.deepEqual(original.bytes, fixture().bytes);
  assert.equal(
    (await readScene(encode(a.descriptor), a.bytes)).summary.schemaVersion,
    2,
  );
  a.bytes[0] ^= 1;
  assert.notDeepEqual(a.bytes, b.bytes);
});

test("reports known ambiguous legacy timing with no partial descriptor or bytes", async () => {
  const { migrateScene } = await api();
  const { descriptor, bytes } = fixture();
  descriptor.legacyFields = { phaseCoefficient: 0.2 };
  assert.deepEqual(await migrateScene(encode(descriptor), bytes, 2), {
    descriptor: null,
    bytes: null,
    unsupported: [
      { path: "$.legacyFields.phaseCoefficient", code: "ambiguous-time" },
    ],
  });
});

const mesh = "$.snapshot.meshes[0]";
const invalid = [
  [
    "unsupported version",
    "version",
    "$.schemaVersion",
    ({ descriptor }) => {
      descriptor.schemaVersion = 3;
    },
  ],
  [
    "truncated payload",
    "length",
    "$.snapshot.buffer.byteLength",
    (f) => {
      f.bytes = f.bytes.subarray(0, -1);
    },
  ],
  [
    "bad digest",
    "checksum",
    "$.snapshot.buffer.sha256",
    ({ descriptor }) => {
      descriptor.snapshot.buffer.sha256 = "0".repeat(64);
    },
  ],
  [
    "strided overlap",
    "layout",
    mesh + ".views.position.stride",
    ({ descriptor }) => {
      descriptor.snapshot.meshes[0].views.position.stride = 4;
    },
  ],
  [
    "mismatched attribute count",
    "layout",
    mesh + ".views.normal.count",
    ({ descriptor }) => {
      descriptor.snapshot.meshes[0].views.normal.count = 5;
    },
  ],
  [
    "rehashed NaN",
    "nonfinite",
    mesh + ".views.position",
    ({ descriptor, bytes }) => {
      bytes.writeFloatLE(NaN);
      descriptor.snapshot.buffer.sha256 = hash(bytes);
    },
  ],
  [
    "rehashed out of range index",
    "index-range",
    mesh + ".views.indices",
    ({ descriptor, bytes }) => {
      bytes.writeUInt16LE(
        4,
        descriptor.snapshot.meshes[0].views.indices.offset,
      );
      descriptor.snapshot.buffer.sha256 = hash(bytes);
    },
  ],
  [
    "rehashed undeclared degenerate triangle",
    "degenerate",
    mesh + ".views.indices",
    ({ descriptor, bytes }) => {
      bytes.writeUInt16LE(
        1,
        descriptor.snapshot.meshes[0].views.indices.offset,
      );
      descriptor.snapshot.buffer.sha256 = hash(bytes);
    },
  ],
  [
    "unknown axes",
    "coordinates",
    "$.graph.coordinateFrame",
    ({ descriptor }) => {
      descriptor.graph.coordinateFrame = "Z_UP";
    },
  ],
  [
    "singular transform",
    "transform",
    "$.snapshot.sourceToLocal",
    ({ descriptor }) => {
      descriptor.snapshot.sourceToLocal[0] = 0;
    },
  ],
  [
    "unknown scale mislabeled SI",
    "units",
    "$.graph.units.length",
    ({ descriptor }) => {
      descriptor.graph.calibration = {
        status: "unknown",
        sourceReference: "study/no-calibration",
        metersPerSourceUnit: null,
        dimensionalReference: null,
        uncertaintyMeters: null,
        legacyToSI: null,
      };
      descriptor.graph.origin = "legacy-head";
    },
  ],
  [
    "topology-changing morph",
    "topology",
    "$.snapshot.meshes[1].motion.topology",
    ({ descriptor }) => {
      descriptor.snapshot.meshes[1].motion.topology = "changing";
    },
  ],
  [
    "roughness map incorrectly gamma encoded",
    "encoding",
    "$.materials[1].textures[1].encoding",
    ({ descriptor }) => {
      descriptor.materials[1].textures[1].encoding = "srgb";
    },
  ],
];
for (const [name, code, path, mutate] of invalid)
  test("rejects " + name, async () => {
    const { readScene } = await api();
    const f = fixture();
    mutate(f);
    await assert.rejects(
      readScene(encode(f.descriptor), f.bytes),
      (error) => error.code === code && error.path === path,
    );
  });

test("refuses repeated JSON names and lexical ambiguity before accepting parsed values", async () => {
  const { readScene } = await api();
  const { descriptor, bytes } = fixture();
  for (const raw of [
    encode(descriptor).replace(
      '"schemaVersion":1',
      '"schemaVersion":1,"schemaVe\\u0072sion":1',
    ),
    encode(descriptor).replace(
      '"schemaVersion":1',
      '"schemaVersion":1.0000000000000001',
    ),
    encode(descriptor).replace('"offset":0', '"offset":1e-400'),
    encode(descriptor).replace('"timeMs":375', '"timeMs":375.000000000000001'),
  ])
    await assert.rejects(readScene(raw, bytes), { code: "json", path: "$" });
});

test("rejects an exactly collinear binary32 face despite a nonzero rounded cross", async () => {
  const { readScene } = await api();
  const { descriptor, bytes } = fixture();
  const e = 2 ** -53;
  const first = descriptor.snapshot.meshes[0];
  const points = [
    [-e, -3 * e, 0],
    [1, 3, 0],
    [2, 6, 0],
    [0, 1, 0],
  ];
  const normal = (a, b, c) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  assert.ok(
    normal(points[0], points[2], points[1]) > 0,
    "rounded control must report positive area",
  );
  points.flat().forEach((value, i) => bytes.writeFloatLE(value, 4 * i));
  [0, 2, 1, 0, 2, 3].forEach((value, i) =>
    bytes.writeUInt16LE(value, first.views.indices.offset + 2 * i),
  );
  first.bounds = { min: [-2, -6 * e, 0], max: [e, 12, 0] };
  descriptor.snapshot.buffer.sha256 = hash(bytes);
  await assert.rejects(readScene(encode(descriptor), bytes), {
    code: "degenerate",
    path: mesh + ".views.indices",
  });
});

test("rejects unexpected fields at their path instead of silently dropping them", async () => {
  const { readScene } = await api();
  const { descriptor, bytes } = fixture();
  descriptor.materials[0].shader = "study/not-executable";
  await assert.rejects(readScene(encode(descriptor), bytes), {
    code: "unknown-field",
    path: "$.materials[0].shader",
  });
});

test("local decoded values handle reflection, immutable data, and caller-owned payload windows", async () => {
  const { readScene } = await api();
  const { descriptor, bytes } = fixture();
  const input = Buffer.concat([Buffer.of(99), bytes, Buffer.of(99)]);
  const decodedPromise = readScene(encode(descriptor), input.subarray(1, -1));
  input.fill(0);
  const scene = await decodedPromise;
  const stalk = scene.meshes[0],
    blade = scene.meshes[1];
  assert.deepEqual(stalk.getTriangle(0), [0, 2, 1]);
  assert.deepEqual(stalk.getVertex(0).position, [1 / 128, 0, 0]);
  assert.deepEqual(
    stalk.getVertex(0).normal.map((word) => (word === 0 ? 0 : word)),
    [0, 0, 1],
  );
  assert.deepEqual(stalk.getVertex(0).tangent, [-1, 0, 0, -1]);
  assert.deepEqual(blade.getVertex(1).deltaPosition, [-1 / 64, 0, 0]);
  assert.equal(stalk.getVertex(0).deltaPosition, undefined);
  assert.equal(
    Object.isFrozen(scene.descriptor.snapshot.meshes[1].motion),
    true,
  );
  assert.equal(Object.isFrozen(stalk.getTriangle(0)), true);
  assert.throws(() => stalk.getVertex(-1), { code: "range", path: "vertex" });
});

test("accepts v1 safe milliseconds but explicitly refuses a lossy v2 conversion", async () => {
  const { readScene, migrateScene } = await api();
  const { descriptor, bytes } = fixture();
  descriptor.instances[0].timeMs = Number.MAX_SAFE_INTEGER;
  assert.equal(
    (await readScene(encode(descriptor), bytes)).descriptor.instances[0].timeMs,
    Number.MAX_SAFE_INTEGER,
  );
  const missing = await migrateScene(encode(descriptor), bytes, 2);
  assert.deepEqual(missing, {
    descriptor: null,
    bytes: null,
    unsupported: [{ path: "$.instances[0].timeMs", code: "lossy-time" }],
  });
  descriptor.instances[0].timeMs = 1001;
  const good = await migrateScene(encode(descriptor), bytes, 2);
  assert.deepEqual(good.unsupported, []);
  assert.equal(good.descriptor.instances[0].timeSeconds, 1.001);
});

test("a reflected anisotropic transform uses inverse transpose for a tilted normal", async () => {
  const { readScene } = await api();
  const { descriptor, bytes } = fixture();
  const first = descriptor.snapshot.meshes[0],
    { position, normal } = first.views;
  for (let i = 0; i < position.count; i++) {
    bytes.writeFloatLE(
      bytes.readFloatLE(position.offset + i * position.stride + 4),
      position.offset + i * position.stride + 8,
    );
    bytes.writeFloatLE(-Math.SQRT1_2, normal.offset + i * normal.stride + 4);
    bytes.writeFloatLE(Math.SQRT1_2, normal.offset + i * normal.stride + 8);
  }
  first.bounds.max[2] = 1 / 8;
  descriptor.snapshot.buffer.sha256 = hash(bytes);
  const decoded = await readScene(encode(descriptor), bytes);
  const vertex = decoded.meshes[0].getVertex(2);
  assert.deepEqual(vertex.position, [-1 / 128, 1 / 4, 1 / 8]);
  assert.ok(Math.abs(vertex.normal[1] - -1 / Math.sqrt(5)) < 1e-12);
  assert.ok(Math.abs(vertex.normal[2] - 2 / Math.sqrt(5)) < 1e-12);
  assert.deepEqual(decoded.meshes[0].getTriangle(0), [0, 2, 1]);
});

test("rejects an exactly singular affine basis despite a nonzero rounded determinant", async () => {
  const { readScene } = await api();
  const { descriptor, bytes } = fixture();
  const a = [10000001, 123456789, 22],
    b = [223456789, 700000003, 380000003],
    c = a.map((n, i) => n + b[i]);
  const rounded =
    a[0] * (b[1] * c[2] - b[2] * c[1]) +
    a[1] * (b[2] * c[0] - b[0] * c[2]) +
    a[2] * (b[0] * c[1] - b[1] * c[0]);
  assert.notEqual(rounded, 0);
  descriptor.snapshot.sourceToLocal = [...a, 0, ...b, 0, ...c, 0, 0, 0, 0, 1];
  for (const item of descriptor.snapshot.meshes) {
    const view = item.views.position;
    const low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < view.count; i++) {
      const o = view.offset + i * view.stride;
      const x = bytes.readFloatLE(o),
        y = bytes.readFloatLE(o + 4),
        z = bytes.readFloatLE(o + 8);
      for (let j = 0; j < 3; j++) {
        const q = a[j] * x + b[j] * y + c[j] * z;
        low[j] = Math.min(low[j], q);
        high[j] = Math.max(high[j], q);
      }
    }
    item.bounds = { min: low, max: high };
  }
  await assert.rejects(readScene(encode(descriptor), bytes), {
    code: "transform",
    path: "$.snapshot.sourceToLocal",
  });
});

function repeatedInstances(f, count) {
  for (let i = 0; i < count; i++) {
    const extra = structuredClone(f.descriptor.instances[0]);
    extra.id = "garden/rhizome/showcase/red-fan/flower-specimen/axis/" + i;
    f.descriptor.instances.push(extra);
  }
  return f;
}

test("does not return an un-readable v2 descriptor from an in-budget v1", async () => {
  const { readScene, migrateScene } = await api();
  const original = repeatedInstances(fixture(), 228);
  const expected = repeatedInstances(fixture(2), 228);
  assert.ok(encode(original.descriptor).length <= 65_536);
  assert.ok(encode(expected.descriptor).length > 65_536);
  await readScene(encode(original.descriptor), original.bytes);
  assert.deepEqual(
    await migrateScene(encode(original.descriptor), original.bytes, 2),
    {
      descriptor: null,
      bytes: null,
      unsupported: [{ path: "$", code: "output-budget" }],
    },
  );
});

test("the exact UTF-16 v2 limit remains readable, one unit more does not emit", async () => {
  const { readScene, migrateScene } = await api();
  const original = repeatedInstances(fixture(), 220);
  const expected = repeatedInstances(fixture(2), 220);
  const pad =
    "🌸".repeat(Math.floor((65_536 - encode(expected.descriptor).length) / 2)) +
    "x".repeat((65_536 - encode(expected.descriptor).length) % 2);
  original.descriptor.graph.calibration.reference += pad;
  expected.descriptor.graph.calibration.reference += pad;
  const exact = await migrateScene(
    encode(original.descriptor),
    original.bytes,
    2,
  );
  assert.deepEqual(exact.unsupported, []);
  assert.deepEqual(exact.descriptor, expected.descriptor);
  assert.equal(encode(exact.descriptor).length, 65_536);
  assert.ok(Buffer.byteLength(encode(exact.descriptor), "utf-8") > 65_536);
  assert.equal(
    (await readScene(encode(exact.descriptor), exact.bytes)).summary
      .schemaVersion,
    2,
  );
  original.descriptor.graph.calibration.reference += "x";
  assert.ok(encode(original.descriptor).length <= 65_536);
  const rejected = await migrateScene(
    encode(original.descriptor),
    original.bytes,
    2,
  );
  assert.deepEqual(rejected, {
    descriptor: null,
    bytes: null,
    unsupported: [{ path: "$", code: "output-budget" }],
  });
});

test("a rounded affine cross cannot validate an exact degenerate source shape-key endpoint", async () => {
  const { readScene } = await api();
  const { descriptor, bytes } = fixture();
  const blade = descriptor.snapshot.meshes[1];
  bytes.writeFloatLE(
    0,
    blade.views.deltaPosition.offset + blade.views.deltaPosition.stride,
  );
  bytes.writeFloatLE(
    3 / 32,
    blade.views.deltaPosition.offset + 2 * blade.views.deltaPosition.stride,
  );
  const t = descriptor.snapshot.sourceToLocal;
  t[0] = -0.13;
  t[12] = 0.1;
  for (const mesh of descriptor.snapshot.meshes) {
    const { offset, stride, count } = mesh.views.position;
    const x = Array.from(
      { length: count },
      (_, i) => t[0] * bytes.readFloatLE(offset + stride * i) + t[12],
    );
    mesh.bounds.min[0] = Math.min(...x);
    mesh.bounds.max[0] = Math.max(...x);
  }
  const localX = (x) => t[0] * x + t[12];
  assert.notEqual(
    (localX(1 / 16) - localX(0)) * (1 / 8) -
      (1 / 16) * (localX(1 / 8) - localX(0)),
    0,
    "control must be mathematically collinear but numerically nonzero after affine evaluation",
  );
  descriptor.snapshot.buffer.sha256 = hash(bytes);
  await assert.rejects(readScene(encode(descriptor), bytes), {
    code: "degenerate",
    path: "$.snapshot.meshes[1].views.deltaPosition",
  });
});

const agreedInvalid = [
  [
    "absent nonroot attachment",
    "attachment",
    "$.graph.nodes[1].attachment",
    (d) => {
      d.graph.nodes[1].attachment = null;
    },
  ],
  [
    "root used for the head anchor",
    "reference",
    "$.anchors.head.organId",
    (d) => {
      d.anchors.head = { organId: "stem", point: [0, 0, 0] };
    },
  ],
  [
    "seed above the unsigned 32-bit domain",
    "range",
    "$.recipe.seed",
    (d) => {
      d.recipe.seed = 2 ** 32;
    },
  ],
  [
    "scheme-like material reference",
    "reference",
    "$.materials[1].textures[0].ref",
    (d) => {
      d.materials[1].textures[0].ref = "study:green";
    },
  ],
  [
    "ID longer than 128 UTF-16 code units",
    "identity",
    "$.instances[0].id",
    (d) => {
      d.instances[0].id = "🌸".repeat(65);
    },
  ],
  [
    "large-coordinate mismatch outside absolute anchor tolerance",
    "anchor",
    "$.anchors.head.point",
    (d) => {
      d.graph.nodes[1].frame.translation[0] = 64;
      d.anchors.head.point[0] = 64 + 5e-10;
    },
  ],
];
for (const [name, code, path, mutate] of agreedInvalid)
  test("Node/Python contract rejects " + name, async () => {
    const { readScene } = await api();
    const { descriptor, bytes } = fixture();
    mutate(descriptor);
    await assert.rejects(readScene(encode(descriptor), bytes), { code, path });
  });

test("Node/Python contract preserves namespace, added versioned dependency and a tolerated anchor", async () => {
  const { readScene, migrateScene } = await api();
  const { descriptor, bytes } = fixture();
  descriptor.recipe.namespace = "study/alternate-declarative-namespace";
  descriptor.recipe.dependencies.push({
    id: "study/supplemental-grid",
    version: "2.1",
  });
  descriptor.anchors.head.point[0] = 1e-12;
  const input = encode(descriptor);
  assert.equal(
    (await readScene(input, bytes)).summary.definitionId,
    descriptor.definitionId,
  );
  const migrated = await migrateScene(input, bytes, 2);
  assert.deepEqual(migrated.unsupported, []);
  const decoded = await readScene(encode(migrated.descriptor), migrated.bytes);
  assert.deepEqual(decoded.descriptor.recipe, descriptor.recipe);
  assert.deepEqual(decoded.descriptor.anchors, descriptor.anchors);
});

test("a valid source shape-key endpoint still fails if its local evaluated triangle collapses", async () => {
  const { readScene } = await api();
  const { descriptor, bytes } = fixture();
  const blade = descriptor.snapshot.meshes[1];
  const { offset: start, stride: deltaStride } = blade.views.deltaPosition;
  const epsilon = 2 ** -23;
  bytes.writeFloatLE(0, start + deltaStride);
  bytes.writeFloatLE(3 / 32 + epsilon, start + 2 * deltaStride);
  const t = descriptor.snapshot.sourceToLocal;
  t[12] = 2 ** 40;
  const local = (x) => t[0] * x + t[12];
  assert.notEqual((1 / 16) * (1 / 16) - (1 / 32) * (1 / 8 + epsilon), 0);
  assert.equal(
    (local(1 / 16) - local(0)) * (1 / 8) -
      (1 / 16) * (local(1 / 8 + epsilon) - local(0)),
    0,
  );
  for (const item of descriptor.snapshot.meshes) {
    const { offset, count, stride } = item.views.position;
    const x = Array.from({ length: count }, (_, i) =>
      local(bytes.readFloatLE(offset + i * stride)),
    );
    item.bounds.min[0] = Math.min(...x);
    item.bounds.max[0] = Math.max(...x);
  }
  descriptor.snapshot.buffer.sha256 = hash(bytes);
  await assert.rejects(readScene(encode(descriptor), bytes), {
    code: "degenerate",
    path: "$.snapshot.meshes[1].views.deltaPosition",
  });
});

function endpointRoundoff(scale) {
  const f = fixture();
  const { descriptor, bytes } = f,
    blade = descriptor.snapshot.meshes[1];
  const delta = blade.views.deltaPosition;
  bytes.writeFloatLE(0, delta.offset + delta.stride);
  bytes.writeFloatLE(3 / 32, delta.offset + 2 * delta.stride);
  bytes.writeFloatLE(2 ** -100, delta.offset + 2 * delta.stride + 8);
  descriptor.snapshot.sourceToLocal[0] = scale;
  descriptor.snapshot.sourceToLocal[12] = 0.1;
  descriptor.snapshot.sourceToLocal[14] = 1;
  for (const mesh of descriptor.snapshot.meshes) {
    const { offset, stride, count } = mesh.views.position;
    const x = Array.from(
      { length: count },
      (_, i) => scale * bytes.readFloatLE(offset + stride * i) + 0.1,
    );
    mesh.bounds.min[0] = Math.min(...x);
    mesh.bounds.max[0] = Math.max(...x);
    mesh.bounds.min[2] = mesh.bounds.max[2] = 1;
  }
  descriptor.snapshot.buffer.sha256 = hash(bytes);
  const raw = [
    [0, 0, 0],
    [1 / 16, 1 / 32, 0],
    [1 / 32, 1 / 16, 0],
  ];
  const offsets = [
    [0, 0, 0],
    [0, 0, 0],
    [3 / 32, 0, 2 ** -100],
  ];
  const transform = ([x, y, z], asDirection = false) => [
    scale * x + (asDirection ? 0 : 0.1),
    y * 2,
    z + (asDirection ? 0 : 1),
  ];
  const sum = (a, b) => a.map((x, i) => x + b[i]);
  const directly = raw.map((p, i) => transform(sum(p, offsets[i])));
  const components = raw.map((p, i) =>
    sum(transform(p), transform(offsets[i], true)),
  );
  return { ...f, directly, components };
}
function endpointCrossZ([a, b, c]) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

test("rejects a collapsed decoded shape endpoint even when transform(position + delta) has nonzero cross", async () => {
  const { readScene } = await api();
  const f = endpointRoundoff(-0.1);
  assert.notEqual(endpointCrossZ(f.directly), 0);
  assert.equal(endpointCrossZ(f.components), 0);
  await assert.rejects(readScene(encode(f.descriptor), f.bytes), {
    code: "degenerate",
    path: "$.snapshot.meshes[1].views.deltaPosition",
  });
});

test("accepts a nondegenerate decoded shape endpoint even when transform(position + delta) rounds to zero", async () => {
  const { readScene, migrateScene } = await api();
  const f = endpointRoundoff(-0.2);
  assert.equal(endpointCrossZ(f.directly), 0);
  assert.notEqual(endpointCrossZ(f.components), 0);
  const original = encode(f.descriptor);
  const decoded = await readScene(original, f.bytes);
  const migrated = await migrateScene(original, f.bytes, 2);
  assert.deepEqual(migrated.unsupported, []);
  for (const scene of [
    decoded,
    await readScene(encode(migrated.descriptor), migrated.bytes),
  ]) {
    const mesh = scene.meshes[1];
    const endpoints = [0, 1, 2].map((i) => {
      const v = mesh.getVertex(i);
      assert.ok(
        Object.isFrozen(v) &&
          Object.isFrozen(v.position) &&
          Object.isFrozen(v.deltaPosition),
      );
      return v.position.map((x, j) => x + v.deltaPosition[j]);
    });
    assert.deepEqual(endpoints, f.components);
    assert.notEqual(endpointCrossZ(endpoints), 0);
  }
});
