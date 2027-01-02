import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, lstatSync } from "node:fs";
import { access, lstat, mkdir, mkdtemp, open, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, isAbsolute, join, parse } from "node:path";
import { fileURLToPath } from "node:url";

/** @typedef {"DCC_REQUIRED" | "DCC_INCOMPATIBLE" | "DEVICE_UNAVAILABLE" | "RENDER_FAILED"} RoseRenderCode */
const errorCodes = new Set(["DCC_REQUIRED", "DCC_INCOMPATIBLE", "DEVICE_UNAVAILABLE", "RENDER_FAILED"]);

export class RoseRenderError extends Error {
  /** @param {RoseRenderCode} code @param {ErrorOptions} [options] */
  constructor(code, options) {
    if (!errorCodes.has(code)) throw new TypeError("Invalid Rose render error code.");
    super(code, options);
    this.name = "RoseRenderError";
    this.code = code;
  }
}

const expected = /** @type {const} */ ({
  version: "4.5.18",
  buildHash: "4b433dc91dcc",
  engine: "CYCLES",
  device: "cpu",
  camera: "front",
  light: "neutral",
  width: 256,
  height: 256,
  samples: 16,
});
const expectedEntries = Object.entries(expected);
const worker = fileURLToPath(new URL("./rose-render-worker.py", import.meta.url));
const workerFailureExit = 1;
const outputLimit = 256 * 1024;
const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
const pngEnd = Buffer.from("0000000049454e44ae426082", "hex");
const windows = process.platform === "win32";
const machOMagic = new Set([
  0xfeedface, 0xcefaedfe, 0xfeedfacf, 0xcffaedfe, // Native
  0xcafebabe, 0xbebafeca, 0xcafebabf, 0xbfbafeca, // Universal
]);

function isLocalAbsolute(path) {
  return (
    typeof path === "string" &&
    isAbsolute(path) &&
    !/[\p{Cc}\p{Cs}]/u.test(path) &&
    (windows ? /^[a-z]:[\\/][^:]*$/iu.test(path) : !path.startsWith("//"))
  );
}

// POSIX exec can otherwise invoke an interpreter for executable text files.
async function hasNativeHeader(path) {
  const file = await open(path, "r");
  try {
    const header = Buffer.allocUnsafe(4);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    if (bytesRead !== header.length) return false;
    const magic = header.readUInt32BE();
    return process.platform === "darwin" ? machOMagic.has(magic) : magic === 0x7f454c46;
  } finally {
    await file.close();
  }
}

async function localExecutable(value) {
  if (!isLocalAbsolute(value)) throw new RoseRenderError("DCC_REQUIRED");
  try {
    const path = await realpath(value);
    if (!isLocalAbsolute(path) || (windows && extname(path).toLowerCase() !== ".exe") ||
        !(await lstat(path)).isFile()) {
      throw new RoseRenderError("DCC_REQUIRED");
    }
    if (!windows) {
      await access(path, constants.X_OK);
      if (!(await hasNativeHeader(path))) throw new RoseRenderError("DCC_REQUIRED");
    }
    return path;
  } catch (error) {
    if (error instanceof RoseRenderError) throw error;
    throw new RoseRenderError("DCC_REQUIRED", { cause: error });
  }
}

async function stageEnvironment(stage) {
  const home = join(stage, "home");
  const temporary = join(stage, "tmp");
  const resources = join(home, "blender");
  // Allowlist rather than inherit: no executable search, custom Python, OCIO or Blender system overrides.
  const env = {
    LANG: "C",
    LC_ALL: "C",
    HOME: home,
    TEMP: temporary,
    TMP: temporary,
    TMPDIR: temporary,
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_DATA_HOME: join(home, "data"),
    XDG_CACHE_HOME: join(home, "cache"),
    BLENDER_USER_RESOURCES: resources,
    BLENDER_USER_CONFIG: join(resources, "config"),
    BLENDER_USER_DATAFILES: join(resources, "datafiles"),
    BLENDER_USER_EXTENSIONS: join(resources, "extensions"),
    BLENDER_USER_SCRIPTS: join(resources, "scripts"),
  };
  const directories = [
    temporary, env.XDG_CONFIG_HOME, env.XDG_DATA_HOME, env.XDG_CACHE_HOME,
    env.BLENDER_USER_CONFIG, env.BLENDER_USER_DATAFILES, env.BLENDER_USER_EXTENSIONS, env.BLENDER_USER_SCRIPTS,
  ];
  const appData = join(home, "roaming");
  const localAppData = join(home, "local");
  if (windows) directories.push(appData, localAppData);
  // Blender may ignore a resource override when the directory does not exist.
  for (const directory of directories) await mkdir(directory, { recursive: true });
  if (!windows) return env;
  const { root } = parse(home);
  return {
    ...env,
    SystemRoot: process.env.SystemRoot,
    PATH: "",
    HOMEDRIVE: root.slice(0, -1),
    HOMEPATH: home.slice(root.length - 1),
    USERPROFILE: home,
    APPDATA: appData,
    LOCALAPPDATA: localAppData,
  };
}

