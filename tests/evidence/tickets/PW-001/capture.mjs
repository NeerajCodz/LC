#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REVISION = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const BLOBS = {
  "playwright.config.ts": "13b12eee32354e0e21b8696d01704898f137d59e",
  "package.json": "d1db251d7dca9f7e736918a2867255f6553d2d0a",
  "pnpm-lock.yaml": "fc2490fd519d38fee7f31f2c5701d72ac0a6d61b",
};

function blob(bytes) {
  return createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}
function git(root, ...args) {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  if (result.status !== 0)
    throw new Error("Cannot inspect source checkout with git");
  return result.stdout.trim();
}
const binaryVersionPattern = /^\d{1,8}(?:\.\d{1,8}){0,5}$/;
const probeScript = `
  (async () => {
    const [packagePath, engine, channel] = process.argv.slice(1);
    const browser = await require(packagePath)[engine].launch({
      headless: true, timeout: 10000, ...(channel ? { channel } : {}),
    });
    let version;
    try { version = browser.version(); }
    finally { await browser.close(); }
    process.stdout.write(JSON.stringify(version));
  })().catch(error => {
    if (error.name === 'TimeoutError') process.exitCode = 2;
    else if (/Executable doesn't exist at/.test(error.message)) process.exitCode = 3;
    else process.exitCode = 1;
  });
`;

