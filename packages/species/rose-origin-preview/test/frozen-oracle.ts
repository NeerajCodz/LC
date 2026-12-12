/** Executes real frozen Rose and all active children. No preview imports. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import ts from "typescript";
import { hashes } from "./frozen-hashes";
export { THREE };
const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const compiled = new Map<string, string>();
function compile(path: string) {
  if (!compiled.has(path)) {
    const source = execFileSync(
      "git",
      ["--no-replace-objects", "show", `${revision}:${path}`],
      {
        cwd: root,
        env: {
          ...process.env,
          GIT_NO_LAZY_FETCH: "1",
          GIT_TERMINAL_PROMPT: "0",
        },
      },
    );
    assert.equal(
      createHash("sha256").update(source).digest("hex"),
      hashes[path],
      `frozen source drift ${path}`,
    );
    compiled.set(
      path,
      ts.transpileModule(source.toString("utf8"), {
        fileName: path,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText,
    );
  }
  return compiled.get(path)!;
}
type Props = Record<string, unknown>;
type Component = (props: Props) => unknown;
type Effect = () => void | (() => void);
type Frame = (
  state: { pointer: { x: number; y: number } },
  delta: number,
) => void;
type Life = { owner: string; layout: Effect[]; effects: Effect[] };
type Triple = readonly [number, number, number];
export interface OracleOptions {
  rooted?: boolean;
  stem?: boolean;
  leaves?: boolean;
  quality?: string;
  position?: Triple;
  rotation?: Triple;
  scale?: number;
}
export function evaluateFrozenRose(options: OracleOptions = {}) {
  assert.equal(
    JSON.parse(
      readFileSync(
        resolve(dirname(require.resolve("three")), "../package.json"),
        "utf8",
      ),
    ).version,
    "0.185.0",
  );
  assert.equal(THREE.ColorManagement.enabled, true);
  let current: Life;
  let attachment: THREE.Matrix4 | undefined;
  let attachmentCopies = 0,
    headUpdates = 0,
    providers = 0,
    coreCalls = 0;
  const lifecycles: Life[] = [],
    frames: { owner: string; priority: number; run: Frame }[] = [],
    cleanups: (() => void)[] = [];
  const activity = {},
    garden = {};
  const fail = () => {
    throw new Error("inactive source branch unexpectedly executed");
  };
  const react = {
    useMemo: (make: () => unknown) => {
      const value = make();
      if (current.owner === "FlowerPlant" && value instanceof THREE.Matrix4) {
        assert.equal(attachment, undefined);
        attachment = value;
        const copy = value.copy;
        value.copy = function (m: THREE.Matrix4) {
          attachmentCopies++;
          return copy.call(this, m);
        };
      }
      return value;
    },
    useRef: (value: unknown) => ({ current: value }),
    useContext: (context: unknown) => (context === activity ? true : null),
    useLayoutEffect: (effect: Effect) => current.layout.push(effect),
    useEffect: (effect: Effect) => current.effects.push(effect),
  };
  const jsx = (type: unknown, props: Props) => ({ type, props });
  const shims: Record<string, unknown> = {
    three: THREE,
    react,
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "three/addons/utils/BufferGeometryUtils.js": require("three/addons/utils/BufferGeometryUtils.js"),
    "hooks/useActiveFrame": {
      RenderActivity: activity,
      useActiveFrame: (run: Frame, priority = 0) =>
        frames.push({ owner: current.owner, priority, run }),
    },
    "hooks/useBloomAnimation": {
      useBloomAnimation: (value: number) => ({ current: value }),
    },
    "hooks/useFlowerInteraction": {
      useFlowerInteraction: () => ({
        current: { angle: 0, proximity: 0, velocity: 0 },
      }),
    },
    "components/scene/GardenDynamics": { GardenEnvironment: garden },
    "lib/three/materials": {
      createPetalMaterial: () => new THREE.MeshBasicMaterial(),
    },
    "lib/flowers/catalog": { getFlower: fail },
    "lib/flowers/palettes": { PETAL_PALETTES: {} },
    "lib/three/previewResidency": {
      releaseSceneGeometry: fail,
      releaseSceneMaterialPrograms: fail,
    },
    "components/flowers/Branch": { Branch: fail },
    "components/flowers/lotus/LotusFoliage": { LotusFoliage: fail },
    "components/flowers/lotus/LotusHeart": { LotusHeart: fail },
    "components/flowers/StamenHeart": { StamenHeart: fail },
    "components/flowers/BotanicalStem": {
      HeadAttachmentPose: {
        Provider: ({ value, children }: Props) => {
          assert.equal(value, attachment);
          providers++;
          return children;
        },
      },
    },
  };
  const modules = new Map<string, Record<string, unknown>>();
  const geometryCalls = new Map<
    THREE.BufferGeometry,
    { seed: number; quality: string }
  >();
  function load(path: string): Record<string, unknown> {
    if (modules.has(path)) return modules.get(path)!;
    assert.ok(Object.hasOwn(hashes, path), `unapproved source ${path}`);
    const exports: Record<string, unknown> = {};
    modules.set(path, exports);
    new Function("require", "exports", compile(path))((specifier: string) => {
      const key = specifier.startsWith("@/")
        ? specifier.slice(2)
        : specifier.startsWith(".")
          ? posix.normalize(posix.join(posix.dirname(path), specifier))
          : specifier;
      if (Object.hasOwn(shims, key)) return shims[key];
      const dep = [key + ".ts", key + ".tsx"].find((name) =>
        Object.hasOwn(hashes, name),
      );
      assert.ok(dep, `unapproved dependency ${key}`);
      return load(dep);
    }, exports);
    if (path === "lib/three/geometry.ts") {
      const original = exports.createPetalGeometry as (
        profile: unknown,
        seed: number,
        quality: string,
      ) => THREE.BufferGeometry;
      exports.createPetalGeometry = (
        profile: unknown,
        seed: number,
        quality: string,
      ) => {
        const geometry = original(profile, seed, quality);
        geometryCalls.set(geometry, { seed, quality });
        return geometry;
      };
    }
    return exports;
  }
  const Rose = load("components/flowers/rose/Rose.tsx").Rose as Component;
  const structure = load("components/flowers/rose/roseStructure.ts")
    .roseStructure as Props;
  assert.equal(structure.center, "none");
  assert.equal(structure.blossoms, undefined);
  assert.equal(structure.headTilt, 0.65);
  assert.equal(structure.stemLength, 2.15);
  const stems: THREE.Object3D[] = [],
    calyxes: THREE.Object3D[] = [],
    sprigs: THREE.Object3D[] = [],
    whorls: THREE.InstancedMesh[] = [];
  function append(element: unknown, parent: THREE.Object3D): void {
    if (element === undefined || element === null || element === false) return;
    if (Array.isArray(element)) {
      element.forEach((e) => append(e, parent));
      return;
    }
    const { type, props } = element as {
      type: string | Component;
      props: Props;
    };
    if (typeof type === "function") {
      const life: Life = { owner: type.name, layout: [], effects: [] };
      current = life;
      const index = parent.children.length;
      const child = type(props);
      append(child, parent);
      // React layout effects run children before parents. All refs exist first.
      lifecycles.push(life);
      const added = parent.children.slice(index);
      if (type.name === "Stem") {
        assert.equal(added.length, 1);
        stems.push(added[0]);
      }
      if (type.name === "Calyx") {
        assert.equal(added.length, 1);
        calyxes.push(added[0]);
      }
      if (type.name === "LeafSprig") {
        assert.equal(added.length, 1);
        sprigs.push(added[0]);
      }
      if (type.name === "PetalWhorl") {
        assert.equal(added.length, 1);
        assert.ok(added[0] instanceof THREE.InstancedMesh);
        whorls.push(added[0]);
      }
      if (type.name === "FlowerCore") {
        coreCalls++;
        assert.equal(
          added.length,
          0,
          "actual center:none must emit no center mesh",
        );
      }
      return;
    }
    if (type === "meshStandardMaterial") {
      assert.ok(parent instanceof THREE.Mesh);
      if (parent.material instanceof THREE.Material) parent.material.dispose();
      parent.material = new THREE.MeshStandardMaterial(props);
      return;
    }
    let object: THREE.Object3D;
    if (type === "instancedMesh")
      object = new THREE.InstancedMesh(
        ...(props.args as [THREE.BufferGeometry, THREE.Material, number]),
      );
    else if (type === "mesh") {
      const mesh = new THREE.Mesh();
      mesh.geometry.dispose();
      assert.ok(props.geometry instanceof THREE.BufferGeometry);
      mesh.geometry = props.geometry;
      if (props.material instanceof THREE.Material) {
        if (mesh.material instanceof THREE.Material) mesh.material.dispose();
        mesh.material = props.material;
      }
      object = mesh;
    } else {
      assert.equal(type, "group");
      object = new THREE.Group();
    }
    if (props.position) object.position.fromArray(props.position as number[]);
    if (props.rotation)
      object.rotation.set(...(props.rotation as [number, number, number]));
    if (typeof props.scale === "number") object.scale.setScalar(props.scale);
    if (Array.isArray(props.scale)) object.scale.fromArray(props.scale);
    if (typeof props.name === "string") object.name = props.name;
    if (object.name === "flower-head") {
      const update = object.updateMatrix;
      object.updateMatrix = function () {
        headUpdates++;
        update.call(this);
      };
    }
    parent.add(object);
    if (typeof props.ref === "function") props.ref(object);
    else if (props.ref)
      (props.ref as { current: THREE.Object3D }).current = object;
    append(props.children, object);
    if (typeof props.onUpdate === "function") props.onUpdate(object);
  }
  const scene = new THREE.Group();
  append(
    jsx(Rose, {
      ...options,
      color: "#a03858",
      bloom: 1,
      growth: 1,
      reducedMotion: true,
      animateEntrance: false,
      paused: false,
      interactive: false,
      hovered: false,
      pulse: 0,
      windStrength: 0,
    }),
    scene,
  );
  const head = scene.getObjectByName("flower-head");
  assert.ok(head);
  assert.ok(attachment);
  const run = (effect: Effect) => {
    const cleanup = effect();
    if (cleanup) cleanups.push(cleanup);
  };
  lifecycles.forEach((l) => l.layout.forEach(run));
  const layoutUpdates = headUpdates,
    layoutCopies = attachmentCopies;
  assert.equal(
    layoutUpdates,
    1,
    "must actually run FlowerPlant head.updateMatrix layout callback",
  );
  assert.equal(
    layoutCopies,
    1,
    "must actually copy head matrix into attachment pose in layout",
  );
  assert.deepEqual(attachment.elements, head.matrix.elements);
  lifecycles.forEach((l) => l.effects.forEach(run));
  scene.updateMatrixWorld(true);
  const beforeSprigMatrices = sprigs.map((s) => s.matrixWorld.clone());
  const beforeUpdates = headUpdates,
    beforeCopies = attachmentCopies;
  const ordered = frames.slice().sort((a, b) => a.priority - b.priority);
  assert.equal(ordered[0].owner, "FlowerPlant");
  assert.equal(ordered[0].priority, -2);
  for (const frame of ordered) frame.run({ pointer: { x: 0, y: 0 } }, 0);
  assert.equal(
    headUpdates,
    beforeUpdates + 1,
    "mature frame must actively update head, not passive JSX",
  );
  assert.equal(
    attachmentCopies,
    beforeCopies + 1,
    "mature frame must publish stem-parent-local head pose",
  );
  assert.deepEqual(attachment.elements, head.matrix.elements);
  scene.updateMatrixWorld(true);
  assert.equal(providers, Number(options.stem !== false));
  assert.equal(coreCalls, 1);
  assert.equal(stems.length, Number(options.stem !== false));
  assert.equal(
    sprigs.length,
    options.stem !== false && options.leaves !== false ? 3 : 0,
  );
  assert.equal(whorls.length, 6);
  assert.equal(calyxes.length, 1);
  const [collar, ...sepalParents] = calyxes[0].children;
  assert.ok(collar instanceof THREE.Mesh);
  const sepals = sepalParents.map((p) => {
    assert.equal(p.children.length, 1);
    assert.ok(p.children[0] instanceof THREE.Mesh);
    return p.children[0];
  });
  assert.equal(sepals.length, 5);
  const stemMesh = stems[0]?.children[0];
  assert.ok(!stemMesh || stemMesh instanceof THREE.Mesh);
  const leafGroups = sprigs.map((s) => {
    const [rachis, ...leaflets] = s.children;
    assert.ok(rachis instanceof THREE.Mesh);
    assert.equal(leaflets.length, 5);
    const blades = leaflets.map((leaf) => {
      assert.ok(leaf instanceof THREE.Mesh);
      assert.equal(
        leaf.children.length,
        0,
        "frozen Rose leaflets must have no hairs or extra child meshes",
      );
      assert.equal(leaf.morphTargetInfluences?.[0], 0);
      assert.equal(
        leaf.geometry,
        leaflets[0] instanceof THREE.Mesh ? leaflets[0].geometry : undefined,
      );
      return leaf;
    });
    return { rachis, leaflets: blades };
  });
  assert.equal(
    new Set(sepals.map((s) => s.geometry)).size,
    1,
    "one shared V1 sepal prototype",
  );
  for (const sepal of sepals) assert.equal(sepal.morphTargetInfluences?.[0], 0);
  assert.equal(
    new Set(leafGroups.map((g) => g.leaflets[0].geometry)).size,
    leafGroups.length,
    "three equal but separately allocated V1 leaflet geometries",
  );
  return {
    geometryCalls,
    scene,
    head,
    attachment,
    whorls,
    collar,
    sepals,
    stemMesh,
    leafGroups,
    beforeSprigMatrices,
    frameOrder: ordered.map((f) => [f.owner, f.priority]),
    layoutUpdates,
    layoutCopies,
    dispose() {
      cleanups.reverse().forEach((f) => f());
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const materials = Array.isArray(o.material)
            ? o.material
            : [o.material];
          materials.forEach((m) => m.dispose());
          if (o instanceof THREE.InstancedMesh) o.dispose();
        }
      });
    },
  };
}
