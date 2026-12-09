import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

async function consume(prefix = "") {
  const directory = await mkdtemp(join(tmpdir(), "lc-math-consumer-"));
  try {
    const source = await readFile(
      new URL("../src/index.mts", import.meta.url),
      "utf8",
    );
    await writeFile(join(directory, "index.mts"), prefix + source);
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
      import assert from 'node:assert/strict';
      import { registerHooks } from 'node:module';
      import { pathToFileURL } from 'node:url';
      const entry = pathToFileURL(process.cwd() + '/index.mts').href;
      const trace=[];
      registerHooks({resolve(specifier, context, next) {
        if (specifier!==entry) throw new Error('unexpected dependency: '+specifier);
        const result=next(specifier,context);trace.push(result.url);return result;
      }});
      assert.equal(typeof window, 'undefined');
      assert.equal(typeof document, 'undefined');
      const {createSyntheticTransform}=await import(entry);
      const tx=createSyntheticTransform({handedness:'right',up:'+Y',front:'+Z',units:'m',calibration:'synthetic-not-measured'},[1,0,0,0,0,1,0,0,0,0,1,0,1,2,3,1]);
      assert.deepEqual(tx.point([4,5,6]),[5,7,9]);
      assert.deepEqual(tx.vector([4,5,6]),[4,5,6]);
      assert.deepEqual(trace,[entry]);
      process.stdout.write(JSON.stringify({resolvedModules:trace.length,dependencies:0}));
    `,
      ],
      {
        cwd: directory,
        encoding: "utf8",
        env: { ...process.env, NODE_PATH: "", NODE_OPTIONS: "" },
        timeout: 10000,
      },
    );
    return result;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("fresh Node consumer imports and evaluates only the actual source module", async () => {
  const result = await consume();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    resolvedModules: 1,
    dependencies: 0,
  });
});
test("consumer boundary control rejects a deliberately added renderer import", async () => {
  const result = await consume('import "three";\n');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unexpected dependency: three/);
});
