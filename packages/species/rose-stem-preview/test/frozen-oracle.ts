/** Test-only CPU execution of exact Git objects, without source rewrites. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import type { BufferGeometry, Group, Mesh, Object3D } from "three";

const require = createRequire(import.meta.url);
export const three: typeof import("three") = require("three");
const manifest = JSON.parse(
  readFileSync(
    resolve(dirname(require.resolve("three")), "../package.json"),
    "utf8",
  ),
);
assert.equal(manifest.version, "0.185.0", "oracle requires pinned real Three");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const revision = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5";
const hashes = {
  "components/flowers/Stem.tsx":
    "cb080825e249de7f4b366d5a1424134a074c3621b5e61f096c83d866df10353f",
  "components/flowers/LeafSprig.tsx":
    "d90ac06f5731a2ff3007d7ae4d728475a771f0b2b63277ff57514d4b35c1ce02",
  "components/flowers/rose/roseStructure.ts":
    "b0bebc188406f563933379420922d70a239135805c186786751221a273164e02",
  "lib/flowers/foliage.ts":
    "8388f049c9af7ec3b9665902fa3ad9b99951bec6b4044d6e81b3a7451a83a45d",
  "lib/flowers/wind.ts":
    "9bdb7211c382ca629a1c035777ee4058c1b4f68403b5b182254c93e7a285fcb1",
  "lib/three/geometry.ts":
    "7a2f746e46b76fc9e53fcb8d8d89b965255452370018cfa611dd48b0ecb191e6",
  "lib/three/noise.ts":
    "d5ace314791867e7f82b1cf489d1fad7708a0f7cf8bae09594cdc7d831e92b14",
  "lib/three/organicTube.ts":
    "cf79787a538a3fa220316417dc60c7ee6cb8afa1ad6ea0b4bcf0d535a080ffa8",
  "lib/three/pubescence.ts":
    "b0fd584027b145293c67471693d56b254131b8a4ef4ec99a71389275fcfd14bc",
  "lib/three/floralOrgans.ts":
    "c8bcad6807c61163fd23a272884774cac1d28b74c257da49ff3a2f5104414ccd",
  "lib/three/spadixGeometry.ts":
    "5bf49a5e58e31cf372aa45ac6b13fdbf7a1355b6927fbcdd49fbf98d1921da0f",
} as const;
type FrozenPath = keyof typeof hashes;

const compiled = new Map<FrozenPath, string>();
function load(path: FrozenPath, imports: Record<string, unknown>) {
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
    assert.ok(
      Object.hasOwn(imports, name),
      `unapproved import ${name} in ${path}`,
    );
    return imports[name];
  }, exports);
  return exports;
}

const noise = load("lib/three/noise.ts", {});
const geometry = load("lib/three/geometry.ts", { three, "./noise": noise });
const foliage = load("lib/flowers/foliage.ts", {});
const wind = load("lib/flowers/wind.ts", {});
const tube = load("lib/three/organicTube.ts", { three });
const floral = load("lib/three/floralOrgans.ts", {
  three,
  "three/addons/utils/BufferGeometryUtils.js": require("three/addons/utils/BufferGeometryUtils.js"),
  "./organicTube": tube,
  "./spadixGeometry": load("lib/three/spadixGeometry.ts", { three }),
  "./noise": noise,
});
const pubescence = load("lib/three/pubescence.ts", {
  "./noise": noise,
  "./organicTube": tube,
  "./floralOrgans": floral,
});
const { roseStructure } = load("components/flowers/rose/roseStructure.ts", {
  "@/lib/three/geometry": geometry,
});

type Props = Record<string, unknown>;
type Component = (props: Props) => Element;
interface Element {
  type: string | Component;
  props: Props;
}
const jsx = (type: Element["type"], props: Props): Element => ({ type, props });
const xyz = (value: unknown) => value as [number, number, number];

function append(element: unknown, parent: Object3D): void {
  if (element === null || element === undefined || element === false) return;
  if (Array.isArray(element)) {
    element.forEach((child) => append(child, parent));
    return;
  }

  const { type, props } = element as Element;
  if (typeof type === "function") {
    append(type(props), parent);
    return;
  }
  if (type === "meshStandardMaterial") {
    assert.ok(parent instanceof three.Mesh);
    assert.ok(parent.material instanceof three.Material);
    parent.material.dispose();
    parent.material = new three.MeshStandardMaterial(props);
    return;
  }
  assert.ok(type === "mesh" || type === "group", `unexpected JSX tag ${type}`);
  const obj =
    type === "mesh"
      ? new three.Mesh(
          props.geometry as BufferGeometry,
          props.material as Mesh["material"],
        )
      : new three.Group();
  if (props.position !== undefined) obj.position.fromArray(xyz(props.position));
  if (props.rotation !== undefined) obj.rotation.set(...xyz(props.rotation));
  if (typeof props.scale === "number") obj.scale.setScalar(props.scale);
  parent.add(obj);
  if (typeof props.ref === "function") props.ref(obj);
  append(props.children, obj);
  if (typeof props.onUpdate === "function") props.onUpdate(obj);
}

function meshes(group: Object3D): Mesh[] {
  return group.children.map((c) => {
    assert.ok(c instanceof three.Mesh);
    return c;
  });
}

function captureSprigs(stem: Group) {
  return stem.children.slice(1).map((node) => {
    const [sprig] = node.children;
    assert.ok(node instanceof three.Group && node.children.length === 1);
    assert.ok(sprig instanceof three.Group && sprig.children.length === 1);
    const [leafSprig] = sprig.children;
    assert.ok(leafSprig instanceof three.Group);
    const [rachis, ...leaflets] = meshes(leafSprig);
    return {
      nodeToStem: node.matrix.clone(),
      sprigToNode: sprig.matrix.clone(),
      rachisToStem: rachis.matrixWorld.clone(),
      rachis: rachis.geometry,
      leaflets: leaflets.map((leaf) => ({
        mesh: leaf,
        morphWeights: leaf.morphTargetInfluences?.slice(),
        localToSprig: leaf.matrix.clone(),
        toStem: leaf.matrixWorld.clone(),
      })),
    };
  });
}

export function runFrozenStem(
  quality: "overview" | "low" | "medium" | "high" | "ultra",
) {
  const frames: Array<() => void> = [];
  const effects: Array<() => () => void> = [];
  const shims = {
    react: {
      useMemo: (make: () => unknown) => make(),
      useRef: (current: unknown) => ({ current }),
      useEffect: (effect: () => () => void) => effects.push(effect),
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
  };
  const { LeafSprig } = load("components/flowers/LeafSprig.tsx", {
    ...shims,
    three,
    "@/lib/flowers/foliage": foliage,
    "@/lib/three/geometry": geometry,
    "@/lib/three/organicTube": tube,
    "@/lib/three/pubescence": pubescence,
  });
  const Stem = load("components/flowers/Stem.tsx", {
    ...shims,
    three,
    "@/hooks/useActiveFrame": {
      useActiveFrame: (frame: () => void) => frames.push(frame),
    },
    "@/lib/flowers/foliage": foliage,
    "./LeafSprig": { LeafSprig },
    "@/lib/three/noise": noise,
    "@/lib/flowers/wind": wind,
    "./lotus/LotusFoliage": {
      LotusFoliage: () => {
        throw new Error("Lotus is not within the Rose oracle");
      },
    },
  }).Stem as Component;

  const world = new three.Group();
  append(
    Stem({
      type: "rose",
      structure: roseStructure,
      quality,
      growth: { current: 1 },
      time: { current: 0 },
      wind: 0,
      motion: {
        current: { x: 0, z: 0, drop: 0, contact: 0, contactAngle: 0, air: 0 },
      },
      leaves: true,
    }),
    world,
  );
  const cleanups = effects.map((effect) => effect());
  const stem = world.children[0];
  assert.ok(stem instanceof three.Group && world.children.length === 1);
  const mesh = stem.children[0];
  assert.ok(mesh instanceof three.Mesh);

  world.updateMatrixWorld(true);
  const beforeFrame = captureSprigs(stem);
  assert.equal(
    frames.length,
    1,
    "Rose's active Stem frame must be registered and run",
  );
  frames[0]();
  world.updateMatrixWorld(true);
  const afterFrame = captureSprigs(stem);
  return {
    stem: mesh.geometry,
    beforeFrame,
    afterFrame,
    dispose() {
      cleanups.reverse().forEach((cleanup) => cleanup());
      mesh.material.dispose();
      for (const node of stem.children.slice(1)) {
        const [rachis] = meshes(node.children[0].children[0]);
        assert.ok(rachis.material instanceof three.Material);
        rachis.material.dispose();
      }
    },
  };
}
