import assert from "node:assert/strict";
import { once } from "node:events";
import { openLocalReleasePointer } from "../../packages/registry/src/local-release-pointer.js";
import type { LocalReleaseIdentity } from "../../packages/registry/src/local-release-transaction.js";

const [root, expectedJson, nextJson] = process.argv.slice(2);
const expected: LocalReleaseIdentity = JSON.parse(expectedJson);
const next: LocalReleaseIdentity = JSON.parse(nextJson);
const pointer = openLocalReleasePointer({ root });
let swapped: boolean;
try {
  const start = once(process, "message");
  process.send!("ready");
  const [message] = await start;
  assert.equal(message, "swap");
  swapped = await pointer.compareAndSwap(expected, next);
} finally {
  pointer.close();
}
process.send!(swapped);
process.disconnect?.();
