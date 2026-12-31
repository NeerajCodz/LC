import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateTextureWorkingSet,
  type TextureWorkingSetInput,
} from "../../packages/compiler/src/texture-working-set.js";

// Synthetic declarations, not file metadata or a measured allocation.
const rectangular: TextureWorkingSetInput = {
  width: 9,
  height: 3,
  mipLevels: "full",
  encoding: "png",
  encodedBytes: 97,
  residentFormat: "rgba8",
  transcode: { status: "not-required", target: null },
  stagingCopies: [{ count: 1, bytesPerCopy: 136 }],
  decodeCopies: [{ count: 2, bytesPerCopy: 108 }],
};

test("a rectangular NPOT chain floors each axis and keeps the short axis at one", () => {
  const estimate = estimateTextureWorkingSet(rectangular);
  assert.deepEqual(estimate.levels, [
    { level: 0, width: 9, height: 3, estimatedBytes: 108 },
    { level: 1, width: 4, height: 1, estimatedBytes: 16 },
    { level: 2, width: 2, height: 1, estimatedBytes: 8 },
    { level: 3, width: 1, height: 1, estimatedBytes: 4 },
  ]);
  assert.equal(estimate.estimatedResidentBytes, 136);
  assert.equal(estimate.encoding, "png");
  assert.equal(estimate.encodedBytes, 97);
  assert.equal(estimate.residentFormat, "rgba8");
  assert.deepEqual(estimate.transcode, {
    status: "not-required",
    target: null,
  });
  assert.deepEqual(estimate.staging, {
    groups: [{ count: 1, bytesPerCopy: 136, estimatedBytes: 136 }],
    count: 1,
    estimatedBytes: 136,
  });
  assert.deepEqual(estimate.decode, {
    groups: [{ count: 2, bytesPerCopy: 108, estimatedBytes: 216 }],
    count: 2,
    estimatedBytes: 216,
  });
  assert.equal(estimate.actualResidency, "not-measured");
});

test("one RGBA16F level uses eight bytes per texel regardless of the encoded size", () => {
  const input: TextureWorkingSetInput = {
    width: 5,
    height: 3,
    mipLevels: 1,
    encoding: "openexr",
    encodedBytes: 371,
    residentFormat: "rgba16f",
    transcode: { status: "not-required", target: null },
    stagingCopies: [{ count: 1, bytesPerCopy: 120 }],
    decodeCopies: [{ count: 0, bytesPerCopy: "unknown" }],
  };
  const estimate = estimateTextureWorkingSet(input);
  assert.deepEqual(estimate.levels, [
    { level: 0, width: 5, height: 3, estimatedBytes: 120 },
  ]);
  assert.equal(estimate.estimatedResidentBytes, 120);
  assert.equal(estimate.encodedBytes, 371);
  assert.equal(estimate.decode.estimatedBytes, 0);

  const withoutEncodedSize = estimateTextureWorkingSet({
    ...input,
    encodedBytes: "unknown",
  });
  assert.equal(withoutEncodedSize.encodedBytes, "unknown");
  assert.equal(withoutEncodedSize.estimatedResidentBytes, 120);
  assert.equal(withoutEncodedSize.staging.estimatedBytes, 120);
});

test("4 × 4 layouts round both axes up to blocks and keep whole blocks at the tail", () => {
  const input = {
    width: 9,
    height: 5,
    mipLevels: "full",
    encoding: "ktx2",
    encodedBytes: 176,
    transcode: { status: "not-required", target: null },
    stagingCopies: [],
    decodeCopies: [{ count: 1, bytesPerCopy: 180 }],
  } satisfies Omit<TextureWorkingSetInput, "residentFormat">;
  const eight = estimateTextureWorkingSet({
    ...input,
    residentFormat: "block-4x4-8-byte",
  });
  assert.deepEqual(eight.levels, [
    { level: 0, width: 9, height: 5, estimatedBytes: 48 },
    { level: 1, width: 4, height: 2, estimatedBytes: 8 },
    { level: 2, width: 2, height: 1, estimatedBytes: 8 },
    { level: 3, width: 1, height: 1, estimatedBytes: 8 },
  ]);
  assert.equal(eight.estimatedResidentBytes, 72);
  assert.deepEqual(eight.staging, { groups: [], count: 0, estimatedBytes: 0 });

  const sixteen = estimateTextureWorkingSet({
    ...input,
    residentFormat: "block-4x4-16-byte",
  });
  assert.deepEqual(
    sixteen.levels.map((level) => level.estimatedBytes),
    [96, 16, 16, 16],
  );
  assert.equal(sixteen.estimatedResidentBytes, 144);
});

