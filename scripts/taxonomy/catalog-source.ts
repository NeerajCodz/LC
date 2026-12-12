import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

export interface CatalogMetadata {
  slug: string;
  name: string;
  scientificName: string;
  family: string;
}

interface LegacyLocator {
  path: string;
  exportName: string;
}

const typesPath = "lib/flowers/types.ts";
const catalogPath = "lib/flowers/catalog.ts";
const dispatcherPath = "components/flowers/Flower.tsx";
const slugShape = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const printer = ts.createPrinter({ removeComments: true });

function fail(node: ts.Node, detail: string): never {
  const file = node.getSourceFile();
  const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
  throw new Error(`${file.fileName}:${line + 1}: ${detail}`);
}

function parse(path: string, text: string) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const diagnostics = (
    source as ts.SourceFile & {
      parseDiagnostics: readonly ts.Diagnostic[];
    }
  ).parseDiagnostics;
  const issue = diagnostics[0];
  if (issue) {
    const { line } = source.getLineAndCharacterOfPosition(issue.start ?? 0);
    const message = ts.flattenDiagnosticMessageText(issue.messageText, "\n");
    throw new Error(
      `${path}:${line + 1}: unsupported TypeScript source: ${message}`,
    );
  }
  return source;
}

function readSource(root: string, path: string) {
  const expected = join(realpathSync(root), path);
  if (
    !lstatSync(expected, { throwIfNoEntry: false })?.isFile() ||
    realpathSync(expected) !== expected
  ) {
    throw new Error(`${path} must resolve to the local regular source file`);
  }
  return parse(path, readFileSync(expected, "utf8"));
}

function printed(node: ts.Node) {
  return printer.printNode(ts.EmitHint.Unspecified, node, node.getSourceFile());
}

function canonicalStatement(statement: string) {
  return printed(parse("supported.tsx", statement).statements[0]);
}

// Compare supported read-only helpers by syntax, not comments or line wrapping.
function normalizedSyntax(node: ts.Node): unknown[] {
  const childKeys = node
    .getChildren()
    .filter(
      (child) =>
        child.kind !== ts.SyntaxKind.SemicolonToken && !ts.isJSDoc(child),
    )
    .map(normalizedSyntax);
  const spelling = ts.isStringLiteral(node) ? node.text : node.getText();
  return [node.kind, childKeys.length ? childKeys : spelling];
}

function syntaxKey(node: ts.Node): string {
  return JSON.stringify(normalizedSyntax(node));
}

function supportedSyntax(statement: string) {
  return syntaxKey(parse("supported.tsx", statement).statements[0]);
}

const catalogSort = canonicalStatement(
  "FLOWERS.sort((a, b) => FLOWER_TYPES.indexOf(a.type) - FLOWER_TYPES.indexOf(b.type));",
);
const catalogReads = new Set([
  supportedSyntax(
    "export function getFlower(type: FlowerType): FlowerInfo { return FLOWERS.find((flower) => flower.type === type)!; }",
  ),
  supportedSyntax(
    `export function isFlowerType(value: unknown): value is FlowerType { return (typeof value === "string" && FLOWER_TYPES.includes(value as FlowerType)); }`,
  ),
]);
const dispatchRead = supportedSyntax(
  "export function Flower({ type, ...props }: FlowerProps) { const Species = SPECIES[type]; return <Species {...props} />; }",
);

function isTypeDeclaration(node: ts.Node) {
  return ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node);
}

function isIdentifier(node: ts.Node | undefined, name: string) {
  return !!node && ts.isIdentifier(node) && node.text === name;
}

function namedConstant(node: ts.Statement, name: string, exported = false) {
  if (
    !ts.isVariableStatement(node) ||
    !(node.declarationList.flags & ts.NodeFlags.Const) ||
    node.declarationList.declarations.length !== 1
  )
    return;
  const modifiers = node.modifiers ?? [];
  if (
    modifiers.length !== (exported ? 1 : 0) ||
    (exported && modifiers[0].kind !== ts.SyntaxKind.ExportKeyword)
  )
    return;
  const declaration = node.declarationList.declarations[0];
  return isIdentifier(declaration.name, name)
    ? declaration.initializer
    : undefined;
}

