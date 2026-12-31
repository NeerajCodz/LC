import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import * as api from "../dist/evaluated-migration.js";

const V1 = "lc-core002-evaluated-triangles/1";
const V2 = "lc-core002-evaluated-triangles/2";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

// A newly invented, non-botanical five-point panel. Neither the art, IDs,
// metadata nor bytes come from an old or draft LC snapshot.
const positions = [
  [-0.75, -1, 0.375],
  [1.5, -1, 0.375],
  [2, 0.25, 0.375],
  [0.375, 1.5, 0.375],
  [-1.375, 0.75, 0.375],
];
const normals = [
  [-0, 0, 1],
  [0, 0, 1],
  [0, 0.6, 0.8],
  [0, 0, 1],
  [0, 0, 1],
];
const uvs = [
  [-0, 0.125],
  [0.875, 0.125],
  [1.5, 0.375],
  [0.625, 0.9375],
  [-0.25, 0.6875],
];
const triangles = [
  [0, 1, 2],
  [0, 2, 3],
  [0, 3, 4],
];
const indexOffset = 160;
const identity = {
  definitionId: "synthetic-test-panel/π",
  organId: "synthetic-test-swatch/η🧪",
  instanceId: "synthetic-test-placement/ɸ",
};
const algorithm = {
  id: "synthetic-test-hand-authored-panel",
  version: 3,
  dependencies: [
    { id: "synthetic-test-cartesian-grid", version: 7 },
    { id: "synthetic-test-uv-sketch", version: 2 },
  ],
};
const bounds = { min: [-1.375, -1, 0.375], max: [2, 1.5, 0.375] };

function fixture(schema = V1) {
  const wide = schema === V2;
  const indexStride = wide ? 4 : 2;
  const bytes = Buffer.alloc(wide ? 196 : 178);
  for (const [rows, start] of [
    [positions, 0],
    [normals, 60],
    [uvs, 120],
  ]) {
    rows.flat().forEach((value, i) => bytes.writeFloatLE(value, start + i * 4));
  }
  triangles.flat().forEach((value, i) => {
    const offset = indexOffset + i * indexStride;
    if (wide) bytes.writeUInt32LE(value, offset);
    else bytes.writeUInt16LE(value, offset);
  });
  return {
    bytes,
    descriptor: {
      schema,
      representation: "evaluated-snapshot",
      identity: structuredClone(identity),
      coordinates: {
        frame: "RH_Y_UP_Z_FRONT",
        origin: "organ-local",
        units: "source-unit",
        unitBasis: "uncalibrated",
      },
      algorithm: structuredClone(algorithm),
      vertexCount: 5,
      attributes: {
        position: {
          type: "float32",
          components: 3,
          count: 5,
          byteOffset: 0,
          byteStride: 12,
        },
        normal: {
          type: "float32",
          components: 3,
          count: 5,
          byteOffset: 60,
          byteStride: 12,
        },
        uv: {
          type: "float32",
          components: 2,
          count: 5,
          byteOffset: 120,
          byteStride: 8,
        },
      },
      indices: {
        type: wide ? "uint32" : "uint16",
        components: 1,
        count: 9,
        byteOffset: indexOffset,
        byteStride: indexStride,
      },
      topology: {
        primitive: "triangles",
        winding: "CCW",
        degeneracy: "reject",
        lifecycle: "static",
      },
      bounds: structuredClone(bounds),
      buffer: {
        byteOrder: "little",
        byteLength: bytes.length,
        sha256: hash(bytes),
      },
    },
  };
}

function migrate({ descriptor, bytes }, target = V2) {
  return api.migrateEvaluatedTriangleSnapshot(
    JSON.stringify(descriptor),
    bytes,
    target,
  );
}
function read({ descriptor, bytes }) {
  return api.readEvaluatedTriangleSnapshot(JSON.stringify(descriptor), bytes);
}
function diagnostic(code, path) {
  return { name: "EvaluatedTriangleSnapshotError", code, path };
}