test("an unresolved layout leaves bytes unknown without discarding geometry or known decode copies", () => {
  const estimate = estimateTextureWorkingSet({
    width: 3,
    height: 9,
    mipLevels: 2,
    encoding: "ktx2/uastc",
    encodedBytes: 169,
    residentFormat: "unknown-transcode",
    transcode: { status: "unresolved", target: null },
    stagingCopies: [{ count: 1, bytesPerCopy: "unknown" }],
    decodeCopies: [{ count: 2, bytesPerCopy: 108 }],
  });
  assert.deepEqual(estimate.levels, [
    { level: 0, width: 3, height: 9, estimatedBytes: "unknown" },
    { level: 1, width: 1, height: 4, estimatedBytes: "unknown" },
  ]);
  assert.equal(estimate.encodedBytes, 169);
  assert.equal(estimate.estimatedResidentBytes, "unknown");
  assert.deepEqual(estimate.staging, {
    groups: [{ count: 1, bytesPerCopy: "unknown", estimatedBytes: "unknown" }],
    count: 1,
    estimatedBytes: "unknown",
  });
  assert.deepEqual(estimate.decode, {
    groups: [{ count: 2, bytesPerCopy: 108, estimatedBytes: 216 }],
    count: 2,
    estimatedBytes: 216,
  });
  assert.equal(estimate.actualResidency, "not-measured");
});

test("unknown decode copies cannot erase known staging or resident estimates", () => {
  const estimate = estimateTextureWorkingSet({
    ...rectangular,
    decodeCopies: [
      { count: 1, bytesPerCopy: 4 },
      { count: "unknown", bytesPerCopy: 108 },
    ],
  });
  assert.deepEqual(estimate.decode, {
    groups: [
      { count: 1, bytesPerCopy: 4, estimatedBytes: 4 },
      { count: "unknown", bytesPerCopy: 108, estimatedBytes: "unknown" },
    ],
    count: "unknown",
    estimatedBytes: "unknown",
  });
  assert.equal(estimate.estimatedResidentBytes, 136);
  assert.equal(estimate.staging.estimatedBytes, 136);
});

test("staging accounts for concurrent copies with unequal payloads", () => {
  const estimate = estimateTextureWorkingSet({
    ...rectangular,
    stagingCopies: [
      { count: 1, bytesPerCopy: 180 },
      { count: 1, bytesPerCopy: 32 },
      { count: 1, bytesPerCopy: 8 },
    ],
  });

  assert.deepEqual(estimate.staging, {
    groups: [
      { count: 1, bytesPerCopy: 180, estimatedBytes: 180 },
      { count: 1, bytesPerCopy: 32, estimatedBytes: 32 },
      { count: 1, bytesPerCopy: 8, estimatedBytes: 8 },
    ],
    count: 3,
    estimatedBytes: 220,
  });
});

test("a zero-byte group preserves an unknown count without obscuring known bytes", () => {
  const estimate = estimateTextureWorkingSet({
    ...rectangular,
    decodeCopies: [
      { count: "unknown", bytesPerCopy: 0 },
      { count: 2, bytesPerCopy: 108 },
    ],
  });

  assert.deepEqual(estimate.decode, {
    groups: [
      { count: "unknown", bytesPerCopy: 0, estimatedBytes: 0 },
      { count: 2, bytesPerCopy: 108, estimatedBytes: 216 },
    ],
    count: "unknown",
    estimatedBytes: 216,
  });
});

