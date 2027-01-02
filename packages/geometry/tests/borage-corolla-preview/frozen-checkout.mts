import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, isAbsolute, parse, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const manifest: { revision: string; three: string; sha256: Record<string, string> } =
  JSON.parse(await readFile(new URL("frozen-sources.json", import.meta.url), "utf8"));

export async function frozenCheckout(path: string) {
  assert.ok(
    isAbsolute(path) && (process.platform !== "win32" || parse(path).root.length > 1),
    "BORAGE_FROZEN_CHECKOUT must be an absolute checkout path",
  );
  const checkout = await realpath(path);
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^GIT_/i.test(key)) delete env[key];
  }
  const [gitRoot, head] = execFileSync("git", ["rev-parse", "--show-toplevel", "HEAD"], {
    cwd: checkout, encoding: "utf8", env,
  }).trimEnd().split(/\r?\n/);
  assert.equal(await realpath(gitRoot), checkout, "BORAGE_FROZEN_CHECKOUT must be the Git root");
  assert.equal(head, manifest.revision, "BORAGE_FROZEN_CHECKOUT must be at the frozen revision");
  return pathToFileURL(checkout.endsWith(sep) ? checkout : checkout + sep);
}

async function checkoutFile(base: URL, url: URL) {
  const path = await realpath(url);
  const within = relative(fileURLToPath(base), path);
  assert.ok(
    within && within !== ".." && !within.startsWith(`..${sep}`) && !isAbsolute(within),
    `Frozen oracle file leaves its checkout or package: ${url.href}`,
  );
  return pathToFileURL(path);
}

export async function readFrozenSources(root: URL, pins: Record<string, string>, external: boolean) {
  const sources = new Map<string, Buffer>();
  for (const [path, expected] of Object.entries(pins)) {
    const url = new URL(path, root);
    const bytes = await readFile(external ? await checkoutFile(root, url) : url);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== expected) {
      const text = bytes.toString("utf8").replaceAll("\r\n", "\n");
      const exactCrlf = bytes.equals(Buffer.from(text.replaceAll("\n", "\r\n")));
      assert.equal(
        exactCrlf ? createHash("sha256").update(text).digest("hex") : digest,
        expected,
        `Frozen oracle drift: ${path}`,
      );
    }
    sources.set(path, bytes);
  }
  return sources;
}

export async function frozenThreeRoot(root: URL, external: boolean) {
  const threePackage = external
    ? await checkoutFile(root, new URL("node_modules/three/package.json", root))
    : new URL("../package.json", pathToFileURL(createRequire(import.meta.url).resolve("three")));
  const threeManifest = JSON.parse(await readFile(threePackage, "utf8"));
  assert.equal(threeManifest.version, manifest.three, "Oracle requires frozen Three.js version");
  if (external) assert.equal(threeManifest.name, "three", "Frozen oracle Three.js package");
  return new URL(".", threePackage);
}

export async function withFrozenModules<T>(
  root: URL,
  bytes: Map<string, Buffer>,
  threeRoot: URL,
  load: (source: <M>(path: string) => Promise<M>, three: <M>(specifier: string) => Promise<M>) => Promise<T>,
) {
  const { registerHooks, stripTypeScriptTypes } = await import("node:module");
  assert.ok(
    typeof registerHooks === "function" && typeof stripTypeScriptTypes === "function",
    "BORAGE_FROZEN_CHECKOUT requires Node with synchronous module hooks and TypeScript stripping",
  );
  // Node 24 can transform the frozen parameter properties; Node 26 types only declare strip mode.
  const transformTypeScript = stripTypeScriptTypes as typeof stripTypeScriptTypes & (
    (code: string, options: { mode: "transform" }) => string
  );

  // Isolate module-cache identities before tsx can resolve the caller's aliases.
  const identity = randomUUID();
  const moduleURL = (path: string, base: URL | string) => {
    const url = new URL(path, base);
    url.hash = identity;
    return url.href;
  };
  const sources = new Map<string, Buffer>();
  for (const [path, source] of bytes) sources.set(moduleURL(path, root), source);
  const threeImports = new Map([
    ["three", "build/three.module.js"],
    ["three/addons/utils/BufferGeometryUtils.js", "examples/jsm/utils/BufferGeometryUtils.js"],
  ]);
  for (const path of [...threeImports.values(), "build/three.core.js"]) {
    const url = new URL(path, threeRoot);
    sources.set(moduleURL(path, threeRoot), await readFile(await checkoutFile(threeRoot, url)));
  }

  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (sources.has(specifier)) return { url: specifier, shortCircuit: true };
      const parent = context.parentURL;
      if (!parent || !sources.has(parent)) return nextResolve(specifier, context);
      const dependency = threeImports.get(specifier);
      const url = dependency ? moduleURL(dependency, threeRoot)
        : specifier.startsWith("@/") ? sourceURL(specifier.slice(2), root)
        : specifier.startsWith("./") || specifier.startsWith("../")
          ? sourceURL(specifier, parent)
          : undefined;
      assert.ok(url && sources.has(url), `Unpinned frozen oracle import: ${specifier} from ${parent}`);
      return { url, shortCircuit: true };
    },
    load(url, context, nextLoad) {
      const source = sources.get(url);
      if (!source) return nextLoad(url, context);
      return {
        format: "module",
        shortCircuit: true,
        source: new URL(url).pathname.endsWith(".ts")
          ? transformTypeScript(source.toString("utf8"), { mode: "transform" })
          : source,
      };
    },
  });

  function sourceURL(path: string, base: URL | string) {
    return moduleURL(extname(path) ? path : `${path}.ts`, base);
  }
  async function loadSource<M>(path: string): Promise<M> {
    const url = moduleURL(path, root);
    assert.ok(sources.has(url), `Unpinned frozen oracle entry: ${path}`);
    return import(url);
  }
  async function loadThree<M>(specifier: string): Promise<M> {
    const path = threeImports.get(specifier);
    assert.ok(path, `Unpinned Three.js entry: ${specifier}`);
    return import(moduleURL(path, threeRoot));
  }
  try {
    return await load(loadSource, loadThree);
  } finally {
    hooks.deregister();
  }
}
