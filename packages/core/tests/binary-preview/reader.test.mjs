import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const entry = process.env.LC_BINARY_PREVIEW_MODULE
  ? new URL(process.env.LC_BINARY_PREVIEW_MODULE, `file://${process.cwd()}/`)
  : new URL("../../src/binary/index.mts", import.meta.url);
const { readBinaryTriangleSnapshot: read, BinarySnapshotValidationError } =
  await import(entry.href);
const text = readFileSync(
  new URL("./fixtures/triangle.json", import.meta.url),
  "utf8",
);
const fixture = readFileSync(
  new URL("./fixtures/triangle.bin", import.meta.url),
);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fresh = () => [JSON.parse(text), Uint8Array.from(fixture)];
const encode = (d, b) => {
  d.buffer.sha256 = digest(b);
  return JSON.stringify(d);
};
const rejects = async (json, bytes, code) =>
  assert.rejects(read(json, bytes), (error) => {
    assert.ok(error instanceof BinarySnapshotValidationError);
    assert.equal(error.code, code);
    assert.equal(typeof error.path, "string");
    assert.ok(error.path.length > 0);
    return true;
  });

test("pinned synthetic bytes decode to a usable immutable triangle, not only a validation receipt", async () => {
  assert.equal(
    digest(fixture),
    "5bd03472b38f8fa72287c39aa8b53852acc9bf223f63d5420008c44858bc6503",
  );
  const snapshot = await read(text, fixture);
  assert.ok(snapshot, "a usable snapshot must be returned");
  assert.equal(snapshot.descriptor.organId, "o-21");
  assert.equal(snapshot.descriptor.definitionId, "synthetic-example");
  assert.equal(snapshot.descriptor.instanceId, "fixture-instance-1");
  assert.equal(snapshot.triangleCount, 1);
  assert.equal(snapshot.degenerateTriangleCount, 0);
  assert.deepEqual(snapshot.getVertex(0), {
    position: [0, 0, 0],
    normal: [0, 0, 1],
    uv: [0, 0],
  });
  assert.deepEqual(snapshot.getVertex(1), {
    position: [1, 0, 0],
    normal: [0, 0, 1],
    uv: [1, 0],
  });
  assert.deepEqual(snapshot.getVertex(2), {
    position: [0, 1, 0],
    normal: [0, 0, 1],
    uv: [0, 1],
  });
  assert.deepEqual(snapshot.getTriangle(0), [0, 1, 2]);
  assert.deepEqual(snapshot.descriptor.bounds, {
    min: [0, 0, 0],
    max: [1, 1, 0],
  });
  assert.equal(
    snapshot.descriptor.coordinates.unitBasis,
    "synthetic-test-input-not-measured",
  );
  assert.equal(snapshot.descriptor.coordinates.units, "m");
  assert.ok(Object.isFrozen(snapshot));
  assert.ok(Object.isFrozen(snapshot.descriptor));
  assert.ok(Object.isFrozen(snapshot.descriptor.attributes.position));
  assert.ok(Object.isFrozen(snapshot.descriptor.coordinates.sourceToLocal));
  assert.throws(() => {
    snapshot.getVertex(1).position[0] = 25;
  }, TypeError);
  assert.throws(() => {
    snapshot.descriptor.vertexCount = 100;
  }, TypeError);
});

test("copies only the supplied byte view before async hashing and never exposes mutable storage", async () => {
  const padded = new Uint8Array(fixture.length + 20).fill(200);
  padded.set(fixture, 11);
  const view = padded.subarray(11, 11 + fixture.length);
  const pending = read(text, view);
  view.fill(0);
  const snapshot = await pending;
  assert.ok(snapshot);
  assert.deepEqual(snapshot.getTriangle(0), [0, 1, 2]);
  assert.deepEqual(snapshot.getVertex(1).position, [1, 0, 0]);
  assert.equal(snapshot.descriptor.buffer.sha256, digest(fixture));
  assert.notEqual(snapshot.getVertex(0), snapshot.getVertex(0));
});

