// Nested transport for the original procedural study, not for a welded master.
// Authored tilt and normals are already in the cut-base coordinate system.
import { evaluateRose } from "./index.mjs";

type Bloom = 0 | 0.5 | 1;
type XYZ = [number, number, number];
type Role = "stem" | "rachis" | "leaflet" | "collar" | "petal" | "sepal";
type Attachment = {
  kind: "inserts-on";
  carrier: string;
  axialFraction: number;
  azimuthRad: number;
};
type Symmetry = { group: string; member: number };
type Mesh = {
  material: Role;
  positions: Float32Array;
  normals: Float32Array;
  uv: Float32Array;
  indices: Uint32Array;
  colors?: Float32Array;
};
type LocalMesh = Mesh & { bounds: { min: XYZ; max: XYZ } };

export type RoseHierarchyNode = {
  id: string;
  role: Role;
  /** Semantic metadata; traversing children gives the actual parent edge. */
  parent: string | null;
  frame: { translation: XYZ; rotationXYZW: [0, 0, 0, 1] };
  attachment: Attachment | null;
  lineage: string;
  symmetry?: Symmetry;
  mesh: LocalMesh;
  children: RoseHierarchyNode[];
};

const axes = [0, 1, 2] as const;
const stem = "vcavqwu";
const parentRole: Record<Role, Role | null> = {
  stem: null,
  rachis: "stem",
  leaflet: "rachis",
  collar: "stem",
  petal: "collar",
  sepal: "collar",
};
const totals: Record<Role, number> = {
  stem: 1,
  rachis: 3,
  leaflet: 15,
  collar: 1,
  petal: 42,
  sepal: 5,
};

// Narrow, private projection of the built-in JS factory; not a scene reader.
type Owner = Pick<RoseHierarchyNode, "id" | "role" | "parent">;
type SourceMesh = Owner &
  Mesh & {
    anchor: number[];
    parentTranslation: number[];
    slot?: number;
  };
type SourceNode = Owner & {
  frame: { translation: number[]; rotationXYZW: number[] };
  attachment: Attachment | null;
  lineage: string;
  symmetry?: Symmetry;
};
type Source = ReturnType<typeof evaluateRose> & {
  graph: { nodes: SourceNode[] };
  meshes: SourceMesh[];
};

function requireStudy(condition: unknown, detail: string): asserts condition {
  if (!condition) throw new Error("Rose hierarchy: " + detail);
}

function triple(values: number[], where: string): XYZ {
  const [x, y, z] = values;
  requireStudy(
    values.length === 3 && axes.every((k) => Number.isFinite(values[k])),
    where,
  );
  return [x!, y!, z!];
}

function index<T extends Owner>(owners: readonly T[]) {
  requireStudy(owners.length === 67, "expected 67 owners");
  const byId = new Map<string, T>();
  for (const owner of owners) {
    const { id, role } = owner;
    requireStudy(
      typeof id === "string" && id.length > 0 && !byId.has(id),
      "owner ID " + id,
    );
    requireStudy(Object.hasOwn(totals, role), "owner role " + id);
    byId.set(id, owner);
  }
  return byId;
}

function copyLocalMesh(mesh: SourceMesh, anchor: XYZ): LocalMesh {
  const { id, positions, normals, uv, indices, colors } = mesh;
  requireStudy(
    positions instanceof Float32Array &&
      positions.length >= 3 &&
      positions.length % 3 === 0 &&
      normals instanceof Float32Array &&
      normals.length === positions.length &&
      uv instanceof Float32Array &&
      uv.length === (2 * positions.length) / 3 &&
      indices instanceof Uint32Array &&
      indices.length >= 3 &&
      indices.length % 3 === 0 &&
      (colors === undefined ||
        (colors instanceof Float32Array && colors.length === positions.length)),
    "buffer layout " + id,
  );
  const local = new Float32Array(positions.length);
  const positionError = "nonfinite position " + id;
  const min: XYZ = [Infinity, Infinity, Infinity];
  const max: XYZ = [-Infinity, -Infinity, -Infinity];
  for (let start = 0; start < positions.length; start += 3) {
    for (const k of axes) {
      const i = start + k;
      // Subtract the binary64 world anchor once, then round once on storage.
      local[i] = positions[i]! - anchor[k];
      const stored = local[i]!;
      requireStudy(Number.isFinite(stored), positionError);
      min[k] = Math.min(min[k], stored);
      max[k] = Math.max(max[k], stored);
    }
  }
  return {
    positions: local,
    normals: normals.slice(),
    uv: uv.slice(),
    indices: indices.slice(),
    material: mesh.material,
    bounds: { min, max },
    ...(colors === undefined ? {} : { colors: colors.slice() }),
  };
}