function stringValue(
  value: ts.Expression | undefined,
  field: string,
  at: ts.Node,
) {
  if (!value || !ts.isStringLiteral(value) || !value.text.trim()) {
    return fail(at, `${field} must be a nonempty string literal`);
  }
  return value.text;
}

function expectSlug(value: string, at: ts.Node) {
  if (!slugShape.test(value)) return fail(at, `invalid literal slug: ${value}`);
  return value;
}

function propertyName(name: ts.PropertyName, at: ts.Node) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  return fail(at, "expected a static property name");
}

function declaredSlugs(source: ts.SourceFile) {
  let slugs: Map<string, ts.Node> | undefined;
  for (const statement of source.statements) {
    if (isTypeDeclaration(statement)) continue;
    const raw = namedConstant(statement, "FLOWER_TYPES", true);
    if (
      slugs ||
      !raw ||
      !ts.isAsExpression(raw) ||
      !ts.isTypeReferenceNode(raw.type) ||
      !isIdentifier(raw.type.typeName, "const") ||
      raw.type.typeArguments ||
      !ts.isArrayLiteralExpression(raw.expression)
    ) {
      fail(
        statement,
        "unsupported FLOWER_TYPES declaration: expected const literal array as const",
      );
    }
    slugs = new Map();
    for (const entry of raw.expression.elements) {
      const slug = expectSlug(
        stringValue(entry, "FLOWER_TYPES slug", entry),
        entry,
      );
      if (slugs.has(slug)) fail(entry, `duplicate FLOWER_TYPES slug: ${slug}`);
      slugs.set(slug, entry);
    }
  }
  if (!slugs?.size) fail(source, "missing nonempty FLOWER_TYPES declaration");
  return [...slugs.keys()];
}

function assertSameSlugs(
  slugs: string[],
  found: ReadonlyMap<string, unknown>,
  at: ts.Node,
  sourceName: string,
) {
  const declared = new Set(slugs);
  const missing = slugs.filter((slug) => !found.has(slug));
  const unknown = [...found.keys()].filter((slug) => !declared.has(slug));
  if (missing.length || unknown.length) {
    fail(
      at,
      `${sourceName} slug drift: missing [${missing.join(", ")}]; unknown [${unknown.join(", ")}]`,
    );
  }
}

function isPaletteColor(node: ts.Expression) {
  if (
    !ts.isPropertyAccessExpression(node) ||
    node.questionDotToken ||
    node.name.text !== "body"
  )
    return false;
  const outer = node.expression;
  if (ts.isPropertyAccessExpression(outer) && !outer.questionDotToken)
    return isIdentifier(outer.expression, "PETAL_PALETTES");
  return (
    ts.isElementAccessExpression(outer) &&
    !outer.questionDotToken &&
    isIdentifier(outer.expression, "PETAL_PALETTES") &&
    ts.isStringLiteral(outer.argumentExpression)
  );
}

function metadata(entry: ts.Expression) {
  if (!ts.isObjectLiteralExpression(entry))
    return fail(entry, "FLOWERS entry must be a literal record");
  const fields = new Map<string, ts.Expression>();
  let usesPalette = false;
  for (const property of entry.properties) {
    if (!ts.isPropertyAssignment(property))
      fail(property, "expected static property assignment in FLOWERS record");
    const name = propertyName(property.name, property);
    if (fields.has(name)) fail(property, `duplicate FLOWERS property: ${name}`);
    if (name === "color" && isPaletteColor(property.initializer)) {
      usesPalette = true;
      fields.set(name, property.initializer);
      continue;
    }
    if (
      ![
        "type",
        "name",
        "latin",
        "family",
        "description",
        "detail",
        "color",
      ].includes(name)
    ) {
      fail(property, `unsupported FLOWERS property: ${name}`);
    }
    stringValue(property.initializer, name, property);
    fields.set(name, property.initializer);
  }
  const field = (key: string) => stringValue(fields.get(key), key, entry);
  const row: CatalogMetadata = {
    slug: expectSlug(field("type"), entry),
    name: field("name"),
    scientificName: field("latin"),
    family: field("family"),
  };
  return { row, usesPalette };
}

