/** Test-only execution of frozen repository objects, never a copied fixture. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import type { BufferGeometry, Group, InstancedMesh, Material } from "three";

const require = createRequire(import.meta.url);
const three: typeof import("three") = require("three");
const threePackage = JSON.parse(
  readFileSync(
    resolve(dirname(require.resolve("three")), "../package.json"),
    "utf8",
  ),
);
assert.equal(
  threePackage.version,
  "0.185.0",
  "oracle requires pinned real Three",
);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
export const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const hashes = {
  "components/flowers/FlowerPlant.tsx":
    "4ad32b088aaf18b7302281d7bf41bfd6e545b3527e8822e42ab74b168459b83f",
  "components/flowers/PetalWhorl.tsx":
    "f13a3891d320d1ddd0d737ce07460dfad248a152394c20d14c229c6bf1492626",
  "components/flowers/rose/roseStructure.ts":
    "b0bebc188406f563933379420922d70a239135805c186786751221a273164e02",
  "lib/three/geometry.ts":
    "7a2f746e46b76fc9e53fcb8d8d89b965255452370018cfa611dd48b0ecb191e6",
  "lib/three/noise.ts":
    "d5ace314791867e7f82b1cf489d1fad7708a0f7cf8bae09594cdc7d831e92b14",
  "lib/three/easing.ts":
    "7c3b6a185c560c526727d8edd8c92f5793fd4c91bf4bca736b55bd9a783028a8",
  "lib/flowers/wind.ts":
    "9bdb7211c382ca629a1c035777ee4058c1b4f68403b5b182254c93e7a285fcb1",
} as const;
const compiled = new Map<string, string>();
function load(
  path: keyof typeof hashes,
  imports: Record<string, unknown>,
): Record<string, unknown> {
  let code = compiled.get(path);
  if (!code) {
    const source = execFileSync("git", ["show", `${revision}:${path}`], {
      cwd: root,
    });
    assert.equal(
      createHash("sha256").update(source).digest("hex"),
      hashes[path],
      path,
    );
    code = ts.transpileModule(source.toString("utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    compiled.set(path, code);
  }
  const exports: Record<string, unknown> = {};
  new Function("require", "exports", code)((name: string) => {
    assert.ok(Object.hasOwn(imports, name), `unapproved oracle import ${name}`);
    return imports[name];
  }, exports);
  return exports;
}
export const noise = load("lib/three/noise.ts", {}) as {
  hashString(text: string): number;
  seededRandom(seed: number): () => number;
};
const easing = load("lib/three/easing.ts", {});
const wind = load("lib/flowers/wind.ts", {});
const geometry = load("lib/three/geometry.ts", { three, "./noise": noise });
interface Layer {
  count: number;
  profile: object;
  radius: number;
  height: number;
  angle: number;
}
const structure = load("components/flowers/rose/roseStructure.ts", {
  "@/lib/three/geometry": geometry,
}).roseStructure as { layers: Layer[] };
export const legacyShell = geometry.createPetalGeometry as (
  profile: object,
  seed: number,
  quality: string,
) => BufferGeometry;
export const roseLayers = structure.layers;
type Props = Record<string, unknown>;
interface Element {
  type: unknown;
  props: Props;
}
type Frame = (state: { pointer: { x: number; y: number } }, dt: number) => void;
interface Lifecycle {
  effects: (() => void | (() => void))[];
  frames: Frame[];
}
const isElement = (value: unknown): value is Element =>
  !!value && typeof value === "object" && "type" in value && "props" in value;
export interface OracleWhorl {
  readonly seed: number;
  readonly layer: Layer;
  readonly matrices: Float32Array;
  readonly colors: Float32Array;
  readonly weights: Float32Array;
  readonly geometry: BufferGeometry;
}
/**
 * Default executes FlowerPlant's FNV seed and JSX mapping. Explicit base seeds
 * replace captured whorl input: FlowerPlant has no seed override API. Addition
 * stays unwrapped here to exercise the frozen PRNG's own uint32 coercion.
 */
