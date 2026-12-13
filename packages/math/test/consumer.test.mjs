import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const entries = ["index.mts", "legacy-seed.mts"];

async function consume(injectedEntry) {
  const directory = await mkdtemp(join(tmpdir(), "lc-math-consumer-"));
  try {
    for (const entry of entries) {
      const source = await readFile(
        new URL(`../src/${entry}`, import.meta.url),
        "utf8",
      );
      const prefix = injectedEntry === entry ? 'import "three";\n' : "";
      await writeFile(join(directory, entry), prefix + source);
    }
    return spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
      import assert from 'node:assert/strict';
      const entries = ${JSON.stringify(entries)}.map(name => new URL(name, import.meta.url).href);
      const { registerHooks } = await import('node:module');
      const trace = [];
      registerHooks({ resolve(specifier, context, next) {
        if (context.parentURL !== import.meta.url || !entries.includes(specifier)) {
          throw new Error('unexpected dependency: ' + specifier);
        }
        const result = next(specifier, context);
        trace.push(result.url);
        return result;
      } });
      assert.equal(typeof window, 'undefined');
      assert.equal(typeof document, 'undefined');
      const { createSyntheticTransform } = await import(entries[0]);
      const tx = createSyntheticTransform(
        { handedness: 'right', up: '+Y', front: '+Z', units: 'm', calibration: 'synthetic-not-measured' },
        [1,0,0,0,0,1,0,0,0,0,1,0,1,2,3,1],
      );
      assert.deepEqual(tx.point([4,5,6]), [5,7,9]);
      assert.deepEqual(tx.vector([4,5,6]), [4,5,6]);
      const { hashLegacySeedV1, createLegacySeedStreamV1 } = await import(entries[1]);
      const seed = hashLegacySeedV1('petal');
      assert.equal(seed, 2987140979);
      const stream = createLegacySeedStreamV1(seed);
      assert.equal(stream.next(), 2889540991 / 0x100000000);
      stream.reset();
      assert.equal(stream.next(), 2889540991 / 0x100000000);
      assert.deepEqual(trace, entries);
      process.stdout.write(JSON.stringify({ resolvedModules: trace.length, dependencies: 0 }));
    `,
      ],
      {
        cwd: directory,
        encoding: "utf8",
        env: { ...process.env, NODE_PATH: "", NODE_OPTIONS: "" },
        timeout: 10000,
      },
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("fresh Node consumer imports and evaluates only the two actual Math sources", async () => {
  const result = await consume();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    resolvedModules: 2,
    dependencies: 0,
  });
});

for (const entry of entries) {
  test(`consumer rejects a renderer import injected into ${entry}`, async () => {
    const result = await consume(entry);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /unexpected dependency: three/);
  });
}
