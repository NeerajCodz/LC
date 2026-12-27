import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { machine, release, type } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const script = fileURLToPath(import.meta.url);
const offlineDoctorPreload = "data:text/javascript,delete%20globalThis.fetch";
const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const tree = "45c9666a11dc78126da860bbe083c381940292fa";
const hashes = {
  "package.json": "c0fef69393db63a9e8beb0ceb306ea91ad7d010e666f455c5fb67a6406ca0be0",
  "pnpm-lock.yaml": "27f5dd836f001d486749d7fde9a3c8ca1f63f73eb7748ed52f0bf942066eb83b",
  "lib/flowers/catalog.ts": "fa218dc7d9dc892948f4f0538102d2ac4009c1048b61f71abfb7a956c4ecacc2",
};
const bufferLimitNames = [
  "maxBufferSize",
  "maxUniformBufferBindingSize",
  "maxStorageBufferBindingSize",
  "minUniformBufferOffsetAlignment",
  "minStorageBufferOffsetAlignment",
];
const adapterTextFields = [
  "vendor", "architecture", "device", "description", "backendType", "adapterType",
  "type", "driver", "driverDescription", "driverVersion",
];

function optional(operation) {
  try {
    return operation() ?? null;
  } catch {
    return null;
  }
}

function property(object, key) {
  return optional(() => object?.[key]);
}

// Only short product labels, not paths, addresses, serial fields, or error messages.
function label(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const withoutVendorAliases = text.replace(/\[[\p{L}\p{N}]+(?:\/[\p{L}\p{N}]+)+\]/gu, "[]");
  return text.length <= 160 && /^[\p{L}\p{N} ._+(),\-\[\]™®]+$/u.test(withoutVendorAliases)
    ? text
    : null;
}

function errorTag(value) {
  return typeof value === "string" && /^[a-z][a-z0-9_-]{0,63}$/iu.test(value) ? value : null;
}

function failure(error, stage) {
  const { name, code, message } = Object(error);
  const denied = ["NotAllowedError", "SecurityError"].includes(name)
    || ["EACCES", "EPERM", "ERROR_ACCESS_DENIED"].includes(code)
    || /\b(?:permission denied|access (?:is )?denied|E_ACCESSDENIED)\b/iu.test(message ?? String(error));
  return {
    status: denied ? "permission-denied" : "error",
    stage,
    error: { name: errorTag(name), code: errorTag(code) },
    adapter: null,
  };
}

function snapshotAdapter(adapter) {
  const rawInfo = property(adapter, "info");
  const info = Object.fromEntries(adapterTextFields.map((key) => [key, label(property(rawInfo, key))]));
  const rawFeatures = property(adapter, "features");
  const features = typeof property(rawFeatures, Symbol.iterator) === "function"
    ? optional(() => {
        const names = [...rawFeatures];
        return names.every((name) => typeof name === "string" && /^[a-z0-9-]+$/iu.test(name))
          ? names.sort()
          : null;
      })
    : null;

  const rawLimits = property(adapter, "limits");
  const names = new Set();
  for (let current = rawLimits; current && current !== Object.prototype; current = Object.getPrototypeOf(current)) {
    for (const key of Object.getOwnPropertyNames(current)) {
      if (/^(?:min|max)[A-Z]/u.test(key)) names.add(key);
    }
  }
  const limitEntries = [];
  for (const key of [...names].sort()) {
    const value = property(rawLimits, key);
    if (Number.isFinite(value)) limitEntries.push([key, value]);
  }
  const limits = limitEntries.length ? Object.fromEntries(limitEntries) : null;
  const fallback = property(rawInfo, "isFallbackAdapter") ?? property(adapter, "isFallbackAdapter");
  const softwareReported = [info.adapterType, info.type].some((value) => /^cpu$/iu.test(value ?? ""))
    || /llvmpipe|lavapipe|swiftshader|software adapter|basic render driver/iu.test(
      `${info.description ?? ""} ${info.device ?? ""} ${info.vendor ?? ""}`,
    );

  return {
    info,
    adapterKind: softwareReported ? "software" : "not-established",
    isFallbackAdapter: typeof fallback === "boolean" ? fallback : null,
    features,
    limits,
    bufferLimits: Object.fromEntries(bufferLimitNames.map((key) => [key, limits?.[key] ?? null])),
    timestampQuery: features?.includes("timestamp-query") ?? null,
    textureFormats: {
      status: "unavailable",
      reason: "GPUAdapter does not enumerate supported texture formats or their usages. No validation probes were run.",
    },
  };
}

