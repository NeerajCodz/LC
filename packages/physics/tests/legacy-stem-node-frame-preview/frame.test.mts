import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { Matrix4, Object3D, REVISION, Vector3 } from "three";
import ts from "typescript";
import type * as Preview from "../../src/legacy-stem-node-frame-preview/index.js";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const frozen = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const springCommit = "1e4f3227bf2a4027b4f47f02fc5b810b82cf0ea2";
const reviewedMain = "110adf06645eba0f318f4121af037b80a2703382";

function git(args: string[]) {
  return execFileSync("git", ["--no-replace-objects", ...args], {
    cwd: root,
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}
function gitBlob(ref: string, path: string) {
  return git(["show", ref + ":" + path]);
}
for (const commit of [frozen, reviewedMain, springCommit]) {
  try {
    assert.equal(
      git(["cat-file", "-t", commit]).toString("utf8").trim(),
      "commit",
    );
  } catch (cause) {
    throw new Error(
      "Missing pinned public LC test commit " +
        commit +
        ". Use a non-shallow clone of https://github.com/NeerajCodz/LC.git and run " +
        "git fetch --no-tags origin " +
        springCommit +
        ". Tests do not substitute a later branch tip or fetch on their own.",
      { cause },
    );
  }
}
assert.equal(
  git(["rev-parse", springCommit + "^@"])
    .toString("utf8")
    .trim(),
  reviewedMain,
  "the reviewed #613 snapshot must have its pinned main commit as sole parent",
);
git(["merge-base", "--is-ancestor", frozen, reviewedMain]);
function sha256(bytes: string | Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}
const frozenHashes = {
  "lib/three/plantAttachments.ts":
    "840b5bed19a5104c582d40fe8e67949a762935a1c76c4c774de5f971ecaa74f5",
  "lib/flowers/wind.ts":
    "9bdb7211c382ca629a1c035777ee4058c1b4f68403b5b182254c93e7a285fcb1",
  "components/flowers/BotanicalStem.tsx":
    "8a22b65c843ebb0a157e00eb8fd88a649a5e6d17fa4c7bf56fca88ce9d4bc32a",
  "components/flowers/canna/Canna.tsx":
    "ff2ecea865a59921ed61c6824405dce2ef165fac995904da3552a27fd0b6132d",
  "components/flowers/passionflower/Passionflower.tsx":
    "8ee0593b4cde6576f3a0ff200f1e019ddac22d75338fbeb411f751e05e3d1e82",
  "components/flowers/FlowerPlant.tsx":
    "4ad32b088aaf18b7302281d7bf41bfd6e545b3527e8822e42ab74b168459b83f",
} as const;
function frozenSource(path: keyof typeof frozenHashes) {
  const bytes = gitBlob(frozen, path);
  assert.equal(sha256(bytes), frozenHashes[path], path);
  return bytes.toString("utf8");
}
const sources = Object.fromEntries(
  (Object.keys(frozenHashes) as (keyof typeof frozenHashes)[]).map((path) => [
    path,
    frozenSource(path),
  ]),
);
assert.equal(REVISION, "185");
assert.equal(
  JSON.parse(
    readFileSync(resolve(root, "node_modules/three/package.json"), "utf8"),
  ).version,
  "0.185.0",
);

function legacyObject(path: keyof typeof frozenHashes, name: string) {
  const f = ts.createSourceFile(
    path,
    sources[path]!,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declarations = f.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => Array.from(statement.declarationList.declarations))
    .filter((decl) => ts.isIdentifier(decl.name) && decl.name.text === name);
  assert.equal(declarations.length, 1, name);
  const initializer = declarations[0]!.initializer;
  assert.ok(initializer && ts.isObjectLiteralExpression(initializer));
  return { f, initializer };
}
function property(object: ts.ObjectLiteralExpression, name: string) {
  const matches = object.properties.filter(
    (item): item is ts.PropertyAssignment =>
      ts.isPropertyAssignment(item) &&
      ts.isIdentifier(item.name) &&
      item.name.text === name,
  );
  assert.equal(matches.length, 1, name);
  return matches[0]!.initializer;
}
const cannaPath = "components/flowers/canna/Canna.tsx";
const canna = legacyObject(cannaPath, "cannaStructure");
const anatomy = legacyObject(cannaPath, "anatomy");
const authoredNodes = property(anatomy.initializer, "nodes");
assert.ok(ts.isArrayLiteralExpression(authoredNodes));
const cannaNodes = runInNewContext(
  "(" + authoredNodes.getText(anatomy.f) + ")",
) as readonly Preview.LegacyStemNode[];
const cannaLength = Number(
  property(canna.initializer, "stemLength").getText(canna.f),
);
const passiflora = legacyObject(
  "components/flowers/passionflower/Passionflower.tsx",
  "passionflowerStructure",
);
const support = Number(
  property(passiflora.initializer, "supportHeight").getText(passiflora.f),
);

function runIsolated<T>(
  script: string,
  imports: ReadonlyMap<string, unknown> = new Map(),
): T {
  const exports = {};
  const sandbox = {
    exports,
    require(specifier: string) {
      if (imports.has(specifier)) return imports.get(specifier);
      throw new Error("Standalone runtime must not import");
    },
    get process() {
      throw new Error("Standalone runtime must not use host process");
    },
  };
  runInNewContext(script, sandbox, { timeout: 2000 });
  return exports as T;
}

function emitIsolated(source: string) {
  return ts.transpileModule(source, {
    fileName: "index.cts",
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.Node16,
      strict: true,
    },
  }).outputText;
}
// Execute complete, hash-verified V1 modules from Git objects, not snippets
// of copied source or imports resolved through a mutable checkout.
const wind = runIsolated<typeof import("../../../../lib/flowers/wind.js")>(
  emitIsolated(sources["lib/flowers/wind.ts"]!),
);
const { writeStemNodeMatrix } = runIsolated<
  typeof import("../../../../lib/three/plantAttachments.js")
>(
  emitIsolated(sources["lib/three/plantAttachments.ts"]!),
  new Map([["../flowers/wind", wind]]),
);

interface SpringPoint {
  observedSeconds: number;
  bloom: number;
  growth: number;
}
interface Replay {
  advance(input: SpringPoint & { targetX: number; targetZ: number }): {
    growth: number;
    motion: { x: number; z: number; drop: number; headY: number };
  };
}
const springModule = "packages/physics/src/legacy-plant-spring-replay-preview";
const springSourcePath = springModule + "/index.ts";
assert.equal(
  git(["rev-parse", springCommit + ":" + springSourcePath])
    .toString("utf8")
    .trim(),
  "fd598f6ed3a3bfc2c58c895559a2c2d1855911f0",
);
const springTs = gitBlob(springCommit, springSourcePath);
assert.equal(
  sha256(springTs),
  "7d7f04164775c809ec6bfdd481a383509bfac013d3e69ed4231ea86f4b42b53f",
);
const springConfig = gitBlob(springCommit, springModule + "/tsconfig.json");
assert.equal(
  sha256(springConfig),
  "7502f1f8c85f3c8e0c8c827871f67feaa1c5e700b89e0bf3be67c4a696c3b141",
);
const springJs = emitIsolated(springTs.toString("utf8"));
// This is the byte-exact independently checked #109 emitted artifact, not a
// recreation of spring logic or a mutable checkout dependency.
assert.equal(
  sha256(springJs),
  "551298e9e04e983e4de59a46904847ea5e568a3ca20f1cd85e18d0ff63973810",
);
const { createPlantSpringReplay } = runIsolated<{
  createPlantSpringReplay(
    profile: {
      stiffness: number;
      damping: number;
      bendingLength: number;
      stemLength: number;
    },
    point: SpringPoint,
  ): Replay;
}>(springJs);

const candidateEmitted = process.env.LC_STEM_NODE_EMITTED;
const sourcePath = resolve(
  root,
  "packages/physics/src/legacy-stem-node-frame-preview/index.ts",
);
const candidate = candidateEmitted
  ? runIsolated<typeof Preview>(readFileSync(candidateEmitted, "utf8"))
  : existsSync(sourcePath)
    ? await import("../../src/legacy-stem-node-frame-preview/index.js")
    : undefined;
function write(
  out: Float64Array,
  node: Preview.LegacyStemNode,
  pose: Preview.LegacyStemPose,
) {
  assert.ok(
    candidate?.writeLegacyStemNodeFrame,
    "Neutral stem-node frame writer is not implemented",
  );
  return candidate.writeLegacyStemNodeFrame(out, node, pose);
}
function legacy(
  node: Preview.LegacyStemNode,
  pose: Preview.LegacyStemPose,
): Matrix4 {
  return writeStemNodeMatrix(
    new Matrix4(),
    { t: node.t, angle: node.angle, offset: node.offset && [...node.offset] },
    {
      ...pose,
      get head(): never {
        throw new Error("Collar computation must not read the head");
      },
    },
  );
}
function compare(node: Preview.LegacyStemNode, pose: Preview.LegacyStemPose) {
  const out = new Float64Array(16).fill(77);
  const expected = legacy(node, pose);
  assert.equal(write(out, node, pose), out);
  assert.deepEqual(Array.from(out), expected.elements);
  return out;
}
const steady = {
  stemLength: cannaLength,
  supportHeight: 0,
  growth: 0.72,
  motion: { x: 0.42, z: -0.29, drop: 0.068 },
};

test("the frozen caller writes a decoration frame, distinct from head and leaf TRS", () => {
  assert.match(
    sources["components/flowers/BotanicalStem.tsx"]!,
    /writeStemNodeMatrix\(decoration\.matrix, node, state\);/,
  );
  assert.match(
    sources["components/flowers/BotanicalStem.tsx"]!,
    /matrixAutoUpdate=\{false\}/,
  );
  assert.match(
    sources["components/flowers/FlowerPlant.tsx"]!,
    /position=\{rooted \? \[0, structure\.stemLength, 0\] : undefined\}/,
  );
  assert.deepEqual(
    Array.from(cannaNodes, ({ t }) => t),
    [0.16, 0.32, 0.51, 0.68],
  );
  assert.equal(cannaLength, 2.25);
  assert.equal(support, 0.73);
});

test("all 16 entries match V1 for four authored Canna nodes at rest and through #109 motion", () => {
  for (const node of cannaNodes) {
    compare(node, { ...steady, growth: 1, motion: { x: 0, z: 0, drop: 0 } });
  }
  const { stiffness, damping } = wind.WIND_PROFILES.canna;
  const replay = createPlantSpringReplay(
    {
      stiffness,
      damping,
      stemLength: cannaLength,
      bendingLength: cannaLength,
    },
    { observedSeconds: 0, bloom: 0, growth: 0 },
  );
  let shearSeen = false;
  for (let tick = 0; tick <= 360; tick++) {
    const time = tick / 120;
    const gust = wind.gustEnvelope(time);
    const signed = wind.windLoad(time, 0.43, -0.28, gust);
    const state = replay.advance({
      observedSeconds: time,
      bloom: Math.max(0, Math.min(1, (time - 0.8) / 2)),
      growth: time / 3,
      targetX: signed * Math.cos(time * 2.5) * 0.47,
      targetZ: -signed * Math.sin(time * 3.2) * 0.3,
    });
    for (const node of cannaNodes) {
      const local = compare(node, {
        stemLength: cannaLength,
        supportHeight: 0,
        growth: state.growth,
        motion: state.motion,
      });
      if (local[4] !== 0 && local[6] !== 0) shearSeen = true;
      if (tick === 0) {
        assert.notEqual(
          local[13],
          state.motion.headY,
          "raw growth headY is not node growth with floor",
        );
        assert.equal(local[5], 0.03);
      }
    }
  }
  assert.ok(shearSeen);
});

test("zero wind displacement and slope below support do not erase authored growth/offset", () => {
  const rootNode = { t: 0, angle: 1.91 };
  for (const growth of [0, 0.03, 0.25, 1]) {
    const m = compare(rootNode, { ...steady, supportHeight: support, growth });
    assert.deepEqual([m[12], m[13], m[14]], [0, -cannaLength, 0]);
  }
  const offset = [0.037, -0.12, 0.022] as const;
  const still = { x: 0, z: 0, drop: 0 };
  for (const t of [support - 0.21, support]) {
    const node = { t, angle: -0.87, offset };
    const pose = { ...steady, supportHeight: support };
    const a = compare(node, pose);
    const b = compare(node, { ...pose, motion: still });
    assert.equal(a[4], 0);
    assert.equal(a[6], -0);
    for (const i of [5, 12, 13, 14]) assert.equal(a[i], b[i]);
    assert.notEqual(a[13], compare(node, { ...pose, growth: 0.4 })[13]);
  }
  const above = compare(
    { t: support + 1e-6, angle: 0.41, offset },
    { ...steady, supportHeight: support },
  );
  assert.notEqual(above[4], 0);
  assert.notEqual(above[6], 0);
  for (const cap of [0.95, 0.979, 1]) {
    compare({ t: 1, angle: -0.8, offset }, { ...steady, supportHeight: cap });
  }
});

function worldHierarchy(local: Matrix4, rooted: boolean) {
  const upper = new Object3D();
  upper.position.set(-0.42, 0.7, 1.17);
  upper.rotation.set(0.36, -0.28, 0.22, "XYZ");
  upper.scale.set(1.77, 0.63, 1.28);
  const plant = new Object3D();
  plant.position.set(1.19, -0.12, 0.54);
  plant.rotation.set(-0.13, 0.43, 0.27, "XYZ");
  plant.scale.setScalar(0.79);
  const rootPlacement = new Object3D();
  rootPlacement.position.y = rooted ? cannaLength : 0;
  const buffer = new Object3D();
  buffer.matrixAutoUpdate = false;
  buffer.matrix.copy(local);
  rootPlacement.add(buffer);
  plant.add(rootPlacement);
  upper.add(plant);
  upper.updateMatrixWorld(true);
  return { buffer, plant };
}

test("the exact collar composes through both authored origins without TRS reconstruction", () => {
  const node = { ...cannaNodes[2]!, offset: [0.08, -0.044, 0.061] as const };
  const actual = new Matrix4().fromArray(Array.from(compare(node, steady)));
  const expected = legacy(node, steady);
  const radius = 0.086;
  const tests = [
    new Vector3(0, 0, 0),
    new Vector3(radius, 0, 0),
    new Vector3(0, 0, radius),
    new Vector3(0.036, -0.037, -0.029),
    new Vector3(-radius, 0, 0),
  ];
  assert.ok(
    Math.abs(
      new Vector3(radius, 0, 0)
        .applyMatrix4(actual)
        .distanceTo(new Vector3().applyMatrix4(actual)) - radius,
    ) < 1e-15,
  );
  const positions: Vector3[] = [];
  for (const rooted of [false, true]) {
    const a = worldHierarchy(actual, rooted);
    const b = worldHierarchy(expected, rooted);
    assert.deepEqual(
      a.buffer.matrixWorld.elements,
      b.buffer.matrixWorld.elements,
    );
    for (const sample of tests) {
      assert.deepEqual(
        a.buffer.localToWorld(sample.clone()).toArray(),
        b.buffer.localToWorld(sample.clone()).toArray(),
      );
    }
    const worldOrigin = a.buffer.localToWorld(new Vector3());
    positions.push(worldOrigin);
    const worldRadii = Array.from({ length: 16 }, (_, i) => {
      const angle = (i * Math.PI) / 8;
      return worldOrigin.distanceTo(
        a.buffer.localToWorld(
          new Vector3(radius * Math.cos(angle), 0, radius * Math.sin(angle)),
        ),
      );
    });
    assert.ok(
      Math.max(...worldRadii) - Math.min(...worldRadii) > 0.01,
      "a ring stretches under the nonuniform ancestor",
    );
    const position = new Vector3(),
      orientation = a.buffer.quaternion.clone(),
      scale = new Vector3();
    a.buffer.matrixWorld.decompose(position, orientation, scale);
    const lossy = new Matrix4().compose(position, orientation, scale);
    assert.ok(
      tests.some(
        (sample) =>
          sample
            .clone()
            .applyMatrix4(lossy)
            .distanceTo(a.buffer.localToWorld(sample.clone())) > 0.001,
      ),
      "TRS reconstruction would lose inherited shear",
    );
    const frozenWrongOffset = a.plant.matrixWorld.clone();
    frozenWrongOffset.premultiply(
      new Matrix4().makeTranslation(0, rooted ? cannaLength : 0, 0),
    );
    frozenWrongOffset.multiply(actual);
    if (rooted)
      assert.ok(
        new Vector3().applyMatrix4(frozenWrongOffset).distanceTo(worldOrigin) >
          0.3,
      );
  }
  assert.ok(positions[0]!.distanceTo(positions[1]!) > 0.5);
});

test("finite singular and reversing V1 frames stay exact and are not called invertible", () => {
  const node = { t: 1, angle: 0 };
  const pose = {
    ...steady,
    stemLength: 1.5,
    growth: 0.5,
    motion: { x: 0.25, z: -0.125, drop: 0.5 },
  };
  const singular = compare(node, pose);
  assert.equal(new Matrix4().fromArray(Array.from(singular)).determinant(), 0);
  const reversing = compare(node, {
    ...pose,
    motion: { ...pose.motion, drop: 0.75 },
  });
  assert.ok(new Matrix4().fromArray(Array.from(reversing)).determinant() < 0);
});

test("foreign-realm Float64Array views work and no slot outside the view changes", () => {
  const out = runInNewContext("new Float64Array(20).fill(441)") as Float64Array;
  const view = out.subarray(2, 18);
  assert.equal(write(view, cannaNodes[0]!, steady), view);
  assert.deepEqual(Array.from(view), legacy(cannaNodes[0]!, steady).elements);
  assert.deepEqual([out[0], out[1], out[18], out[19]], [441, 441, 441, 441]);
});

test("invalid and late-overflow inputs reject before changing any output slot", () => {
  const node = cannaNodes[2]!;
  const target = new Float64Array(16).fill(934);
  const sentinel = Array.from(target);
  const cases: readonly [Preview.LegacyStemNode, Preview.LegacyStemPose][] = [
    [{ ...node, angle: NaN }, steady],
    [{ ...node, t: -0.1 }, steady],
    [{ ...node, t: 1.1 }, steady],
    [{ ...node, offset: [1, Infinity, -2] }, steady],
    [
      {
        ...node,
        offset: [1, 2] as unknown as readonly [number, number, number],
      },
      steady,
    ],
    [node, { ...steady, growth: -0.001 }],
    [node, { ...steady, supportHeight: 1.001 }],
    [node, { ...steady, stemLength: 0 }],
    [node, { ...steady, motion: { ...steady.motion, x: NaN } }],
    [node, { ...steady, stemLength: Number.MIN_VALUE }],
    [
      { ...node, t: 1, offset: [0, Number.MAX_VALUE, 0] },
      { ...steady, stemLength: Number.MAX_VALUE },
    ],
    [
      { ...node, t: 1, offset: [Number.MAX_VALUE, 0, 0] },
      {
        ...steady,
        growth: 1,
        motion: { ...steady.motion, x: Number.MAX_VALUE },
      },
    ],
  ];
  for (const [badNode, badPose] of cases) {
    assert.throws(() => write(target, badNode, badPose), {
      name: /^(RangeError|TypeError)$/,
    });
    assert.deepEqual(Array.from(target), sentinel);
  }
  for (const wrong of [
    new Float32Array(16),
    new Float64Array(15),
    new Float64Array(17),
    { length: 16, [Symbol.toStringTag]: "Float64Array" },
  ]) {
    assert.throws(() => write(wrong as Float64Array, node, steady), {
      name: "TypeError",
    });
  }
  const detached = new Float64Array(16);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  assert.throws(() => write(detached, node, steady), { name: "TypeError" });
});

test("a getter cannot resize the caller view between validation and element writes", () => {
  const backing = new ArrayBuffer(16 * Float64Array.BYTES_PER_ELEMENT, {
    maxByteLength: 17 * Float64Array.BYTES_PER_ELEMENT,
  });
  const target = new Float64Array(backing).fill(842);
  const node = {
    ...cannaNodes[1]!,
    get angle() {
      backing.resize(15 * Float64Array.BYTES_PER_ELEMENT);
      return 0.17;
    },
  };
  assert.throws(() => write(target, node, steady), { name: "TypeError" });
  assert.deepEqual(
    Array.from(target),
    Array.from({ length: 15 }, () => 842),
  );
});

test("pose reads are limited to stem state and node never reads blade/head properties", () => {
  const node = {
    ...cannaNodes[1]!,
    get scale(): never {
      throw new Error("unread blade scale");
    },
  };
  const motion = {
    ...steady.motion,
    get headY(): never {
      throw new Error("unread head rise");
    },
  };
  compare(node, { ...steady, motion });
});