function packNode(
  node: SourceNode,
  mesh: SourceMesh,
  carrier: SourceNode | undefined,
  parentAnchor: XYZ,
): RoseHierarchyNode {
  const { id, parent, role, frame, attachment, symmetry } = node;
  requireStudy(
    mesh.role === role && mesh.material === role && mesh.parent === parent,
    "mesh identity " + id,
  );
  const a = triple(mesh.anchor, "world anchor " + id);
  const t = triple(frame.translation, "local translation " + id);
  const rotation = frame.rotationXYZW;
  requireStudy(
    rotation.length === 4 &&
      [0, 0, 0, 1].every((n, k) => Object.is(n, rotation[k])),
    "authored rotation " + id,
  );
  requireStudy(
    mesh.parentTranslation.length === 3 &&
      axes.every(
        (k) =>
          Object.is(t[k], mesh.parentTranslation[k]) &&
          Object.is(t[k], a[k] - parentAnchor[k]),
      ),
    "inconsistent translation " + id,
  );
  if (role === "stem") {
    requireStudy(
      id === stem &&
        parent === null &&
        carrier === undefined &&
        attachment === null &&
        t.every((n) => Object.is(n, 0)),
      "cut-base root",
    );
  } else {
    requireStudy(
      carrier !== undefined &&
        carrier.role === parentRole[role] &&
        attachment != null &&
        attachment.kind === "inserts-on" &&
        attachment.carrier === parent &&
        Number.isFinite(attachment.axialFraction) &&
        attachment.axialFraction >= 0 &&
        attachment.axialFraction <= 1 &&
        Number.isFinite(attachment.azimuthRad),
      "carrier " + id,
    );
  }
  if (role === "petal" || role === "sepal") {
    requireStudy(
      symmetry !== undefined &&
        typeof symmetry.group === "string" &&
        symmetry.group.length > 0 &&
        Number.isInteger(symmetry.member) &&
        symmetry.member >= 0 &&
        symmetry.member === mesh.slot,
      "symmetry " + id,
    );
  } else {
    requireStudy(symmetry === undefined, "unexpected symmetry " + id);
  }
  return {
    id,
    parent,
    role,
    frame: { translation: t, rotationXYZW: [0, 0, 0, 1] },
    attachment: attachment === null ? null : { ...attachment },
    lineage: node.lineage,
    ...(symmetry === undefined ? {} : { symmetry: { ...symmetry } }),
    mesh: copyLocalMesh(mesh, a),
    children: [],
  };
}

/**
 * Fresh, independently owned buffers for one of the three authored poses.
 * Start from root and compose translations along children. No world-anchor
 * payload or separate tilt/scale to apply. UVs are the original botanical UVs,
 * not the independent chart companion. No continuity or renderer guarantee.
 */
export function evaluateRoseHierarchy(
  options: { seed?: 1234; bloom?: Bloom } = {},
) {
  const study = evaluateRose(options) as Source;
  requireStudy(
    study.format === "lc-rose-study/1" &&
      study.units === "m" &&
      study.frame === "RH_Y_UP_Z_FRONT" &&
      study.graph.coordinateFrame === study.frame,
    "study coordinates",
  );
  const nodes = index<SourceNode>(study.graph.nodes);
  const meshes = index<SourceMesh>(study.meshes);
  const packed = new Map<string, RoseHierarchyNode>();
  const counts = {
    stem: 0,
    rachis: 0,
    leaflet: 0,
    collar: 0,
    petal: 0,
    sepal: 0,
  };
  for (const id of [...nodes.keys()].sort()) {
    const node = nodes.get(id)!;
    const mesh = meshes.get(id);
    requireStudy(mesh !== undefined, "missing mesh " + id);
    const carrier = node.parent === null ? undefined : nodes.get(node.parent);
    let parentAnchor: XYZ = [0, 0, 0];
    if (node.parent !== null) {
      const other = meshes.get(node.parent);
      requireStudy(
        other !== undefined && carrier !== undefined,
        "missing carrier " + id,
      );
      parentAnchor = triple(other.anchor, "parent anchor " + id);
    }
    packed.set(id, packNode(node, mesh, carrier, parentAnchor));
    counts[node.role]++;
  }
  for (const role of Object.keys(totals) as Role[]) {
    requireStudy(
      counts[role] === totals[role],
      "unexpected " + role + " count",
    );
  }
  for (const node of packed.values()) {
    if (node.parent !== null) packed.get(node.parent)!.children.push(node);
  }
  const root = packed.get(stem)!;
  requireStudy(root.children.length === 4, "root branches");
  for (const node of root.children) {
    requireStudy(
      node.children.length === (node.role === "rachis" ? 5 : 47),
      "branch size " + node.id,
    );
  }
  return {
    format: "lc-rose-study-hierarchy/1" as const,
    seed: study.seed,
    bloom: study.bloom,
    coordinateFrame: study.frame,
    units: study.units,
    root,
  };
}
