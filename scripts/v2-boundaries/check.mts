import { builtinModules } from "node:module";
import { readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

export type Status = "allow" | "deny" | "resolved" | "incomplete" | "invalid";
export interface Finding {
  code: string;
  file?: string;
  line?: number;
  detail: string;
}
export interface Edge {
  from: string;
  to: string;
  specifier: string;
  typeOnly: boolean;
}
export interface DeclarationReference {
  from: string;
  to: string;
  symbol: string;
  line: number;
  classification: "host" | "standard-library" | "owned" | "opaque";
}
export interface Result {
  status: Status;
  resolution: "complete" | "incomplete";
  compilerVersion: string;
  edges: Edge[];
  declarations: DeclarationReference[];
  violations: Finding[];
  problems: Finding[];
}
interface Unit {
  id: string;
  role: string;
  root: string;
  entries: string[];
}
interface Inputs {
  owner: string;
  snapshot: { path: string; version: string };
  sidecars: { path: string; authorization: string; evidence?: string }[];
}
interface Config {
  units: Unit[];
  inputs: Inputs[];
  options: ts.CompilerOptions;
}
const roles = new Set([
  "web",
  "react",
  "three",
  "engine",
  "core",
  "math",
  "taxonomy",
  "geometry",
  "materials",
  "animation",
  "physics",
  "species",
  "gpu",
  "compiler",
  "exporters",
  "blender",
  "registry",
  "cli",
]);
const builtin = new Set(
  builtinModules.map((name) => name.replace(/^node:/, "")),
);
const inside = (root: string, file: string) => {
  const rel = path.relative(root, file);
  return (
    rel === "" ||
    (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${path.sep}`))
  );
};
const posix = (name: string) => name.split(path.sep).join("/");

function record(
  value: unknown,
  allowed: string[],
  label: string,
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw new Error(`${label}: expected a plain object`);
  for (const key of Reflect.ownKeys(value)) {
    if (
      typeof key !== "string" ||
      !allowed.includes(key) ||
      !("value" in Object.getOwnPropertyDescriptor(value, key)!)
    )
      throw new Error(`${label}: unsupported field or accessor`);
  }
  return value as Record<string, unknown>;
}
function text(value: unknown, label: string): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 1024 ||
    /[\x00-\x1f]/.test(value)
  )
    throw new Error(`${label}: expected a nonempty bounded string`);
  return value;
}
function list(value: unknown, label: string, max = 256): unknown[] {
  if (!Array.isArray(value) || value.length > max)
    throw new Error(`${label}: expected a bounded array`);
  for (let i = 0; i < value.length; i++)
    if (
      !Object.hasOwn(value, i) ||
      !("value" in Object.getOwnPropertyDescriptor(value, String(i))!)
    )
      throw new Error(`${label}: sparse/accessor arrays are unsupported`);
  if (Reflect.ownKeys(value).length !== value.length + 1)
    throw new Error(`${label}: extra array fields are unsupported`);
  return value;
}
function local(
  root: string,
  value: unknown,
  label: string,
  exists = true,
): string {
  const name = text(value, label);
  if (path.isAbsolute(name) || name.includes("\\") || /^[a-z]:/i.test(name))
    throw new Error(`${label}: require a relative portable path`);
  const target = path.resolve(root, name);
  if (!inside(root, target)) throw new Error(`${label}: path escapes its root`);
  if (!exists) return target;
  const real = realpathSync(target);
  if (!inside(root, real))
    throw new Error(`${label}: symlink escapes its root`);
  return real;
}
function parse(root: string, input: unknown): Config {
  const m = record(
    input,
    ["version", "units", "compilerOptions", "blenderInputs"],
    "manifest",
  );
  if (m.version !== 1) throw new Error("manifest: version must be 1");
  const units = list(m.units, "units").map((item): Unit => {
    const u = record(item, ["id", "role", "root", "entries"], "unit");
    const id = text(u.id, "unit.id"),
      role = text(u.role, "unit.role");
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(id) || !roles.has(role))
      throw new Error("unit: invalid id or unsupported role");
    const dir = local(root, u.root, "unit.root");
    if (!statSync(dir).isDirectory())
      throw new Error("unit.root: expected a directory");
    const entries = list(u.entries, "unit.entries").map((entry) => {
      const file = local(dir, entry, "entry");
      if (!/\.(?:[cm]?ts|tsx)$/.test(file) || !statSync(file).isFile())
        throw new Error("entry: require a TypeScript source file");
      return file;
    });
    if (new Set(entries).size !== entries.length)
      throw new Error("unit: duplicate entries");
    return { id, role, root: dir, entries };
  });
  for (let i = 0; i < units.length; i++)
    for (let j = 0; j < i; j++) {
      if (
        units[i].id === units[j].id ||
        inside(units[i].root, units[j].root) ||
        inside(units[j].root, units[i].root)
      )
        throw new Error("units: duplicate identity or overlapping roots");
    }
  const options = record(
    m.compilerOptions,
    [
      "module",
      "moduleResolution",
      "target",
      "lib",
      "types",
      "paths",
      "baseUrl",
      "customConditions",
      "jsx",
      "allowJs",
    ],
    "compilerOptions",
  );
  if (
    !["Bundler", "NodeNext"].includes(String(options.moduleResolution)) ||
    !["ESNext", "NodeNext"].includes(String(options.module))
  )
    throw new Error(
      "compilerOptions: support explicit Bundler/ESNext or NodeNext/NodeNext only",
    );
  if (
    (options.moduleResolution === "NodeNext") !==
    (options.module === "NodeNext")
  )
    throw new Error("compilerOptions: mismatched module and resolution modes");
  for (const key of ["lib", "types"])
    list(options[key], `compilerOptions.${key}`).forEach((x) => text(x, key));
  if (options.baseUrl !== undefined && options.baseUrl !== ".")
    throw new Error(
      "compilerOptions.baseUrl: only the manifest root is supported",
    );
  if (options.customConditions !== undefined)
    list(options.customConditions, "customConditions").forEach((x) =>
      text(x, "condition"),
    );
  if (options.paths !== undefined) {
    const values = options.paths;
    if (
      !values ||
      typeof values !== "object" ||
      Object.getPrototypeOf(values) !== Object.prototype
    )
      throw new Error("paths: expected an object");
    const p = record(values, Object.keys(values), "paths");
    for (const [pattern, targets] of Object.entries(p)) {
      text(pattern, "paths key");
      if ((pattern.match(/\*/g) ?? []).length > 1)
        throw new Error("paths: one wildcard maximum");
      const items = list(targets, "paths targets");
      if (items.length === 0) throw new Error("paths: empty target list");
      for (const target of items)
        local(
          root,
          text(target, "path target").replace("*", "__wildcard__"),
          "path target",
          false,
        );
    }
  }
  const parsed = ts.parseJsonConfigFileContent(
    { compilerOptions: options, files: units.flatMap((u) => u.entries) },
    ts.sys,
    root,
  );
  const errors = parsed.errors.filter((d) => d.code !== 18002);
  if (errors.length)
    throw new Error(
      errors
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "))
        .join("; "),
    );
  const inputs = list(m.blenderInputs ?? [], "blenderInputs").map(
    (item): Inputs => {
      const b = record(
        item,
        ["owner", "snapshot", "sidecars"],
        "blender input",
      );
      const owner = text(b.owner, "input.owner");
      if (!units.some((u) => u.id === owner && u.role === "blender"))
        throw new Error("input: owner must be a declared Blender unit");
      const snapshot = record(b.snapshot, ["path", "version"], "snapshot");
      const sidecars = list(b.sidecars, "sidecars").map((item) => {
        const s = record(
          item,
          ["path", "authorization", "evidence"],
          "sidecar",
        );
        const authorization = text(s.authorization, "authorization");
        if (!["authorized", "unverified", "denied"].includes(authorization))
          throw new Error("sidecar: unsupported authorization");
        const evidence =
          s.evidence === undefined ? undefined : text(s.evidence, "evidence");
        if (authorization === "authorized" && !evidence)
          throw new Error(
            "sidecar: authorized requires an explicit evidence reference",
          );
        return {
          path: local(root, s.path, "sidecar.path", false),
          authorization,
          evidence,
        };
      });
      return {
        owner,
        snapshot: {
          path: local(root, snapshot.path, "snapshot.path", false),
          version: text(snapshot.version, "snapshot.version"),
        },
        sidecars,
      };
    },
  );
  if (!units.some((u) => u.entries.length) && !inputs.length)
    throw new Error("manifest: no entry points or input bundles");
  return {
    units,
    inputs,
    options: {
      ...parsed.options,
      noEmit: true,
      incremental: false,
      strict: true,
      skipLibCheck: false,
      allowImportingTsExtensions: true,
      jsx: parsed.options.jsx ?? ts.JsxEmit.Preserve,
      ignoreDeprecations: "6.0",
    },
  };
}

function hostPackage(name: string): boolean {
  return (
    /^(?:@types\/)?(?:react(?:-dom)?|three)(?:\/|$)/.test(name) ||
    /^(?:next|bpy|vgpu|@react-three\/[^/]+|@webgpu\/types|@types\/node)(?:\/|$)/.test(
      name,
    ) ||
    name.startsWith("node:") ||
    builtin.has(name)
  );
}
function rendererPackage(name: string): boolean {
  return (
    /^(?:@types\/)?three(?:\/|$)/.test(name) ||
    /^@react-three\//.test(name) ||
    /^(?:vgpu|@webgpu\/types)(?:\/|$)/.test(name)
  );
}

// Use the compiler's context-sensitive expression classifier: Identifier nodes
// also represent names that do not read a value (labels, property names, etc.).
const { isExpressionNode } = ts as typeof ts & {
  isExpressionNode(node: ts.Node): boolean;
};

const hostGlobals = new Set([
  "window",
  "document",
  "navigator",
  "process",
  "Buffer",
]);
type HostReference = { line: number } & ({ file: string } | { name: string });

function unparenthesized(node: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  return node;
}

/** Read-only source-graph audit using TypeScript. Never executes the audited modules. */
export function audit(
  rootDirectory: string,
  manifest: unknown,
  mode: "policy" | "resolve" = "policy",
): Result {
  const result: Result = {
    status: "invalid",
    resolution: "incomplete",
    compilerVersion: ts.version,
    edges: [],
    declarations: [],
    violations: [],
    problems: [],
  };
  let root: string, config: Config;
  try {
    if (mode !== "policy" && mode !== "resolve")
      throw new Error("unsupported audit mode");
    root = realpathSync(rootDirectory);
    config = parse(root, manifest);
  } catch (error) {
    result.problems.push({
      code: "invalid-config",
      detail: error instanceof Error ? error.message : "Invalid configuration",
    });
    return result;
  }
  const relative = (file: string) =>
    inside(root, file)
      ? posix(path.relative(root, file))
      : `<external>/${path.basename(file)}`;
  const owner = (file: string) =>
    config.units.find(
      (u) =>
        inside(u.root, file) &&
        !posix(path.relative(u.root, file)).split("/").includes("node_modules"),
    );
  const packageCache = new Map<string, string | undefined>();
  function packageName(file: string): string | undefined {
    if (packageCache.has(file)) return packageCache.get(file);
    let dir = path.dirname(file),
      name: string | undefined;
    while (dir !== path.dirname(dir)) {
      try {
        const p = JSON.parse(
          readFileSync(path.join(dir, "package.json"), "utf8"),
        ) as { name?: unknown };
        if (typeof p.name === "string") name = p.name;
        break;
      } catch {
        /* Not a package root. */
      }
      if (dir === root) break;
      dir = path.dirname(dir);
    }
    packageCache.set(file, name);
    return name;
  }
  const hostFile = (file: string) =>
    /[/\\]lib\.(?:dom|webworker)(?:\.|\.d\.ts)/.test(file) ||
    hostPackage(packageName(file) ?? "");
  const problems = result.problems,
    violations = result.violations;
  const seenFindings = new Set<string>();
  function finding(
    destination: Finding[],
    code: string,
    file: string,
    detail: string,
    line?: number,
  ) {
    const key = JSON.stringify([
      destination === problems ? "problem" : "violation",
      code,
      file,
      detail,
      line,
    ]);
    if (seenFindings.has(key)) return;
    seenFindings.add(key);
    destination.push({
      code,
      file: relative(file),
      ...(line ? { line } : {}),
      detail,
    });
  }
  for (const bundle of config.inputs) {
    let located = true;
    for (const file of [
      bundle.snapshot.path,
      ...bundle.sidecars.map((s) => s.path),
    ]) {
      try {
        if (!inside(root, realpathSync(file)) || !statSync(file).isFile())
          throw new Error("not a local regular file");
      } catch {
        located = false;
        finding(
          problems,
          "unresolved-input",
          file,
          "Serialized input is missing or escapes the configured root.",
        );
      }
    }
    if (located && mode === "policy")
      for (const sidecar of bundle.sidecars)
        if (sidecar.authorization !== "authorized")
          finding(
            violations,
            "unauthorized-sidecar",
            sidecar.path,
            "Located bytes do not establish sidecar authorization.",
          );
  }
  const entries = config.units.flatMap((u) => u.entries);
  if (entries.length) {
    const host = ts.createCompilerHost(config.options, true);
    host.getCurrentDirectory = () => root;
    const cache = ts.createModuleResolutionCache(
      root,
      (file) => file,
      config.options,
    );
    const program = ts.createProgram({
      rootNames: entries,
      options: config.options,
      host,
    });
    const checker = program.getTypeChecker();
    const globalThisSymbol = config.options.allowJs
      ? checker.resolveName(
          "globalThis",
          undefined,
          ts.SymbolFlags.Value,
          false,
        )
      : undefined;
    // Only this compiler's real default-library files are a portable baseline.
    // A package with a lib-like filename or a replacement library is not trusted.
    const libraryDirectory = realpathSync(
      path.dirname(ts.getDefaultLibFilePath(config.options)),
    );
    const diagnostics = [
      ...program.getOptionsDiagnostics(),
      ...program.getSyntacticDiagnostics(),
      ...program.getSemanticDiagnostics(),
    ];
    for (const d of diagnostics) {
      if (d.category !== ts.DiagnosticCategory.Error) continue;
      const file = d.file?.fileName ?? entries[0];
      finding(
        problems,
        "typescript-diagnostic",
        file,
        `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`,
        d.file && d.start !== undefined
          ? d.file.getLineAndCharacterOfPosition(d.start).line + 1
          : undefined,
      );
    }
    const queued = [...entries];
    const visited = new Set<string>();
    const graph = new Map<
      string,
      { target: string; specifier: string; line: number; aliased: boolean }[]
    >();
    const ambient = new Map<string, HostReference[]>();
    const jsxFiles = new Map<string, number>();
    const declarationGraph = new Map<
      string,
      {
        target: string;
        symbol: string;
        line: number;
        classification: DeclarationReference["classification"];
        isGlobal: boolean;
      }[]
    >();
    function aliased(spec: string): boolean {
      return Object.keys(config.options.paths ?? {}).some((pattern) => {
        const star = pattern.indexOf("*");
        return star < 0
          ? pattern === spec
          : spec.startsWith(pattern.slice(0, star)) &&
              spec.endsWith(pattern.slice(star + 1));
      });
    }
    while (queued.length) {
      const file = queued.shift()!;
      if (visited.has(file)) continue;
      if (visited.size >= 4096) {
        finding(
          problems,
          "graph-limit",
          file,
          "Source graph exceeds 4096 files.",
        );
        break;
      }
      visited.add(file);
      const source = program.getSourceFile(file);
      if (!source) {
        finding(
          problems,
          "unresolved-source",
          file,
          "Resolved source was absent from the TypeScript program.",
        );
        continue;
      }
      const esm = config.options.allowJs === true && file.endsWith(".mjs");
      if (!esm && !/\.(?:[cm]?ts|tsx)$/.test(file)) {
        finding(
          problems,
          "unsupported-source",
          file,
          config.options.allowJs
            ? "Only TypeScript sources/declarations and .mjs modules are audited."
            : "Only TypeScript sources/declarations are audited.",
        );
        continue;
      }
      if (
        source.referencedFiles.length ||
        source.typeReferenceDirectives.length ||
        source.libReferenceDirectives.length
      )
        finding(
          problems,
          "unsupported-reference",
          file,
          "Triple-slash references require a separate explicit audit; they are not ignored.",
        );
      const scanner = ts.createScanner(
        ts.ScriptTarget.Latest,
        false,
        ts.LanguageVariant.Standard,
        source.text,
      );
      for (
        let token = scanner.scan();
        token !== ts.SyntaxKind.EndOfFileToken;
        token = scanner.scan()
      ) {
        if (
          (token === ts.SyntaxKind.SingleLineCommentTrivia ||
            token === ts.SyntaxKind.MultiLineCommentTrivia) &&
          /@ts-(?:ignore|nocheck|expect-error)\b/.test(scanner.getTokenText())
        ) {
          finding(
            problems,
            "unsupported-suppression",
            file,
            "Suppressed compiler diagnostics cannot establish resolution evidence.",
            source.getLineAndCharacterOfPosition(scanner.getTokenPos()).line +
              1,
          );
        }
      }
      const edges: {
        target: string;
        specifier: string;
        line: number;
        aliased: boolean;
      }[] = [];
      const globals: HostReference[] = [];
      graph.set(file, edges);
      ambient.set(file, globals);
      const declarationLinks: NonNullable<
        ReturnType<typeof declarationGraph.get>
      > = [];
      const declarationKeys = new Set<string>();
      const moduleSpecifiers = new Set<ts.Node>();
      declarationGraph.set(file, declarationLinks);
      const lineOf = (node: ts.Node) =>
        source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      function reference(spec: ts.StringLiteralLike, typeOnly: boolean) {
        moduleSpecifiers.add(spec);
        const line = lineOf(spec);
        const resolved = ts.resolveModuleName(
          spec.text,
          file,
          config.options,
          host,
          cache,
          undefined,
          ts.getModeForUsageLocation(source!, spec, config.options),
        ).resolvedModule;
        if (!resolved) {
          finding(
            problems,
            "unresolved-import",
            file,
            `Cannot resolve ${JSON.stringify(spec.text)}.`,
            line,
          );
          return;
        }
        let target: string;
        try {
          target = realpathSync(resolved.resolvedFileName);
        } catch {
          finding(
            problems,
            "unresolved-import",
            file,
            `Resolved target for ${JSON.stringify(spec.text)} is unavailable.`,
            line,
          );
          return;
        }
        // Extension substitution can prove a declaration without proving the
        // adjacent file Node actually loads. Keep the compiler's declaration
        // edge, but fail closed rather than silently equate the two files.
        if (
          config.options.allowJs &&
          !typeOnly &&
          spec.text.endsWith(".mjs") &&
          (spec.text.startsWith("./") || spec.text.startsWith("../"))
        ) {
          const runtimePath = path.resolve(path.dirname(file), spec.text);
          let runtimeProven = resolved.extension !== ts.Extension.Dmts;
          if (runtimeProven && host.fileExists(runtimePath))
            try {
              const runtime = realpathSync(runtimePath);
              runtimeProven =
                runtime === target && owner(runtime) !== undefined;
            } catch {
              runtimeProven = false;
            }
          if (!runtimeProven)
            finding(
              problems,
              "unresolved-import",
              file,
              `Cannot prove owned runtime for ${JSON.stringify(spec.text)} from its TypeScript resolution.`,
              line,
            );
        }
        edges.push({
          target,
          specifier: spec.text,
          line,
          aliased: aliased(spec.text),
        });
        result.edges.push({
          from: relative(file),
          to: relative(target),
          specifier: spec.text,
          typeOnly,
        });
        if (owner(target)) queued.push(target);
        else if (!packageName(target))
          finding(
            problems,
            "unowned-source",
            file,
            `Target ${relative(target)} has no declared unit or package identity.`,
            line,
          );
      }
      function unresolvedDeclaration(node: ts.Node, name: string) {
        finding(
          problems,
          "unresolved-declaration",
          file,
          `Cannot resolve declaration for ${JSON.stringify(name)}.`,
          lineOf(node),
        );
      }
      function isGlobalThis(receiver: ts.Expression): boolean {
        return (
          globalThisSymbol !== undefined &&
          ts.isIdentifier(receiver) &&
          receiver.text === "globalThis" &&
          checker.getSymbolAtLocation(receiver) === globalThisSymbol
        );
      }
      function globalProperty(
        receiver: ts.Expression,
        site: ts.Node,
        key: ts.Node | undefined,
        computed: boolean,
      ) {
        if (key && ts.isComputedPropertyName(key)) {
          key = key.expression;
          computed = true;
        }
        while (key && ts.isParenthesizedExpression(key)) key = key.expression;
        if (
          !key ||
          !(
            ts.isStringLiteralLike(key) ||
            ts.isNumericLiteral(key) ||
            (!computed && ts.isIdentifier(key))
          )
        ) {
          finding(
            problems,
            "unsupported-reference",
            file,
            "Computed or rest access to globalThis requires explicit analysis.",
            lineOf(site),
          );
          return;
        }
        const symbol = checker.getPropertyOfType(
          checker.getTypeAtLocation(receiver),
          key.text,
        );
        if (symbol) declarationsFor(key, symbol);
        else if (hostGlobals.has(key.text))
          globals.push({ name: key.text, line: lineOf(key) });
        else unresolvedDeclaration(key, key.text);
      }
      function inspectGlobalReads(node: ts.Node) {
        if (
          ts.isPropertyAccessExpression(node) ||
          ts.isElementAccessExpression(node)
        ) {
          const receiver = unparenthesized(node.expression);
          if (!isGlobalThis(receiver)) return;
          if (ts.isPropertyAccessExpression(node))
            globalProperty(receiver, node, node.name, false);
          else globalProperty(receiver, node, node.argumentExpression, true);
        } else if (ts.isObjectBindingPattern(node) && node.parent.initializer) {
          const receiver = unparenthesized(node.parent.initializer);
          if (!isGlobalThis(receiver)) return;
          for (const element of node.elements)
            globalProperty(
              receiver,
              element,
              element.dotDotDotToken
                ? undefined
                : (element.propertyName ??
                    (ts.isIdentifier(element.name) ? element.name : undefined)),
              false,
            );
        } else if (
          ts.isBinaryExpression(node) &&
          node.operatorToken.kind === ts.SyntaxKind.EqualsToken
        ) {
          const pattern = unparenthesized(node.left);
          if (!ts.isObjectLiteralExpression(pattern)) return;
          const receiver = unparenthesized(node.right);
          if (!isGlobalThis(receiver)) return;
          for (const element of pattern.properties)
            globalProperty(receiver, element, element.name, false);
        }
      }
      function visit(node: ts.Node) {
        if (
          ts.isJsxElement(node) ||
          ts.isJsxSelfClosingElement(node) ||
          ts.isJsxFragment(node)
        )
          jsxFiles.set(
            file,
            source!.getLineAndCharacterOfPosition(node.getStart(source)).line +
              1,
          );
        if (
          ts.isModuleDeclaration(node) &&
          (ts.isStringLiteral(node.name) ||
            node.flags & ts.NodeFlags.GlobalAugmentation)
        )
          finding(
            problems,
            "unsupported-reference",
            file,
            "Ambient module declarations/augmentations need explicit analysis.",
            source!.getLineAndCharacterOfPosition(node.getStart(source)).line +
              1,
          );
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
          if (
            node.moduleSpecifier &&
            ts.isStringLiteralLike(node.moduleSpecifier)
          )
            reference(
              node.moduleSpecifier,
              ts.isExportDeclaration(node)
                ? node.isTypeOnly ||
                    !!(
                      node.exportClause &&
                      ts.isNamedExports(node.exportClause) &&
                      node.exportClause.elements.length &&
                      node.exportClause.elements.every(
                        (element) => element.isTypeOnly,
                      )
                    )
                : !!node.importClause?.isTypeOnly ||
                    !!(
                      node.importClause &&
                      !node.importClause.name &&
                      node.importClause.namedBindings &&
                      ts.isNamedImports(node.importClause.namedBindings) &&
                      node.importClause.namedBindings.elements.length &&
                      node.importClause.namedBindings.elements.every(
                        (element) => element.isTypeOnly,
                      )
                    ),
            );
        } else if (
          esm &&
          ts.isJSDocImportTag(node) &&
          ts.isStringLiteralLike(node.moduleSpecifier)
        ) {
          reference(node.moduleSpecifier, true);
        } else if (ts.isImportTypeNode(node)) {
          if (
            ts.isLiteralTypeNode(node.argument) &&
            ts.isStringLiteralLike(node.argument.literal)
          )
            reference(node.argument.literal, true);
          else
            finding(
              problems,
              "unsupported-import",
              file,
              "Nonliteral import type.",
              source!.getLineAndCharacterOfPosition(node.getStart(source))
                .line + 1,
            );
        } else if (ts.isImportEqualsDeclaration(node)) {
          if (
            ts.isExternalModuleReference(node.moduleReference) &&
            node.moduleReference.expression &&
            ts.isStringLiteralLike(node.moduleReference.expression)
          )
            reference(node.moduleReference.expression, node.isTypeOnly);
        } else if (ts.isCallExpression(node)) {
          const isImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
          const isRequire =
            ts.isIdentifier(node.expression) &&
            node.expression.text === "require";
          const isEval =
            ts.isIdentifier(node.expression) && node.expression.text === "eval";
          if (
            isImport &&
            node.arguments.length === 1 &&
            ts.isStringLiteralLike(node.arguments[0])
          )
            reference(node.arguments[0], false);
          else if (isImport || isRequire || isEval)
            finding(
              problems,
              "unsupported-import",
              file,
              "Computed/import-options, require() or eval() needs manual analysis.",
              source!.getLineAndCharacterOfPosition(node.getStart(source))
                .line + 1,
            );
        }
        if (esm) inspectGlobalReads(node);
        if (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) {
          const parent = node.parent;
          const shorthand =
            esm &&
            ts.isShorthandPropertyAssignment(parent) &&
            parent.name === node;
          const rawSymbol = shorthand
            ? checker.getShorthandAssignmentValueSymbol(parent)
            : checker.getSymbolAtLocation(node);
          const alias =
            rawSymbol !== undefined &&
            (rawSymbol.flags & ts.SymbolFlags.Alias) !== 0;
          const symbol = alias
            ? checker.getAliasedSymbol(rawSymbol)
            : rawSymbol;
          if (esm) {
            const memberName =
              ts.isPropertyAccessExpression(parent) && parent.name === node;
            const intrinsic =
              ts.isJsxNamespacedName(parent) ||
              ((ts.isJsxOpeningLikeElement(parent) ||
                ts.isJsxClosingElement(parent)) &&
                parent.tagName === node &&
                /^[a-z]|-/.test(node.text));
            // Unchecked JavaScript does not report missing value/type bindings
            // or missing exports behind an otherwise resolved import alias.
            if (alias && symbol && checker.isUnknownSymbol(symbol))
              unresolvedDeclaration(node, node.text);
            else if (
              !rawSymbol &&
              (shorthand ||
                (!memberName &&
                  !intrinsic &&
                  ts.isIdentifier(node) &&
                  !ts.isMetaProperty(parent) &&
                  (ts.isPartOfTypeNode(node) ||
                    ts.isTypeQueryNode(parent) ||
                    (!(node.flags & ts.NodeFlags.JSDoc) &&
                      isExpressionNode(node)))))
            ) {
              if (hostGlobals.has(node.text))
                globals.push({ name: node.text, line: lineOf(node) });
              else unresolvedDeclaration(node, node.text);
            }
          }
          if (symbol) declarationsFor(node, symbol);
        }
        // The compiler's normal child traversal does not visit attached JSDoc.
        if (esm)
          for (const doc of (node as ts.Node & { jsDoc?: readonly ts.JSDoc[] })
            .jsDoc ?? [])
            visit(doc);
        ts.forEachChild(node, visit);
      }
      function declarationsFor(node: ts.Node, symbol: ts.Symbol) {
        let line: number | undefined;
        for (const decl of symbol.declarations ?? []) {
          const declarationSource = decl.getSourceFile();
          const declarationFile = realpathSync(declarationSource.fileName);
          if (declarationFile === file) continue; // Local names are not ambient dependencies.
          line ??= lineOf(node);
          let classification: DeclarationReference["classification"];
          if (hostFile(declarationFile)) {
            classification = "host";
            globals.push({ file: declarationFile, line });
          } else {
            // The import graph already accounts for module specifiers. Symbols
            // used through those imports still retain their declaration provenance.
            if (moduleSpecifiers.has(node)) continue;
            if (
              program.isSourceFileDefaultLibrary(declarationSource) &&
              inside(libraryDirectory, declarationFile)
            )
              classification = "standard-library";
            else if (owner(declarationFile)) {
              classification = "owned";
              queued.push(declarationFile);
            } else classification = "opaque";
          }
          const name = symbol.getName();
          const key = JSON.stringify([declarationFile, name, line]);
          if (declarationKeys.has(key)) continue;
          declarationKeys.add(key);
          declarationLinks.push({
            target: declarationFile,
            symbol: name,
            line,
            classification,
            isGlobal: !ts.isExternalModule(declarationSource),
          });
          result.declarations.push({
            from: relative(file),
            to: relative(declarationFile),
            symbol: name,
            line,
            classification,
          });
        }
      }
      visit(source);
    }
    if (mode === "policy")
      for (const origin of config.units) {
        const portabilityCode =
          origin.role === "species"
            ? "nonportable-species"
            : origin.role === "core" || origin.role === "math"
              ? "nonportable-core"
              : undefined;
        const jsxCode =
          portabilityCode ??
          (origin.role === "taxonomy"
            ? "renderer-in-taxonomy"
            : origin.role === "blender"
              ? "host-code-in-blender"
              : undefined);
        const ambientCode =
          origin.role === "taxonomy" ? "renderer-in-taxonomy" : portabilityCode;
        const ambientOrigin =
          origin.role === "taxonomy" ? "taxonomy" : origin.id;
        for (const entry of origin.entries) {
          // Declaration provenance is not a new public export. Only real import
          // paths can justify a cross-unit package boundary for a referenced type.
          const importUnits = new Set([origin.id]);
          const imports = [entry],
            importedFiles = new Set<string>();
          while (imports.length) {
            const file = imports.shift()!;
            if (importedFiles.has(file)) continue;
            importedFiles.add(file);
            for (const edge of graph.get(file) ?? []) {
              const unit = owner(edge.target);
              if (unit) {
                importUnits.add(unit.id);
                imports.push(edge.target);
              }
            }
          }
          const pending = [entry],
            seen = new Set<string>();
          while (pending.length) {
            const file = pending.shift()!;
            if (seen.has(file)) continue;
            seen.add(file);
            const from = owner(file)!;
            const jsxLine = jsxFiles.get(file);
            if (jsxLine && jsxCode)
              finding(
                violations,
                jsxCode,
                file,
                "JSX host syntax is not a portable/data-only contract.",
                jsxLine,
              );
            if (ambientCode)
              for (const global of ambient.get(file) ?? [])
                finding(
                  violations,
                  ambientCode,
                  file,
                  "file" in global
                    ? `Resolved host declaration reached from ${ambientOrigin}: ${relative(global.file)}.`
                    : `Known host global ${JSON.stringify(global.name)} reached from ${ambientOrigin}.`,
                  global.line,
                );
            for (const declaration of declarationGraph.get(file) ?? []) {
              if (declaration.classification === "opaque") {
                finding(
                  problems,
                  "opaque-declaration",
                  file,
                  `Referenced declaration ${JSON.stringify(declaration.symbol)} in ${relative(declaration.target)} is outside the owned graph and standard libraries; no portability inference.`,
                  declaration.line,
                );
              } else if (declaration.classification === "owned") {
                const to = owner(declaration.target)!;
                if (
                  to.id !== from.id &&
                  (declaration.isGlobal || !importUnits.has(to.id))
                )
                  finding(
                    problems,
                    "unproven-declaration-boundary",
                    file,
                    "A cross-unit ambient/global declaration is not proven by a public import path.",
                    declaration.line,
                  );
                if (from.role !== "web" && to.role === "web")
                  finding(
                    violations,
                    "package-app-cycle",
                    file,
                    "A package/pipeline must not depend back on application declarations.",
                    declaration.line,
                  );
                if (
                  portabilityCode &&
                  ["web", "react", "three", "gpu", "blender"].includes(to.role)
                )
                  finding(
                    violations,
                    portabilityCode,
                    file,
                    `Host declaration ownership reached from ${origin.id}: ${to.id}.`,
                    declaration.line,
                  );
                if (
                  origin.role === "taxonomy" &&
                  ["web", "react", "three", "gpu"].includes(to.role)
                )
                  finding(
                    violations,
                    "renderer-in-taxonomy",
                    file,
                    "Renderer declaration ownership reached from taxonomy.",
                    declaration.line,
                  );
                pending.push(declaration.target);
              }
            }
            for (const edge of graph.get(file) ?? []) {
              const to = owner(edge.target),
                name = packageName(edge.target) ?? "";
              const hostDependency =
                hostPackage(name) ||
                hostPackage(edge.specifier) ||
                (!!to &&
                  ["web", "react", "three", "gpu", "blender"].includes(
                    to.role,
                  ));
              if (portabilityCode && hostDependency)
                finding(
                  violations,
                  portabilityCode,
                  file,
                  `Host dependency ${JSON.stringify(edge.specifier)} reached from ${origin.id}.`,
                  edge.line,
                );
              if (
                origin.role === "taxonomy" &&
                (rendererPackage(name) ||
                  rendererPackage(edge.specifier) ||
                  (!!to && ["three", "react", "gpu", "web"].includes(to.role)))
              )
                finding(
                  violations,
                  "renderer-in-taxonomy",
                  file,
                  `Renderer dependency ${JSON.stringify(edge.specifier)} reached from taxonomy.`,
                  edge.line,
                );
              if (origin.role === "blender")
                finding(
                  violations,
                  "host-code-in-blender",
                  file,
                  "Blender boundary accepts serialized inputs, not executable TS/JS module edges.",
                  edge.line,
                );
              if (to && to.id !== from.id) {
                if (from.role !== "web" && to.role === "web")
                  finding(
                    violations,
                    "package-app-cycle",
                    file,
                    "A package/pipeline must not depend back on the application.",
                    edge.line,
                  );
                if (
                  edge.aliased ||
                  edge.specifier.startsWith(".") ||
                  edge.specifier.startsWith("/") ||
                  edge.specifier.startsWith("@/")
                )
                  finding(
                    violations,
                    "package-boundary-escape",
                    file,
                    "Cross-unit edges must resolve through actual package exports, not aliases/relative paths.",
                    edge.line,
                  );
                else if (!hasPublicExports(edge.target, name))
                  finding(
                    problems,
                    "unproven-public-export",
                    file,
                    "Resolved cross-unit package lacks an explicit export map.",
                    edge.line,
                  );
              } else if (
                !to &&
                !hostPackage(name) &&
                !hostPackage(edge.specifier)
              )
                finding(
                  problems,
                  "opaque-dependency",
                  file,
                  `External dependency ${JSON.stringify(edge.specifier)} is outside the declared graph; no portability inference.`,
                  edge.line,
                );
              if (to) pending.push(edge.target);
            }
          }
        }
      }
  }
  result.resolution = problems.some(
    (p) =>
      ![
        "opaque-dependency",
        "unproven-public-export",
        "opaque-declaration",
        "unproven-declaration-boundary",
      ].includes(p.code),
  )
    ? "incomplete"
    : "complete";
  result.status = problems.length
    ? "incomplete"
    : mode === "resolve"
      ? "resolved"
      : violations.length
        ? "deny"
        : "allow";
  return result;
}

function hasPublicExports(file: string, name: string): boolean {
  let dir = path.dirname(file);
  while (dir !== path.dirname(dir)) {
    try {
      const p = JSON.parse(
        readFileSync(path.join(dir, "package.json"), "utf8"),
      ) as { name?: unknown; exports?: unknown };
      return p.name === name && p.exports !== undefined && p.exports !== null;
    } catch {
      dir = path.dirname(dir);
    }
  }
  return false;
}
