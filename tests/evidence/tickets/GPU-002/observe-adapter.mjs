import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { Session } from "node:inspector";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

const shaders = [
  "lib/gpu/shaders/petal-tissue.wgsl",
  "lib/gpu/shaders/studio-lighting.wgsl",
];
const fixtures = ["tests/gpu/studio.test.mts", "tests/gpu/tissue.test.mts"];
const adapterSourcePath =
  "node_modules/.pnpm/@vgpu+adapter-node@0.4.1/node_modules/@vgpu/adapter-node/dist/index.js";
const adapterSourceSha256 = "fa5bcad7ce2cf41bdb6638a0c0e34294c045f10d0a9a04d678da77f60f05bea2";
const landmarks = [
  ["adapter-selected", "    validateRequiredFeatures(adapter.features, opts.requiredFeatures);"],
  ["device-created", "    if (opts.label)"],
];
const workerTag = "lc-gpu-adapter-observer";

function within(root, path) {
  const rel = relative(root, path);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

export function identifyInvocation(root, [script, ...args], { npm_lifecycle_event: lifecycle, NODE_TEST_CONTEXT: testContext }) {
  if (!script) return null;
  if (lifecycle === "check:shaders" && args.length === 3 && args[0] === "check" &&
      args[2] === "--require-validation" && shaders.includes(args[1])) {
    const cli = realpathSync(join(root, "node_modules/vgpu/bin/vgpu.js"));
    if (within(root, cli) && realpathSync(resolve(root, script)) === cli) {
      return { command: "pnpm check:shaders", entry: args[1] };
    }
  } else if (lifecycle === "test:gpu" && !args.length && testContext === "child-v8") {
    const file = realpathSync(resolve(root, script));
    const entry = relative(root, file).split(sep).join("/");
    if (fixtures.includes(entry)) return { command: "pnpm test:gpu", entry };
  }
  return null;
}

function publicFields(info) {
  // Keep only short, path-free adapter labels. Never forward raw exceptions, options, or objects.
  const label = (value) =>
    typeof value === "string" && value.trim() === value && /^[a-z0-9][a-z0-9 ._()+-]{0,127}$/iu.test(value)
      ? value
      : null;
  return {
    vendor: label(info?.vendor),
    architecture: label(info?.architecture),
    device: label(info?.device),
    description: label(info?.description),
    isFallbackAdapter: typeof info?.isFallbackAdapter === "boolean" ? info.isFallbackAdapter : null,
  };
}

export async function observePause({ hitBreakpoints, callFrames }, { sites, scriptIds, verifyScript, post, record }) {
  const id = hitBreakpoints?.find((candidate) => sites.has(candidate));
  if (id === undefined) return;
  try {
    const site = sites.get(id);
    const frame = callFrames[0];
    const location = frame?.location;
    if (hitBreakpoints.length !== 1 || !location || location.lineNumber !== site.lineNumber ||
        frame.functionName !== "requestDevice" || !scriptIds.has(location.scriptId) || !(await verifyScript(location.scriptId))) {
      record("observer-error", { reason: "unverified-breakpoint" });
      return;
    }
    const { result, exceptionDetails } = await post("Debugger.evaluateOnCallFrame", {
      callFrameId: frame.callFrameId,
      expression: `(() => {
        ${site.event === "device-created" ? 'if (typeof device !== "object" || device === null) return null;' : ""}
        const info = adapter.info;
        return { vendor: info.vendor, architecture: info.architecture, device: info.device,
          description: info.description, isFallbackAdapter: info.isFallbackAdapter };
      })()`,
      returnByValue: true,
      silent: true,
    });
    if (exceptionDetails) {
      record("observer-error", { reason: "adapter-info-unreadable" });
      return;
    }
    const adapter = publicFields(result.value);
    if (!adapter.vendor || !adapter.device || adapter.isFallbackAdapter === null) {
      record("observer-error", { reason: "adapter-identity-incomplete" });
      return;
    }
    record(site.event, { adapter });
  } finally {
    await post("Debugger.resume");
  }
}

function recorder({ output, command, entry }) {
  return (event, details) => {
    appendFileSync(output, `${JSON.stringify({ schemaVersion: 1, pid: process.pid, command, entry, event, ...details })}\n`);
  };
}

export function connectWorkerDebugger() {
  const session = new Session();
  session.connectToMainThread();
  // Inspector requests wait on the main thread but do not keep the worker alive.
  // Reference its port before the first awaited request, including during --import.
  parentPort.ref();
  return { session, post: promisify(session.post.bind(session)) };
}

async function observeFromWorker(data) {
  const { sourcePath } = data;
  const record = recorder(data);
  let session;
  try {
    const bytes = readFileSync(sourcePath);
    if (createHash("sha256").update(bytes).digest("hex") !== adapterSourceSha256) throw new Error("adapter source differs");
    const source = bytes.toString("utf8");
    const lines = source.split("\n");
    const url = pathToFileURL(sourcePath).href;
    const scriptIds = new Set();
    const sites = new Map();
    const verified = new Set();
    const connection = connectWorkerDebugger();
    const { post } = connection;
    session = connection.session;
    session.on("Debugger.scriptParsed", ({ params }) => {
      if (params.url === url) scriptIds.add(params.scriptId);
    });
    const verifyScript = async (scriptId) => {
      if (verified.has(scriptId)) return true;
      const { scriptSource } = await post("Debugger.getScriptSource", { scriptId });
      if (scriptSource !== source) return false;
      verified.add(scriptId);
      return true;
    };
    session.on("Debugger.paused", ({ params }) => {
      void observePause(params, { sites, scriptIds, verifyScript, post, record }).catch(() => {
        session.disconnect();
        record("observer-error", { reason: "debugger-observation-failed" });
      });
    });
    await post("Debugger.enable");
    for (const [event, line] of landmarks) {
      const lineNumber = lines.indexOf(line);
      if (lineNumber === -1 || lineNumber !== lines.lastIndexOf(line)) throw new Error("breakpoint site differs");
      const { breakpointId } = await post("Debugger.setBreakpointByUrl", { url, lineNumber });
      sites.set(breakpointId, { event, lineNumber });
    }
    record("armed", { adapterSourceSha256 });
  } catch {
    session?.disconnect();
    parentPort.unref();
    record("observer-error", { reason: "debugger-setup-failed" });
  }
  parentPort.postMessage("settled");
}

async function preload(rootPath, outputPath) {
  if (!isAbsolute(rootPath) || !isAbsolute(outputPath)) return;
  const root = realpathSync(rootPath);
  if (realpathSync(process.cwd()) !== root) return;
  const invocation = identifyInvocation(root, process.argv.slice(1), process.env);
  if (!invocation) return;
  const directory = realpathSync(outputPath);
  const observerCheckout = realpathSync(resolve(import.meta.dirname, "../../../.."));
  if (within(root, directory) || within(observerCheckout, directory)) return;
  const output = join(directory, `${invocation.entry.split("/").pop()}-${process.pid}.jsonl`);
  writeFileSync(output, "", { flag: "wx" });
  const record = recorder({ ...invocation, output });
  try {
    // On Windows x64, the stock loader's pinned installer cannot fetch a fallback prebuild.
    if (process.platform !== "win32" || process.arch !== "x64" || process.versions.node !== "24.16.0" || process.env.VGPU_DAWN_BINARY) {
      record("observer-error", { reason: "unsupported-runtime-or-dawn-provider" });
      return;
    }
    const path = join(root, adapterSourcePath);
    if (realpathSync(path) !== path) {
      record("observer-error", { reason: "adapter-source-outside-expected-location" });
      return;
    }
    // A separate isolate can handle paused events while this thread is stopped. No inspector port is opened.
    const worker = new Worker(new URL(import.meta.url), {
      execArgv: [],
      workerData: { tag: workerTag, ...invocation, output, sourcePath: path },
    });
    await new Promise((ready) => {
      let settled = false;
      const timeout = setTimeout(() => {
        void worker.terminate();
        finish("debugger-setup-timeout");
      }, 10_000);
      function finish(reason) {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        ready(reason);
      }
      worker.once("message", () => finish(null));
      worker.once("exit", () => finish("debugger-worker-exited"));
      worker.once("error", () => finish("debugger-worker-failed"));
    }).then((reason) => {
      if (reason) record("observer-error", { reason });
    });
    worker.unref();
  } catch {
    record("observer-error", { reason: "preload-setup-failed" });
  }
}

if (!isMainThread && workerData?.tag === workerTag) {
  await observeFromWorker(workerData);
} else if (isMainThread && process.env.LC_GPU_OBSERVE_ROOT && process.env.LC_GPU_OBSERVE_OUT) {
  // A failed/missing sidecar is missing evidence, not a reason to change the workload's exit status.
  try {
    await preload(process.env.LC_GPU_OBSERVE_ROOT, process.env.LC_GPU_OBSERVE_OUT);
  } catch {
    // No writable sidecar; the caller must reject absent or incomplete evidence.
  }
}