function invokeBlender(blender, args, { cwd, env, signal, probe = false }) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(blender, args, {
      cwd,
      env,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let failure;
    let stdout = "";
    let outputBytes = 0;
    function stop() {
      child.kill("SIGKILL");
      child.stdout.destroy();
      child.stderr.destroy();
    }
    function fail() {
      failure ??= new RoseRenderError("RENDER_FAILED");
      stop();
    }
    const timer = setTimeout(fail, probe ? 10_000 : 120_000);
    signal?.addEventListener("abort", stop, { once: true });
    function count(chunk) {
      outputBytes += chunk.length;
      if (outputBytes > outputLimit) fail();
    }
    child.stdout.on("data", (chunk) => {
      count(chunk);
      if (probe && !failure) stdout += chunk.toString("latin1");
    });
    child.stderr.on("data", count);
    child.once("error", (error) => {
      failure ??= error;
    });
    // Wait for the native process to close before removing its working directory.
    child.once("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      if (signal?.aborted) reject(signal.reason);
      else if (failure) reject(failure);
      else if (code === null) reject(new RoseRenderError("RENDER_FAILED"));
      else resolve({ code, stdout });
    });
  });
}

async function probeBlender(blender, invocation) {
  let result;
  try {
    result = await invokeBlender(blender, ["--version"], { ...invocation, probe: true });
  } catch (cause) {
    invocation.signal?.throwIfAborted();
    throw new RoseRenderError("DCC_REQUIRED", { cause });
  }
  const { code, stdout } = result;
  if (code !== 0) throw new RoseRenderError("DCC_REQUIRED");
  const version = /^Blender (\d+\.\d+\.\d+)(?: LTS)?\r?(?:\n|$)/u.exec(stdout)?.[1];
  const hash = /^[\t ]*build hash:[\t ]*([0-9a-f]+)[\t ]*\r?$/mu.exec(stdout)?.[1];
  if (version !== expected.version || hash !== expected.buildHash) {
    throw new RoseRenderError("DCC_INCOMPATIBLE");
  }
}

async function readStageFile(path, maxBytes, signal) {
  const entry = await lstat(path);
  if (!entry.isFile() || entry.size > maxBytes) throw new RoseRenderError("RENDER_FAILED");
  return readFile(path, { signal });
}

async function readReceipt(path, signal) {
  const receipt = JSON.parse((await readStageFile(path, 1024, signal)).toString("utf8"));
  if (receipt === null || typeof receipt !== "object" || Array.isArray(receipt)) {
    throw new RoseRenderError("RENDER_FAILED");
  }
  return receipt;
}

function readActual(receipt) {
  const { foregroundPixels } = receipt;
  if (
    Object.keys(receipt).length !== expectedEntries.length + 1 ||
    !expectedEntries.every(([key, value]) => receipt[key] === value) ||
    typeof foregroundPixels !== "number" || !Number.isInteger(foregroundPixels) ||
    foregroundPixels <= 0 || foregroundPixels >= expected.width * expected.height
  ) {
    throw new RoseRenderError("RENDER_FAILED");
  }
  return { ...expected, foregroundPixels };
}

async function readPng(path, signal) {
  const bytes = await readStageFile(path, 1024 * 1024, signal);
  if (
    bytes.length <= 45 ||
    !bytes.subarray(0, 8).equals(pngSignature) ||
    bytes.readUInt32BE(8) !== 13 || bytes.readUInt32BE(12) !== 0x49484452 || // IHDR
    bytes.readUInt32BE(16) !== expected.width || bytes.readUInt32BE(20) !== expected.height ||
    bytes[24] !== 8 || bytes[25] !== 6 || // 8-bit RGBA
    bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] !== 0 ||
    !bytes.subarray(-pngEnd.length).equals(pngEnd)
  ) {
    throw new RoseRenderError("RENDER_FAILED");
  }
  return bytes;
}

async function renderInStage(blender, stage, signal) {
  const invocation = { cwd: stage, env: await stageEnvironment(stage), signal };
  await probeBlender(blender, invocation);

  const { buildOpenRoseGlb } = await import("./rose-glb.mjs");
  signal?.throwIfAborted();
  const { bytes: input, sha256: inputSha256, source } = await buildOpenRoseGlb();
  const inputPath = join(stage, "input.glb");
  const outputPath = join(stage, "output.png");
  const receiptPath = join(stage, "receipt.json");
  await writeFile(inputPath, input, { flag: "wx", signal });
  const { code } = await invokeBlender(blender, [
    "--background", "--factory-startup", "--disable-autoexec", "--offline-mode", "--threads", "2",
    "--python-exit-code", String(workerFailureExit), "--python", worker,
    "--", inputPath, outputPath, receiptPath,
  ], invocation);
  if (code !== 0) {
    if (code === workerFailureExit && !lstatSync(outputPath, { throwIfNoEntry: false })) {
      const receipt = await readReceipt(receiptPath, signal);
      if (receipt.error === "DEVICE_UNAVAILABLE" && Object.keys(receipt).length === 1) {
        throw new RoseRenderError("DEVICE_UNAVAILABLE");
      }
    }
    throw new RoseRenderError("RENDER_FAILED");
  }
  const actual = readActual(await readReceipt(receiptPath, signal));
  const bytes = await readPng(outputPath, signal);
  return { bytes, sha256: createHash("sha256").update(bytes).digest("hex"), source, inputSha256, actual };
}

/** @param {{blender?: string, signal?: AbortSignal}} options */
export async function renderOpenRose({ blender, signal }) {
  try {
    signal?.throwIfAborted();
    const executable = await localExecutable(blender);
    const temporary = tmpdir();
    if (!isLocalAbsolute(temporary)) throw new RoseRenderError("RENDER_FAILED");
    const tempRoot = await realpath(temporary);
    if (!isLocalAbsolute(tempRoot)) throw new RoseRenderError("RENDER_FAILED");
    const stage = await mkdtemp(join(tempRoot, "lc-rose-render-"));
    let result;
    try {
      result = await renderInStage(executable, stage, signal);
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
    signal?.throwIfAborted();
    return result;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof RoseRenderError) throw error;
    throw new RoseRenderError("RENDER_FAILED", { cause: error });
  }
}
