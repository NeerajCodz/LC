import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { Group, REVISION } from "three";
import ts from "typescript";

export const root = fileURLToPath(new URL("../../../../", import.meta.url));
const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const springHead = "1e4f3227bf2a4027b4f47f02fc5b810b82cf0ea2";
const mainParent = "110adf06645eba0f318f4121af037b80a2703382";
const frozenHashes = {
  "components/flowers/BotanicalStem.tsx":
    "8a22b65c843ebb0a157e00eb8fd88a649a5e6d17fa4c7bf56fca88ce9d4bc32a",
  "components/flowers/canna/Canna.tsx":
    "ff2ecea865a59921ed61c6824405dce2ef165fac995904da3552a27fd0b6132d",
  "components/flowers/canna/CannaFoliage.tsx":
    "fc8e4767fbce8e6c51064e16aa11265f537dcff84f421a9309dcad889c2ec52d",
  "components/flowers/canna/cannaLeaf.ts":
    "b97eda1f5c3995054c9f2452a425965221b42114ccaedef15ec4cb5790c43377",
  "lib/flowers/wind.ts":
    "9bdb7211c382ca629a1c035777ee4058c1b4f68403b5b182254c93e7a285fcb1",
  "lib/flowers/structure.ts":
    "35ff0b52f20c5175d803e43954c0b6a9954531ff3a292d97fbddbaf5a648d50e",
  "components/flowers/FlowerPlant.tsx":
    "4ad32b088aaf18b7302281d7bf41bfd6e545b3527e8822e42ab74b168459b83f",
} as const;
type PinnedPath = keyof typeof frozenHashes;
function git(...args: string[]) {
  return execFileSync("git", ["--no-replace-objects", ...args], {
    cwd: root,
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}
function sha256(bytes: string | Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}
for (const ref of [frozen, mainParent, springHead]) {
  try {
    assert.equal(git("cat-file", "-t", ref).toString().trim(), "commit");
  } catch (cause) {
    throw new Error(
      "Missing pinned LC commit " +
        ref +
        ". Use a non-shallow clone and explicitly run " +
        "git fetch --no-tags origin " +
        springHead +
        ". The oracle never fetches or falls back to a branch tip.",
      { cause },
    );
  }
}
assert.equal(
  git("rev-parse", springHead + "^@")
    .toString()
    .trim(),
  mainParent,
);
git("merge-base", "--is-ancestor", frozen, mainParent);
const sources = new Map<PinnedPath, ts.SourceFile>();
for (const [path, hash] of Object.entries(frozenHashes) as [
  PinnedPath,
  string,
][]) {
  const bytes = git("show", frozen + ":" + path);
  assert.equal(sha256(bytes), hash, path);
  sources.set(
    path,
    ts.createSourceFile(
      path,
      bytes.toString("utf8"),
      ts.ScriptTarget.Latest,
      true,
    ),
  );
}
const threeDir = dirname(createRequire(import.meta.url).resolve("three"));
assert.equal(
  JSON.parse(readFileSync(resolve(threeDir, "../package.json"), "utf8"))
    .version,
  "0.185.0",
);
assert.equal(REVISION, "185");

function one<T>(values: T[], label: string): T {
  assert.equal(values.length, 1, label);
  return values[0]!;
}
function descendants<T extends ts.Node>(
  node: ts.Node,
  select: (item: ts.Node) => item is T,
): T[] {
  const matches: T[] = [];
  function visit(current: ts.Node) {
    if (select(current)) matches.push(current);
    ts.forEachChild(current, visit);
  }
  visit(node);
  return matches;
}
function declaration(container: ts.Node, name: string) {
  const decl = one(
    descendants(container, ts.isVariableDeclaration).filter(
      (candidate) =>
        ts.isIdentifier(candidate.name) && candidate.name.text === name,
    ),
    name,
  );
  assert.ok(decl.initializer, name);
  return decl.initializer;
}
function property(node: ts.Expression, name: string) {
  assert.ok(ts.isObjectLiteralExpression(node));
  return one(
    node.properties.filter(
      (part): part is ts.PropertyAssignment =>
        ts.isPropertyAssignment(part) &&
        ts.isIdentifier(part.name) &&
        part.name.text === name,
    ),
    name,
  ).initializer.getText();
}
function emit(source: string) {
  const result = ts.transpileModule(source, {
    fileName: "index.cts",
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.Node16,
      strict: true,
    },
  });
  assert.deepEqual(result.diagnostics, []);
  return result.outputText;
}
export function isolatedExports<T>(script: string): T {
  const exports = {};
  runInNewContext(
    script,
    {
      exports,
      require() {
        throw new Error("Standalone runtime must not import");
      },
    },
    { timeout: 2000 },
  );
  return exports as T;
}

const canna = sources.get("components/flowers/canna/Canna.tsx")!;
const anatomy = declaration(canna, "anatomy");
const structure = declaration(canna, "cannaStructure");
const base = declaration(
  sources.get("lib/flowers/structure.ts")!,
  "BASE_STRUCTURE",
);
assert.ok(ts.isObjectLiteralExpression(base));
assert.ok(
  !base.properties.some((node) => node.name?.getText() === "supportHeight"),
);
assert.ok(ts.isObjectLiteralExpression(structure));
assert.ok(
  !structure.properties.some(
    (node) => node.name?.getText() === "supportHeight",
  ),
);
export const cannaSupport = 0;
export const cannaStemLength = Number(property(structure, "stemLength"));
assert.equal(property(anatomy, "leafTilt"), "CANNA_LEAF_TILT");
export const cannaTilt = Number(
  declaration(
    sources.get("components/flowers/canna/cannaLeaf.ts")!,
    "CANNA_LEAF_TILT",
  ).getText(),
);
export const cannaNodes = runInNewContext(
  "(" + property(anatomy, "nodes") + ")",
) as readonly NodeInput[];

interface NodeInput {
  readonly t: number;
  readonly angle: number;
  readonly scale?: number;
  readonly offset?: readonly [number, number, number];
}
interface PoseInput {
  readonly stemLength: number;
  readonly supportHeight: number;
  readonly leafTilt?: number;
  readonly growth: number;
  readonly motion: {
    readonly x: number;
    readonly z: number;
    readonly drop: number;
  };
  readonly scenePhaseSeconds: number;
  readonly bladeWind: number;
}
interface WindProfile {
  readonly stiffness: number;
  readonly damping: number;
  readonly flutter: number;
}
const wind = isolatedExports<{
  readonly supportedBendWeight: (height: number, support: number) => number;
  readonly WIND_PROFILES: { readonly canna: WindProfile };
}>(emit(sources.get("lib/flowers/wind.ts")!.text));
export const cannaProfile = wind.WIND_PROFILES.canna;
const resolvedWindExpression = declaration(
  sources.get("components/flowers/FlowerPlant.tsx")!,
  "wind",
).getText();
export function resolvedCannaWind(
  windStrength: number,
  reducedMotion: boolean,
): number {
  return runInNewContext(resolvedWindExpression, {
    windStrength,
    reducedMotion,
    profile: cannaProfile,
  });
}

const foliage = sources.get("components/flowers/canna/CannaFoliage.tsx")!;
for (const [name, factories] of [
  ["CannaLeaf", ["createCannaLeafGeometry", "createCannaLeafNeckGeometry"]],
  ["CannaNodeDecoration", ["createSheath"]],
] as const) {
  const fn = one(
    descendants(foliage, ts.isFunctionDeclaration).filter(
      (decl) => decl.name?.text === name,
    ),
    name,
  );
  assert.deepEqual(
    descendants(fn, ts.isJsxAttribute)
      .filter((attr) => attr.name.getText() === "create")
      .map((attr) => attr.initializer?.getText()),
    factories.map((factory) => "{" + factory + "}"),
  );
}
const botanicalStem = sources.get("components/flowers/BotanicalStem.tsx")!;
const activeCall = one(
  descendants(botanicalStem, ts.isCallExpression).filter(
    (call) => call.expression.getText() === "useActiveFrame",
  ),
  "real BotanicalStem active callback",
);
const active = activeCall.arguments[0];
assert.ok(active && ts.isArrowFunction(active) && ts.isBlock(active.body));
const clampedGrowth = declaration(active.body, "g").getText();
const leafForEach = one(
  descendants(active.body, ts.isCallExpression).filter(
    (call) => call.expression.getText() === "anatomy.nodes.forEach",
  ),
  "actual leaf frame loop",
);
const nodeFrame = leafForEach.arguments[0];
assert.ok(
  nodeFrame && ts.isArrowFunction(nodeFrame) && ts.isBlock(nodeFrame.body),
);
assert.equal(
  nodeFrame.parameters.map((p) => p.name.getText()).join(","),
  "node,i",
);
const cutoff = nodeFrame.body.statements.findIndex(
  (statement) =>
    ts.isVariableStatement(statement) &&
    statement.declarationList.declarations.some(
      (decl) => decl.name.getText() === "decoration",
    ),
);
assert.equal(
  cutoff,
  7,
  "select only the exact leaf statements preceding decoration",
);
const leafStatements = nodeFrame.body.statements
  .slice(0, cutoff)
  .map((item) => item.getFullText());
const actualFrameSource =
  "const g = " +
  clampedGrowth +
  ";\n(" +
  nodeFrame.parameters.map((p) => p.getText()).join(",") +
  ") => {" +
  leafStatements.join("\n") +
  "\n}";
export function actualLeafGroup(
  node: NodeInput,
  ordinal: number,
  pose: PoseInput,
): Group {
  const group = new Group();
  const callback = runInNewContext(actualFrameSource, {
    anatomy: { leafTilt: pose.leafTilt },
    groups: { current: { [ordinal]: group } },
    growth: { current: pose.growth },
    time: { current: pose.scenePhaseSeconds },
    motion: { current: pose.motion },
    wind: pose.bladeWind,
    length: pose.stemLength,
    support: pose.supportHeight,
    supportedBendWeight: wind.supportedBendWeight,
  }) as (node: NodeInput, ordinal: number) => void;
  callback(node, ordinal);
  group.updateMatrix();
  return group;
}

type SpringPoint = { observedSeconds: number; bloom: number; growth: number };
interface SpringSnapshot extends SpringPoint {
  readonly simulatedSeconds: number;
  readonly motion: {
    readonly x: number;
    readonly z: number;
    readonly drop: number;
    readonly headY: number;
  };
}
interface SpringReplay {
  advance(
    point: SpringPoint & {
      targetX: number;
      targetZ: number;
      reducedMotion?: boolean;
    },
  ): SpringSnapshot;
}
const springDir = "packages/physics/src/legacy-plant-spring-replay-preview";
const springPath = springDir + "/index.ts";
assert.equal(
  git("rev-parse", springHead + ":" + springPath)
    .toString()
    .trim(),
  "fd598f6ed3a3bfc2c58c895559a2c2d1855911f0",
);
const springBytes = git("show", springHead + ":" + springPath);
assert.equal(
  sha256(springBytes),
  "7d7f04164775c809ec6bfdd481a383509bfac013d3e69ed4231ea86f4b42b53f",
);
assert.equal(
  sha256(git("show", springHead + ":" + springDir + "/tsconfig.json")),
  "7502f1f8c85f3c8e0c8c827871f67feaa1c5e700b89e0bf3be67c4a696c3b141",
);
const springJs = emit(springBytes.toString("utf8"));
assert.equal(
  sha256(springJs),
  "551298e9e04e983e4de59a46904847ea5e568a3ca20f1cd85e18d0ff63973810",
);
const { createPlantSpringReplay } = isolatedExports<{
  createPlantSpringReplay(
    profile: {
      stiffness: number;
      damping: number;
      bendingLength: number;
      stemLength: number;
    },
    point: SpringPoint,
  ): SpringReplay;
}>(springJs);
export function makeCannaReplay(initial: SpringPoint) {
  return createPlantSpringReplay(
    {
      stiffness: cannaProfile.stiffness,
      damping: cannaProfile.damping,
      stemLength: cannaStemLength,
      bendingLength: cannaStemLength,
    },
    initial,
  );
}
