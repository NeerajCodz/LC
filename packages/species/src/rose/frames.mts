// Source-only CPU companion to the three authored poses. This is not a scene
// export, an animation model, or a parser for untrusted serialized geometry.
import { evaluateRose } from "./index.mjs";

type Bloom = 0 | 0.5 | 1;
type Vec3 = readonly [number, number, number];
type Frame = Readonly<{
  translation: Vec3;
  rotationXYZW: readonly [0, 0, 0, 1];
}>;
type Node = Readonly<{
  id: string;
  parent: string | null;
  role: "stem" | "rachis" | "leaflet" | "collar" | "petal" | "sepal";
  frame: Frame;
  attachment: Readonly<{
    kind: "inserts-on";
    carrier: string;
    axialFraction: number;
    azimuthRad: number;
  }> | null;
  lineage: string;
  symmetry?: Readonly<{ group: string; member: number }>;
}>;
type Graph = Readonly<{
  schemaVersion: "core-preview-1";
  coordinateFrame: "RH_Y_UP_Z_FRONT";
  origin: "rooted";
  units: Readonly<{ length: "m"; angle: "rad"; time: "s" }>;
  calibration: Readonly<{ status: "synthetic"; reference: string }>;
  nodes: readonly Node[];
}>;
type Charts = Readonly<{ zeroAreaFaces: number; directedUWraps: number }>;
type Organ = Pick<Node, "id" | "parent" | "role" | "frame"> &
  Readonly<{
    bloom: Bloom;
    worldAnchor: Vec3;
    localPositions: Float64Array;
  }>;
export type RosePose = Readonly<{
  seed: 1234;
  bloom: Bloom;
  frame: Graph["coordinateFrame"];
  units: "m";
  crownBase: Vec3;
  axis: Vec3;
  graph: Graph;
  organs: readonly Organ[];
  charts: Charts;
}>;

function check(condition: boolean, problem: string): asserts condition {
  if (!condition) throw new Error("Rose pose: " + problem);
}

/** Counts only these two defects. Zero counts would not establish tangent safety. */
export function inspectRoseChart(
  uv: Float32Array,
  indices: Uint32Array,
): Charts {
  check(
    uv instanceof Float32Array &&
      uv.length >= 6 &&
      uv.length % 2 === 0 &&
      indices instanceof Uint32Array &&
      indices.length >= 3 &&
      indices.length % 3 === 0,
    "invalid chart layout",
  );
  for (const x of uv) check(x >= 0 && x <= 1, "invalid chart coordinate");
  let zeroAreaFaces = 0,
    directedUWraps = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 2 * indices[i]!,
      b = 2 * indices[i + 1]!,
      c = 2 * indices[i + 2]!;
    check(
      Math.max(a, b, c) < uv.length && a !== b && a !== c && b !== c,
      "invalid chart index",
    );
    const ab = uv[b]! - uv[a]!,
      ac = uv[c]! - uv[a]!;
    const det = ab * (uv[c + 1]! - uv[a + 1]!) - ac * (uv[b + 1]! - uv[a + 1]!);
    if (det === 0) zeroAreaFaces++;
    // Directed edge occurrences, not distinct undirected seams.
    if (Math.abs(ab) > 0.5) directedUWraps++;
    if (Math.abs(ac) > 0.5) directedUWraps++;
    if (Math.abs(uv[c]! - uv[b]!) > 0.5) directedUWraps++;
  }
  return { zeroAreaFaces, directedUWraps };
}

// Narrow projection of our local JS evaluator. No cross-workspace runtime
// dependency: the original graph is also checked by the core parser in tests.
type SourceMesh = Pick<Node, "id" | "role" | "parent"> & {
  anchor: Vec3;
  parentTranslation: Vec3;
  positions: Float32Array;
  uv: Float32Array;
  indices: Uint32Array;
};
type Source = Omit<RosePose, "organs" | "charts"> & { meshes: SourceMesh[] };

function source(options: { seed?: 1234; bloom?: Bloom }): Source {
  const { seed, bloom, frame, units, crownBase, axis, graph, meshes } =
    evaluateRose(options);
  const xyz = (v: readonly number[]): v is Vec3 =>
    v.length === 3 && v.every(Number.isFinite);
  check(
    frame === "RH_Y_UP_Z_FRONT" && units === "m" && xyz(crownBase) && xyz(axis),
    "source coordinates",
  );
  check(
    graph.origin === "rooted" &&
      graph.units.length === units &&
      graph.coordinateFrame === frame &&
      graph.calibration.status === "synthetic",
    "source graph",
  );
  return {
    seed,
    bloom,
    frame,
    units,
    crownBase,
    axis,
    graph: graph as Graph,
    meshes,
  };
}

function charts(meshes: SourceMesh[]): Charts {
  let zeroAreaFaces = 0,
    directedUWraps = 0;
  for (const mesh of meshes) {
    const count = inspectRoseChart(mesh.uv, mesh.indices);
    zeroAreaFaces += count.zeroAreaFaces;
    directedUWraps += count.directedUWraps;
  }
  return { zeroAreaFaces, directedUWraps };
}

