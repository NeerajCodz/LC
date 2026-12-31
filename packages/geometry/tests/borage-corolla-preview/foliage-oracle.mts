import assert from "node:assert/strict";
import { readFile, realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import type * as Three from "three";
import type * as LeafSource from "../../../../components/flowers/borage/borageLeaf.js";
import type { Quality } from "../../../../lib/flowers/types.js";
import type * as TubeSource from "../../../../lib/three/organicTube.js";
import {
  frozenCheckout, frozenThreeRoot, manifest, readFrozenSources, withFrozenModules,
} from "./frozen-checkout.mjs";

const checkout = process.env.BORAGE_FROZEN_CHECKOUT;
assert.ok(checkout, "Foliage parity requires BORAGE_FROZEN_CHECKOUT pointing to a separate pinned checkout");
const root = await frozenCheckout(checkout);
assert.notEqual(await realpath(root), await realpath(new URL("../../../../", import.meta.url)),
  `The frozen foliage checkout must differ from the test checkout: ${fileURLToPath(root)}`);

const leafPath = "components/flowers/borage/borageLeaf.ts";
const tubePath = "lib/three/organicTube.ts";
const foliagePath = "components/flowers/borage/BorageFoliage.tsx";
const floralPartsPath = "components/flowers/FloralParts.tsx";
const stemPins: Record<string, string> = JSON.parse(
  await readFile(new URL("frozen-stem-sources.json", import.meta.url), "utf8"),
);
const [runtime, jsx, threeRoot] = await Promise.all([
  readFrozenSources(root, {
    [leafPath]: stemPins[leafPath],
    ...Object.fromEntries([
      tubePath, "lib/three/noise.ts", "lib/three/specimenModel.ts", "lib/three/parametricShell.ts",
      "lib/three/petalDynamics.ts", "lib/three/petalContacts.ts", "lib/flowers/wind.ts",
    ].map((path) => [path, manifest.sha256[path]])),
  }, true),
  readFrozenSources(root, {
    [foliagePath]: "4a73828a1c0495b3906916bad8c82d86caffcfad44f1799b9593c38eae21e1c0",
    [floralPartsPath]: "1f0a78bc34cf79edf262fbf9e82abedd464578e2703cdf67d90105f334fc3502",
  }, true),
  frozenThreeRoot(root, true),
]);
const { leaf, tube, three } = await withFrozenModules(root, runtime, threeRoot, async (source, loadThree) => ({
  leaf: await source<typeof LeafSource>(leafPath),
  tube: await source<typeof TubeSource>(tubePath),
  three: await loadThree<typeof Three>("three"),
}));

function only<T>(matches: readonly T[], name: string) {
  assert.equal(matches.length, 1, `Expected one frozen ${name}`);
  return matches[0];
}

function component(path: string, name: string) {
  const bytes = jsx.get(path);
  assert.ok(bytes, `Unpinned frozen JSX: ${path}`);
  const source = ts.createSourceFile(path, bytes.toString("utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return only(source.statements.filter(ts.isFunctionDeclaration).filter((node) => node.name?.text === name), name);
}

function selfClosing(component: ts.FunctionDeclaration, name: string) {
  const matches: ts.JsxSelfClosingElement[] = [];
  function visit(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText() === name) matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(component);
  return only(matches, `<${name} />`);
}

function expression(prop: ts.JsxAttribute) {
  const { initializer } = prop;
  assert.ok(initializer && ts.isJsxExpression(initializer) && initializer.expression,
    `Expected a frozen expression for ${prop.name.getText()}`);
  return initializer.expression.getText();
}

type TubeOptions = Parameters<typeof TubeSource.createOrganicTube>[0];
type PetioleProps = Pick<TubeOptions, "points" | "radius" | "endRadius" | "color" | "flatten"> & { quality: Quality };

// Run the verified render bindings and OrganicPart geometry callback, not JSX,
// React, specimenOrganGeometry, or an independently transcribed set of options.
const foliage = component(foliagePath, "BorageLeaf");
const bindings = selfClosing(foliage, "OrganicPart").attributes.properties.map((prop) => {
  assert.ok(ts.isJsxAttribute(prop), "Expected explicit frozen OrganicPart props");
  return `${JSON.stringify(prop.name.getText())}: ${expression(prop)}`;
});
const petioleProps = Function("quality", "BORAGE_PETIOLE", `"use strict"; return { ${bindings.join(", ")} };`) as
  (quality: Quality, petiole: typeof leaf.BORAGE_PETIOLE) => PetioleProps;
const part = component(floralPartsPath, "OrganicPart");
assert.ok(part.body);
const props = only(part.parameters, "OrganicPart parameter");
assert.ok(ts.isObjectBindingPattern(props.name));
const geometry = only(part.body.statements.filter(ts.isVariableStatement)
  .flatMap((statement) => [...statement.declarationList.declarations])
  .filter((declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === "geometry"), "OrganicPart geometry");
const memo = geometry.initializer;
assert.ok(memo && ts.isCallExpression(memo) && ts.isIdentifier(memo.expression) && memo.expression.text === "useMemo");
const callback = memo.arguments[0];
assert.ok(callback && ts.isArrowFunction(callback));
const buildPetiole = Function("props", "createOrganicTube",
  `"use strict"; const ${props.name.getText()} = props; return (${callback.getText()})();`) as
  (props: PetioleProps, build: typeof TubeSource.createOrganicTube) => Three.BufferGeometry;

export const {
  BORAGE_LEAF: frozenBlade,
  BORAGE_PETIOLE: frozenPetioleRole,
  createBorageLeaf: frozenBladeGeometry,
  borageLeafHairs: frozenBladeHairs,
} = leaf;
export const { Color, Vector3 } = three;

export function frozenPetiole(quality: Quality) {
  let options: TubeOptions | undefined;
  const geometry = buildPetiole(petioleProps(quality, frozenPetioleRole), (input) => {
    options = input;
    return tube.createOrganicTube(input);
  });
  assert.ok(options, "Expected OrganicPart to build the frozen petiole");
  return { geometry, options };
}