test("rewrites 16-bit indices as 32-bit bytes without altering float32 bits", async () => {
  assert.equal(
    typeof api.migrateEvaluatedTriangleSnapshot,
    "function",
    "evaluated conversion has not been implemented",
  );
  const input = fixture();
  const expected = fixture(V2);
  const result = await migrate(input);
  assert.deepEqual(Buffer.from(result.bytes), expected.bytes);
  assert.notEqual(input.bytes.length, result.bytes.length);
  assert.deepEqual(JSON.parse(result.descriptorJson), expected.descriptor);
  assert.deepEqual(result.migration, {
    sourceSchema: V1,
    targetSchema: V2,
    sourcePayloadSha256: hash(input.bytes),
    targetPayloadSha256: hash(expected.bytes),
  });
  assert.notEqual(
    result.migration.sourcePayloadSha256,
    result.migration.targetPayloadSha256,
  );
  const verified = await api.readEvaluatedTriangleSnapshot(
    result.descriptorJson,
    result.bytes,
  );
  assert.deepEqual(
    positions.map((_, i) => verified.getVertex(i)),
    positions.map((position, i) => ({
      position,
      normal: normals[i].map(Math.fround),
      uv: uvs[i],
    })),
  );
  assert.equal(verified.triangleCount, 3);
  assert.deepEqual(
    triangles.map((_, i) => verified.getTriangle(i)),
    triangles,
  );
  assert.throws(() => verified.getTriangle(3), diagnostic("range", "triangle"));
});

test("widens indices all the way through the unsigned 16-bit limit", async () => {
  const { descriptor } = fixture();
  const vertexCount = 65536;
  const vertexBytes = vertexCount * 32;
  const bytes = Buffer.alloc(vertexBytes + 6);
  for (let i = 0; i < vertexCount; i++)
    bytes.writeFloatLE(1, vertexCount * 12 + i * 12 + 8);
  bytes.writeFloatLE(2, 256 * 12);
  bytes.writeFloatLE(3, 65535 * 12 + 4);
  bytes.writeUInt16LE(256, vertexBytes + 2);
  bytes.writeUInt16LE(65535, vertexBytes + 4);
  descriptor.vertexCount = vertexCount;
  for (const attribute of Object.values(descriptor.attributes))
    attribute.count = vertexCount;
  descriptor.attributes.normal.byteOffset = vertexCount * 12;
  descriptor.attributes.uv.byteOffset = vertexCount * 24;
  descriptor.indices.count = 3;
  descriptor.indices.byteOffset = vertexBytes;
  descriptor.bounds = { min: [0, 0, 0], max: [2, 3, 0] };
  descriptor.buffer.byteLength = bytes.length;
  descriptor.buffer.sha256 = hash(bytes);
  const result = await migrate({ descriptor, bytes });
  assert.deepEqual(
    result.bytes.subarray(vertexBytes),
    new Uint8Array([0, 0, 0, 0, 0, 1, 0, 0, 255, 255, 0, 0]),
  );
  const snapshot = await api.readEvaluatedTriangleSnapshot(
    result.descriptorJson,
    result.bytes,
  );
  assert.deepEqual(snapshot.getTriangle(0), [0, 256, 65535]);
});

test("valid tiny triangles in unknown source units do not get a metre-based area threshold", async () => {
  const input = fixture();
  const scale = 2 ** -100;
  positions
    .flat()
    .forEach((position, i) =>
      input.bytes.writeFloatLE(position * scale, i * 4),
    );
  input.descriptor.bounds = {
    min: bounds.min.map((n) => Math.fround(n * scale)),
    max: bounds.max.map((n) => Math.fround(n * scale)),
  };
  input.descriptor.buffer.sha256 = hash(input.bytes);
  const firstBound = String(input.descriptor.bounds.min[0]);
  assert.match(firstBound, /e-/u);
  const rawBoundsJson = JSON.stringify(input.descriptor).replace(
    firstBound,
    firstBound.replace("e-", "E-"),
  );
  const result = await api.migrateEvaluatedTriangleSnapshot(
    rawBoundsJson,
    input.bytes,
    V2,
  );
  assert.deepEqual(
    result.bytes.subarray(0, indexOffset),
    new Uint8Array(input.bytes.subarray(0, indexOffset)),
  );
  assert.deepEqual(
    JSON.parse(result.descriptorJson).bounds,
    input.descriptor.bounds,
  );
});