const descriptorCases = [
  [
    "unknown version",
    (d) => {
      d.schema = "future";
    },
    "unsupported",
  ],
  [
    "master representation",
    (d) => {
      d.representation = "master";
    },
    "unsupported",
  ],
  [
    "unknown root field",
    (d) => {
      d.authoringCallback = "not executable";
    },
    "shape",
  ],
  [
    "missing field",
    (d) => {
      delete d.organId;
    },
    "shape",
  ],
  [
    "empty identity",
    (d) => {
      d.organId = "";
    },
    "shape",
  ],
  [
    "unsupported identity grammar",
    (d) => {
      d.organId = "o/21";
    },
    "shape",
  ],
  [
    "unapproved source pin",
    (d) => {
      d.sourceContract.sha = "0".repeat(40);
    },
    "unsupported",
  ],
  [
    "unknown length unit",
    (d) => {
      d.coordinates.units = "source-unit";
    },
    "unsupported",
  ],
  [
    "measured claim",
    (d) => {
      d.coordinates.unitBasis = "measured";
    },
    "unsupported",
  ],
  [
    "ambiguous front axis",
    (d) => {
      d.coordinates.front = "+Y";
    },
    "unsupported",
  ],
  [
    "left handed frame",
    (d) => {
      d.coordinates.handedness = "left";
    },
    "unsupported",
  ],
  [
    "row major matrix",
    (d) => {
      d.coordinates.matrixStorage = "row-major";
    },
    "unsupported",
  ],
  [
    "nonidentity source transform",
    (d) => {
      d.coordinates.sourceToLocal[12] = 1;
    },
    "unsupported",
  ],
  [
    "matrix length",
    (d) => {
      d.coordinates.sourceToLocal.pop();
    },
    "shape",
  ],
  [
    "unsupported algorithm",
    (d) => {
      d.algorithm.id = "real-flower";
    },
    "unsupported",
  ],
  [
    "unknown algorithm dependency",
    (d) => {
      d.algorithm.dependencies.push("x");
    },
    "unsupported",
  ],
  [
    "big endian",
    (d) => {
      d.buffer.byteOrder = "big";
    },
    "unsupported",
  ],
  [
    "bad checksum syntax",
    (d) => {
      d.buffer.sha256 = "x".repeat(64);
    },
    "shape",
  ],
  [
    "incorrect declared length",
    (d) => {
      d.buffer.byteLength = 104;
    },
    "length",
  ],
  [
    "zero vertices",
    (d) => {
      d.vertexCount = 0;
    },
    "number",
  ],
  [
    "unsafe vertices",
    (d) => {
      d.vertexCount = 9007199254740992;
    },
    "number",
  ],
  [
    "excess vertex budget",
    (d) => {
      d.vertexCount = 10001;
    },
    "number",
  ],
  [
    "fractional vertices",
    (d) => {
      d.vertexCount = 3.5;
    },
    "number",
  ],
  [
    "boolean count",
    (d) => {
      d.vertexCount = true;
    },
    "number",
  ],
  [
    "missing attribute",
    (d) => {
      delete d.attributes.uv;
    },
    "shape",
  ],
  [
    "unsupported tangent",
    (d) => {
      d.attributes.tangent = d.attributes.normal;
    },
    "shape",
  ],
  [
    "wrong component precision",
    (d) => {
      d.attributes.position.type = "float64";
    },
    "unsupported",
  ],
  [
    "wrong component count",
    (d) => {
      d.attributes.position.components = 2;
    },
    "number",
  ],
  [
    "attribute count mismatch",
    (d) => {
      d.attributes.normal.count = 4;
    },
    "number",
  ],
  [
    "short stride",
    (d) => {
      d.attributes.position.byteStride = 8;
    },
    "layout",
  ],
  [
    "negative byte offset",
    (d) => {
      d.attributes.position.byteOffset = -4;
    },
    "number",
  ],
  [
    "unaligned byte offset",
    (d) => {
      d.attributes.position.byteOffset = 1;
    },
    "layout",
  ],
  [
    "unaligned stride",
    (d) => {
      d.attributes.uv.byteStride = 31;
    },
    "layout",
  ],
  [
    "huge layout stride",
    (d) => {
      d.attributes.position.byteStride = 9007199254740991;
    },
    "number",
  ],
  [
    "safe offset past end",
    (d) => {
      d.attributes.position.byteOffset = 100;
    },
    "layout",
  ],
  [
    "overlapping attributes",
    (d) => {
      d.attributes.normal.byteOffset = 0;
    },
    "overlap",
  ],
  [
    "index aliases vertex storage",
    (d) => {
      d.indices.byteOffset = 0;
    },
    "overlap",
  ],
  [
    "nontriangular index count",
    (d) => {
      d.indices.count = 2;
    },
    "number",
  ],
  [
    "excess index budget",
    (d) => {
      d.indices.count = 30003;
    },
    "number",
  ],
  [
    "wrong topology primitive",
    (d) => {
      d.topology.primitive = "lines";
    },
    "unsupported",
  ],
  [
    "clockwise declaration",
    (d) => {
      d.topology.winding = "CW";
    },
    "unsupported",
  ],
  [
    "unknown degeneracy policy",
    (d) => {
      d.topology.degeneratePolicy = "fix";
    },
    "unsupported",
  ],
  [
    "lifecycle cache",
    (d) => {
      d.lifecycle.kind = "cache";
    },
    "unsupported",
  ],
  [
    "unstable topology",
    (d) => {
      d.lifecycle.topologyStable = false;
    },
    "unsupported",
  ],
  [
    "inexact bounds",
    (d) => {
      d.bounds.max[0] = 1.00000001;
    },
    "bounds",
  ],
  [
    "nonfinite bounds",
    (d) => {
      d.bounds.min[0] = null;
    },
    "number",
  ],
];
for (const [name, mutate, code] of descriptorCases)
  test(`rejects ${name} with no usable snapshot`, async () => {
    const [d, b] = fresh();
    mutate(d);
    await rejects(JSON.stringify(d), b, code);
  });