type CatalogBinding = "FLOWER_TYPES" | "PETAL_PALETTES";

function catalogBinding(
  statement: ts.ImportDeclaration,
): CatalogBinding | undefined {
  if (!ts.isStringLiteral(statement.moduleSpecifier)) return;
  const clause = statement.importClause;
  if (
    !clause ||
    clause.isTypeOnly ||
    clause.name ||
    !clause.namedBindings ||
    !ts.isNamedImports(clause.namedBindings)
  )
    return;
  const items = clause.namedBindings.elements;
  if (items.some((item) => item.propertyName)) return;
  if (
    statement.moduleSpecifier.text === "./palettes" &&
    items.length === 1 &&
    items[0].name.text === "PETAL_PALETTES" &&
    !items[0].isTypeOnly
  ) {
    return "PETAL_PALETTES";
  }
  if (
    statement.moduleSpecifier.text === "./types" &&
    items.length === 2 &&
    items.some(
      (item) => item.name.text === "FLOWER_TYPES" && !item.isTypeOnly,
    ) &&
    items.some((item) => item.name.text === "FlowerType" && item.isTypeOnly)
  ) {
    return "FLOWER_TYPES";
  }
}

export function readCatalogMetadata(root: string): CatalogMetadata[] {
  const slugs = declaredSlugs(readSource(root, typesPath));
  const source = readSource(root, catalogPath);
  const rows = new Map<string, CatalogMetadata>();
  let initialized = false;
  let sorted = false;
  let paletteUsed = false;
  const bindings = new Map<CatalogBinding, ts.ImportDeclaration>();
  const add = (entry: ts.Expression) => {
    const { row, usesPalette } = metadata(entry);
    paletteUsed ||= usesPalette;
    if (rows.has(row.slug)) fail(entry, `duplicate FLOWERS slug: ${row.slug}`);
    rows.set(row.slug, row);
  };
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const binding = catalogBinding(statement);
      if (!binding) fail(statement, "unsupported FLOWERS catalog import");
      if (bindings.has(binding)) fail(statement, `duplicate ${binding} import`);
      bindings.set(binding, statement);
      continue;
    }
    if (
      isTypeDeclaration(statement) ||
      (ts.isFunctionDeclaration(statement) &&
        catalogReads.has(syntaxKey(statement)))
    )
      continue;
    const initializer = namedConstant(statement, "FLOWERS", true);
    if (
      initializer &&
      !initialized &&
      ts.isArrayLiteralExpression(initializer)
    ) {
      initialized = true;
      initializer.elements.forEach(add);
      continue;
    }
    const value = ts.isExpressionStatement(statement)
      ? statement.expression
      : undefined;
    if (
      value &&
      ts.isCallExpression(value) &&
      !value.questionDotToken &&
      !value.typeArguments &&
      ts.isPropertyAccessExpression(value.expression) &&
      !value.expression.questionDotToken &&
      isIdentifier(value.expression.expression, "FLOWERS")
    ) {
      if (value.expression.name.text === "sort") {
        if (!initialized || sorted || printed(statement) !== catalogSort)
          fail(statement, "unsupported FLOWERS sort");
        sorted = true;
        continue;
      }
      if (
        value.expression.name.text === "push" &&
        initialized &&
        !sorted &&
        value.arguments.length > 0
      ) {
        value.arguments.forEach(add);
        continue;
      }
    }
    fail(statement, "unsupported FLOWERS declaration or mutation");
  }
  if (!initialized || !sorted)
    fail(source, "missing FLOWERS initializer or canonical sort");
  if (!bindings.has("FLOWER_TYPES"))
    fail(source, "missing FLOWER_TYPES import from ./types");
  const palette = bindings.get("PETAL_PALETTES");
  if (paletteUsed && !palette)
    fail(source, "missing PETAL_PALETTES import for palette color reference");
  if (!paletteUsed && palette)
    fail(
      palette,
      "unused PETAL_PALETTES import without palette color references",
    );
  assertSameSlugs(slugs, rows, source, "FLOWERS");
  return slugs.map((slug) => rows.get(slug)!);
}