test("emits the same descriptor and bytes after key-order and whitespace changes", async () => {
  const input = fixture();
  const first = await migrate(input);
  const reverse = (_key, value) =>
    value === null || typeof value !== "object" || Array.isArray(value)
      ? value
      : Object.fromEntries(Object.entries(value).reverse());
  const second = await api.migrateEvaluatedTriangleSnapshot(
    JSON.stringify(input.descriptor, reverse, "  "),
    input.bytes,
    V2,
  );
  assert.deepEqual(second, first);
});

test("does not promote unknown source units or rewrite authored synthetic metres", async () => {
  const source = fixture();
  const metres = fixture();
  metres.descriptor.coordinates.units = "m";
  metres.descriptor.coordinates.unitBasis = "authored-synthetic";
  const unknownResult = await migrate(source);
  const metresResult = await migrate(metres);
  assert.deepEqual(
    JSON.parse(unknownResult.descriptorJson).coordinates,
    source.descriptor.coordinates,
  );
  assert.deepEqual(
    JSON.parse(metresResult.descriptorJson).coordinates,
    metres.descriptor.coordinates,
  );
  assert.deepEqual(metresResult.bytes, unknownResult.bytes);
});

test("dispatches only the forward /1 to /2 migration edge", async () => {
  assert.deepEqual((await read(fixture())).getTriangle(1), [0, 2, 3]);
  assert.deepEqual((await read(fixture(V2))).getTriangle(1), [0, 2, 3]);
  await assert.rejects(
    migrate(fixture(V2), V1),
    diagnostic("unsupported-edge", "schema"),
  );
  await assert.rejects(
    migrate(fixture(), V1),
    diagnostic("unsupported-edge", "schema"),
  );
  await assert.rejects(
    migrate(fixture(), "synthetic-unknown/8"),
    diagnostic("unsupported-version", "targetSchema"),
  );
  const unknown = fixture();
  unknown.descriptor.schema = "synthetic-unknown/8";
  await assert.rejects(
    migrate(unknown),
    diagnostic("unsupported-version", "schema"),
  );
});

for (const [description, from, to] of [
  ["rounded algorithm version", '"version":3', '"version":4.0000000000000001'],
  [
    "rounded near-limit dependency version",
    '"version":7',
    '"version":9007199254740990.1',
  ],
  ["underflowing layout offset", '"byteOffset":0', '"byteOffset":1e-400'],
  ["integer-valued exponent count", '"vertexCount":5', '"vertexCount":5e0'],
  ["negative zero layout offset", '"byteOffset":0', '"byteOffset":-0'],
]) {
  test("rejects noncanonical raw " + description, async () => {
    const { descriptor, bytes } = fixture();
    const original = JSON.stringify(descriptor);
    const altered = original.replace(from, to);
    assert.notEqual(altered, original);
    await assert.rejects(
      api.migrateEvaluatedTriangleSnapshot(altered, bytes, V2),
      diagnostic("json", "descriptor"),
    );
  });
}

