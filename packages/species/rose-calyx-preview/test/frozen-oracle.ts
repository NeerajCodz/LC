import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { posix, resolve } from "node:path";
import { runInThisContext } from "node:vm";
import * as THREE from "three";
import ts from "typescript";

const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const root = resolve(__dirname, "../../../..");
const blobs: Record<string, string> = {
  "components/flowers/rose/Rose.tsx":
    "977595e6321291e96325026c29d1fb0517c9c980",
  "components/flowers/rose/roseStructure.ts":
    "0e03098fbae0c5e665c89893b5696974992063c2",
  "components/flowers/FlowerPlant.tsx":
    "12d1144c18a9f711b4d2f58e63d5eba7ba347fac",
  "components/flowers/FlowerInteraction.tsx":
    "9c7c722b99c370db4c11de0b32562f3358eb2018",
  "components/flowers/Calyx.tsx": "5c7a60b04a9f239194a8cfd84d38a9a4ba2842bc",
  "lib/three/geometry.ts": "3c5f5e025d025f3849ba6fd7b576021d531ec509",
  "lib/three/organicTube.ts": "cdad3aa8504c6b13a5a12cfc787fb769e57c326b",
  "lib/three/noise.ts": "d32d74871b10f615d3bc66e566e78fb58989af19",
  "lib/three/easing.ts": "ddeee3607f1014deba3b546ee14da8b446ba3409",
  "lib/flowers/wind.ts": "1ca55e6b7316c0028dae6136aae11b1f7d46a335",
};

type Props = {
  children?: Child;
  geometry?: THREE.BufferGeometry;
  name?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  onUpdate?: (mesh: THREE.Mesh) => void;
};
type Component = (props: Props) => Child;
type Child =
  | false
  | null
  | undefined
  | Child[]
  | { type: string | Component; props: Props };
const jsx = (type: string | Component, props: Props): Child => ({
  type,
  props,
});
const noop = () => {};
const omitOtherOrgan = () => null;
const passthrough: Component = ({ children }) => children;

// The allowlisted source executes unchanged except for TS/JSX transpilation.
// Stubs are restricted to lifecycle and out-of-scope branches; all components
// on the Calyx path (including FlowerInteraction) and geometry math are real.
const shims: Record<string, unknown> = {
  three: THREE,
  react: {
    useMemo: (make: () => unknown) => make(),
    useRef: (current: unknown) => ({ current }),
    useContext: () => undefined,
    useEffect: noop,
    useLayoutEffect: noop,
  },
  "react/jsx-runtime": { jsx, jsxs: jsx },
  "hooks/useActiveFrame": { useActiveFrame: noop },
  "hooks/useFlowerInteraction": {
    useFlowerInteraction: () => ({ current: { angle: 0 } }),
  },
  "hooks/useBloomAnimation": {
    useBloomAnimation: (current: number) => ({ current }),
  },
  "components/scene/GardenDynamics": {},
  "lib/flowers/catalog": {}, // Supplies no values: the caller passes an explicit color.
  "lib/flowers/palettes": {},
  "lib/three/previewResidency": {},
  "components/flowers/PetalWhorl": { PetalWhorl: omitOtherOrgan },
  "components/flowers/FlowerCore": { FlowerCore: omitOtherOrgan },
  "components/flowers/Branch": { Branch: omitOtherOrgan },
  "components/flowers/BotanicalStem": {
    HeadAttachmentPose: { Provider: passthrough },
  },
};

const compiled = new Map<
  string,
  (
    load: (specifier: string) => unknown,
    exports: Record<string, unknown>,
  ) => void