export function evaluateFrozenHead(
  bloom: number,
  quality = "overview",
  baseSeed?: number,
): { whorls: OracleWhorl[]; dispose(): void } {
  const cleanups: (() => void)[] = [];
  const lifecycles: Lifecycle[] = [];
  let current: Lifecycle;
  const activity = {};
  const react = {
    useRef: <T>(value: T) => ({ current: value }),
    useMemo: <T>(factory: () => T) => factory(),
    useEffect: (callback: () => void | (() => void)) =>
      current.effects.push(callback),
    useLayoutEffect: (callback: () => void | (() => void)) =>
      current.effects.push(callback),
    useContext: (context: unknown) => (context === activity ? true : null),
  };
  const jsx = {
    jsx: (type: unknown, props: Props): Element => ({ type, props }),
    jsxs: (type: unknown, props: Props): Element => ({ type, props }),
  };
  const hooks = {
    RenderActivity: activity,
    useActiveFrame: (callback: Frame) => current.frames.push(callback),
  };
  const omitted = () => {
    throw new Error("omitted organ must never execute");
  };
  const whorl = load("components/flowers/PetalWhorl.tsx", {
    react,
    "react/jsx-runtime": jsx,
    three,
    "@/hooks/useActiveFrame": hooks,
    "@/lib/three/geometry": geometry,
    // Shader/texture setup is irrelevant to placement. Retain a real CPU material.
    "@/lib/three/materials": {
      createPetalMaterial: () => new three.MeshBasicMaterial(),
    },
    "@/lib/three/noise": noise,
    "@/lib/three/easing": easing,
    "@/lib/flowers/wind": wind,
  }).PetalWhorl as (props: Props) => Element;
  const plant = load("components/flowers/FlowerPlant.tsx", {
    react,
    "react/jsx-runtime": jsx,
    three,
    "@/hooks/useActiveFrame": hooks,
    "@/lib/flowers/catalog": {
      getFlower: () => {
        throw new Error("explicit color avoids catalog access");
      },
    },
    "@/lib/flowers/palettes": { PETAL_PALETTES: {} },
    "@/lib/three/noise": noise,
    "@/lib/three/easing": easing,
    "@/lib/flowers/wind": wind,
    "../scene/GardenDynamics": { GardenEnvironment: {} },
    "@/hooks/useBloomAnimation": {
      useBloomAnimation: (value: number) => ({ current: value }),
    },
    "@/hooks/useFlowerInteraction": {
      useFlowerInteraction: () => ({
        current: { angle: 0, proximity: 0, velocity: 0 },
      }),
    },
    "./PetalWhorl": { PetalWhorl: whorl },
    "./Stem": { Stem: omitted },
    "./FlowerCore": { FlowerCore: omitted },
    "./Branch": { Branch: omitted },
    "./Calyx": { Calyx: omitted },
    "./FlowerInteraction": { FlowerInteraction: omitted },
    "./BotanicalStem": { HeadAttachmentPose: { Provider: omitted } },
    "@/lib/three/previewResidency": {
      releaseSceneGeometry: omitted,
      releaseSceneMaterialPrograms: omitted,
    },
  }).FlowerPlant as (props: Props) => Element;
  function invoke(component: (props: Props) => Element, props: Props): Element {
    current = { effects: [], frames: [] };
    lifecycles.push(current);
    return component(props);
  }
  const tree = invoke(plant, {
    structure,
    type: "rose",
    color: "white",
    bloom,
    quality,
    reducedMotion: true,
    animateEntrance: false,
    stem: false,
    leaves: false,
  });
  const captured: Props[] = [];
  function walk(value: unknown, parent?: Group) {
    if (Array.isArray(value)) {
      for (const child of value) walk(child, parent);
      return;
    }
    if (!isElement(value)) return;
    if (value.type === whorl) {
      captured.push(value.props);
      return;
    }
    let group = parent;
    if (value.type === "group") {
      group = new three.Group();
      parent?.add(group);
      if (value.props.position)
        group.position.fromArray(value.props.position as number[]);
      if (value.props.rotation)
        group.rotation.fromArray(
          value.props.rotation as [number, number, number],
        );
      if (typeof value.props.scale === "number")
        group.scale.setScalar(value.props.scale);
      if (value.props.ref)
        (value.props.ref as { current: Group }).current = group;
    }
    walk(value.props.children, group);
  }
  walk(tree);
  assert.equal(captured.length, 6, "actual FlowerPlant emitted six whorls");
  const meshes: InstancedMesh[] = [];
  for (const [index, props] of captured.entries()) {
    const element = invoke(
      whorl,
      baseSeed === undefined
        ? props
        : { ...props, seed: baseSeed + index * 127 },
    );
    assert.equal(element.type, "instancedMesh");
    const args = element.props.args as [BufferGeometry, Material, number];
    const mesh = new three.InstancedMesh(...args);
    (element.props.ref as { current: InstancedMesh }).current = mesh;
    meshes.push(mesh);
  }
  for (const lifecycle of lifecycles)
    for (const effect of lifecycle.effects) {
      const cleanup = effect();
      if (cleanup) cleanups.push(cleanup);
    }
  // Run unmodified plant and whorl frame callbacks. dt=0 + reducedMotion disables
  // dynamic terms. Head/root transforms are excluded: compare instanceMatrix only.
  for (const lifecycle of lifecycles)
    for (const frame of lifecycle.frames) frame({ pointer: { x: 0, y: 0 } }, 0);
  const whorls = meshes.map((mesh, index): OracleWhorl => {
    const morph = new three.Mesh(mesh.geometry, mesh.material);
    const weights = new Float32Array(mesh.count);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMorphAt(i, morph);
      weights[i] = morph.morphTargetInfluences![0];
    }
    return {
      seed:
        baseSeed === undefined
          ? (captured[index].seed as number)
          : baseSeed + index * 127,
      layer: captured[index].layer as Layer,
      matrices: new Float32Array(mesh.instanceMatrix.array),
      colors: new Float32Array(mesh.instanceColor!.array),
      weights,
      geometry: mesh.geometry,
    };
  });
  return {
    whorls,
    dispose() {
      for (const cleanup of cleanups) cleanup();
      for (const mesh of meshes) mesh.dispose();
    },
  };
}