test("keeps exact canonical version limits and does not scan numeric-looking JSON strings", async () => {
  const { descriptor, bytes } = fixture();
  descriptor.algorithm.id = "synthetic-test-string-4.0000000000000001-1e-400";
  const original = JSON.stringify(descriptor);
  const atLimit = original.replace('"version":7', '"version":9007199254740991');
  const result = await api.migrateEvaluatedTriangleSnapshot(atLimit, bytes, V2);
  const output = JSON.parse(result.descriptorJson).algorithm;
  assert.equal(output.id, descriptor.algorithm.id);
  assert.equal(output.dependencies[0].version, Number.MAX_SAFE_INTEGER);
  const outsideLimit = original.replace(
    '"version":7',
    '"version":9007199254740992',
  );
  await assert.rejects(
    api.migrateEvaluatedTriangleSnapshot(outsideLimit, bytes, V2),
    diagnostic("shape", "algorithm.dependencies[0].version"),
  );
});

test("rejects a malformed or duplicate-key JSON descriptor before decoding", async () => {
  const input = fixture();
  await assert.rejects(
    api.migrateEvaluatedTriangleSnapshot("{", input.bytes, V2),
    diagnostic("json", "descriptor"),
  );
  const duplicate = JSON.stringify(input.descriptor).replace(
    '"schema":',
    '"sc\\u0068ema":"ignored", "schema":',
  );
  await assert.rejects(
    api.migrateEvaluatedTriangleSnapshot(duplicate, input.bytes, V2),
    diagnostic("json", "descriptor"),
  );
});

for (const [description, code, path, alter, rehash] of [
  [
    "unsupported authoring field",
    "shape",
    "descriptor",
    (f) => {
      f.descriptor.graph = null;
    },
  ],
  [
    "malformed identity",
    "shape",
    "identity.organId",
    (f) => {
      f.descriptor.identity.organId = "";
    },
  ],
  [
    "unpaired Unicode in an ID",
    "shape",
    "identity.organId",
    (f) => {
      f.descriptor.identity.organId = "\ud800";
    },
  ],
  [
    "undefined coordinate frame",
    "unsupported",
    "coordinates.frame",
    (f) => {
      f.descriptor.coordinates.frame = "unrecognized";
    },
  ],
  [
    "metres with unknown scale",
    "unsupported",
    "coordinates.unitBasis",
    (f) => {
      f.descriptor.coordinates.units = "m";
    },
  ],
  [
    "repeated dependency identity",
    "shape",
    "algorithm.dependencies[1].id",
    (f) => {
      f.descriptor.algorithm.dependencies[1].id =
        f.descriptor.algorithm.dependencies[0].id;
    },
  ],
  [
    "wrong UV component count",
    "layout",
    "attributes.uv.components",
    (f) => {
      f.descriptor.attributes.uv.components = 3;
    },
  ],
  [
    "overlapping float storage",
    "layout",
    "attributes.normal.byteOffset",
    (f) => {
      f.descriptor.attributes.normal.byteOffset = 0;
    },
  ],
  [
    "non-triangular index count",
    "layout",
    "indices.count",
    (f) => {
      f.descriptor.indices.count = 8;
    },
  ],
  [
    "truncated bytes",
    "layout",
    "buffer.byteLength",
    (f) => {
      f.bytes = f.bytes.subarray(0, -1);
    },
  ],
  [
    "extra bytes",
    "layout",
    "buffer.byteLength",
    (f) => {
      f.bytes = Buffer.concat([f.bytes, Buffer.alloc(1)]);
    },
  ],
  [
    "unmatched hash",
    "checksum",
    "buffer.sha256",
    (f) => {
      f.descriptor.buffer.sha256 = "f".repeat(64);
    },
  ],
  [
    "non-finite position with correct hash",
    "value",
    "position[0]",
    (f) => {
      f.bytes.writeFloatLE(Infinity, 0);
    },
    true,
  ],
  [
    "non-finite UV with correct hash",
    "value",
    "uv[0]",
    (f) => {
      f.bytes.writeFloatLE(NaN, 120);
    },
    true,
  ],
  [
    "non-unit normal with correct hash",
    "normal",
    "normal[0]",
    (f) => {
      f.bytes.writeFloatLE(2, 68);
    },
    true,
  ],
  [
    "out-of-range index with correct hash",
    "index",
    "triangles[0]",
    (f) => {
      f.bytes.writeUInt16LE(5, indexOffset);
    },
    true,
  ],
  [
    "degenerate face with correct hash",
    "degenerate",
    "triangles[0]",
    (f) => {
      f.bytes.writeUInt16LE(0, indexOffset + 2);
    },
    true,
  ],
  [
    "flipped face with correct hash",
    "winding",
    "triangles[0]",
    (f) => {
      f.bytes.writeUInt16LE(2, indexOffset + 2);
      f.bytes.writeUInt16LE(1, indexOffset + 4);
    },
    true,
  ],
  [
    "untrue bounds",
    "bounds",
    "bounds",
    (f) => {
      f.descriptor.bounds.max[1] = 1;
    },
  ],
  [
    "topology-changing cache",
    "unsupported",
    "topology.lifecycle",
    (f) => {
      f.descriptor.topology.lifecycle = "cache";
    },
  ],
]) {
  test("rejects " + description, async () => {
    const invalid = fixture();
    alter(invalid);
    if (rehash) invalid.descriptor.buffer.sha256 = hash(invalid.bytes);
    await assert.rejects(migrate(invalid), diagnostic(code, path));
  });
}

