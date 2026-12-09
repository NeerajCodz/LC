import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readSnapshot } from "./reader.mjs";
const fixture = JSON.parse(
  readFileSync(new URL("./binary-layout-fixture.json", import.meta.url)),
);
const payload = readFileSync(new URL("./mesh.bin", import.meta.url));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const python = (d, b) => {
  const p = spawnSync(
    "python",
    [fileURLToPath(new URL("./reader.py", import.meta.url))],
    {
      input: JSON.stringify({ descriptor: d, payload: b.toString("hex") }),
      encoding: "utf8",
    },
  );
  assert.equal(p.error, undefined);
  assert.ok([0, 1].includes(p.status), p.stderr);
  return { status: p.status, ...JSON.parse(p.stdout) };
};
const cases = [
  [
    "schema",
    (d) => {
      d.schema = "v99";
    },
  ],
  [
    "legacy field",
    (d) => {
      d.authoringCallback = "discard me";
    },
  ],
  [
    "ambiguous axes",
    (d) => {
      d.coordinates.front = "+Y";
    },
  ],
  [
    "unknown scale",
    (d) => {
      d.coordinates.units = null;
    },
  ],
  [
    "matrix storage",
    (d) => {
      d.coordinates.matrixStorage = "row-major";
    },
  ],
  [
    "unimplemented transform",
    (d) => {
      d.coordinates.sourceToLocal[0] = -1;
    },
  ],
  [
    "unsafe count",
    (d) => {
      d.vertexCount = 2 ** 54;
    },
  ],
  [
    "count mismatch",
    (d) => {
      d.attributes.position.count = 2;
    },
  ],
  [
    "short stride",
    (d) => {
      d.attributes.position.byteStride = 8;
    },
  ],
  [
    "negative offset",
    (d) => {
      d.attributes.position.byteOffset = -4;
    },
  ],
  [
    "unaligned offset",
    (d) => {
      d.attributes.position.byteOffset = 1;
    },
  ],
  [
    "overlapping attribute",
    (d) => {
      d.attributes.normal.byteOffset = 0;
    },
  ],
  [
    "unsupported type",
    (d) => {
      d.indices.type = "uint64";
    },
  ],
  ["truncation", (d, b) => b.subarray(0, -1), false],
  [
    "hash mismatch",
    (d, b) => {
      b[0] ^= 1;
    },
    false,
  ],
  [
    "nonfinite position",
    (d, b) => {
      b.writeFloatLE(NaN, 0);
    },
  ],
  [
    "nonfinite uv",
    (d, b) => {
      b.writeFloatLE(Infinity, 24);
    },
  ],
  [
    "invalid normal",
    (d, b) => {
      b.writeFloatLE(0, 20);
    },
  ],
  [
    "out of range index",
    (d, b) => {
      b.writeUInt16LE(3, 96);
    },
  ],
  [
    "undeclared degeneracy",
    (d, b) => {
      b.writeUInt16LE(0, 98);
    },
  ],
  [
    "geometric degeneracy",
    (d, b) => {
      b.writeFloatLE(0, 68);
    },
  ],
  [
    "winding mismatch",
    (d, b) => {
      b.writeUInt16LE(2, 98);
      b.writeUInt16LE(1, 100);
    },
  ],
  [
    "bounds mismatch",
    (d) => {
      d.bounds.max[0] = 2;
    },
  ],
  [
    "mislabeled lifecycle",
    (d) => {
      d.lifecycle.kind = "geometry-cache";
    },
  ],
  [
    "unknown nested field",
    (d) => {
      d.attributes.position.precision = "guess";
    },
  ],
];
test("independent readers decode identical IDs, counts, coordinates and content", () => {
  const node = readSnapshot(fixture, payload);
  const py = python(fixture, payload);
  assert.equal(py.status, 0);
  assert.deepEqual(node, py.snapshot);
  assert.equal(node.organId, "o-21");
  assert.equal(node.vertexCount, 3);
  assert.deepEqual(node.positions, [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
  ]);
  assert.deepEqual(node.indices, [0, 1, 2]);
  assert.equal(node.payloadSha256, sha(payload));
});
for (const [name, mutate, rehash = true] of cases)
  test(`both reject ${name}`, () => {
    const d = structuredClone(fixture);
    let b = Buffer.from(payload);
    const changed = mutate(d, b);
    if (Buffer.isBuffer(changed)) b = changed;
    if (rehash) d.buffer.sha256 = sha(b);
    assert.throws(() => readSnapshot(d, b), /invalid /);
    const py = python(d, b);
    assert.equal(py.status, 1);
    assert.match(py.error, /invalid /);
  });
test("declared degenerate allowance is explicit and survives both readers", () => {
  const d = structuredClone(fixture),
    b = Buffer.from(payload);
  d.topology.degeneratePolicy = "allow";
  b.writeUInt16LE(0, 98);
  d.buffer.sha256 = sha(b);
  const n = readSnapshot(d, b);
  const p = python(d, b);
  assert.equal(p.status, 0);
  assert.deepEqual(n, p.snapshot);
  assert.equal(n.degenerateTriangles, 1);
});