export async function queryAdapter(gpu, options, onError = () => {}) {
  if (typeof gpu?.requestAdapter !== "function") {
    return { status: "unavailable", stage: "request-adapter-api", adapter: null };
  }
  try {
    const adapter = await gpu.requestAdapter(options);
    if (adapter === null) return { status: "no-adapter", stage: "request-adapter", adapter: null };
    if (!adapter || typeof adapter !== "object") {
      throw new TypeError("requestAdapter returned neither an adapter nor null");
    }
    return { status: "adapter-present", stage: "request-adapter", adapter: snapshotAdapter(adapter) };
  } catch (error) {
    onError(error);
    return failure(error, "request-adapter");
  }
}

export function summarizeDoctor(text, { exitCode, signal, spawnError }) {
  if (!signal && !spawnError && exitCode === 0 && /^Verdict: healthy\r?$/mu.test(text)
      && /^  \[OK\] render:/mu.test(text)) {
    const match = text.match(/^Adapter: (.+) \(([^()\r\n]+)\)\r?$/mu);
    return {
      status: "healthy",
      adapter: { name: label(match?.[1]), type: label(match?.[2]) },
    };
  }
  if (!signal && !spawnError && exitCode === 1 && /^Verdict: unhealthy\r?$/mu.test(text)
      && /^  \[FAIL\] render:/mu.test(text)) {
    return { status: "unhealthy", adapter: null };
  }
  return { status: "doctor-failed", adapter: null };
}

export function deviceMatrix(nativeObservation) {
  const targetRows = [
    ["high-end-discrete-desktop-gpu", "device"],
    ["mainstream-discrete-or-integrated-laptop", "device"],
    ["modern-android", "device"],
    ["iphone-ipad", "device"],
    ["lower-capability-phones", "device"],
    ["safari-webkit", "browser"],
    ["chromium", "browser"],
    ["firefox", "browser"],
  ];
  return {
    sourceRevision: revision,
    nativeNode: {
      status: nativeObservation.status,
      adapterKind: nativeObservation.adapter?.adapterKind ?? null,
      physicalDeviceClass: null,
      browser: null,
      report: "adapter-report.json",
    },
    targets: targetRows.map(([target, kind]) => ({
      target, kind, disposition: "not-run", physicalDevice: null, browser: null, emulation: null,
      reason: kind === "browser"
        ? "No browser or browser emulation was run by the Node collector."
        : "No physical target in this class or device emulation was verified by the Node collector.",
    })),
  };
}

function command(file, args, cwd) {
  const result = spawnSync(file, args, { cwd, encoding: "utf8", timeout: 8_000, windowsHide: true });
  return result.status === 0 ? result.stdout.trim() : null;
}

function sourceIdentity(root) {
  const git = (...args) => command("git", ["-C", root, ...args]);
  if (git("rev-parse", "--show-prefix") !== "" || git("rev-parse", "HEAD") !== revision
      || git("rev-parse", "HEAD^{tree}") !== tree) {
    throw new Error("Use the root of the frozen BAS-001 checkout at " + revision);
  }
  if (git("status", "--porcelain", "--untracked-files=all", "--ignore-submodules=none") !== "") {
    throw new Error("BAS-001 checkout must be clean, including non-ignored untracked files");
  }
  const files = {};
  for (const [name, sha256] of Object.entries(hashes)) {
    const bytes = readFileSync(join(root, name));
    const rawSha256 = createHash("sha256").update(bytes).digest("hex");
    if (rawSha256 !== sha256
        && createHash("sha256").update(bytes.toString("utf8").replaceAll("\r\n", "\n")).digest("hex") !== sha256) {
      throw new Error("BAS-001 file hash mismatch: " + name);
    }
    files[name] = { bas001Sha256: sha256, checkoutSha256: rawSha256 };
  }
  return { revision, tree, files };
}