test("a version /2 descriptor cannot claim version /1 index layout", async () => {
  const invalid = fixture(V2);
  invalid.descriptor.indices.type = "uint16";
  invalid.descriptor.indices.byteStride = 2;
  await assert.rejects(read(invalid), diagnostic("layout", "indices.type"));
});

test("validation takes ownership of the exact input window before awaiting", async () => {
  const source = fixture();
  const framed = Buffer.concat([
    Buffer.from([0x31, 0x71]),
    source.bytes,
    Buffer.from([0x05]),
  ]);
  source.bytes = framed.subarray(2, -1);
  const pending = migrate(source);
  framed.fill(0);
  const actual = await pending;
  assert.deepEqual(Buffer.from(actual.bytes), fixture(V2).bytes);

  const view = await api.readEvaluatedTriangleSnapshot(
    actual.descriptorJson,
    actual.bytes,
  );
  actual.bytes.fill(0);
  assert.deepEqual(view.getTriangle(2), [0, 3, 4]);
  assert(Object.isFrozen(view.descriptor.algorithm.dependencies[0]));
});

test("rejects bytes with shared backing storage and misbranded views", async () => {
  const input = fixture();
  const shared = new Uint8Array(new SharedArrayBuffer(input.bytes.length));
  shared.set(input.bytes);
  await assert.rejects(
    migrate({ ...input, bytes: shared }),
    diagnostic("argument", "bytes"),
  );
  Object.setPrototypeOf(shared.buffer, ArrayBuffer.prototype);
  await assert.rejects(
    migrate({ ...input, bytes: shared }),
    diagnostic("argument", "bytes"),
  );
  const misbranded = Object.setPrototypeOf(
    new Uint16Array(89),
    Uint8Array.prototype,
  );
  await assert.rejects(
    migrate({ ...input, bytes: misbranded }),
    diagnostic("argument", "bytes"),
  );
});

test("restoration of either evaluated profile reports all missing evidence", async () => {
  for (const schema of [V1, V2]) {
    const source = fixture(schema);
    const result = await api.restoreEvaluatedTriangleAuthoring(
      JSON.stringify(source.descriptor),
      source.bytes,
    );
    assert.deepEqual(result, {
      status: "unavailable",
      code: "missing-authoring-evidence",
      sourceSchema: schema,
      identity,
      missing: ["graph", "attachment", "recipe"],
    });
    assert(Object.isFrozen(result));
    assert(Object.isFrozen(result.missing));
  }
  const bad = fixture();
  bad.bytes[0] ^= 1;
  await assert.rejects(
    api.restoreEvaluatedTriangleAuthoring(
      JSON.stringify(bad.descriptor),
      bad.bytes,
    ),
    diagnostic("checksum", "buffer.sha256"),
  );
});
