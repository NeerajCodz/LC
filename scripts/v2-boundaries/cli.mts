import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { audit, type Result } from "./check.mts";

const args = process.argv.slice(2);
let result:
  Result | { status: "invalid"; problems: { code: string; detail: string }[] };
try {
  if (
    (args.length !== 2 && args.length !== 3) ||
    (args.length === 3 && args[2] !== "--resolve-only")
  ) {
    throw new Error(
      "Usage: node scripts/v2-boundaries/cli.mts <source-root> <manifest.json> [--resolve-only]",
    );
  }
  const manifestPath = path.resolve(args[1]);
  const stat = statSync(manifestPath);
  if (!stat.isFile() || stat.size > 262144)
    throw new Error("Manifest must be a regular JSON file of at most 256 KiB.");
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
  result = audit(
    path.resolve(args[0]),
    manifest,
    args[2] ? "resolve" : "policy",
  );
} catch (error) {
  result = {
    status: "invalid",
    problems: [
      {
        code: "input-error",
        detail: error instanceof Error ? error.message : "Invalid input.",
      },
    ],
  };
}
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exitCode =
  result.status === "allow" || result.status === "resolved"
    ? 0
    : result.status === "deny"
      ? 1
      : 2;
