import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const here = fileURLToPath(new URL("./", import.meta.url));
const out = mkdtempSync(join(tmpdir(), "lc-binary-preview-"));
const run = (args, env = {}) => {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      `Verification failed (${result.status ?? result.signal}): ${args.join(" ")}`,
    );
};
const compiler = resolve(root, "node_modules/@typescript/native/bin/tsc");
const tests = [join(here, "reader.test.mjs"), join(here, "parity.test.mjs")];
try {
  console.log("SOURCE TESTS");
  run(["--test", ...tests]);
  console.log("ISOLATED TYPES AND BUILD (no ambient dependencies)");
  run([compiler, "--project", join(here, "tsconfig.types.json")]);
  run([
    compiler,
    "--project",
    join(here, "tsconfig.build.json"),
    "--outDir",
    out,
  ]);
  console.log(
    "EMITTED DECLARATION CONSUMER (no source tree or ambient dependencies)",
  );
  writeFileSync(
    join(out, "consumer.mts"),
    readFileSync(join(here, "api.type-test.mts"), "utf8").replace(
      "../../src/binary/index.mjs",
      "./index.mjs",
    ),
  );
  writeFileSync(
    join(out, "tsconfig.consumer.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022", "DOM"],
        module: "NodeNext",
        strict: true,
        types: [],
        noEmit: true,
      },
      files: ["consumer.mts"],
    }),
  );
  run([compiler, "--project", join(out, "tsconfig.consumer.json")]);
  console.log("EMITTED JS TESTS (module outside repository/node_modules)");
  run(["--test", ...tests], {
    LC_BINARY_PREVIEW_MODULE: pathToFileURL(join(out, "index.mjs")).href,
  });
  console.log(
    "Binary preview source/types/build/emitted-JS verification passed; no workspace or ticket acceptance implied.",
  );
} finally {
  // Only the private temporary output directory created above, never another agent's files.
  rmSync(out, { recursive: true, force: true });
}
