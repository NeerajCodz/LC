import assert from "node:assert/strict";
import { test } from "node:test";
import * as math from "../src/legacy-seed.mts";

const uint32Size = 0x1_0000_0000;

// Synthetic inputs; expected words were obtained from the frozen V1
// lib/three/noise.ts at 6c3604f3b660f96d1cb708fa9261b44c0e8a78d5.
const keyedVectors = [
  ["", 2166136261, [2625274932, 2119670693, 3324411561]],
  ["petal", 2987140979, [2889540991, 3568887313, 3624796293]],
  ["🌱", 3224320254, [869759000, 3347916169, 983109867]],
  ["\u00e9", 1812687940, [1957460251, 470749600, 3662180557]],
  ["e\u0301", 2484688179, [2702371451, 1384830562, 2445564988]],
  ["\ud800", 75617567, [852386308, 154960622, 1473788009]],
  ["a\0b", 284404690, [3634526256, 3905554385, 1664437764]],
];

const zeroWords = [
  1144304738, 1416247, 958946056, 627933444, 2007157716, 2340967985, 2642484575,
  2787370982,
];

function drawWords(stream, count) {
  return Array.from({ length: count }, () => {
    const value = stream.next();
    assert.ok(value >= 0 && value < 1);
    return value * uint32Size;
  });
}

test("legacy v1 hash preserves unsigned UTF-16 code-unit results with no normalization", () => {
  assert.equal(typeof math.hashLegacySeedV1, "function");
  for (const [input, expected] of keyedVectors) {
    assert.equal(math.hashLegacySeedV1(input), expected, JSON.stringify(input));
  }
});

test("legacy v1 string-seeded draws match exact frozen binary fractions", () => {
  assert.equal(typeof math.createLegacySeedStreamV1, "function");
  for (const [input, , words] of keyedVectors) {
    const stream = math.createLegacySeedStreamV1(math.hashLegacySeedV1(input));
    assert.deepEqual(
      drawWords(stream, words.length),
      words,
      JSON.stringify(input),
    );
  }
});

test("numeric stream accepts zero, signed-bit boundary and max uint32 without truncating the output", () => {
  assert.equal(typeof math.createLegacySeedStreamV1, "function");
  for (const [seed, expected] of [
    [0, zeroWords],
    [-0, zeroWords],
    [1, [2693262067, 11749833, 2265367787, 4213581821]],
    [0x7fffffff, [1842962257, 546041740, 1654754255, 1702490205]],
    [0x80000000, [3524353788, 1924613307, 3365584844, 2199219949]],
    [0xfffffff0, [3752167504, 2844274112, 3535515030, 2468707445]],
    [0xffffffff, [3850105811, 813802916, 3073704848, 4054706436]],
  ]) {
    assert.deepEqual(
      drawWords(math.createLegacySeedStreamV1(seed), expected.length),
      expected,
    );
  }
});

test("split and interleaved consumption and one stream reset do not affect other streams", () => {
  assert.equal(typeof math.createLegacySeedStreamV1, "function");
  const first = math.createLegacySeedStreamV1(0);
  const second = math.createLegacySeedStreamV1(0);
  const different = math.createLegacySeedStreamV1(1);
  assert.deepEqual(drawWords(first, 2), zeroWords.slice(0, 2));
  assert.deepEqual(drawWords(second, 3), zeroWords.slice(0, 3));
  assert.equal(different.next(), 2693262067 / uint32Size);
  assert.deepEqual(drawWords(first, 6), zeroWords.slice(2));
  first.reset();
  first.reset();
  assert.deepEqual(drawWords(first, 8), zeroWords);
  assert.deepEqual(drawWords(second, 5), zeroWords.slice(3));
  assert.equal(different.next(), 11749833 / uint32Size);
  different.reset();
  assert.equal(different.next(), 2693262067 / uint32Size);
});

test("invalid inputs are rejected without coercion, getter access, or proxy traps", () => {
  assert.equal(typeof math.hashLegacySeedV1, "function");
  assert.equal(typeof math.createLegacySeedStreamV1, "function");
  let calls = 0;
  function unexpected() {
    calls++;
    throw new Error("coercion or inspection occurred");
  }
  const hostile = {
    [Symbol.toPrimitive]: unexpected,
    get length() {
      return unexpected();
    },
  };
  const proxy = new Proxy(
    {},
    { get: unexpected, getPrototypeOf: unexpected, ownKeys: unexpected },
  );
  const error = (message) => ({ name: "RangeError", message });

  for (const value of [
    undefined,
    null,
    true,
    42,
    42n,
    Symbol(),
    Object("petal"),
    hostile,
    proxy,
  ]) {
    assert.throws(
      () => math.hashLegacySeedV1(value),
      error("seedText: expected a primitive string"),
    );
  }
  for (const value of [
    undefined,
    null,
    true,
    "42",
    42n,
    Symbol(),
    Object(42),
    hostile,
    proxy,
    NaN,
    Infinity,
    -Infinity,
    1.25,
  ]) {
    assert.throws(
      () => math.createLegacySeedStreamV1(value),
      error("seed: expected an integer"),
    );
  }
  for (const value of [-1, 0x1_0000_0000, Number.MAX_SAFE_INTEGER, 2 ** 53]) {
    assert.throws(
      () => math.createLegacySeedStreamV1(value),
      error("seed: expected an unsigned 32-bit seed"),
    );
  }
  assert.equal(calls, 0);
});
