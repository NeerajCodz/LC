import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readSnapshot as nodeReference } from "./fixtures/oracles/reader.mjs";

const entry = process.env.LC_BINARY_PREVIEW_MODULE
  ? new URL(process.env.LC_BINARY_PREVIEW_MODULE, `file://${process.cwd()}/`)
  : new URL("../../src/binary/index.mts", import.meta.url);
const { readBinaryTriangleSnapshot: read, BinarySnapshotValidationError } =
  await import(entry.href);
const raw = readFileSync(
  new URL("./fixtures/triangle.json", import.meta.url),
  "utf8",
);
const bytes = readFileSync(new URL("./fixtures/triangle.bin", import.meta.url));
const pythonFile = fileURLToPath(
  new URL("./fixtures/oracles/reader.py", import.meta.url),
);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const python = (descriptor, payload = bytes) => {
  // Compose the envelope without reserializing descriptor numbers. All three paths see the same text.
  const result = spawnSync("python3", [pythonFile], {
    input: `{"descriptor":${descriptor},"payload":"${payload.toString("hex")}"}`,
    encoding: "utf8",
    timeout: 5000,
  });
  assert.ifError(result.error);
  assert.ok(result.status === 0 || result.status === 1, result.stderr);
  assert.equal(result.stderr, "");
  return { status: result.status, output: JSON.parse(result.stdout) };
};
const snapshotShape = (snapshot) => {
  const d = snapshot.descriptor;
  const vertices = Array.from({ length: d.vertexCount }, (_, i) =>
    snapshot.getVertex(i),
  );
  return {
    schema: d.schema,
    definitionId: d.definitionId,
    organId: d.organId,
    instanceId: d.instanceId,
    vertexCount: d.vertexCount,
    indexCount: d.indices.count,
    coordinates: d.coordinates,
    payloadSha256: d.buffer.sha256,
    positions: vertices.map((v) => v.position),
    normals: vertices.map((v) => v.normal),
    uv: vertices.map((v) => v.uv),
    indices: Array.from({ length: snapshot.triangleCount }, (_, i) =>
      snapshot.getTriangle(i),
    ).flat(),
    degenerateTriangles: snapshot.degenerateTriangleCount,
  };
};

// Exact #588 c22d89a9b544c5156c1bd2f69ae0b5e9a5f00a3c files, no local oracle edits.
test("reference files exactly match reviewed #588 pins; original synthetic payload remains unchanged", () => {
  for (const [file, expected] of [
    [
      "oracles/reader.mjs",
      "1c4b90f4fd9fec4c985dee9c98838bab271edea55e1c5aebe71a1b6ae88be596",
    ],
    [
      "oracles/reader.py",
      "956bb39a1af9d71602cbd30236ce5fbd49405453843091023edcf4ffdac58f1a",
    ],
    [
      "triangle.json",
      "f9cadcb3377cc3134a69183fdae1ffd67d0c0833b524ca34961a5feb8cdcaa21",
    ],
    [
      "triangle.bin",
      "5bd03472b38f8fa72287c39aa8b53852acc9bf223f63d5420008c44858bc6503",
    ],
  ])
    assert.equal(
      hash(readFileSync(new URL(`./fixtures/${file}`, import.meta.url))),
      expected,
      file,
    );
});

