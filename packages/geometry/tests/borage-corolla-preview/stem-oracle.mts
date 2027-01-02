import assert from "node:assert/strict";
import { readFile, realpath } from "node:fs/promises";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import type * as Three from "three";
import type * as MergeSource from "three/addons/utils/BufferGeometryUtils.js";
import type { StemAnatomy } from "../../../../components/flowers/BotanicalStem.js";
import type * as BorageSource from "../../../../components/flowers/borage/borageGeometry.js";
import type * as LeafSource from "../../../../components/flowers/borage/borageLeaf.js";
import type { FlowerStructure, Quality, Vec3 } from "../../../../lib/flowers/types.js";
import type * as WindSource from "../../../../lib/flowers/wind.js";
import type * as NoiseSource from "../../../../lib/three/noise.js";
import type * as TubeSource from "../../../../lib/three/organicTube.js";
import {
  frozenCheckout, frozenThreeRoot, manifest, readFrozenSources, withFrozenModules,
} from "./frozen-checkout.mjs";

type Geometry = Three.BufferGeometry;
type TubeOptions = Parameters<typeof TubeSource.createOrganicTube>[0];
type Hair = ReturnType<typeof BorageSource.borageStemHairs>[number];
type FrozenStem = { stem: Geometry; positions: Float32Array; normals: Float32Array };

const external = process.env.BORAGE_FROZEN_CHECKOUT;
assert.ok(external, "Stem parity requires BORAGE_FROZEN_CHECKOUT pointing to a separate pinned checkout");
const root = await frozenCheckout(external);
const runner = await realpath(new URL("../../../../", import.meta.url));
assert.notEqual(relative(runner, fileURLToPath(root)), "", "The frozen stem checkout must differ from the test checkout");
const extraPins: Record<string, string> = JSON.parse(
  await readFile(new URL("frozen-stem-sources.json", import.meta.url), "utf8"),
);
// The stem does not load the corolla's surface batch or pose modules.
const sharedPins = { ...manifest.sha256 };
delete sharedPins["lib/three/surfaceBatch.ts"];
delete sharedPins["lib/three/surfaceBatchPose.ts"];
const bytes = await readFrozenSources(root, { ...sharedPins, ...extraPins }, true);
const threeRoot = await frozenThreeRoot(root, true);
const geometryPath = "components/flowers/borage/borageGeometry.ts";
const leafPath = "components/flowers/borage/borageLeaf.ts";
const runtimeBytes = new Map([...Object.keys(sharedPins), leafPath].map((path) => [path, verified(path)]));
const { borage, leaf, noise, wind, tube, three, merge } = await withFrozenModules(
  root, runtimeBytes, threeRoot, async (source, loadThree) => ({
    borage: await source<typeof BorageSource>(geometryPath),
    leaf: await source<typeof LeafSource>(leafPath),
    noise: await source<typeof NoiseSource>("lib/three/noise.ts"),
    wind: await source<typeof WindSource>("lib/flowers/wind.ts"),
    tube: await source<typeof TubeSource>("lib/three/organicTube.ts"),
    three: await loadThree<typeof Three>("three"),
    merge: await loadThree<typeof MergeSource>("three/addons/utils/BufferGeometryUtils.js"),
  }),
);
const { createOrganicTube } = tube;

function verified(path: string) {
  const source = bytes.get(path);
  assert.ok(source, `Unpinned frozen stem source: ${path}`);
  return source;
}

function syntax(path: string) {
  return ts.createSourceFile(path, verified(path).toString("utf8"), ts.ScriptTarget.Latest, true);
}

function only<T>(matches: T[], name: string): T {
  assert.equal(matches.length, 1, `Expected one frozen ${name}`);
  return matches[0];
}

function initializer(body: ts.SourceFile | ts.Block, name: string) {
  const declaration = only(body.statements.filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .filter((node) => ts.isIdentifier(node.name) && node.name.text === name), name);
  assert.ok(declaration.initializer, `Missing frozen initializer ${name}`);
  return declaration.initializer;
}

function fn(body: ts.SourceFile, name: string) {
  return only(body.statements.filter(ts.isFunctionDeclaration)
    .filter((node) => node.name?.text === name), name);
}

function functionBody(body: ts.SourceFile, name: string) {
  const { body: block } = fn(body, name);
  assert.ok(block, `Missing frozen function body ${name}`);
  return block;
}

function functionExpression(body: ts.SourceFile, name: string) {
  const node = fn(body, name);
  const keyword = only(node.getChildren().filter((child) => child.kind === ts.SyntaxKind.FunctionKeyword), name);
  return body.text.slice(keyword.getStart(), node.end);
}

