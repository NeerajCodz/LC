import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { audit, type Finding } from "./check.mts";

const pkg = "packages/taxonomy";
const entries = [
  "src/index.ts",
  "src/catalog.ts",
  "src/catalog-views.ts",
  "src/generated/authored-catalog.ts",
];
export const metadataManifest = {
  version: 1,
  units: [{ id: "taxonomy", role: "taxonomy", root: pkg, entries }],
  compilerOptions: {
    module: "NodeNext",
    moduleResolution: "NodeNext",
    target: "ES2022",
    lib: ["es2022"],
    types: [],
  },
};
const only = new Set(entries.map((path) => `${pkg}/${path}`));

function dynamicDependencies(root: string): Finding[] {
  const findings: Finding[] = [];
  for (const file of only) {
    const ast = ts.createSourceFile(
      file,
      readFileSync(join(root, file), "utf8"),
      ts.ScriptTarget.ES2022,
      true,
    );
    const visit = (node: ts.Node) => {
      if (
        ts.isImportEqualsDeclaration(node) ||
        (ts.isCallExpression(node) &&
          (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            (ts.isIdentifier(node.expression) &&
              node.expression.text === "require")))
      ) {
        findings.push({
          code: "dynamic-metadata-dependency",
          file,
          line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1,
          detail:
            "Private taxonomy metadata uses only static imports in its approved closure.",
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
  return findings;
}

/** Reuse production boundary resolution; the focused metadata closure is stricter than an entire taxonomy package. */
export function checkMetadataBoundary(root: string) {
  const result = audit(root, metadataManifest);
  if (result.resolution !== "complete") return result;
  const outside: Finding[] = [];
  for (const edge of result.edges) {
    if (!only.has(edge.from) || !only.has(edge.to))
      outside.push({
        code: "outside-metadata-closure",
        file: edge.from,
        detail: `${edge.specifier} resolves outside the private metadata closure to ${edge.to}.`,
      });
  }
  for (const link of result.declarations) {
    if (
      link.classification === "host" ||
      (link.classification === "owned" &&
        (!only.has(link.from) || !only.has(link.to)))
    )
      outside.push({
        code: "outside-metadata-closure",
        file: link.from,
        line: link.line,
        detail: `${link.symbol} reaches a declaration outside the private metadata closure: ${link.to}.`,
      });
  }
  const violations = [
    ...result.violations,
    ...outside,
    ...dynamicDependencies(root),
  ];
  return violations.length
    ? { ...result, status: "deny" as const, violations }
    : result;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const result = checkMetadataBoundary(resolve(process.argv[2] ?? "."));
  process.stdout.write(JSON.stringify(result) + "\n");
  process.exitCode =
    result.status === "allow" ? 0 : result.status === "deny" ? 1 : 2;
}
