import { once } from "node:events";
import { createLocalObjectStore } from "../../packages/registry/src/local-object-store.js";

const [root, sha256, encoded] = process.argv.slice(2);
const bytes = Buffer.from(encoded, "base64");
const byteLength = bytes.byteLength;
const store = await createLocalObjectStore({
  root,
  maxObjectBytes: byteLength,
});

const start = once(process, "message");
process.send!("ready");
await start;
await store.put({ sha256, byteLength }, bytes);
process.disconnect?.();
