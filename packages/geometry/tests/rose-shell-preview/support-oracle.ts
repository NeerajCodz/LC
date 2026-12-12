import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import type { BufferGeometry } from "three";
import { legacyPetalDefaults, legacyShell } from "./oracle";

const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const hashes = {
  "components/flowers/Calyx.tsx":
    "5101b6be745e195a0392ee7b7a208508dacd136789de8f56332d1476802e8aaa",
  "components/flowers/LeafSprig.tsx":
    "d90ac06f5731a2ff3007d7ae4d728475a771f0b2b63277ff57514d4b35c1ce02",
  "lib/flowers/foliage.ts":
    "8388f049c9af7ec3b9665902fa3ad9b99951bec6b4044d6e81b3a7451a83a45d",
} as const;

// Read original objects, not the current checkout and not new copied raw fixtures.
// Missing frozen history is an explicit failure; no network or substitute profiles.
function frozen(path: keyof typeof hashes): ts.SourceFile {
  const source = execFileSync("git", ["show", `${revision}:${path}`], {
    cwd: dirname(fileURLToPath(import.meta.url)),
    encoding: "utf8",
  });
  assert.equal(createHash("sha256").update(source).digest("hex"), hashes[path]);
  return ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.ES2022,
    true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

// Evaluate only the original data object, not the app or any rendering/material code.
const foliageSource = frozen("lib/flowers/foliage.ts");
const foliageDeclarations: ts.VariableDeclaration[] = [];
for (const statement of foliageSource.statements) {
  if (ts.isVariableStatement(statement)) {
    for (const declaration of statement.declarationList.declarations) {
      if (
        ts.isIdentifier(declaration.name) &&
        declaration.name.text === "FOLIAGE"
      ) {
        foliageDeclarations.push(declaration);
      }
    }
  }
}
assert.equal(foliageDeclarations.length, 1);
const foliageInitializer = foliageDeclarations[0].initializer;
assert.ok(
  foliageInitializer && ts.isObjectLiteralExpression(foliageInitializer),
);
const foliage = new Function(
  `"use strict"; return (${foliageInitializer.getText(foliageSource)});`,
)() as Record<string, object>;
assert.ok(Object.hasOwn(foliage, "rose"));

function originalCall(
  path: "components/flowers/Calyx.tsx" | "components/flowers/LeafSprig.tsx",
  component: "Calyx" | "LeafSprig",
  variable: "sepal" | "geometry",
): (quality: string) => BufferGeometry {
  const source = frozen(path);
  const components = source.statements.filter(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === component,
  );
  assert.equal(components.length, 1);
  const body = components[0].body;
  assert.ok(body);
  const declarations = body.statements.flatMap((statement) =>
    ts.isVariableStatement(statement)
      ? [...statement.declarationList.declarations]
      : [],
  );
  if (component === "LeafSprig") {
    const profiles = declarations.filter(
      (declaration) =>
        ts.isIdentifier(declaration.name) &&
        declaration.name.text === "profile",
    );
    assert.equal(profiles.length, 1);
    const initializer = profiles[0].initializer;
    assert.ok(initializer && ts.isElementAccessExpression(initializer));
    assert.ok(
      ts.isIdentifier(initializer.expression) &&
        initializer.expression.text === "FOLIAGE",
    );
    assert.ok(
      ts.isIdentifier(initializer.argumentExpression) &&
        initializer.argumentExpression.text === "type",
    );
  }
  const selected = declarations.filter(
    (declaration) =>
      ts.isIdentifier(declaration.name) && declaration.name.text === variable,
  );
  assert.equal(selected.length, 1);
  const memo = selected[0].initializer;
  assert.ok(memo && ts.isCallExpression(memo));
  assert.ok(
    ts.isIdentifier(memo.expression) && memo.expression.text === "useMemo",
  );
  assert.equal(memo.arguments.length, 2);
  const callback = memo.arguments[0];
  assert.ok(ts.isArrowFunction(callback) && callback.parameters.length === 0);
  const call = callback.body;
  assert.ok(ts.isCallExpression(call));
  assert.ok(
    ts.isIdentifier(call.expression) &&
      call.expression.text === "createPetalGeometry",
  );
  assert.equal(call.arguments.length, 3);
  const [profile, seed, quality] = call.arguments;
  assert.ok(ts.isObjectLiteralExpression(profile));
  const spread = profile.properties[0];
  assert.ok(ts.isSpreadAssignment(spread));
  assert.ok(
    ts.isIdentifier(spread.expression) && spread.expression.text === "PETAL",
  );
  assert.ok(ts.isNumericLiteral(seed));
  assert.ok(ts.isIdentifier(quality) && quality.text === "quality");
  // The unmodified call expression supplies all profile values, ternaries,
  // defaults and the authored seed. None come from the preview implementation.
  const evaluate = new Function(
    "createPetalGeometry",
    "PETAL",
    "profile",
    "type",
    "quality",
    `"use strict"; return (${call.getText(source)});`,
  );
  return (tier) =>
    evaluate(
      legacyShell,
      legacyPetalDefaults,
      foliage.rose,
      "rose",
      tier,
    ) as BufferGeometry;
}

export const legacySupportShell = {
  sepal: originalCall("components/flowers/Calyx.tsx", "Calyx", "sepal"),
  "leaf-blade": originalCall(
    "components/flowers/LeafSprig.tsx",
    "LeafSprig",
    "geometry",
  ),
};