function runNode(root, args) {
  return spawnSync(process.execPath, args, {
    cwd: root,
    encoding: "utf8",
    timeout: 15000,
    maxBuffer: 256 * 1024,
  });
}
function timedOut(result) {
  return result.error?.code === "ETIMEDOUT";
}
export function installedList(result, registryNames) {
  const command = "node <installed-@playwright/test>/cli.js install --list";
  const entries = [];
  if (result.status === 0) {
    let inBrowserPaths = false;
    for (const line of result.stdout.split(/\r?\n/)) {
      if (/^\s*Browsers:\s*$/.test(line)) inBrowserPaths = true;
      else if (/^\s*References:\s*$|^Playwright version:/.test(line))
        inBrowserPaths = false;
      else if (inBrowserPaths) {
        const pathRow = line.match(/^\s{4,}.*[\\/]([a-z0-9_]+)-(\d{1,8})\s*$/);
        const name = pathRow?.[1].replaceAll("_", "-");
        if (registryNames.has(name))
          entries.push({ name, listedBuild: pathRow[2], listedVersion: null });
      } else {
        const row = line.match(
          /^\s*browser:\s+([a-z0-9-]+)(?:\s+version\s+(\S+))?\s*$/,
        );
        if (
          row &&
          registryNames.has(row[1]) &&
          (!row[2] || binaryVersionPattern.test(row[2]))
        ) {
          entries.push({
            name: row[1],
            listedBuild: null,
            listedVersion: row[2] ?? null,
          });
        }
      }
    }
  }
  return entries.length
    ? { command, status: "observed", entries }
    : {
        command,
        status: "not-run",
        entries,
        reason: timedOut(result)
          ? "Installed-list command timed out"
          : result.status !== 0
            ? "Installed-list command failed"
            : "No recognized browser rows in installed-list output",
      };
}
export function observeBrowser(
  root,
  packagePath,
  engine,
  channel,
  registry,
  versionsMatch,
) {
  const receipt = { registry, binaryVersion: null, tests: "not-run" };
  const notRun = (reason) => ({
    ...receipt,
    status: "not-run",
    reason,
    binaryVersion: { status: "not-run", reason },
  });
  if (!versionsMatch)
    return notRun("Playwright package or CLI differs from the lock");
  if (channel && channel !== "chrome")
    return notRun(
      "Selected desktop channel is not the documented Chrome alternative",
    );
  if (!channel && !registry)
    return notRun("Browser registry entry unavailable");

  const result = runNode(root, [
    "-e",
    probeScript,
    packagePath,
    engine,
    ...(channel ? [channel] : []),
  ]);
  if (timedOut(result) || result.status === 2)
    return notRun("Browser probe timed out");
  if (result.status === 3) return notRun("Browser executable is absent");
  if (result.status !== 0)
    return notRun("Browser launch, version read, or close failed");
  const version = result.stdout.trim().match(/^"([0-9.]+)"$/)?.[1];
  if (!version || !binaryVersionPattern.test(version))
    return notRun("No publishable browser version returned");
  return {
    ...receipt,
    status: "observed",
    binaryVersion: { status: "observed", version },
  };
}
export function versionsAgree(lock, manifest, packages, cli) {
  return Boolean(
    lock &&
    lock === manifest &&
    packages.every((v) => v === lock) &&
    cli === `Version ${lock}`,
  );
}
export function matrix(devices, channel, ci, desktop, mobile) {
  return {
    configSource: {
      path: "playwright.config.ts",
      gitBlob: BLOBS["playwright.config.ts"],
      method:
        "Exact frozen source verified by Git blob hash; device descriptors from installed Playwright",
    },
    baseURL: "http://localhost:1607",
    webServer: {
      command: "npm run dev",
      url: "http://localhost:1607",
      reuseExistingServer: { policy: "!process.env.CI", observed: !ci },
    },
    projects: [
      {
        name: "desktop",
        device: "Desktop Chrome",
        deviceProfile: devices["Desktop Chrome"] ?? null,
        browser: "chromium",
        channel: channel || null,
        inventory: desktop,
        tests: "not-run",
      },
      {
        name: "mobile",
        device: "iPhone 13",
        deviceProfile: devices["iPhone 13"] ?? null,
        browser: "webkit",
        deviceMode: "emulation profile only; not a physical iPhone",
        inventory: mobile,
        tests: "not-run",
      },
    ],
    baselineCompatibility: {
      status: "not-run",
      reason:
        "Bare browser probes do not start the application, open a page, or run the browser suite",
    },
  };
}
export function capture(rootArg, outputArg) {
  if (!rootArg || !outputArg)
    throw new Error(
      "Usage: node capture.mjs <baseline-checkout> <new-output-directory>",
    );
  const root = realpathSync(resolve(rootArg));
  const output = join(
    realpathSync(dirname(resolve(outputArg))),
    basename(resolve(outputArg)),
  );
  const rel = relative(root, output);
  if (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
    throw new Error("Output must be outside the source checkout");
  if (git(root, "rev-parse", "HEAD") !== REVISION)
    throw new Error("Source revision does not match BAS-001");
  if (git(root, "status", "--porcelain", "--untracked-files=all"))
    throw new Error("Source checkout is not clean");
  const checkoutFiles = Object.fromEntries(
    Object.keys(BLOBS).map((name) => [name, readFileSync(join(root, name))]),
  );
  const files = Object.fromEntries(
    Object.entries(checkoutFiles).map(([name, bytes]) => {
      if (blob(bytes) === BLOBS[name]) return [name, bytes];
      const text = bytes.toString("utf8").replaceAll("\r\n", "\n");
      const normalized = Buffer.from(text);
      if (
        !bytes.equals(Buffer.from(text.replaceAll("\n", "\r\n"))) ||
        blob(normalized) !== BLOBS[name]
      ) {
        throw new Error(`Frozen source mismatch: ${name}`);
      }
      return [name, normalized];
    }),
  );
  const manifest = JSON.parse(files["package.json"]);
  const lockText = files["pnpm-lock.yaml"].toString();
  const lock = lockText.match(
    /^      '@playwright\/test':\r?\n        specifier: ([^\r\n]+)\r?\n        version: ([^\r\n]+)/m,
  );
  if (!lock || lock[1] !== lock[2])
    throw new Error("Cannot resolve Playwright importer lock");
  const req = createRequire(join(root, "package.json"));
  const testPackage = req.resolve("@playwright/test/package.json");
  const testReq = createRequire(testPackage);
  const playwrightPackage = testReq.resolve("playwright/package.json");
  const playwrightReq = createRequire(playwrightPackage);
  const corePackage = playwrightReq.resolve("playwright-core/package.json");
  const packages = [testPackage, playwrightPackage, corePackage].map(
    (p) => JSON.parse(readFileSync(p)).version,
  );
  const cliPath = join(dirname(testPackage), "cli.js");
  const command = runNode(root, [cliPath, "--version"]);
  const cliOutput = command.status === 0 ? command.stdout.trim() : "";
  const cli = /^Version [0-9A-Za-z.+-]+$/.test(cliOutput) ? cliOutput : null;
  const match = versionsAgree(
    lock[2],
    manifest.devDependencies["@playwright/test"],
    packages,
    cli,
  );
  const pw = testReq("playwright");
  const registryBytes = readFileSync(
    join(dirname(corePackage), "browsers.json"),
  );
  const registry = JSON.parse(registryBytes);
  const registryEntry = (name) => {
    const entry = registry.browsers.find((item) => item.name === name);
    return entry
      ? {
          name: entry.name,
          revision: entry.revision,
          browserVersion: entry.browserVersion ?? null,
          revisionOverrides: entry.revisionOverrides ?? {},
        }
      : null;
  };
  const channel = process.env.PLAYWRIGHT_CHANNEL
    ? process.env.PLAYWRIGHT_CHANNEL === "chrome"
      ? "chrome"
      : "other"
    : null;
  const listed = installedList(
    runNode(root, [cliPath, "install", "--list"]),
    new Set(registry.browsers.map((entry) => entry.name)),
  );
  const playwrightEntry = testReq.resolve("playwright");
  const desktop = observeBrowser(
    root,
    playwrightEntry,
    "chromium",
    channel,
    channel ? null : registryEntry("chromium-headless-shell"),
    match,
  );
  const mobile = observeBrowser(
    root,
    playwrightEntry,
    "webkit",
    null,
    registryEntry("webkit"),
    match,
  );
  const provenance = {
    revision: REVISION,
    clean: true,
    files: Object.fromEntries(
      Object.entries(files).map(([name, bytes]) => [
        name,
        {
          gitBlob: BLOBS[name],
          sha256: createHash("sha256").update(bytes).digest("hex"),
          checkoutSha256: createHash("sha256")
            .update(checkoutFiles[name])
            .digest("hex"),
        },
      ]),
    ),
  };
  const toolchain = {
    source: provenance,
    playwright: {
      manifest: manifest.devDependencies["@playwright/test"],
      lock: lock[2],
      packages: {
        test: packages[0],
        playwright: packages[1],
        core: packages[2],
      },
      cli: {
        command: "node <installed-@playwright/test>/cli.js --version",
        status: cli ? "observed" : "not-run",
        version: cli,
      },
      versionsMatch: match,
    },
    browserRegistry: {
      source: "<installed-playwright-core>/browsers.json",
      sha256: createHash("sha256").update(registryBytes).digest("hex"),
      entries: registry.browsers.map(
        ({ name, revision, browserVersion, revisionOverrides }) => ({
          name,
          revision,
          browserVersion: browserVersion ?? null,
          revisionOverrides: revisionOverrides ?? {},
        }),
      ),
    },
    installedList: {
      ...listed,
      browsersPathOverride: Boolean(process.env.PLAYWRIGHT_BROWSERS_PATH),
    },
    desktop,
    mobile,
    boundaries: {
      application: "Next.js",
      adapter: "optional React adapter",
      rendering: "Three.js/WebGL browser path",
      gpu: "vgpu is optional with CPU fallback; no GPU or browser test was run",
    },
  };
  const projects = matrix(pw.devices, channel, process.env.CI, desktop, mobile);
  mkdirSync(output, { recursive: false });
  for (const [name, value] of Object.entries({
    "browser-toolchain.json": toolchain,
    "project-matrix.json": projects,
  }))
    writeFileSync(join(output, name), `${JSON.stringify(value, null, 2)}\n`, {
      flag: "wx",
    });
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    if (process.argv.length !== 4)
      throw new Error(
        "Usage: node capture.mjs <baseline-checkout> <new-output-directory>",
      );
    capture(process.argv[2], process.argv[3]);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