>();
function compile(path: string) {
  let evaluate = compiled.get(path);
  if (evaluate) return evaluate;
  const source = execFileSync("git", ["show", `${revision}:${path}`], {
    cwd: root,
  });
  const hash = createHash("sha1")
    .update(`blob ${source.length}\0`)
    .update(source)
    .digest("hex");
  assert.equal(hash, blobs[path], `frozen oracle source drift: ${path}`);
  const result = ts.transpileModule(source.toString("utf8"), {
    fileName: path,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  evaluate = runInThisContext(
    `(require, exports) => {\n${result.outputText}\n}`,
    { filename: path },
  ) as NonNullable<typeof evaluate>;
  compiled.set(path, evaluate);
  return evaluate;
}

type PetalCall = {
  profile: Record<string, number>;
  seed: number;
  quality: string;
  geometry: THREE.BufferGeometry;
};
export function evaluateFrozenCalyx(
  quality: string,
  stem: boolean,
  bloom: number,
) {
  assert.equal(THREE.REVISION, "185");
  assert.equal(THREE.ColorManagement.enabled, true);
  const modules = new Map<string, Record<string, unknown>>();
  const calls: PetalCall[] = [];
  let stemMounts = 0;
  function load(path: string): Record<string, unknown> {
    const prior = modules.get(path);
    if (prior) return prior;
    const exports: Record<string, unknown> = {};
    modules.set(path, exports);
    compile(path)((specifier) => {
      const key = specifier.startsWith("@/")
        ? specifier.slice(2)
        : specifier.startsWith(".")
          ? posix.normalize(posix.join(posix.dirname(path), specifier))
          : specifier;
      if (key === "components/flowers/Stem") {
        return {
          Stem: () => {
            stemMounts++;
            return null;
          },
        };
      }
      if (Object.hasOwn(shims, key)) return shims[key];
      const dep = [key + ".ts", key + ".tsx"].find((name) =>
        Object.hasOwn(blobs, name),
      );
      assert.ok(dep, `unapproved frozen dependency ${key}`);
      return load(dep);
    }, exports);
    if (path === "lib/three/geometry.ts") {
      const original = exports.createPetalGeometry as (
        profile: PetalCall["profile"],
        seed: number,
        quality: string,
      ) => THREE.BufferGeometry;
      // Observe the actual call, then pass through to unmodified V1 geometry.
      exports.createPetalGeometry = (
        profile: PetalCall["profile"],
        seed: number,
        quality: string,
      ) => {
        const geometry = original(profile, seed, quality);
        calls.push({ profile, seed, quality, geometry });
        return geometry;
      };
    }
    return exports;
  }
  const { Rose } = load("components/flowers/rose/Rose.tsx");
  const { Calyx } = load("components/flowers/Calyx.tsx");
  const roots: THREE.Object3D[] = [];
  function materialize(parent: THREE.Object3D, child: Child) {
    if (!child) return;
    if (Array.isArray(child)) {
      child.forEach((item) => materialize(parent, item));
      return;
    }
    const { type, props } = child;
    if (typeof type === "function") {
      if (type === Calyx) {
        const index = parent.children.length;
        materialize(parent, type(props));
        assert.equal(parent.children.length, index + 1);
        roots.push(parent.children[index]);
      } else {
        materialize(parent, type(props));
      }
      return;
    }
    if (type === "meshStandardMaterial") return; // Unshaded CPU oracle.
    let object: THREE.Object3D;
    if (type === "mesh") {
      assert.ok(props.geometry instanceof THREE.BufferGeometry);
      // Match assigning geometry before the JSX onUpdate hook. Constructing
      // Mesh(geometry) would initialize morphs independently of the hook.
      const mesh = new THREE.Mesh();
      mesh.geometry.dispose();
      mesh.geometry = props.geometry;
      props.onUpdate?.(mesh);
      object = mesh;
    } else {
      assert.equal(type, "group");
      object = new THREE.Group();
    }
    if (props.name) object.name = props.name;
    if (props.position) object.position.fromArray(props.position);
    if (props.rotation) object.rotation.set(...props.rotation);
    if (typeof props.scale === "number") object.scale.setScalar(props.scale);
    if (Array.isArray(props.scale)) object.scale.fromArray(props.scale);
    parent.add(object);
    materialize(object, props.children);
  }
  assert.equal(typeof Rose, "function");
  const scene = new THREE.Group();
  materialize(
    scene,
    (Rose as (props: object) => Child)({
      color: "#a03858",
      quality,
      bloom,
      stem,
      rooted: true,
      position: [1, 2, -3],
      rotation: [0.2, -0.3, 0.4],
      scale: 2.5,
      reducedMotion: true,
    }),
  );
  scene.updateMatrixWorld(true);
  assert.equal(
    stemMounts,
    Number(stem),
    "stem branch must really toggle in frozen FlowerPlant",
  );
  assert.equal(
    roots.length,
    1,
    "actual Rose head must retain its Calyx independently of Stem",
  );
  const calyx = roots[0];
  const head = scene.getObjectByName("flower-head");
  assert.ok(head && calyx.parent?.parent === head);
  const [collar, ...sepalParents] = calyx.children;
  assert.ok(collar instanceof THREE.Mesh);
  const sepals = sepalParents.map((parent) => {
    assert.equal(parent.children.length, 1);
    const [mesh] = parent.children;
    assert.ok(mesh instanceof THREE.Mesh);
    return mesh;
  });
  assert.equal(calls.length, 1);
  return {
    collar,
    sepals,
    prototype: calls[0],
    headFromMesh: (mesh: THREE.Object3D) => {
      const matrix = new THREE.Matrix4();
      let current: THREE.Object3D | null = mesh;
      while (current && current !== head) {
        matrix.premultiply(current.matrix);
        current = current.parent;
      }
      assert.equal(current, head);
      return matrix;
    },
  };
}
