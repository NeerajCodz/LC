import { realpathSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  OutputError,
  preflightLocalOutput,
  publishLocalOutput,
} from "./download-output.mjs";

const usage =
  "Usage: lc generate rose --seed 1234 --stage <bud|opening|open>\n" +
  "  --quality authored-static --out <absolute-new-file.lcrose> --json [--offline]\n\n" +
  "Evaluate one authored Rose pose offline and report a JSON receipt.\n" +
  "Choose a new file in an existing local directory outside the project and installed packages.\n" +
  "The output is a private candidate, not a release or an export. No overwriting.\n" +
  "Use --help or -h alone.\n";

const valueFlags = ["--seed", "--stage", "--quality", "--out"];
const installedPath =
  process.platform === "win32" ? /[\\/]node_modules[\\/]/iu : /\/node_modules\//iu;

const messages = {
  USAGE: "Invalid generation arguments. See lc generate --help.",
  GENERATION_FAILED:
    "Could not generate the authored Rose candidate. Check the pinned private @lc/species installation.",
  UNSAFE_OUTPUT:
    "Choose a new .lcrose file in an existing local directory outside the project and installed packages, without path aliases.",
  OUTPUT_EXISTS: "The output path already exists. Choose a new .lcrose file.",
  OUTPUT_IO:
    "Could not write the Rose candidate. Check that the destination directory is writable and supports hard links.",
  ABORTED: "Generation interrupted before the output was committed.",
};

/** @param {string[]} args */
function parseGenerateArgs(args) {
  if (args[0] !== "rose") return null;

  const values = new Map();
  for (let index = 1; index < args.length; index++) {
    const flag = args[index];
    if (values.has(flag)) return null;
    if (flag === "--json" || flag === "--offline") {
      values.set(flag, "");
      continue;
    }
    if (!valueFlags.includes(flag)) return null;
    const value = args[++index];
    if (value === undefined) return null;
    values.set(flag, value);
  }

  const stage = values.get("--stage");
  const output = values.get("--out");
  if (
    !values.has("--json") ||
    values.get("--seed") !== "1234" ||
    values.get("--quality") !== "authored-static" ||
    (stage !== "bud" && stage !== "opening" && stage !== "open") ||
    !output ||
    !isAbsolute(output) ||
    extname(output) !== ".lcrose"
  ) {
    return null;
  }
  return { stage, output };
}

function consumerRoot() {
  const cwd = realpathSync.native(process.cwd());
  const options = { throwIfNoEntry: false };
  let nearestPackage;
  for (let root = cwd; ; ) {
    // A nested package must not allow output elsewhere in its Git checkout.
    const git = statSync(join(root, ".git"), options);
    if (git?.isDirectory() || git?.isFile()) return root;
    if (
      nearestPackage === undefined &&
      statSync(join(root, "package.json"), options)?.isFile()
    ) {
      nearestPackage = root;
    }
    const parent = dirname(root);
    if (parent === root) return nearestPackage ?? cwd;
    root = parent;
  }
}

/** @param {URL} manifest */
function packageRoot(manifest) {
  return realpathSync.native(dirname(fileURLToPath(manifest)));
}

/** @param {keyof typeof messages} code */
function reportError(code) {
  process.stderr.write(
    JSON.stringify({ schemaVersion: 1, error: { code, message: messages[code] } }) +
      "\n",
  );
  process.exitCode = code === "USAGE" ? 2 : 1;
}

/** @param {string[]} args */
export async function runGenerate(args) {
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    process.stdout.write(usage);
    return;
  }
  const request = parseGenerateArgs(args);
  if (request === null) {
    reportError("USAGE");
    return;
  }
  if (installedPath.test(request.output)) {
    reportError("UNSAFE_OUTPUT");
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  const interrupt = () => controller.abort();
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    let candidate;
    let destination;
    try {
      const speciesRoot = packageRoot(
        new URL("../../package.json", import.meta.resolve("@lc/species/rose")),
      );
      try {
        destination = {
          output: request.output,
          protectedRoots: [
            consumerRoot(),
            packageRoot(new URL("../../package.json", import.meta.url)),
            speciesRoot,
          ],
          signal,
        };
        preflightLocalOutput(destination);
      } catch (error) {
        reportError(error instanceof OutputError ? error.code : "OUTPUT_IO");
        return;
      }
      const { buildRoseCandidate } = await import("./rose-candidate.mjs");
      signal.throwIfAborted();
      candidate = await buildRoseCandidate(request.stage);
      signal.throwIfAborted();
    } catch {
      reportError(signal.aborted ? "ABORTED" : "GENERATION_FAILED");
      return;
    }

    const { bytes, sha256, payloadSha256 } = candidate;
    let output;
    try {
      output = await publishLocalOutput({ ...destination, bytes });
    } catch (error) {
      reportError(error instanceof OutputError ? error.code : "OUTPUT_IO");
      return;
    }

    // The no-replace commit succeeded. An interrupt now cannot undo it.
    process.stdout.write(
      JSON.stringify({
        schemaVersion: 1,
        status: "generated",
        mode: "offline",
        artifact: {
          schema: "lc-rose-evaluated-candidate/1",
          species: "rose",
          seed: 1234,
          stage: request.stage,
          quality: "authored-static",
          sha256,
          payloadSha256,
          byteLength: bytes.byteLength,
        },
        runtime: {
          node: process.versions.node,
          platform: process.platform,
          arch: process.arch,
          device: "cpu",
        },
        output,
      }) + "\n",
    );
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}