function called(node: ts.Node, name: string): node is ts.CallExpression {
  return ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name;
}

function callback(args: ts.NodeArray<ts.Expression>, name: string) {
  const arrow = args[0];
  assert.ok(arrow && ts.isArrowFunction(arrow), `Missing frozen ${name} callback`);
  return arrow;
}

function memo(body: ts.Block, name: string) {
  const node = initializer(body, name);
  assert.ok(called(node, "useMemo"), `Missing frozen memo ${name}`);
  return callback(node.arguments, name).getText();
}

// The only executable oracle expressions here come from hash-verified sources.
// Supply the original lexical dependencies; React, JSX and rendering never run.
function compile<T>(expression: string, ...parameters: string[]) {
  const { outputText, diagnostics } = ts.transpileModule(`const extracted = (${expression});`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.deepEqual(diagnostics, [], "Frozen expression must compile without JSX or diagnostics");
  return Function(...parameters, `"use strict";\n${outputText}\nreturn extracted;`) as (...args: unknown[]) => T;
}

const borageAst = syntax("components/flowers/borage/Borage.tsx");
const stemAst = syntax("components/flowers/BotanicalStem.tsx");
const stemBody = functionBody(stemAst, "BotanicalStem");
const baseStructure = compile(initializer(syntax("lib/flowers/structure.ts"), "BASE_STRUCTURE").getText())();
const structure = compile<FlowerStructure>(initializer(borageAst, "borageStructure").getText(),
  "BASE_STRUCTURE", "BORAGE_HEAD_CENTER")(baseStructure, borage.BORAGE_HEAD_CENTER);
const anatomy = compile<StemAnatomy>(initializer(borageAst, "anatomy").getText(),
  "BORAGE_LEAF_TILT", "BORAGE_FOLIAGE_NODES")(leaf.BORAGE_LEAF_TILT, leaf.BORAGE_FOLIAGE_NODES);
const hairyAnatomyMemo = compile<() => StemAnatomy>(memo(functionBody(borageAst, "BorageStem"), "hairyAnatomy"),
  "anatomy", "props", "borageStemHairs");
const geometryMemo = compile<() => FrozenStem>(memo(stemBody, "geometry"),
  "anatomy", "length", "quality", "structure", "createOrganicTube", "joinOrgans");
const hairFunction = compile<typeof BorageSource.borageStemHairs>(
  functionExpression(syntax(geometryPath), "borageStemHairs"), "createOrganicTube", "seededRandom", "Vector3",
);
const join = compile<(parts: Geometry[]) => Geometry>(
  functionExpression(syntax("lib/three/floralOrgans.ts"), "joinOrgans"), "mergeGeometries",
)(merge.mergeGeometries);

const frame = only(stemBody.statements.filter(ts.isExpressionStatement)
  .map((statement) => statement.expression).filter((node) => called(node, "useActiveFrame"))
  .map((node) => callback(node.arguments, "useActiveFrame")), "BotanicalStem frame");
assert.ok(ts.isBlock(frame.body));
const firstAttachment = only(frame.body.statements.filter(ts.isVariableStatement)
  .filter((statement) => statement.declarationList.declarations.some(
    (node) => ts.isIdentifier(node.name) && node.name.text === "state" &&
      node.initializer?.getText() === "attachmentState.current",
  )), "stem frame attachment boundary");
// The leading statements write the actual stem mesh; the remainder positions separate attachments.
const applyRest = compile<() => void>(
  `${stemAst.text.slice(frame.getStart(), firstAttachment.getStart())}}`,
  "geometry", "growth", "length", "motion", "support", "supportedBendWeight", "supportedBendSlope",
);

function rootedPlacement() {
  const stem: ts.JsxSelfClosingElement[] = [];
  function collect(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText() === "StemComponent") stem.push(node);
    ts.forEachChild(node, collect);
  }
  collect(functionBody(syntax("components/flowers/FlowerPlant.tsx"), "FlowerPlant"));
  const placements: ts.ConditionalExpression[] = [];
  for (let node: ts.Node | undefined = only(stem, "StemComponent").parent; node; node = node.parent) {
    if (!ts.isJsxElement(node) || node.openingElement.tagName.getText() !== "group") continue;
    for (const attribute of node.openingElement.attributes.properties) {
      if (!ts.isJsxAttribute(attribute) || attribute.name.getText() !== "position") continue;
      const value = attribute.initializer;
      if (value && ts.isJsxExpression(value) && value.expression &&
        ts.isConditionalExpression(value.expression) && value.expression.condition.getText() === "rooted") {
        placements.push(value.expression);
      }
    }
  }
  const mounting = compile<Vec3 | undefined>(only(placements, "rooted stem placement").getText(),
    "rooted", "structure");
  assert.equal(mounting(false, structure), undefined);
  const translation = mounting(true, structure);
  assert.ok(translation);
  return translation;
}

