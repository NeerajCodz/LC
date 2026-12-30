// Private preview of the original authored keys. No interpolation or renderer parity.
import {
  evaluateRose,
  middleCompoundLeafRachisId,
  type RoseBloom,
  type RoseMesh,
  type RoseRole,
} from "@lc/species/rose";
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from "three";

type Organ = Mesh<BufferGeometry, MeshStandardMaterial>;
type RootPoint = readonly [number, number, number];

export type RoseOrganView = Readonly<{
  bloom: RoseBloom;
  key: "middle-compound-leaf";
  bounds: Readonly<{ min: RootPoint; max: RootPoint }>;
  insertion: Readonly<{ parentId: string; point: RootPoint }>;
  organs: readonly Readonly<{ id: string; role: "rachis" | "leaflet" }>[];
}>;

type Pose = {
  bloom: RoseBloom;
  stem: Organ;
  geometries: BufferGeometry[];
  organData: RoseMesh[] | RoseOrganView;
};

export interface RoseStudyHost {
  readonly root: Group;
  readonly bloom: RoseBloom;
  /** Lazy snapshot in authored study-root metres; null after disposal. */
  readonly organView: RoseOrganView | null;
  attach(parent: Object3D): void;
  setBloom(bloom: number): void;
  dispose(): void;
}

class RoseStudySeedError extends RangeError {
  override name = "RoseStudySeedError";
}
class RoseStudyBloomError extends RangeError {
  override name = "RoseStudyBloomError";
}
class RoseStudyDisposedError extends Error {
  override name = "RoseStudyDisposedError";
}

function requireBloom(bloom: number): asserts bloom is RoseBloom {
  if (bloom !== 0 && bloom !== 0.5 && bloom !== 1)
    throw new RoseStudyBloomError("Use Rose study bloom 0, 0.5 or 1");
}

function buildOrganView(bloom: RoseBloom, meshes: RoseMesh[]): RoseOrganView {
  const rachis = meshes.find(({ id }) => id === middleCompoundLeafRachisId)!;
  const min: RoseMesh["anchor"] = [...rachis.bounds.min];
  const max: RoseMesh["anchor"] = [...rachis.bounds.max];
  const organs: RoseOrganView["organs"][number][] = [
    Object.freeze({ id: rachis.id, role: "rachis" }),
  ];

  // Authored bounds and anchors are already in root space, before rebasing.
  for (const { id, parent, role, bounds } of meshes) {
    if (parent !== rachis.id || role !== "leaflet") continue;
    min[0] = Math.min(min[0], bounds.min[0]);
    min[1] = Math.min(min[1], bounds.min[1]);
    min[2] = Math.min(min[2], bounds.min[2]);
    max[0] = Math.max(max[0], bounds.max[0]);
    max[1] = Math.max(max[1], bounds.max[1]);
    max[2] = Math.max(max[2], bounds.max[2]);
    organs.push(Object.freeze({ id, role }));
  }

  return Object.freeze({
    bloom,
    key: "middle-compound-leaf",
    bounds: Object.freeze({
      min: Object.freeze(min),
      max: Object.freeze(max),
    }),
    insertion: Object.freeze({
      parentId: rachis.parent!,
      point: Object.freeze([...rachis.anchor] as const),
    }),
    organs: Object.freeze(organs),
  });
}

function buildPose(
  bloom: RoseBloom,
  materials: Map<RoseRole, MeshStandardMaterial>,
): Pose {
  const study = evaluateRose({ bloom });
  const organs = new Map<string, Organ>();
  const geometries: BufferGeometry[] = [];
  for (const mesh of study.meshes) {
    const { positions, normals, uv, indices, colors, material: role } = mesh;
    const [x, y, z] = mesh.anchor;
    // The sample owns fresh XYZ triples. Rebase in place; tilt is already baked in.
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = positions[i]! - x;
      positions[i + 1] = positions[i + 1]! - y;
      positions[i + 2] = positions[i + 2]! - z;
    }
    const geometry = new BufferGeometry();
    geometries.push(geometry);
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new BufferAttribute(uv, 2));
    geometry.setIndex(new BufferAttribute(indices, 1));
    if (colors) geometry.setAttribute("color", new BufferAttribute(colors, 3));

    let material = materials.get(role);
    if (!material) {
      const { base, roughness } = study.materials[role];
      material = new MeshStandardMaterial({
        vertexColors: !!colors,
        roughness,
      });
      if (!colors) material.color.setRGB(base[0], base[1], base[2]);
      materials.set(role, material);
    }
    const organ = new Mesh(geometry, material);
    organ.name = mesh.id;
    organ.userData.role = role;
    organ.position.set(...mesh.parentTranslation);
    organs.set(mesh.id, organ);
  }
  let stem!: Organ;
  for (const { id, parent } of study.meshes) {
    const organ = organs.get(id)!;
    if (parent === null) stem = organ;
    else organs.get(parent)!.add(organ);
  }
  return { bloom: study.bloom, stem, geometries, organData: study.meshes };
}

function disposeGeometry(pose: Pose) {
  for (const geometry of pose.geometries) geometry.dispose();
}

export function createRoseStudyHost({
  seed = 1234,
  bloom = 1,
}: { seed?: number; bloom?: number } = {}): RoseStudyHost {
  if (seed !== 1234) throw new RoseStudySeedError("Use Rose study seed 1234");
  requireBloom(bloom);
  const root = new Group();
  root.name = "Rose study";
  const materials = new Map<RoseRole, MeshStandardMaterial>();
  let pose: Pose | undefined = buildPose(bloom, materials);
  root.add(pose.stem);

  function activePose() {
    if (!pose) throw new RoseStudyDisposedError("Rose study host is disposed");
    return pose;
  }

  return {
    root,
    get bloom() {
      return activePose().bloom;
    },
    get organView() {
      if (!pose) return null;
      const source = pose.organData;
      return Array.isArray(source)
        ? (pose.organData = buildOrganView(pose.bloom, source))
        : source;
    },
    // Keep the cut base in the new parent's local frame.
    attach(parent: Object3D) {
      activePose();
      if (root.parent === parent) return;
      for (
        let ancestor: Object3D | null = parent;
        ancestor;
        ancestor = ancestor.parent
      ) {
        if (ancestor === root)
          throw new RangeError("Cannot attach Rose study inside itself");
      }
      parent.add(root);
    },
    setBloom(bloom: number) {
      const previous = activePose();
      requireBloom(bloom);
      if (bloom === previous.bloom) return;
      const next = buildPose(bloom, materials);
      root.remove(previous.stem).add(next.stem);
      pose = next;
      disposeGeometry(previous);
    },
    dispose() {
      if (!pose) return;
      const previous = pose;
      pose = undefined;
      root.removeFromParent().remove(previous.stem);
      disposeGeometry(previous);
      for (const material of materials.values()) material.dispose();
      materials.clear();
    },
  };
}