test("rejects malformed JSON before exposing parsed geometry", async () =>
  rejects("{", fixture, "json"));
test("requires JSON text rather than executing arbitrary object properties", async () => {
  let calls = 0;
  const input = {
    get schema() {
      calls++;
      return "lc-core002-draft-mesh/1";
    },
  };
  await rejects(input, fixture, "argument");
  assert.equal(calls, 0);
});
test("bounds the raw descriptor before parsing", async () =>
  rejects(" ".repeat(65537), fixture, "argument"));
test("requires a Uint8Array rather than coercing arbitrary values", async () =>
  rejects(text, Array.from(fixture), "argument"));
test("rejects concurrently mutable SharedArrayBuffer input", async () => {
  const bytes = new Uint8Array(new SharedArrayBuffer(fixture.length));
  bytes.set(fixture);
  await rejects(text, bytes, "argument");
});
test("rejects binary truncation independently of declared checksum", async () =>
  rejects(text, fixture.subarray(0, 100), "length"));
test("rejects changed bytes even if geometry would remain valid", async () => {
  const [, b] = fresh();
  b[0] = 1;
  await rejects(text, b, "checksum");
});
test("rejects undeclared trailing bytes with a recomputed checksum", async () => {
  const [d, b] = fresh();
  const larger = new Uint8Array(b.length + 2);
  larger.set(b);
  d.buffer.byteLength = larger.length;
  await rejects(encode(d, larger), larger, "unclaimed-bytes");
});
const binaryCases = [
  ["nonfinite position", (view) => view.setFloat32(0, NaN, true), "value"],
  ["nonfinite normal", (view) => view.setFloat32(12, Infinity, true), "value"],
  ["nonfinite uv", (view) => view.setFloat32(24, NaN, true), "value"],
  ["nonunit normal", (view) => view.setFloat32(20, 2, true), "normal"],
  ["out of range index", (view) => view.setUint16(100, 3, true), "index"],
  [
    "reversed face",
    (view) => {
      view.setUint16(98, 2, true);
      view.setUint16(100, 1, true);
    },
    "winding",
  ],
  ["opposed vertex normal", (view) => view.setFloat32(20, -1, true), "winding"],
  [
    "undeclared degeneracy",
    (view) => view.setUint16(100, 1, true),
    "degenerate",
  ],
];
for (const [name, mutate, code] of binaryCases)
  test(`rejects ${name} after checksum validation`, async () => {
    const [d, b] = fresh();
    mutate(new DataView(b.buffer));
    await rejects(encode(d, b), b, code);
  });
