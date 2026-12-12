/** Verify the exact separately pinned native checker, then check the consumer. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const lock = JSON.parse(
  readFileSync(new URL("./source-lock.json", import.meta.url), "utf8"),
);
assert.equal(process.version, lock.toolchain.node);
assert.equal(`${process.platform}-${process.arch}`, lock.typecheck.platform);
assert.ok(
  process.argv[2],
  "pass the installed @typescript/native package directory",
);
const root = resolve(process.argv[2]);
const digest = (p) =>
  createHash("sha256").update(readFileSync(p)).digest("hex");
for (const path of ["bin/tsc", "lib/tsc.js", "lib/getExePath.js"])
  assert.equal(
    digest(resolve(root, path)),
    lock.typecheck.files[path],
    `typechecker drift: ${path}`,
  );
const { default: getExePath } = await import(
  pathToFileURL(resolve(root, "lib/getExePath.js")).href
);
const exe = getExePath();
assert.equal(
  digest(exe),
  lock.typecheck.files["@typescript/typescript-linux-x64/lib/tsc"],
);
assert.equal(
  execFileSync(exe, ["--version"], { encoding: "utf8" }).trim(),
  `Version ${lock.typecheck.version}`,
);
execFileSync(
  exe,
  ["-p", fileURLToPath(new URL("./tsconfig.json", import.meta.url))],
  { stdio: "inherit" },
);
console.log("Pinned native TypeScript consumer check passed");
