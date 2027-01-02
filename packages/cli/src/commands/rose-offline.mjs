import { realpathSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  OutputError,
  preflightLocalOutput,
  publishLocalOutput,
} from "./download-output.mjs";

const valueFlags = ["--seed", "--stage", "--quality", "--out"];
const installedPath =
  process.platform === "win32" ? /[\\/]node_modules[\\/]/iu : /\/node_modules\//iu;

function parseOfflineRoseArgs(args, { stages, extension, format, optionFlags, readOptions }) {
  if (args[0] !== "rose") return null;

  const values = new Map();
  for (let index = 1; index < args.length; index++) {
    const flag = args[index];
    if (values.has(flag)) return null;
    if (flag === "--json" || flag === "--offline") {
      values.set(flag, "");
      continue;
    }
    if (
      !valueFlags.includes(flag) &&
      (flag !== "--format" || format === undefined) &&
      !optionFlags?.includes(flag)
    ) {
      return null;
    }
    const value = args[++index];
    if (value === undefined || value.startsWith("--")) return null;
    values.set(flag, value);
  }

  const stage = values.get("--stage");
  const output = values.get("--out");
  if (
    !values.has("--json") ||
    values.get("--seed") !== "1234" ||
    values.get("--quality") !== "authored-static" ||
    values.get("--format") !== format ||
    !stages.includes(stage) ||
    !output ||
    !isAbsolute(output) ||
    extname(output) !== extension
  ) {
    return null;
  }
  const options = readOptions?.(values);
  return options === null ? null : { stage, output, options };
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

export async function runOfflineRose(args, command) {
  const { usage, messages, failureCode, builderErrorCodes, loadBuilder, receipt } = command;
  function reportError(code) {
    process.stderr.write(
      JSON.stringify({ schemaVersion: 1, error: { code, message: messages[code] } }) +
        "\n",
    );
    process.exitCode = code === "USAGE" ? 2 : 1;
  }

  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    process.stdout.write(usage);
    return;
  }
  const request = parseOfflineRoseArgs(args, command);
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
    let product;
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
      const build = await loadBuilder();
      signal.throwIfAborted();
      product = await build(request.stage, { options: request.options, signal });
      signal.throwIfAborted();
    } catch (error) {
      if (signal.aborted) {
        reportError("ABORTED");
      } else if (error instanceof Error && builderErrorCodes?.includes(error.code)) {
        reportError(error.code);
      } else {
        reportError(failureCode);
      }
      return;
    }

    let output;
    try {
      output = await publishLocalOutput({ ...destination, bytes: product.bytes });
    } catch (error) {
      reportError(error instanceof OutputError ? error.code : "OUTPUT_IO");
      return;
    }

    // The no-replace commit succeeded. An interrupt now cannot undo it.
    const runtime = {
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      device: "cpu",
    };
    process.stdout.write(
      JSON.stringify(receipt({ request, product, runtime, output })) + "\n",
    );
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}