test("preserves explicitly allowed degenerate topology without repairing indices", async () => {
  const [d, b] = fresh();
  d.topology.degeneratePolicy = "allow";
  new DataView(b.buffer).setUint16(100, 1, true);
  const snapshot = await read(encode(d, b), b);
  assert.ok(snapshot);
  assert.equal(snapshot.degenerateTriangleCount, 1);
  assert.deepEqual(snapshot.getTriangle(0), [0, 1, 1]);
});
for (const token of ["3.0", "3e0", "3.0000000000000001"])
  test(`raw JSON integral spelling ${token} keeps binary64 value semantics`, async () => {
    const raw = text.replace('"vertexCount": 3', `"vertexCount": ${token}`);
    const snapshot = await read(raw, fixture);
    assert.ok(snapshot);
    assert.deepEqual(snapshot.getTriangle(0), [0, 1, 2]);
  });
for (const token of [
  "true",
  '"3"',
  "null",
  "3.5",
  "1e999",
  "9007199254740991",
  "9007199254740992",
  "9007199254740993",
])
  test(`raw JSON count ${token} is not coerced into a usable offset`, async () => {
    await rejects(
      text.replace('"vertexCount": 3', `"vertexCount": ${token}`),
      fixture,
      "number",
    );
  });
test("raw decimal/exponent layout and metadata integers match the pinned parsed-number contract", async () => {
  const raw = text
    .replace('"pr": 581', '"pr": 5.81e2')
    .replaceAll('"count": 3', '"count": 3.0')
    .replaceAll('"components": 3', '"components": 3e0')
    .replaceAll('"byteStride": 32', '"byteStride": 3.2e1');
  const snapshot = await read(raw, fixture);
  assert.ok(snapshot);
  assert.deepEqual(snapshot.getVertex(2).uv, [0, 1]);
});
test("accessors reject fractional, unsafe and out-of-range indices without coercion", async () => {
  const snapshot = await read(text, fixture);
  assert.ok(snapshot);
  for (const n of [-1, 0.5, 3, NaN, Infinity, 9007199254740992, "0", null])
    assert.throws(() => snapshot.getVertex(n), BinarySnapshotValidationError);
  for (const n of [-1, 0.5, 1, NaN, "0"])
    assert.throws(() => snapshot.getTriangle(n), BinarySnapshotValidationError);
});

