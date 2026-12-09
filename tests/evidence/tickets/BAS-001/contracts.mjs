import fs from "node:fs";
import cp from "node:child_process";
import ts from "typescript";
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const cfg = ts.createSourceFile(
  "playwright.config.ts",
  fs.readFileSync("playwright.config.ts", "utf8"),
  ts.ScriptTarget.Latest,
  true,
);
const names = {};
function visit(n, prefix = "") {
  if (ts.isPropertyAssignment(n)) {
    const path = prefix + n.name.getText();
    if (["use.baseURL", "webServer.url", "webServer.command"].includes(path)) {
      if (!ts.isStringLiteral(n.initializer) || Object.hasOwn(names, path))
        throw Error("unsupported/duplicate " + path);
      names[path] = n.initializer.text;
    }
    ts.forEachChild(n.initializer, (c) => visit(c, path + "."));
  } else ts.forEachChild(n, (c) => visit(c, prefix));
}
visit(cfg);
const actual = { dev: pkg.scripts.dev, start: pkg.scripts.start, ...names };
const expected = {
  dev: "next dev --port 1607",
  start: "next start --port 1607",
  "use.baseURL": "http://localhost:1607",
  "webServer.url": "http://localhost:1607",
  "webServer.command": "npm run dev",
};
const missing = [];
for (const row of fs
  .readFileSync(new URL("./source-map.md", import.meta.url), "utf8")
  .split("\n")
  .filter((s) => s.startsWith("| `"))) {
  for (const [, p] of row.split("|")[1].matchAll(/`([^`]+)`/g)) {
    if (
      cp.spawnSync("git", ["ls-files", "--error-unmatch", "--", p], {
        stdio: "ignore",
      }).status !== 0
    )
      missing.push(p);
  }
}
const drift = Object.keys(expected).filter((k) => expected[k] !== actual[k]);
console.log(
  JSON.stringify(
    {
      expected,
      actual,
      portOrCommandDrift: drift,
      missingTrackedMapAnchors: missing,
    },
    null,
    2,
  ),
);
if (drift.length || missing.length || cfg.parseDiagnostics.length)
  process.exitCode = 1;