function inside(parent, child) {
  const path = relative(parent, child);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function localPackage(requireFrom, name, expectedVersion, root) {
  const path = realpathSync(requireFrom.resolve(`${name}/package.json`));
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  if (!inside(join(root, "node_modules"), path) || manifest.name !== name || manifest.version !== expectedVersion) {
    throw new Error(`Expected installed ${name}@${expectedVersion} from the BAS-001 node_modules`);
  }
  return { path, manifest };
}

function windowsMetadata() {
  const data = optional(() => JSON.parse(command("powershell.exe", [
    "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", [
      "$os = Get-CimInstance Win32_OperatingSystem -Property Caption,Version -ErrorAction SilentlyContinue",
      "$system = Get-CimInstance Win32_ComputerSystem -Property Manufacturer,Model -ErrorAction SilentlyContinue",
      "$video = Get-CimInstance Win32_VideoController -Property Name,AdapterCompatibility,DriverVersion -ErrorAction SilentlyContinue",
      "@{os=$os.Caption;version=$os.Version;vendor=$system.Manufacturer;model=$system.Model;video=@($video | Select-Object Name,AdapterCompatibility,DriverVersion)} | ConvertTo-Json -Compress -Depth 4",
    ].join("; "),
  ])));
  return {
    source: "Windows CIM (operating system, computer model, video controllers)",
    osName: label(data?.os),
    osVersion: label(data?.version),
    systemVendor: label(data?.vendor),
    systemModel: label(data?.model),
    videoControllers: Array.isArray(data?.video) && data.video.length ? data.video.map((controller) => ({
      model: label(controller.Name), vendor: label(controller.AdapterCompatibility), driverVersion: label(controller.DriverVersion),
    })) : null,
  };
}

function linuxMetadata() {
  const osRelease = optional(() => readFileSync("/etc/os-release", "utf8"));
  const fields = (group) => Object.fromEntries([...group.matchAll(/^(\w+):\s*(.+)$/gmu)].map(([, key, value]) => [key, value]));
  const pci = command("lspci", ["-D", "-vmm", "-nn", "-k"]);
  const controllers = pci?.split(/\r?\n\r?\n/u).map(fields).filter(({ Class }) => /\[03[\da-f]{2}\]$/iu.test(Class ?? ""));
  const osField = (key) => label(osRelease?.match(new RegExp(`^${key}=(.*)$`, "mu"))?.[1].replace(/^(["'])(.*)\1$/u, "$2"));
  return {
    source: "Linux os-release, DMI product labels, and lspci display controllers",
    osName: osField("NAME"),
    osVersion: osField("VERSION_ID"),
    systemVendor: label(optional(() => readFileSync("/sys/class/dmi/id/sys_vendor", "utf8"))),
    systemModel: label(optional(() => readFileSync("/sys/class/dmi/id/product_name", "utf8"))),
    videoControllers: controllers?.length ? controllers.map(({ Slot, Device, Vendor, Driver }) => ({
      model: label(Device), vendor: label(Vendor), driver: label(Driver),
      driverVersion: /^[0-9a-f]{4}:[0-9a-f]{2}:[0-9a-f]{2}\.[0-7]$/iu.test(Slot ?? "")
        ? label(optional(() => readFileSync(`/sys/bus/pci/devices/${Slot}/driver/module/version`, "utf8")))
        : null,
    })) : null,
  };
}

function macMetadata() {
  const displays = optional(() => JSON.parse(command("system_profiler", ["SPDisplaysDataType", "-json"])))?.SPDisplaysDataType;
  return {
    source: "macOS sw_vers, sysctl hw.model, and system_profiler display adapters",
    osName: "macOS",
    osVersion: label(command("sw_vers", ["-productVersion"])),
    systemVendor: null,
    systemModel: label(command("sysctl", ["-n", "hw.model"])),
    videoControllers: Array.isArray(displays) && displays.length ? displays.map((controller) => ({
      model: label(controller.sppci_model ?? controller._name),
      vendor: label(controller.spdisplays_vendor),
      driverVersion: null,
    })) : null,
  };
}

function hostMetadata() {
  const details = process.platform === "win32" ? windowsMetadata()
    : process.platform === "linux" ? linuxMetadata()
    : process.platform === "darwin" ? macMetadata()
    : { source: null, osName: null, osVersion: null, systemVendor: null, systemModel: null, videoControllers: null };
  return {
    platform: process.platform,
    kernelType: label(type()),
    kernelRelease: label(release()),
    architecture: label(machine()),
    ...details,
    identityLimit: "OS-listed controllers and system model are not linked to the Dawn adapter or proof of a physical target.",
  };
}

function writeJson(path, data) {
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx", mode: 0o600 });
}

function captureProcess(root, output, name, args) {
  const stdout = `${name}.stdout`;
  const stderr = `${name}.stderr`;
  const out = openSync(join(output, stdout), "wx", 0o600);
  try {
    const err = openSync(join(output, stderr), "wx", 0o600);
    try {
      const { status, signal, error } = spawnSync(process.execPath, args, {
        cwd: root,
        stdio: ["ignore", out, err],
        timeout: 30_000,
        killSignal: "SIGKILL",
        windowsHide: true,
      });
      writeFileSync(join(output, `${name}.exit`), `${status}\n`, { flag: "wx", mode: 0o600 });
      return { stdout, stderr, exitCode: status, signal, spawnError: errorTag(error?.code) };
    } finally {
      closeSync(err);
    }
  } finally {
    closeSync(out);
  }
}

function dawnOptions(env) {
  const linux = process.platform === "linux";
  const displaySet = Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
  const explicitFlags = env.VGPU_DAWN_FLAGS?.split(/\s+/u).filter(Boolean);
  return {
    flags: explicitFlags?.length ? explicitFlags : linux && displaySet ? ["backend=opengl"] : [],
    requestOptions: linux ? { featureLevel: "compatibility" } : {},
    context: {
      flagsSource: explicitFlags?.length ? "VGPU_DAWN_FLAGS (values not copied)" : linux && displaySet ? "Linux display default (backend=opengl)" : "Dawn defaults",
      displaySet,
      vulkanDriverOverrideSet: Boolean(env.VK_DRIVER_FILES || env.VK_ICD_FILENAMES),
      vgpuBinaryOverrideSet: Boolean(env.VGPU_DAWN_BINARY),
      vgpuAdapterOverrideSet: Boolean(env.VGPU_ADAPTER),
    },
  };
}

async function nativeChild(root, resultPath) {
  let stage = "load-stock-dawn";
  let result;
  try {
    const fromRoot = createRequire(join(root, "package.json"));
    const vgpuNodeUrl = pathToFileURL(fromRoot.resolve("vgpu/node")).href;
    // The adapter-node package exposes only an ESM import condition.
    const adapterUrl = new URL(import.meta.resolve("@vgpu/adapter-node", vgpuNodeUrl));
    const fromAdapter = createRequire(adapterUrl);
    localPackage(fromAdapter, "webgpu", "0.4.0", root);
    const { create } = fromAdapter("webgpu");
    if (typeof create !== "function") {
      result = { status: "unavailable", stage, adapter: null };
    } else {
      stage = "initialize-stock-dawn";
      const { flags, requestOptions } = dawnOptions(process.env);
      result = await queryAdapter(create(flags), requestOptions, (error) => console.error(error));
    }
  } catch (error) {
    console.error(error);
    result = failure(error, stage);
    if (stage === "load-stock-dawn" && result.status === "error"
        && ["MODULE_NOT_FOUND", "ERR_MODULE_NOT_FOUND", "ERR_DLOPEN_FAILED"].includes(error.code)) result.status = "unavailable";
  }
  writeJson(resultPath, result);
}

function capture(rootArg, outputArg) {
  const root = realpathSync(rootArg);
  const source = sourceIdentity(root);
  const fromRoot = createRequire(join(root, "package.json"));
  const project = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const vgpu = localPackage(fromRoot, "vgpu", "0.4.1", root);
  const cli = realpathSync(join(dirname(vgpu.path), vgpu.manifest.bin.vgpu));
  if (!inside(dirname(vgpu.path), cli)) throw new Error("Use the installed vgpu package's own CLI");

  const parent = realpathSync(dirname(resolve(outputArg)));
  const output = join(parent, basename(resolve(outputArg)));
  if (inside(root, output) || command("git", ["-C", parent, "rev-parse", "--show-toplevel"]) !== null) {
    throw new Error("The capture output must be outside Git checkouts");
  }
  mkdirSync(output, { mode: 0o700 });

  const startedUtc = new Date().toISOString();
  // The pinned CLI's Dawn loader uses global fetch for its automatic download.
  // Disable just that transport before launching the unmodified installed CLI.
  const nodeArgs = ["--import", offlineDoctorPreload];
  const doctorArgs = ["doctor", "--pretty"];
  const doctorRun = captureProcess(root, output, "vgpu-doctor", [...nodeArgs, cli, ...doctorArgs]);
  const doctor = summarizeDoctor(readFileSync(join(output, doctorRun.stdout), "utf8"), doctorRun);

  const resultPath = join(output, ".native-result.json");
  const nativeNodeArgs = ["--experimental-import-meta-resolve"];
  const nativeRun = captureProcess(root, output, "native-query", [...nativeNodeArgs, script, "--native-child", root, resultPath]);
  const returned = optional(() => JSON.parse(readFileSync(resultPath, "utf8")));
  if (returned !== null) unlinkSync(resultPath);
  const native = nativeRun.exitCode === 0 && returned
    ? returned
    : { status: "error", stage: "native-query-process", adapter: null };
  const { requestOptions, context } = dawnOptions(process.env);
  const host = hostMetadata();

  writeJson(join(output, "adapter-report.json"), {
    ticket: "GPU-001",
    startedUtc,
    finishedUtc: new Date().toISOString(),
    source,
    baselineContext: {
      bas001ObservedNode: "24.22.3",
      projectPackageManager: project.packageManager,
      dependencyPins: Object.fromEntries([
        "next", "react", "react-dom", "three", "@react-three/fiber", "@react-three/drei",
        "@react-three/postprocessing", "postprocessing", "vgpu",
      ].map((name) => [name, project.dependencies[name]])),
      playwrightPin: project.devDependencies["@playwright/test"],
      port: 1607,
      catalog: { source: "lib/flowers/catalog.ts", declaredSlugsInBAS001: 87 },
      qualityLabels: ["overview", "low", "medium", "high", "ultra"],
    },
    runtime: { name: "Node.js", version: process.versions.node, arch: process.arch, browser: null, installedVgpu: vgpu.manifest.version },
    host,
    doctor: {
      argv: ["node", ...nodeArgs, relative(root, cli).split(sep).join("/"), ...doctorArgs],
      workingDirectory: "BAS-001 checkout root",
      ...doctorRun,
      ...doctor,
    },
    nativeQuery: {
      binding: "Installed vgpu dependency chain: @vgpu/adapter-node -> stock webgpu@0.4.0 (Dawn)",
      nodeFlags: nativeNodeArgs,
      requestOptions,
      context,
      ...nativeRun,
      ...native,
    },
    applicationFallback: {
      disposition: "source-declared",
      observed: false,
      tissue: "CPU atlas with procedural GLSL safety net, sampled by WebGL; optional vgpu bake can replace the atlas.",
      studio: "CPU radiance texture with WebGL PMREM; vgpu baking is optional.",
      sources: ["lib/gpu/tissue-atlas.ts", "lib/gpu/tissue-fallback.ts", "lib/three/studio-environment.ts"],
    },
    validation: { shaders: "not-run", browser: "not-run", performance: "not-measured" },
  });
  writeJson(join(output, "device-matrix.json"), deviceMatrix(native));
}

if (process.argv[1] && optional(() => realpathSync(process.argv[1])) === script) {
  try {
    const args = process.argv.slice(2);
    if (args[0] === "--native-child" && args.length === 3) await nativeChild(args[1], args[2]);
    else if (args.length === 2) capture(...args);
    else throw new Error("Usage: node capture.mjs <installed-BAS-001-checkout> <new-private-output-dir>");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
