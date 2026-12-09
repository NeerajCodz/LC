// Static inventory: never import or execute the catalog being audited.
import ts from "typescript";
import fs from "node:fs";
import assert from "node:assert/strict";
const fail = (message) => {
  throw new Error(message);
};
const id = (node, name) => ts.isIdentifier(node) && node.text === name;
function parse(text, filename) {
  const sf = ts.createSourceFile(
    filename,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  if (sf.parseDiagnostics.length)
    fail(filename + ": invalid TypeScript syntax");
  return sf;
}
function unwrap(node) {
  while (
    node &&
    (ts.isAsExpression(node) || ts.isParenthesizedExpression(node))
  )
    node = node.expression;
  return node;
}
function decl(statement, name) {
  if (!ts.isVariableStatement(statement)) return;
  const ds = statement.declarationList.declarations;
  if (ds.length !== 1 || !id(ds[0].name, name)) return;
  assert(
    statement.declarationList.flags & ts.NodeFlags.Const,
    name + " must be const",
  );
  const init = unwrap(ds[0].initializer);
  assert(
    init && ts.isArrayLiteralExpression(init),
    name + " must be an array literal",
  );
  return init;
}
function slug(n) {
  if (!ts.isStringLiteral(n) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(n.text))
    fail("expected literal slug: " + n.getText());
  return n.text;
}
function entry(n) {
  if (!ts.isObjectLiteralExpression(n)) fail("expected catalog object");
  let value;
  for (const p of n.properties) {
    if (
      !ts.isPropertyAssignment(p) ||
      !(ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))
    )
      fail("unsupported catalog property: " + p.getText());
    if (p.name.text === "type") {
      if (value !== undefined) fail("multiple type properties");
      value = slug(p.initializer);
    }
  }
  if (value === undefined) fail("catalog entry has no type");
  return value;
}
// Whitelist only the observed read patterns. An unrecognized reference could alias,
// mutate or export the arrays; halt for human inspection instead of skipping it.
const shape = (node) => {
  if (ts.isIdentifier(node) || ts.isStringLiteral(node))
    return [node.kind, node.text];
  return [
    node.kind,
    ...node
      .getChildren()
      .filter((n) => n.kind !== ts.SyntaxKind.CommaToken)
      .map(shape),
  ];
};
const same = (a, b) => JSON.stringify(shape(a)) === JSON.stringify(shape(b));
const known = (s) => parse(s, "allowed.ts").statements[0];
const reads = [
  known("export type FlowerType = (typeof FLOWER_TYPES)[number];"),
  known('import { FLOWER_TYPES, type FlowerType } from "./types";'),
  known(
    "export function getFlower(type: FlowerType): FlowerInfo { return FLOWERS.find((flower) => flower.type === type)!; }",
  ),
  known(
    'export function isFlowerType(value: unknown): value is FlowerType { return (typeof value === "string" && FLOWER_TYPES.includes(value as FlowerType)); }',
  ),
];
const sort = known(
  "FLOWERS.sort((a,b) => FLOWER_TYPES.indexOf(a.type) - FLOWER_TYPES.indexOf(b.type));",
);
function forbidRefs(node) {
  if (ts.isIdentifier(node) && /^(FLOWERS|FLOWER_TYPES)$/.test(node.text))
    fail("unsupported inventory reference: " + node.parent.getText());
  ts.forEachChild(node, forbidRefs);
}
function inventory(typeText, catalogText) {
  const declared = [],
    catalog = [];
  let typeDecl = false,
    catalogDecl = false,
    sorted = false;
  for (const [kind, text] of [
    ["types", typeText],
    ["catalog", catalogText],
  ]) {
    const sf = parse(text, kind + ".ts");
    for (const s of sf.statements) {
      const arr = decl(s, kind === "types" ? "FLOWER_TYPES" : "FLOWERS");
      if (arr) {
        forbidRefs(arr);
        if (kind === "types") {
          if (typeDecl) fail("duplicate type declaration");
          typeDecl = true;
          declared.push(...arr.elements.map(slug));
        } else {
          if (catalogDecl) fail("duplicate catalog declaration");
          catalogDecl = true;
          catalog.push(
            ...arr.elements.map((n) => ({ slug: entry(n), source: "literal" })),
          );
        }
        continue;
      }
      if (
        (kind === "types" ? reads.slice(0, 1) : reads.slice(1)).some((r) =>
          same(s, r),
        )
      )
        continue;
      if (
        kind === "catalog" &&
        ts.isExpressionStatement(s) &&
        ts.isCallExpression(s.expression)
      ) {
        const call = s.expression,
          target = call.expression;
        if (
          ts.isPropertyAccessExpression(target) &&
          id(target.expression, "FLOWERS") &&
          id(target.name, "push")
        ) {
          if (
            !catalogDecl ||
            sorted ||
            call.questionDotToken ||
            target.questionDotToken ||
            call.arguments.length !== 1 ||
            call.typeArguments
          )
            fail("unsupported push form/order");
          const obj = call.arguments[0];
          forbidRefs(obj);
          catalog.push({ slug: entry(obj), source: "push" });
          continue;
        }
        if (same(s, sort) && catalogDecl && !sorted) {
          sorted = true;
          continue;
        }
      }
      forbidRefs(s);
    }
  }
  if (!typeDecl || !catalogDecl) fail("missing inventory declaration");
  const slugs = catalog.map((x) => x.slug);
  const duplicates = (a) =>
    [...new Set(a.filter((x, i) => a.indexOf(x) !== i))].sort();
  const comparison = {
    duplicateTypes: duplicates(declared),
    duplicateCatalog: duplicates(slugs),
    missing: [...new Set(declared.filter((x) => !slugs.includes(x)))].sort(),
    extra: [...new Set(slugs.filter((x) => !declared.includes(x)))].sort(),
  };
  const ok = Object.values(comparison).every((a) => !a.length);
  return {
    parser: ts.version,
    ok,
    counts: {
      types: declared.length,
      literal: catalog.filter((e) => e.source === "literal").length,
      push: catalog.filter((e) => e.source === "push").length,
      catalog: catalog.length,
    },
    sortObserved: sorted,
    comparison,
    declared,
    catalog,
  };
}
export { inventory };
if (import.meta.main) {
  assert.equal(
    JSON.parse(
      fs.readFileSync(new URL(import.meta.resolve("typescript/package.json"))),
    ).version,
    "6.0.2",
    "lock-pinned wrapper required",
  );
  assert.equal(ts.version, "6.0.3", "lock-pinned underlying parser required");
  const result = inventory(
    ...["types", "catalog"].map((f) =>
      fs.readFileSync("lib/flowers/" + f + ".ts", "utf8"),
    ),
  );
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