function regularTrackedFiles(root: string) {
  // Git uses the empty blob for intent-to-add placeholders. Calculate it for
  // this repository's object format rather than assuming fixed SHA-1 bytes.
  const emptyBlob = execFileSync(
    "git",
    ["hash-object", "-t", "blob", "--stdin"],
    {
      cwd: root,
      encoding: "utf8",
      input: "",
    },
  ).trim();
  const entries = execFileSync(
    "git",
    [
      "ls-files",
      "--stage",
      "-z",
      "--",
      "components/flowers",
      typesPath,
      catalogPath,
    ],
    { cwd: root, encoding: "utf8" },
  );
  return new Set(
    entries.split("\0").flatMap((line) => {
      const match = /^100(?:644|755) ([a-f0-9]+) 0\t([^\n]+)$/.exec(line);
      return match && match[1] !== emptyBlob ? [match[2]] : [];
    }),
  );
}

function regularSourcePath(
  root: string,
  tracked: Set<string>,
  path: string,
  at?: ts.Node,
) {
  const absolute = join(root, path);
  const reject = (detail: string): never => {
    if (at) return fail(at, detail);
    throw new Error(detail);
  };
  if (!tracked.has(path))
    return reject(
      `${path} must have a nonempty regular Git-tracked V1 index entry`,
    );
  if (
    !lstatSync(absolute, { throwIfNoEntry: false })?.isFile() ||
    realpathSync(absolute) !== absolute
  ) {
    return reject(`${path} must resolve to the tracked V1 source path`);
  }
  return absolute;
}

function concreteNamedExportCount(source: ts.SourceFile, name: string): number {
  let total = 0;
  for (const statement of source.statements) {
    if (!ts.canHaveModifiers(statement)) continue;
    const modifiers = ts.getModifiers(statement);
    const has = (kind: ts.SyntaxKind) =>
      modifiers?.some((modifier) => modifier.kind === kind);
    if (
      !has(ts.SyntaxKind.ExportKeyword) ||
      has(ts.SyntaxKind.DefaultKeyword) ||
      has(ts.SyntaxKind.DeclareKeyword)
    )
      continue;
    if (ts.isFunctionDeclaration(statement)) {
      if (statement.body && isIdentifier(statement.name, name)) total++;
    } else if (ts.isClassDeclaration(statement)) {
      if (isIdentifier(statement.name, name)) total++;
    } else if (ts.isVariableStatement(statement)) {
      total += statement.declarationList.declarations.filter(
        (declaration) =>
          !!declaration.initializer && isIdentifier(declaration.name, name),
      ).length;
    }
  }
  return total;
}

function refuseCompetingModule(
  absolute: string,
  path: string,
  suffixes: readonly string[],
  at: ts.Node,
) {
  const extensionLength = ".tsx".length;
  const stem = absolute.slice(0, -extensionLength);
  for (const suffix of suffixes) {
    if (lstatSync(stem + suffix, { throwIfNoEntry: false })) {
      fail(
        at,
        `${path} has ambiguous extensionless resolution: ${path.slice(0, -extensionLength)}${suffix}`,
      );
    }
  }
}