test("authenticates byte views without executing user-defined iteration or property getters", async () => {
  class Bytes extends Uint8Array {
    get buffer() {
      throw new Error("overridden buffer getter ran");
    }
    get byteLength() {
      throw new Error("overridden byteLength getter ran");
    }
    [Symbol.iterator]() {
      throw new Error("overridden iterator ran");
    }
  }
  const bytes = new Bytes(fixture);
  const snapshot = await read(text, bytes);
  assert.deepEqual(snapshot.getVertex(1).position, [1, 0, 0]);
});
test("rejects proxy views and detached views with validation errors", async () => {
  await rejects(text, new Proxy(new Uint8Array(fixture), {}), "argument");
  const bytes = new Uint8Array(fixture);
  structuredClone(bytes.buffer, { transfer: [bytes.buffer] });
  await rejects(text, bytes, "argument");
});
test("rejects empty or over-budget binary views before hashing", async () => {
  await rejects(text, new Uint8Array(), "argument");
  await rejects(text, new Uint8Array(1048577), "argument");
});
test("a reordered dense planar layout decodes the same little-endian geometry", async () => {
  const [d, b] = fresh();
  const planar = new Uint8Array(102);
  const target = new DataView(planar.buffer);
  const source = new DataView(b.buffer);
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 3; k++) {
      target.setFloat32(
        i * 12 + k * 4,
        source.getFloat32(i * 32 + k * 4, true),
        true,
      );
      target.setFloat32(
        36 + i * 12 + k * 4,
        source.getFloat32(12 + i * 32 + k * 4, true),
        true,
      );
    }
    for (let k = 0; k < 2; k++)
      target.setFloat32(
        72 + i * 8 + k * 4,
        source.getFloat32(24 + i * 32 + k * 4, true),
        true,
      );
    target.setUint16(96 + i * 2, i, true);
  }
  Object.assign(d.attributes.position, { byteOffset: 0, byteStride: 12 });
  Object.assign(d.attributes.normal, { byteOffset: 36, byteStride: 12 });
  Object.assign(d.attributes.uv, { byteOffset: 72, byteStride: 8 });
  const snapshot = await read(encode(d, planar), planar);
  assert.deepEqual(snapshot.getVertex(2), {
    position: [0, 1, 0],
    normal: [0, 0, 1],
    uv: [0, 1],
  });
});
test("rejects geometric degeneracy with distinct vertex indices", async () => {
  const [d, b] = fresh();
  const view = new DataView(b.buffer);
  view.setFloat32(64, 2, true);
  view.setFloat32(68, 0, true);
  d.bounds.max = [2, 0, 0];
  await rejects(encode(d, b), b, "degenerate");
});
test("counts several triangles and allowed degenerates without reordering or dropping them", async () => {
  const [d, b] = fresh();
  const bigger = new Uint8Array(108);
  bigger.set(b);
  const view = new DataView(bigger.buffer);
  view.setUint16(102, 0, true);
  view.setUint16(104, 1, true);
  view.setUint16(106, 1, true);
  d.indices.count = 6;
  d.buffer.byteLength = 108;
  d.topology.degeneratePolicy = "allow";
  const snapshot = await read(encode(d, bigger), bigger);
  assert.equal(snapshot.triangleCount, 2);
  assert.equal(snapshot.degenerateTriangleCount, 1);
  assert.deepEqual(snapshot.getTriangle(0), [0, 1, 2]);
  assert.deepEqual(snapshot.getTriangle(1), [0, 1, 1]);
});
for (const [path, change] of [
  [
    "sourceContract",
    (d) => {
      d.sourceContract.extra = true;
    },
  ],
  [
    "coordinates",
    (d) => {
      d.coordinates.extra = true;
    },
  ],
  [
    "algorithm",
    (d) => {
      d.algorithm.extra = true;
    },
  ],
  [
    "buffer",
    (d) => {
      d.buffer.extra = true;
    },
  ],
  [
    "layout",
    (d) => {
      d.attributes.position.extra = true;
    },
  ],
  [
    "topology",
    (d) => {
      d.topology.extra = true;
    },
  ],
  [
    "lifecycle",
    (d) => {
      d.lifecycle.extra = true;
    },
  ],
  [
    "bounds",
    (d) => {
      d.bounds.extra = true;
    },
  ],
])
  test(`unknown ${path} fields are rejected rather than dropped`, async () => {
    const [d, b] = fresh();
    change(d);
    await rejects(JSON.stringify(d), b, "shape");
  });
