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

// Keep these exact JSON tokens intact between both parsers. Passing objects via
// JSON.stringify would erase the decimal/exponent spelling under review.
const rawNumberCases = [
  ["vertexCount", "3", ["3.0", "3e0", "3.0000000000000001"], true],
  ["count", "3", ["3.0", "3e0"], true],
  ["components", "3", ["3.0", "3e0"], true],
  ["components", "2", ["2.0", "2e0"], true],
  ["components", "1", ["1.0", "1e0"], true],
  ["pr", "581", ["581.0", "5.81e2"], true],
  ["version", "1", ["1.0", "1e0"], true],
  ["byteLength", "102", ["102.0", "1.02e2"], true],
  ["byteOffset", "0", ["0.0", "-0.0", "0e0"], true],
  ["byteStride", "32", ["32.0", "3.2e1"], true],
  [
    "vertexCount",
    "3",
    [
      "3.5",
      "true",
      '"3"',
      "null",
      "1e309",
      "9007199254740990",
      "9007199254740991",
      "9007199254740991.0",
      "9007199254740992",
      "9007199254740992.0",
      "9007199254740993",
      "9.007199254740993e15",
    ],
    false,
  ],
  [
    "count",
    "3",
    ["3.5", "true", "9007199254740991", "9007199254740992", "9007199254740993"],
    false,
  ],
  [
    "components",
    "3",
    ["3.5", "true", "9007199254740991", "9007199254740992", "9007199254740993"],
    false,
  ],
];
for (const [key, original, tokens, accepted] of rawNumberCases) {
  for (const token of tokens)
    test(`raw JSON ${key}=${token} ${accepted ? "accepted" : "rejected"} consistently`, () => {
      const originalText = JSON.stringify({
        descriptor: fixture,
        payload: payload.toString("hex"),
      });
      const needle = `"${key}":${original}`;
      assert.ok(originalText.includes(needle));
      const raw = originalText.replace(needle, `"${key}":${token}`);
      assert.notEqual(raw, originalText);
      const decoded = JSON.parse(raw);
      const p = spawnSync(
        "python",
        [fileURLToPath(new URL("./reader.py", import.meta.url))],
        { input: raw, encoding: "utf8" },
      );
      assert.equal(p.error, undefined);
      const py = JSON.parse(p.stdout);
      if (accepted) {
        const node = readSnapshot(
          decoded.descriptor,
          Buffer.from(decoded.payload, "hex"),
        );
        assert.equal(p.status, 0, py.error);
        assert.deepEqual(node, py.snapshot);
      } else {
        assert.throws(
          () =>
            readSnapshot(
              decoded.descriptor,
              Buffer.from(decoded.payload, "hex"),
            ),
          /invalid /,
        );
        assert.equal(p.status, 1);
        assert.match(py.error, /invalid /);
      }
    });
}

// Geometry bounds are finite numbers, not safe-integer layout fields. Raw integer
// spellings must round to binary64 just like decimal/exponent spellings.
const largeBoundCases = [
  ["exact integer", "18014398509481984", true],
  ["exact decimal", "18014398509481984.0", true],
  ["exact exponent", "1.8014398509481984e16", true],
  ["lower midpoint rounds to bound", "18014398509481983", true],
  ["upper neighbor rounds to bound", "18014398509481985", true],
  ["upper midpoint rounds to bound", "18014398509481986", true],
  ["exact lower binary64 neighbor", "18014398509481982", false],
  ["rounds to upper binary64 neighbor", "18014398509481987", false],
  ["exact upper binary64 neighbor", "18014398509481988", false],
  ["exponent overflow", "1e309", false],
  ["integer overflow", "9".repeat(400), false],
];
for (const sign of [1, -1]) {
  const side = sign > 0 ? "max" : "min";
  for (const [name, magnitude, accepted] of largeBoundCases)
    test(`raw JSON ${side} large bound: ${name}`, () => {
      const d = structuredClone(fixture),
        b = Buffer.from(payload);
      const coordinate = sign * 2 ** 54;
      b.writeFloatLE(coordinate, 32);
      d.bounds[side][0] = coordinate;
      if (sign < 0) {
        d.bounds.max[0] = 0;
        // Reflection of one coordinate flips winding; keep the synthetic
        // triangle's original +Z normals and CCW policy valid.
        b.writeUInt16LE(2, 98);
        b.writeUInt16LE(1, 100);
      }
      d.buffer.sha256 = sha(b);
      const original = JSON.stringify({
        descriptor: d,
        payload: b.toString("hex"),
      });
      const needle = `"${side}":[${coordinate},`;
      assert.ok(original.includes(needle));
      const raw = original.replace(
        needle,
        `"${side}":[${sign < 0 ? "-" : ""}${magnitude},`,
      );
      const decoded = JSON.parse(raw);
      const p = spawnSync(
        "python",
        [fileURLToPath(new URL("./reader.py", import.meta.url))],
        { input: raw, encoding: "utf8" },
      );
      assert.equal(p.error, undefined);
      const py = JSON.parse(p.stdout);
      if (accepted) {
        const node = readSnapshot(decoded.descriptor, b);
        assert.equal(node.positions[1][0], coordinate);
        assert.equal(p.status, 0, py.error);
        assert.deepEqual(node, py.snapshot);
      } else {
        assert.throws(
          () => readSnapshot(decoded.descriptor, b),
          /invalid bounds/,
        );
        assert.equal(p.status, 1);
        assert.match(py.error, /invalid bounds/);
      }
    });
}

