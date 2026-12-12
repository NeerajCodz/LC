// This source-only legacy-raw oracle runs in a DIFFERENT process from the
// emitted consumer. No legacy source is copied into that consumer or traced graph.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const pinned =
  "d5ace314791867e7f82b1cf489d1fad7708a0f7cf8bae09594cdc7d831e92b14";
const noise = new URL("./noise.ts", import.meta.url);
assert.equal(
  createHash("sha256").update(readFileSync(noise)).digest("hex"),
  pinned,
);
const { hashString, seededRandom } = await import(noise.href);
const fixture = JSON.parse(
  readFileSync(new URL("./vectors.json", import.meta.url), "utf8"),
);
const vectors = fixture.vectors.map(({ input, seed, uint32 }) => {
  const actualSeed = hashString(input);
  const random = seededRandom(actualSeed);
  const numbers = uint32.map(() => random() * 2 ** 32);
  assert.equal(actualSeed, seed);
  assert.ok(numbers.every(Number.isInteger));
  assert.deepEqual(numbers, uint32);
  return { input, seed, uint32: numbers };
});
assert.equal(vectors.length, 3);
process.stdout.write(
  JSON.stringify({ algorithm: "legacy-raw", sourceSha256: pinned, vectors }) +
    "\n",
);