function byId<T extends { id: string }>(items: readonly T[]) {
  check(items.length === 67, "expected 67 owners");
  const result = new Map<string, T>();
  for (const item of items) {
    check(!result.has(item.id), "duplicate owner " + item.id);
    result.set(item.id, item);
  }
  return result;
}

/** The authored tilt is already in the world vertices. Only translate. */
export function evaluateRosePose(
  options: { seed?: 1234; bloom?: Bloom } = {},
): RosePose {
  const { seed, bloom, frame, units, crownBase, axis, graph, meshes } =
    source(options);
  const sources = byId(meshes);
  const organs = Array.from(byId(graph.nodes).values(), (node) => {
    const { id, parent, role, frame } = node;
    const mesh = sources.get(id);
    check(
      mesh !== undefined && mesh.parent === parent && mesh.role === role,
      "owner " + id,
    );
    // A float32 subtraction here would discard bits before reconstruction.
    const localPositions = Float64Array.from(
      mesh.positions,
      (p, i) => p - mesh.anchor[i % 3]!,
    );
    return {
      id,
      parent,
      role,
      bloom,
      frame,
      worldAnchor: mesh.anchor,
      localPositions,
    };
  });
  return {
    seed,
    bloom,
    frame,
    units,
    crownBase,
    axis,
    graph,
    organs,
    charts: charts(meshes),
  };
}

// Exact same-runtime comparison of small graph/pose records only. Key order
// isn't identity. Validate against an independent fresh source, not a second
// copy of possibly stale metadata in the caller's pose.
function same(actual: unknown, expected: unknown): boolean {
  if (Object.is(actual, expected)) return true;
  if (
    !actual ||
    !expected ||
    typeof actual !== "object" ||
    typeof expected !== "object"
  )
    return false;
  if (Array.isArray(actual) !== Array.isArray(expected)) return false;
  const keys = Reflect.ownKeys(expected);
  return (
    Reflect.ownKeys(actual).length === keys.length &&
    keys.every(
      (k) =>
        Object.hasOwn(actual, k) &&
        same(Reflect.get(actual, k), Reflect.get(expected, k)),
    )
  );
}

/**
 * Offline replay, not a per-frame path. Returns new world position buffers by
 * stable owner ID only if each local channel matches this exact authored pose.
 */
export function reconstructRosePose(pose: RosePose): Map<string, Float32Array> {
  const { graph, organs, charts: report, ...metadata } = pose;
  const {
    seed,
    bloom,
    frame,
    units,
    crownBase,
    axis,
    graph: reference,
    meshes,
  } = source({ seed: pose.seed, bloom: pose.bloom });
  check(
    same(metadata, { seed, bloom, frame, units, crownBase, axis }),
    "stale pose or units",
  );
  const { nodes, ...space } = graph,
    { nodes: original, ...originalSpace } = reference;
  check(same(space, originalSpace), "graph space");
  const owners = byId(organs),
    tree = byId(nodes),
    sources = byId(meshes);
  for (const node of original) {
    check(same(tree.get(node.id), node), "changed graph node " + node.id);
  }

  // Parent chains have been matched by ID to the authored acyclic graph.
  const world = (node: Node): Vec3 => {
    const [x, y, z] = node.frame.translation;
    if (node.parent === null) return [x, y, z];
    const p = world(tree.get(node.parent)!);
    return [p[0] + x, p[1] + y, p[2] + z];
  };
  const result = new Map<string, Float32Array>();
  for (const node of nodes) {
    const { id, role, parent, frame } = node;
    const organ = owners.get(id),
      mesh = sources.get(id);
    check(organ !== undefined && mesh !== undefined, "missing organ " + id);
    const { localPositions, ...owner } = organ;
    check(
      same(owner, { id, role, parent, bloom, frame, worldAnchor: mesh.anchor }),
      "stale owner " + id,
    );
    check(
      node.attachment?.carrier === (parent ?? undefined) &&
        same(frame.rotationXYZW, [0, 0, 0, 1]) &&
        same(frame.translation, mesh.parentTranslation),
      "invalid attachment " + id,
    );
    const anchor = world(node);
    check(
      anchor.every((x, i) => Math.abs(x - mesh.anchor[i]!) < 1e-12),
      "displaced anchor " + id,
    );
    check(
      localPositions instanceof Float64Array &&
        localPositions.length === mesh.positions.length,
      "layout " + id,
    );
    const positions = new Float32Array(localPositions.length);
    for (let i = 0; i < positions.length; i++) {
      const k = i % 3,
        local = localPositions[i]!,
        source = mesh.positions[i]!;
      if (!Object.is(local, source - mesh.anchor[k]!))
        throw new Error("Rose pose: stale local position " + id);
      positions[i] = local + anchor[k]!;
      if (!Object.is(positions[i], source))
        throw new Error("Rose pose: world mismatch " + id);
    }
    result.set(id, positions);
  }
  check(same(report, charts(meshes)), "stale chart report");
  return result;
}