const translation = rootedPlacement();
const rootedTransform = new three.Matrix4().makeTranslation(...translation);

function channels(geometry: Geometry) {
  const { index } = geometry;
  const position = geometry.getAttribute("position").array;
  const normal = geometry.getAttribute("normal").array;
  const color = geometry.getAttribute("color").array;
  assert.ok(position instanceof Float32Array && normal instanceof Float32Array && color instanceof Float32Array);
  assert.ok(index?.array instanceof Uint16Array);
  return { position, normal, color, index: index.array };
}

export function frozenStem(quality: Quality) {
  const { stemLength: length, stemRadius: radius, supportHeight = 0 } = structure;
  let carrier: Geometry | undefined;
  const positionRoots: number[] = [];
  const normalRoots: number[] = [];
  const seeds: number[] = [];
  let draws = 0;
  class TracedVector extends three.Vector3 {
    override fromBufferAttribute(attribute: Three.BufferAttribute, index: number) {
      if (attribute === carrier?.getAttribute("position")) positionRoots.push(index);
      if (attribute === carrier?.getAttribute("normal")) normalRoots.push(index);
      return super.fromBufferAttribute(attribute, index);
    }
  }
  const tracedHairs = hairFunction((options: TubeOptions) => {
    assert.equal(carrier, undefined, "Expected one frozen carrier");
    carrier = createOrganicTube(options);
    return carrier;
  }, (seed: number) => {
    seeds.push(seed);
    const random = noise.seededRandom(seed);
    return () => {
      draws++;
      return random();
    };
  }, TracedVector);
  let hairs: Hair[] | undefined;
  const hairyAnatomy = hairyAnatomyMemo(anatomy, { quality, structure }, (...args: Parameters<typeof tracedHairs>) => {
    assert.equal(hairs, undefined, "Expected one frozen descriptor batch");
    hairs = tracedHairs(...args);
    return hairs;
  })();
  assert.ok(carrier && hairs);
  assert.strictEqual(hairyAnatomy.extras, hairs);
  assert.deepEqual(hairs, borage.borageStemHairs(quality, length, radius));
  assert.deepEqual(seeds, [6421]);
  assert.equal(draws, 3 * hairs.length);
  assert.equal(positionRoots.length, hairs.length);
  assert.deepEqual(normalRoots, positionRoots);

  const partOptions: TubeOptions[] = [];
  let parts: Geometry[] | undefined;
  const geometry = geometryMemo(hairyAnatomy, length, quality, structure, (options: TubeOptions) => {
    partOptions.push(options);
    return createOrganicTube(options);
  }, (inputs: Geometry[]) => {
    assert.equal(parts, undefined, "Expected one frozen stem join");
    parts = inputs;
    return join(inputs);
  })();
  assert.ok(parts);
  assert.equal(parts.length, hairs.length + 1);
  const constructed = parts.map(channels);
  const carrierChannels = channels(carrier);
  assert.deepEqual(carrierChannels.position, constructed[0].position);
  assert.deepEqual(carrierChannels.normal, constructed[0].normal);
  assert.deepEqual(carrierChannels.index, constructed[0].index);
  const raw = channels(geometry.stem);
  const construction = { ...raw, position: geometry.positions, normal: geometry.normals };
  applyRest(geometry, { current: 1 }, length, { current: { x: 0, z: 0, drop: 0 } }, supportHeight,
    wind.supportedBendWeight, wind.supportedBendSlope)();
  const posed = channels(geometry.stem);
  const { points } = partOptions[0];
  const stemVertices = constructed[0].position.length / 3;
  const cap = (vertex: number) => new three.Vector3().fromArray(posed.position, 3 * vertex).toArray();
  const anchors = {
    root: points[0],
    head: points[points.length - 1],
    baseCap: cap(stemVertices - 2),
    tipCap: cap(stemVertices - 1),
  };
  const rootedAnchors = Object.fromEntries(Object.entries(anchors).map(([name, point]) =>
    [name, new three.Vector3(...point).applyMatrix4(rootedTransform).toArray()],
  ));
  geometry.stem.dispose();
  parts.forEach((part) => part.dispose());
  return {
    constructed, construction, posed, partOptions, hairs,
    rootVertices: positionRoots, carrierPosition: carrierChannels.position,
    cymeDatum: borage.borageCymeAxis(0), stalkDatum: borage.BORAGE_STALKS[0].points[0],
    anchors, rootedAnchors, translation,
  };
}
