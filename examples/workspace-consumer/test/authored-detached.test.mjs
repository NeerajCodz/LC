import assert from "node:assert/strict";
import { test } from "node:test";
import { runDetached } from "../../../tests/evidence/tickets/CORE-004/verify.mjs";

test("exact emitted private scene entry executes in two detached Node processes", () => {
  const result = runDetached();
  assert.equal(result.originalSummary.schemaVersion, 1);
  assert.equal(result.migratedSummary.schemaVersion, 2);
  assert.equal(result.bytesEqual, true);
  assert.deepEqual(result.seed.order, ["fan", "stem"]);
  assert.deepEqual(result.seed.reversedInputOrder, result.seed.order);
  assert.equal(result.detachedRepeat.exact, true);
  assert.equal(result.detachedRepeat.processCount, 2);
  assert.equal(result.trace.loaded.length, 3);
  assert.deepEqual(result.trace.plantedBlocked, [
    { from: "planted-renderer.mjs", specifier: "three" },
  ]);
  assert.equal(result.malformed.length, 10);
  assert.ok(
    result.malformed.every(
      ({ read, migrated }) =>
        read.usableResult === false && migrated.usableResult === false,
    ),
  );
});