const cases = [
  ["unchanged triangle", raw, true],
  ...["3.0", "3e0", "0.3e1", "3.0000000000000001"].map((token) => [
    `integral count ${token}`,
    raw.replace('"vertexCount": 3', `"vertexCount": ${token}`),
    true,
  ]),
  ...[
    "true",
    '"3"',
    "null",
    "3.5",
    "1e999",
    "9007199254740991",
    "9007199254740992",
    "9007199254740993",
    "1e-999",
  ].map((token) => [
    `invalid count ${token}`,
    raw.replace('"vertexCount": 3', `"vertexCount": ${token}`),
    false,
  ]),
  [
    "decimal counts and components",
    raw
      .replaceAll('"count": 3', '"count": 3.0')
      .replaceAll('"components": 3', '"components": 3e0'),
    true,
  ],
  [
    "exponent layout",
    raw
      .replaceAll('"byteStride": 32', '"byteStride": 0.32e2')
      .replaceAll('"byteOffset": 0', '"byteOffset": -0e99'),
    true,
  ],
  [
    "metadata decimal integers",
    raw
      .replace('"pr": 581', '"pr": 581.0')
      .replace('"version": 1', '"version": 1e0')
      .replace('"byteLength": 102', '"byteLength": 102.0'),
    true,
  ],
  ["boolean metadata", raw.replace('"pr": 581', '"pr": true'), false],
  ["fractional version", raw.replace('"version": 1', '"version": 1.5'), false],
  [
    "fractional byteLength",
    raw.replace('"byteLength": 102', '"byteLength": 102.5'),
    false,
  ],
  [
    "boolean stride",
    raw.replaceAll('"byteStride": 32', '"byteStride": true'),
    false,
  ],
  [
    "fractional offset",
    raw.replace('"byteOffset": 0', '"byteOffset": 0.5'),
    false,
  ],
  [
    "unsupported unit",
    raw.replace('"units": "m"', '"units": "source-unit"'),
    false,
  ],
  [
    "unknown schema",
    raw.replace("lc-core002-draft-mesh/1", "lc-core002-draft-mesh/2"),
    false,
  ],
  [
    "unknown legacy field",
    raw.replace('"schema":', '"legacy":true,"schema":'),
    false,
  ],
];
for (const [name, text, accept] of cases)
  test(`raw-text runtime/Node/Python parity: ${name}`, async () => {
    const p = python(text);
    if (accept) {
      assert.equal(p.status, 0, p.output.error);
      const actual = snapshotShape(await read(text, bytes));
      assert.deepEqual(actual, nodeReference(JSON.parse(text), bytes));
      assert.deepEqual(actual, p.output.snapshot);
    } else {
      assert.equal(p.status, 1);
      assert.throws(() => nodeReference(JSON.parse(text), bytes));
      await assert.rejects(read(text, bytes), BinarySnapshotValidationError);
    }
  });

for (const [name, mutate] of [
  ["non-finite geometry", (view) => view.setFloat32(0, NaN, true)],
  ["out of range vertex", (view) => view.setUint16(100, 3, true)],
  [
    "winding reversal",
    (view) => {
      view.setUint16(98, 2, true);
      view.setUint16(100, 1, true);
    },
  ],
  ["undeclared degeneracy", (view) => view.setUint16(100, 1, true)],
])
  test(`semantic buffer rejection agrees across three readers: ${name}`, async () => {
    const payload = Buffer.from(bytes);
    mutate(
      new DataView(payload.buffer, payload.byteOffset, payload.byteLength),
    );
    const descriptor = JSON.parse(raw);
    descriptor.buffer.sha256 = hash(payload);
    const text = JSON.stringify(descriptor);
    assert.equal(python(text, payload).status, 1);
    assert.throws(() => nodeReference(descriptor, payload));
    await assert.rejects(read(text, payload), BinarySnapshotValidationError);
  });

