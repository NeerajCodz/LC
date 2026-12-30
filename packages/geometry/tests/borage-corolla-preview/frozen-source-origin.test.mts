import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { Session } from "node:inspector/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = process.env.BORAGE_FROZEN_CHECKOUT ??
  fileURLToPath(new URL("../../../../", import.meta.url));
const { sha256 } = JSON.parse(
  readFileSync(new URL("frozen-sources.json", import.meta.url), "utf8"),
);

test("the oracle evaluates the selected checkout's source graph, not the runner's aliases", async () => {
  // Observe scripts compiled by V8, independently of the oracle's resolver.
  const parsed = new Set<string>();
  const session = new Session();
  session.connect();
  try {
    session.on("Debugger.scriptParsed", ({ params: { url } }) => {
      if (url.startsWith("file:")) parsed.add(new URL(url).pathname);
    });
    await session.post("Debugger.enable");
    const { oracle } = await import("./oracle.mjs");
    oracle("overview", 0.5);
  } finally {
    session.disconnect();
  }

  for (const source of Object.keys(sha256)) {
    const expected = pathToFileURL(realpathSync(join(root, source))).pathname;
    assert.deepEqual(
      [...parsed].filter((path) => path.endsWith(`/${source}`)),
      [expected],
      source,
    );
  }
});