test("the same block layout does not identify a transcode target or its support", () => {
  const input: Omit<TextureWorkingSetInput, "transcode"> = {
    ...rectangular,
    encoding: "ktx2/uastc",
    residentFormat: "block-4x4-16-byte",
  };
  const supported = estimateTextureWorkingSet({
    ...input,
    transcode: { status: "supported", target: "bc7-rgba-unorm" },
  });
  const unsupported = estimateTextureWorkingSet({
    ...input,
    transcode: { status: "unsupported", target: "astc-4x4-unorm" },
  });
  const unresolved = estimateTextureWorkingSet({
    ...input,
    transcode: { status: "unresolved", target: null },
  });

  assert.deepEqual(supported.transcode, {
    status: "supported",
    target: "bc7-rgba-unorm",
  });
  assert.deepEqual(unsupported.transcode, {
    status: "unsupported",
    target: "astc-4x4-unorm",
  });
  assert.deepEqual(unresolved.transcode, {
    status: "unresolved",
    target: null,
  });
  assert.equal(supported.estimatedResidentBytes, 96);
  assert.equal(unsupported.estimatedResidentBytes, 96);
  assert.equal(unresolved.estimatedResidentBytes, 96);
  assert.equal(unsupported.actualResidency, "not-measured");
});

test("a resident format array is not coerced into a known layout", () => {
  const residentFormat = [
    "rgba8",
  ] as unknown as TextureWorkingSetInput["residentFormat"];
  assert.throws(
    () => estimateTextureWorkingSet({ ...rectangular, residentFormat }),
    {
      name: "RangeError",
      message: /residentFormat/,
    },
  );
});

test("the copy declaration group bound accepts 1,024 groups but rejects a larger stage", () => {
  const copy = { count: 1, bytesPerCopy: 8 };
  const decodeCopies = new Array<typeof copy>(1_024).fill(copy);
  const estimate = estimateTextureWorkingSet({ ...rectangular, decodeCopies });
  assert.equal(estimate.decode.count, 1_024);
  assert.equal(estimate.decode.estimatedBytes, 8_192);

  decodeCopies.push(copy);
  assert.throws(
    () => estimateTextureWorkingSet({ ...rectangular, decodeCopies }),
    {
      name: "RangeError",
      message: /decodeCopies/,
    },
  );
});

test("invalid dimensions, mip counts, formats, byte declarations and copy arithmetic are rejected", () => {
  const invalid: [Partial<TextureWorkingSetInput>, RegExp][] = [
    [{ width: 0 }, /width/],
    [{ height: 2.5 }, /height/],
    [{ width: 65_537 }, /width/],
    [{ height: Number.POSITIVE_INFINITY }, /height/],
    [{ mipLevels: 0 }, /mipLevels/],
    [{ mipLevels: 5 }, /mipLevels/],
    [{ encoding: " " }, /encoding/],
    [
      {
        residentFormat:
          "block-4x4-12-byte" as TextureWorkingSetInput["residentFormat"],
      },
      /residentFormat/,
    ],
    [{ encodedBytes: -1 }, /encodedBytes/],
    [{ encodedBytes: 3.5 }, /encodedBytes/],
    [{ encodedBytes: Number.MAX_SAFE_INTEGER + 1 }, /encodedBytes/],
    [{ transcode: { status: "supported", target: " " } }, /transcode\.target/],
    [
      {
        transcode: {
          status: "unresolved",
          target: "bc7-rgba-unorm",
        } as unknown as TextureWorkingSetInput["transcode"],
      },
      /transcode\.target/,
    ],
    [
      { stagingCopies: [{ count: -1, bytesPerCopy: "unknown" }] },
      /stagingCopies\[0\]\.count/,
    ],
    [
      { decodeCopies: [{ count: "unknown", bytesPerCopy: Number.NaN }] },
      /decodeCopies\[0\]\.bytesPerCopy/,
    ],
    [
      { stagingCopies: [{ count: 2, bytesPerCopy: Number.MAX_SAFE_INTEGER }] },
      /stagingCopies\[0\] estimate/,
    ],
    [
      {
        stagingCopies: [
          { count: Number.MAX_SAFE_INTEGER, bytesPerCopy: 0 },
          { count: 1, bytesPerCopy: 0 },
        ],
      },
      /stagingCopies count/,
    ],
    [
      {
        decodeCopies: [
          { count: "unknown", bytesPerCopy: 8 },
          { count: 1, bytesPerCopy: Number.MAX_SAFE_INTEGER },
          { count: 1, bytesPerCopy: 1 },
        ],
      },
      /decodeCopies estimate/,
    ],
  ];

  for (const [change, message] of invalid) {
    assert.throws(
      () => estimateTextureWorkingSet({ ...rectangular, ...change }),
      {
        name: "RangeError",
        message,
      },
    );
  }
});