// At each exactly representable power of two, binary64 spacing is asymmetric:
// the lower half-ULP is half the upper half-ULP. Literal limits below are
// independent of the readers, and BigInt preserves the raw integer tokens.
for (const [exponent, lowerHalfUlp, upperHalfUlp] of [
  [54, 1n, 2n],
  [60, 64n, 128n],
  [100, 70368744177664n, 140737488355328n],
]) {
  for (const sign of [1n, -1n]) {
    const exact = 2n ** BigInt(exponent);
    const value = Number(sign * exact);
    for (const [label, offset, accept] of [
      ["below lower midpoint", -lowerHalfUlp - 1n, false],
      ["lower midpoint rounds to even", -lowerHalfUlp, true],
      ["exact integer", 0n, true],
      ["integer one above exact", 1n, true],
      ["upper midpoint rounds to even", upperHalfUlp, true],
      ["above upper midpoint", upperHalfUlp + 1n, false],
    ]) {
      test(`binary64 bounds threshold ${sign} * 2^${exponent}: ${label}`, async () => {
        const payload = Buffer.from(bytes);
        payload.writeFloatLE(value, 32); // Vertex 1 x coordinate.
        if (sign < 0n) {
          // Reversing x flips winding; keep all incident normals consistent.
          for (const offset of [20, 52, 84]) payload.writeFloatLE(-1, offset);
        }
        const descriptor = JSON.parse(raw);
        descriptor.bounds.min[0] = Math.min(0, value);
        descriptor.bounds.max[0] = Math.max(0, value);
        descriptor.buffer.sha256 = hash(payload);
        const side = sign > 0n ? "max" : "min";
        descriptor.bounds[side][0] = "RAW_BOUND_TOKEN";
        const token = String(sign * (exact + offset));
        const text = JSON.stringify(descriptor).replace(
          '"RAW_BOUND_TOKEN"',
          token,
        );
        assert.ok(text.includes(`"${side}":[${token},`));
        const p = python(text, payload);
        if (accept) {
          // Assert runtime behavior independently before differential parity.
          const snapshot = await read(text, payload);
          assert.equal(snapshot.getVertex(1).position[0], value);
          assert.equal(snapshot.descriptor.bounds[side][0], value);
          const actual = snapshotShape(snapshot);
          assert.deepEqual(actual, nodeReference(JSON.parse(text), payload));
          assert.equal(p.status, 0, p.output.error);
          assert.deepEqual(actual, p.output.snapshot);
        } else {
          await assert.rejects(read(text, payload), { code: "bounds" });
          assert.throws(
            () => nodeReference(JSON.parse(text), payload),
            /invalid bounds/,
          );
          assert.equal(p.status, 1);
          assert.match(p.output.error, /invalid bounds/);
        }
      });
    }
  }
}

for (const token of ["-0", "-0e0", "-1e-999"]) {
  test(`raw signed-zero identity metadata preserves its sign: ${token}`, async () => {
    const text = raw.replace(
      '"sourceToLocal": [1, 0,',
      `"sourceToLocal": [1, ${token},`,
    );
    assert.notEqual(text, raw);
    const snapshot = await read(text, bytes);
    const n = nodeReference(JSON.parse(text), bytes);
    const p = python(text);
    assert.equal(p.status, 0, p.output.error);
    for (const coordinates of [
      snapshot.descriptor.coordinates,
      n.coordinates,
      p.output.snapshot.coordinates,
    ]) {
      assert.ok(Object.is(coordinates.sourceToLocal[1], -0));
    }
    assert.deepEqual(snapshotShape(snapshot), n);
    assert.deepEqual(n, p.output.snapshot);
  });
}

for (const [label, token] of [
  ["positive exponent overflow", "1e999"],
  ["negative exponent overflow", "-1e999"],
  ["4500-digit integer overflow", "9".repeat(4500)],
  ["smallest positive nonzero", "5e-324"],
  ["smallest negative nonzero", "-5e-324"],
  ["boolean is not a bound", "false"],
]) {
  test(`raw invalid bound remains rejected across all readers: ${label}`, async () => {
    const text = raw.replace('"min": [0, 0, 0]', `"min": [${token}, 0, 0]`);
    assert.notEqual(text, raw);
    await assert.rejects(read(text, bytes), BinarySnapshotValidationError);
    assert.throws(
      () => nodeReference(JSON.parse(text), bytes),
      /invalid bounds/,
    );
    const p = python(text);
    assert.equal(p.status, 1);
  });
}
