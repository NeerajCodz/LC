import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const artifact = process.argv[2];
assert.ok(artifact, "usage: node mutations.mjs <emitted index.js>");
const good = readFileSync(artifact, "utf8");
const test = fileURLToPath(new URL("./frame.test.mts", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "lc-stem-node-mutations-"));

function replaceOne(code, needle, replacement) {
  assert.equal(code.split(needle).length, 2, needle);
  return code.replace(needle, replacement);
}
const cases = [
  {
    name: "transpose x shear",
    from: "out[4] = shearX;",
    to: "out[4] = 0; out[1] = shearX;",
    check: "all 16 entries match V1",
  },
  {
    name: "omit shear",
    from: "out[6] = shearZ;",
    to: "out[6] = 0;",
    check: "all 16 entries match V1",
  },
  {
    name: "drop support derivative normalization",
    from: "(3 * h - 1.5 * h * h) / free / length",
    to: "(3 * h - 1.5 * h * h) / length",
    check: "zero wind displacement and slope",
  },
  {
    name: "skip authored vertical offset",
    from: "(length * t + oy) * g",
    to: "(length * t) * g",
    check: "zero wind displacement and slope",
  },
  {
    name: "replace collar growth with raw head growth",
    from: "Math.max(0.03, growth)",
    to: "growth",
    check: "all 16 entries match V1",
  },
  {
    name: "substitute resolved headY for collar translation",
    from: "out[13] = ty;",
    to: "out[13] = motion.headY ?? 0;",
    check: "all 16 entries match V1",
  },
  {
    name: "eagerly mutate before derived output validation",
    from: "const shearX = finite",
    to: "out[0] = ca; const shearX = finite",
    check: "invalid and late-overflow inputs",
  },
  {
    name: "omit post-input resize guard",
    from: "requireOutput(out);\n    out[0]",
    to: "out[0]",
    check: "a getter cannot resize",
  },
  {
    name: "insert a renderer runtime import",
    from: '"use strict";',
    to: '"use strict"; require("three");',
    check: "Standalone runtime must not import",
    bootError: true,
  },
];

try {
  for (const [index, entry] of cases.entries()) {
    const target = join(scratch, "fault-" + index + ".cjs");
    writeFileSync(target, replaceOne(good, entry.from, entry.to));
    const child = spawnSync(
      process.execPath,
      ["--import", "tsx", "--test", test],
      {
        encoding: "utf8",
        env: { ...process.env, LC_STEM_NODE_EMITTED: target },
      },
    );
    const output = child.stdout + child.stderr;
    assert.equal(child.status, 1, output);
    const line = entry.bootError
      ? output.includes(entry.check)
      : output.split("\n").some((row) => row.includes("✖ " + entry.check));
    assert.ok(
      line,
      entry.name + " did not trigger its named control:\n" + output,
    );
    console.log("Rejected:", entry.name);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