export function readLegacyEntrypoints(root: string, rows: CatalogMetadata[]) {
  const checkout = realpathSync(root);
  const tracked = regularTrackedFiles(checkout);
  for (const path of [typesPath, catalogPath, dispatcherPath])
    regularSourcePath(checkout, tracked, path);
  const source = readSource(checkout, dispatcherPath);
  // The V1 callers import "./Flower"/"./flowers/Flower". Under the checked
  // TypeScript bundler resolver a sibling .ts takes priority over this .tsx.
  refuseCompetingModule(
    join(checkout, dispatcherPath),
    dispatcherPath,
    [".ts"],
    source,
  );
  const names = new Map<string, { specifier: string; exportName: string }>();
  let registry: ts.ObjectLiteralExpression | undefined;
  for (const statement of source.statements) {
    if (
      ts.isExpressionStatement(statement) &&
      ts.isStringLiteral(statement.expression) &&
      statement.expression.text === "use client"
    )
      continue;
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const clause = statement.importClause;
      const bindings = clause?.namedBindings;
      if (clause?.isTypeOnly) continue;
      if (!clause || clause.name || !bindings || !ts.isNamedImports(bindings))
        fail(statement, "expected static named V1 module import");
      for (const item of bindings.elements) {
        if (item.isTypeOnly) continue;
        if (names.has(item.name.text))
          fail(item, `duplicate named V1 import: ${item.name.text}`);
        names.set(item.name.text, {
          specifier: statement.moduleSpecifier.text,
          exportName: (item.propertyName ?? item.name).text,
        });
      }
      continue;
    }
    const init = namedConstant(statement, "SPECIES");
    if (!registry && init && ts.isObjectLiteralExpression(init)) {
      registry = init;
      continue;
    }
    if (
      ts.isFunctionDeclaration(statement) &&
      syntaxKey(statement) === dispatchRead
    )
      continue;
    fail(statement, "unsupported SPECIES declaration or mutation");
  }
  if (!registry) fail(source, "missing SPECIES literal registry");
  const references = new Map<string, ts.Identifier>();
  for (const property of registry.properties) {
    if (
      !ts.isPropertyAssignment(property) ||
      !ts.isIdentifier(property.initializer)
    ) {
      fail(property, "expected static slug to named import in SPECIES");
    }
    const slug = expectSlug(propertyName(property.name, property), property);
    if (references.has(slug)) fail(property, `duplicate SPECIES slug: ${slug}`);
    references.set(slug, property.initializer);
  }
  assertSameSlugs(
    rows.map(({ slug }) => slug),
    references,
    registry,
    "SPECIES",
  );

  const mapped = rows.map((row) => {
    const ref = references.get(row.slug)!;
    const imported = names.get(ref.text);
    if (!imported) return fail(ref, `${row.slug} requires a named import`);
    const match = /^\.\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([A-Za-z_$][\w$]*)$/.exec(
      imported.specifier,
    );
    if (!match || match[1] !== row.slug)
      return fail(ref, `${row.slug} requires a same-slug local V1 module path`);
    const path = `components/flowers/${match[1]}/${match[2]}.tsx`;
    const absolute = regularSourcePath(checkout, tracked, path, ref);
    refuseCompetingModule(
      absolute,
      path,
      [".ts", ".d.ts", ".js", ".jsx", ".mts", ".mjs", ".cts", ".cjs", ""],
      ref,
    );
    const named = concreteNamedExportCount(
      readSource(checkout, path),
      imported.exportName,
    );
    if (!named)
      return fail(
        ref,
        `${path} does not directly define named export ${imported.exportName}`,
      );
    if (named > 1)
      return fail(
        ref,
        `${path} has duplicate concrete named export ${imported.exportName}`,
      );
    const locator: LegacyLocator = { path, exportName: imported.exportName };
    return { ...row, module: locator };
  });
  return {
    schema: "lc-tax003-v1-authored-entrypoints/1",
    entries: mapped,
  } as const;
}
