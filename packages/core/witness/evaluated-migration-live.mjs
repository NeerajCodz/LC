// Explicitly opt in. This driver is not part of the regular Node test discovery.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  EvaluatedTriangleSnapshotError,
  EVALUATED_TRIANGLES_V1 as V1,
  EVALUATED_TRIANGLES_V2 as V2,
  migrateEvaluatedTriangleSnapshot as migrate,
  readEvaluatedTriangleSnapshot as read,
} from "../src/evaluated-migration.ts";

if (process.argv.length > 3) {
  throw new Error("Usage: node evaluated-migration-live.mjs [python-executable]");
}
const executable =
  process.argv[2] ?? (process.platform === "win32" ? "python" : "python3");
const witness = fileURLToPath(
  new URL("./evaluated-migration-witness.py", import.meta.url),
);
function python(phase, input) {
  const result = spawnSync(executable, ["-I", "-B", witness, phase], {
    input,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      "Python witness " + phase + " failed (" + (result.signal ?? result.status) + ")",
    );
  }
  return result.stdout;
}

async function diagnostic(action) {
  try {
    await action();
  } catch (error) {
    if (!(error instanceof EvaluatedTriangleSnapshotError)) throw error;
    return error.code + ": " + error.path;
  }
  throw new Error("Invalid fixture unexpectedly passed the Node evaluator");
}

const source = JSON.parse(python("--emit-source"));
const descriptor = JSON.parse(source.descriptorJson);
const bytes = Buffer.from(source.bytesHex, "hex");
const live = await migrate(source.descriptorJson, bytes, V2);

const missingSchema = { ...descriptor };
delete missingSchema.schema;
const staleTarget = Buffer.from(live.bytes);
staleTarget[0] ^= 1;
const corrupted = Buffer.from(bytes);
corrupted.writeUInt16LE(descriptor.vertexCount, descriptor.indices.byteOffset);
const rehashed = {
  ...descriptor,
  buffer: {
    ...descriptor.buffer,
    sha256: createHash("sha256").update(corrupted).digest("hex"),
  },
};
const diagnostics = {
  "missing schema": await diagnostic(() =>
    read(JSON.stringify(missingSchema), bytes),
  ),
  "empty payload": await diagnostic(() =>
    read(source.descriptorJson, new Uint8Array()),
  ),
  "reverse over stale target": await diagnostic(() =>
    migrate(live.descriptorJson, staleTarget, V1),
  ),
  "stale payload": await diagnostic(() => read(source.descriptorJson, corrupted)),
  "same malformed payload with fresh digest": await diagnostic(() =>
    read(JSON.stringify(rehashed), corrupted),
  ),
};

// Ship only the actual migration return to Python. There is no Node-side target
// fixture, and no fallback to the Python-only handbuilt target in live mode.
const report = python(
  "--check-live",
  JSON.stringify({
    descriptorJson: live.descriptorJson,
    bytesHex: Buffer.from(live.bytes).toString("hex"),
    migration: live.migration,
    diagnostics,
  }),
);
process.stdout.write(report);
