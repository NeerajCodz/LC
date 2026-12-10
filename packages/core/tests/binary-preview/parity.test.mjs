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

test("reference files exactly match reviewed #588 pins; original synthetic payload remains unchanged", () => {
  for (const [file, expected] of [
    [
      "oracles/reader.mjs",
      "1c4b90f4fd9fec4c985dee9c98838bab271edea55e1c5aebe71a1b6ae88be596",
    ],
    [
      "oracles/reader.py",
      "12e935ce96cfcacf1cdd39b678ef1bcd6a35b0e0225791dbdd8bf00a0c431e20",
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