// Values in these fields must still be bounded safe integers after parsing.
// Large bounds being valid must not allow large counts/offsets/strides.
for (const [key, original, tokens] of [
  [
    "byteOffset",
    "0",
    [
      "false",
      "0.5",
      "9007199254740991",
      "9007199254740992",
      "9007199254740993",
      "1e309",
      "-1e309",
    ],
  ],
  [
    "byteStride",
    "32",
    [
      "true",
      "32.5",
      "9007199254740991",
      "9007199254740992",
      "9007199254740993",
      "1e309",
      "-1e309",
    ],
  ],
  ["pr", "581", ["true", "1e309"]],
  ["version", "1", ["true", "1e309"]],
  ["byteLength", "102", ["true", "1e309"]],
]) {
  for (const token of tokens)
    test(`raw JSON ${key}=${token} remains invalid after numeric normalization`, () => {
      const originalText = JSON.stringify({
        descriptor: fixture,
        payload: payload.toString("hex"),
      });
      const needle = `"${key}":${original}`;
      assert.ok(originalText.includes(needle));
      const raw = originalText.replace(needle, `"${key}":${token}`);
      const decoded = JSON.parse(raw);
      assert.throws(
        () => readSnapshot(decoded.descriptor, payload),
        /invalid /,
      );
      const p = spawnSync(
        "python",
        [fileURLToPath(new URL("./reader.py", import.meta.url))],
        { input: raw, encoding: "utf8" },
      );
      assert.equal(p.error, undefined);
      assert.equal(p.status, 1);
      assert.match(JSON.parse(p.stdout).error, /invalid /);
    });
}

for (const [name, needle, replacement, accepted] of [
  [
    "matrix integer negative zero",
    '"sourceToLocal":[1,0,',
    '"sourceToLocal":[1,-0,',
    true,
  ],
  [
    "matrix underflow",
    '"sourceToLocal":[1,0,',
    '"sourceToLocal":[1,-1e-999,',
    true,
  ],
  [
    "matrix boolean one",
    '"sourceToLocal":[1,0,',
    '"sourceToLocal":[true,0,',
    false,
  ],
  [
    "matrix boolean zero",
    '"sourceToLocal":[1,0,',
    '"sourceToLocal":[1,false,',
    false,
  ],
  ["bound boolean one", '"max":[1,1,0]', '"max":[true,1,0]', false],
  ["bound boolean zero", '"min":[0,0,0]', '"min":[false,0,0]', false],
]) {
  test(`raw JSON ${name}`, () => {
    const original = JSON.stringify({
      descriptor: fixture,
      payload: payload.toString("hex"),
    });
    assert.ok(original.includes(needle));
    const raw = original.replace(needle, replacement);
    const decoded = JSON.parse(raw);
    const p = spawnSync(
      "python",
      [fileURLToPath(new URL("./reader.py", import.meta.url))],
      { input: raw, encoding: "utf8" },
    );
    assert.equal(p.error, undefined);
    const py = JSON.parse(p.stdout);
    if (accepted) {
      const node = readSnapshot(decoded.descriptor, payload);
      assert.equal(p.status, 0, py.error);
      assert.deepEqual(node, py.snapshot);
    } else {
      assert.throws(
        () => readSnapshot(decoded.descriptor, payload),
        /invalid /,
      );
      assert.equal(p.status, 1);
      assert.match(py.error, /invalid /);
    }
  });
}
