import { createHash } from "node:crypto";

// Private Node reader for one trusted, evaluated six-cluster checkpoint.
// This is not an SDK/browser API. Equality to the pinned bytes is not
// authentication of the caller or of the code that supplied the data.
// A preview-lineage label is a source pointer, not a V1 equivalence claim.
type Vec = readonly [number, number, number];
type Ring = readonly number[];
type Root = { readonly axisT: number; readonly position: Vec };
type Fork = {
  readonly root: Root;
  readonly tipClusterId: string;
  readonly mouth: Ring;
  readonly throat: Ring;
};
type Branch = Fork & {
  readonly branchId: string;
  readonly collarId: string;
  readonly rings: readonly { readonly ring: Ring }[];
};
type Frame = {
  readonly clusterId: string;
  readonly kind: string;
  readonly sourceScale: number;
  readonly sourceDelay: number | null;
  readonly sourceNod: number;
};
type Tip = {
  readonly id: string;
  readonly kind: string;
  readonly scale: number;
  readonly delay: number | null;
  readonly nod: number;
  readonly position: Vec;
  readonly rotationOrder: string;
  readonly rotation: Vec;
  readonly basis: readonly [Vec, Vec, Vec];
};
type Port = { readonly center: number; readonly rim: Ring };
type Perianth = { readonly mountRim: Ring; readonly frame: Frame };

export interface BorageOriginalStaticInput extends Fork {
  readonly coordinateSpace: string;
  readonly units: string;
  readonly referencePosition: Float64Array;
  readonly position: Float32Array;
  readonly index: Uint16Array;
  readonly vertexIds: readonly string[];
  readonly vertexOwners: readonly string[];
  readonly faceIds: readonly string[];
  readonly faceOwners: readonly string[];
  readonly calyx: { readonly clusterId: string; readonly rim: Ring };
  readonly secondFork: Fork;
  readonly secondPerianth: Perianth;
  readonly thirdPerianth: Perianth;
  readonly fourthPerianth: Perianth;
  readonly middleCyme: {
    readonly branches: readonly (Branch & {
      readonly publicPoints: readonly Vec[];
    })[];
  };
  readonly upperCyme: {
    readonly variant: string;
    readonly branches: readonly (Branch & {
      readonly tip: Tip;
      readonly coefficients: readonly Vec[];
    })[];
  };
  readonly basalLeaf: {
    readonly cymeRim: Ring;
    readonly nodeRim: Ring;
    readonly throat: Ring;
    readonly petioleRings: readonly Ring[];
    readonly bladeRings: readonly Ring[];
  };
  readonly youngBudFifth: {
    readonly sourceClusterId: string;
    readonly sourceStalkId: string;
    readonly mount: Ring;
    readonly inner: readonly Ring[];
    readonly floor: Port;
  };
  readonly fifthIncludedCorolla: {
    readonly sourceClusterId: string;
    readonly mount: { readonly outer: Ring; readonly inner: Ring };
  };
  readonly sixthYoungBud: Perianth & { readonly proofFloor: Port };
  readonly ports: Readonly<Record<string, Port>>;
}

const original = "borage-original/";
const clusterId = (n: number) => original + "cluster/" + n;
const previewCluster = (n: number) => "borage-preview/cluster/" + n;
const previewStalk = (n: number) => "borage-preview/stalk/" + n;
const cyme = previewStalk(0);
const lowerStem = original + "subtending-shoot/stem";
const leafNode = original + "subtending-shoot/leaf-node";
const petiole = original + "lower-leaf/0/petiole";
const blade = original + "lower-leaf/0/blade";
const fifth = clusterId(5);
const fifthLining = fifth + "/receptacle/lining";
const fifthFloor = fifth + "/receptacle/chamber-floor";
const retiredFifthLining = fifthLining + "/f/inner/21/";
const fifthCorolla = {
  outer: fifth + "/young-corolla/outer",
  lip: fifth + "/young-corolla/lip",
  ret: fifth + "/young-corolla/return",
} as const;
const slots = [1, 2, 3, 4, 5, 6] as const;
const rootStations = [0, 0.14, 0.3, 0.46, 0.63, 0.8, 0.94] as const;
const caps = [
  { name: "base", owner: lowerStem, label: "proximal" },
  { name: "terminal", owner: cyme, label: "upper-terminal" },
] as const;
const width = 65_536;
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

type Role =
  | "cyme-axis"
  | "collar"
  | "pedicel"
  | "lower-stem"
  | "leaf-node"
  | "petiole"
  | "leaf-blade"
  | "receptacle"
  | "calyx"
  | "sepal"
  | "corolla-tube"
  | "petal"
  | "faucal-scale"
  | "gynobase"
  | "gynoecial-collar"
  | "ovary-lobe"
  | "style"
  | "stigma"
  | "filament"
  | "anther"
  | "chamber-lining"
  | "chamber-floor"
  | "young-corolla"
  | "young-corolla-outer"
  | "young-corolla-lip"
  | "young-corolla-return";
type Names = {
  readonly id: string;
  readonly sourceOwnerId: string;
  readonly clusterId: string;
  readonly role: Role;
};
type Summary = {
  readonly faceCount: number;
  readonly bounds: { readonly min: Vec; readonly max: Vec };
  readonly sample: { readonly vertexId: string; readonly position: Vec };
};
type Surface = Readonly<Names & Summary & { kind: "surface"; tissue?: never }>;
type Stage = "cyme" | "mature-static" | "young-outer-static";
type Placement = {
  readonly position: Vec;
  readonly basis: readonly [Vec, Vec, Vec];
};
type Cluster = Readonly<
  Summary & {
    kind: "cluster";
    id: string;
    stage: Stage;
    sourceClusterId: string;
    carrierId: string | null;
    root: Root | null;
    frame: Frame | null;
    sourcePlacement: Placement | null;
    sourcePoints: readonly Vec[] | null;
    surfaceIds: readonly string[];
    roles: readonly { readonly role: Role; readonly faceCount: number }[];
  }
>;
type ArrayView<T extends Float64Array | Float32Array | Uint16Array> = Readonly<
  Pick<T, "length" | "byteLength" | typeof Symbol.iterator>
> & { readonly [offset: number]: number };

function requireThat(yes: unknown, reason: string): asserts yes {
  if (!yes) throw new Error("Borage original static: " + reason);
}

function owners() {
  const out = new Map<string, Names>();
  function put(
    n: number,
    sourceOwnerId: string,
    role: Role,
    id = sourceOwnerId,
  ) {
    out.set(sourceOwnerId, {
      id,
      sourceOwnerId,
      clusterId: clusterId(n),
      role,
    });
  }
  put(0, cyme, "cyme-axis", original + "cyme-axis");
  put(0, lowerStem, "lower-stem");
  put(0, leafNode, "leaf-node");
  put(0, petiole, "petiole");
  put(0, blade, "leaf-blade");
  for (const n of slots) {
    const id = clusterId(n);
    put(n, previewStalk(n), "pedicel", id + "/pedicel");
    put(n, "borage-fork/collar/0-" + n, "collar", id + "/collar");
    const own = (suffix: string, role: Role) => put(n, id + "/" + suffix, role);
    own("calyx", "calyx");
    own(n === 1 ? "corolla/receptacle" : "receptacle", "receptacle");
    if (n === 5) {
      put(n, fifthLining, "chamber-lining");
      put(n, fifthFloor, "chamber-floor");
      put(n, fifthCorolla.outer, "young-corolla-outer");
      put(n, fifthCorolla.lip, "young-corolla-lip");
      put(n, fifthCorolla.ret, "young-corolla-return");
    } else if (n === 6) {
      own("corolla", "young-corolla");
      for (let i = 0; i < 5; i++) own("calyx/sepal/" + i, "sepal");
    } else {
      own("corolla/tube", "corolla-tube");
      own(
        n === 4 ? "gynoecium/collar" : "gynoecium/gynobase",
        n === 4 ? "gynoecial-collar" : "gynobase",
      );
      own("gynoecium/style", "style");
      own("gynoecium/stigma", "stigma");
      for (let i = 0; i < 4; i++)
        own("gynoecium/ovary/lobe/" + i, "ovary-lobe");
      for (let i = 0; i < 5; i++) {
        own("sepal/" + i, "sepal");
        own("corolla/petal/" + i, "petal");
        own("corolla/faucal-scale/" + i, "faucal-scale");
        own("androecium/stamen/" + i + "/filament", "filament");
        own("androecium/stamen/" + i + "/anther", "anther");
      }
    }
  }
  requireThat(
    new Set([...out.values()].map(({ id }) => id)).size === out.size,
    "duplicate semantic owner",
  );
  return out;
}

const isVec = (a: unknown): a is Vec =>
  Array.isArray(a) &&
  a.length === 3 &&
  [0, 1, 2].every((i) => Object.hasOwn(a, i) && Number.isFinite(a[i]));
const vec = (a: unknown): Vec => {
  requireThat(isVec(a), "invalid vector");
  return Object.freeze([a[0], a[1], a[2]] as const);
};
const at = (p: Float64Array, index: number): Vec =>
  vec([p[3 * index]!, p[3 * index + 1]!, p[3 * index + 2]!]);
const equal = (a: Ring | undefined, b: Ring) =>
  a?.length === b.length && b.every((v, i) => Object.is(v, a[i]));
const edgeKey = (a: number, b: number) =>
  Math.min(a, b) * width + Math.max(a, b);

function requiredPoints(
  points: unknown,
  root: Vec,
  tip: Vec | undefined,
  id: string,
) {
  const slots = [0, 1, 2, 3] as const;
  requireThat(
    Array.isArray(points) &&
      points.length === 4 &&
      slots.every((i) => Object.hasOwn(points, i) && isVec(points[i])) &&
      equal(points[0], root) &&
      (!tip || equal(points[3], tip)),
    "invalid source points " + id,
  );
  return Object.freeze(slots.map((i) => vec(points[i])));
}

// A dimensionless relative tolerance, applied at the authored scale for
// columns and its cube for determinant. This is not a unit-basis test.
const scaledFrameTolerance = 1e-12;
function scaledPlacement(tip: Tip, id: string): Placement {
  const { basis, scale, rotation, rotationOrder, position } = tip;
  const why = "invalid scaled source frame " + id;
  const volume = scale ** 3;
  requireThat(
    rotationOrder === "XYZ" &&
      isVec(rotation) &&
      isVec(position) &&
      Number.isFinite(scale) &&
      scale > 0 &&
      Number.isFinite(volume) &&
      volume > 0 &&
      Array.isArray(basis) &&
      basis.length === 3 &&
      [0, 1, 2].every((i) => Object.hasOwn(basis, i) && isVec(basis[i])),
    why,
  );
  const [a, b, c] = basis;
  const signedVolume =
    a[0] * (b[1] * c[2] - b[2] * c[1]) +
    a[1] * (b[2] * c[0] - b[0] * c[2]) +
    a[2] * (b[0] * c[1] - b[1] * c[0]);
  requireThat(
    signedVolume > 0 &&
      Math.abs(signedVolume - volume) <= volume * scaledFrameTolerance,
    why,
  );
  const [x, y, z] = rotation;
  const [cx, cy, cz] = [Math.cos(x), Math.cos(y), Math.cos(z)];
  const [sx, sy, sz] = [Math.sin(x), Math.sin(y), Math.sin(z)];
  const xyz = [
    [cy * cz, cx * sz + sx * cz * sy, sx * sz - cx * cz * sy],
    [-cy * sz, cx * cz - sx * sz * sy, sx * cz + cx * sz * sy],
    [sy, -sx * cy, cx * cy],
  ] as const;
  requireThat(
    xyz.every((column, col) =>
      column.every(
        (v, row) =>
          Math.abs(basis[col]![row]! - scale * v) <=
          scale * scaledFrameTolerance,
      ),
    ),
    why,
  );
  return Object.freeze({
    position: vec(position),
    basis: Object.freeze([vec(a), vec(b), vec(c)] as const),
  });
}

type Measure = {
  min: [number, number, number];
  max: [number, number, number];
  sample: { vertexId: string; position: Vec } | null;
  faceCount: number;
};
const measure = (): Measure => ({
  min: [Infinity, Infinity, Infinity],
  max: [-Infinity, -Infinity, -Infinity],
  sample: null,
  faceCount: 0,
});
function accumulate(
  m: Measure,
  min: ArrayLike<number>,
  max: ArrayLike<number>,
  offset = 0,
) {
  for (const axis of [0, 1, 2] as const) {
    m.min[axis] = Math.min(m.min[axis], min[offset + axis]!);
    m.max[axis] = Math.max(m.max[axis], max[offset + axis]!);
  }
}
function finish(m: Measure, id: string): Summary {
  requireThat(m.sample && m.faceCount > 0, "missing live owner " + id);
  return {
    faceCount: m.faceCount,
    bounds: Object.freeze({ min: vec(m.min), max: vec(m.max) }),
    sample: Object.freeze(m.sample),
  };
}

function identities(ids: readonly string[], kind: "face" | "vertex") {
  const out = new Map<string, number>();
  for (const [i, id] of ids.entries()) {
    requireThat(
      typeof id === "string" && id.length > 0,
      "empty " + kind + " identity",
    );
    requireThat(!out.has(id), "duplicate " + kind + " " + id);
    out.set(id, i);
  }
  return out;
}

function meshGraph(
  s: BorageOriginalStaticInput,
  names: ReturnType<typeof owners>,
) {
  const {
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    index,
    position,
    referencePosition,
  } = s;
  const n = vertexIds.length;
  requireThat(
    position instanceof Float32Array &&
      referencePosition instanceof Float64Array &&
      index instanceof Uint16Array &&
      position.buffer instanceof ArrayBuffer &&
      referencePosition.buffer instanceof ArrayBuffer &&
      index.buffer instanceof ArrayBuffer &&
      n > 0 &&
      n < width &&
      faceIds.length > 0 &&
      index.length === 3 * faceIds.length &&
      vertexOwners.length === n &&
      faceOwners.length === faceIds.length &&
      n * 3 === position.length &&
      position.length === referencePosition.length,
    "invalid typed mesh layout",
  );
  const vertices = identities(vertexIds, "vertex");
  const faces = identities(faceIds, "face");
  const construction = new Set<string>();
  const edges = new Map<number, [number, number]>();
  const used = new Uint8Array(n);
  const groups = new Map(
    [...names.keys()].map((name) => [
      name,
      {
        bounds: measure(),
        faceIds: [] as string[],
      },
    ]),
  );
  function known(id: string, owner: string, kind: "face" | "vertex") {
    requireThat(names.has(owner), "unknown " + kind + " owner " + owner);
    const mark = kind === "vertex" ? "/v/" : "/f/";
    requireThat(
      id.startsWith(owner + mark) && id.length > owner.length + mark.length,
      kind + " owner identity " + id,
    );
    if (!id.startsWith(owner + mark + "cap/")) return;
    requireThat(
      caps.some(
        (c) =>
          c.owner === owner &&
          (kind === "vertex"
            ? id === owner + mark + "cap/" + c.label
            : id.startsWith(owner + mark + "cap/" + c.label + "/")),
      ),
      "stale cap " + id,
    );
    if (kind === "face") construction.add(id);
  }
  for (const [i, id] of vertexIds.entries())
    known(id, vertexOwners[i]!, "vertex");
  for (const [i, v] of referencePosition.entries())
    requireThat(
      Number.isFinite(v) &&
        Number.isFinite(position[i]) &&
        Object.is(Math.fround(v), position[i]),
      "position precision mismatch at " + vertexIds[Math.floor(i / 3)],
    );
  for (const [i, id] of faceIds.entries()) {
    const owner = faceOwners[i]!;
    known(id, owner, "face");
    requireThat(!id.startsWith(retiredFifthLining), "stale fifth lining " + id);
    const a = index[3 * i]!,
      b = index[3 * i + 1]!,
      c = index[3 * i + 2]!;
    requireThat(
      a < n && b < n && c < n && a !== b && b !== c && c !== a,
      "invalid face index " + id,
    );
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = edgeKey(u, v);
      let pair = edges.get(k);
      if (!pair) edges.set(k, (pair = [-1, -1]));
      const dir = u < v ? 0 : 1;
      requireThat(pair[dir] === -1, "duplicate directed weld edge at " + id);
      pair[dir] = i;
    }
    const group = groups.get(owner)!;
    group.faceIds.push(id);
    group.bounds.faceCount++;
    for (const v of [a, b, c]) {
      used[v] = 1;
      accumulate(group.bounds, referencePosition, referencePosition, 3 * v);
      const vertexId = vertexIds[v]!;
      if (!group.bounds.sample || vertexId < group.bounds.sample.vertexId)
        group.bounds.sample = { vertexId, position: at(referencePosition, v) };
    }
  }
  // Use face adjacency across shared edges, not merely shared vertices.
  const parents = Uint32Array.from(faceIds.keys());
  let components = faceIds.length;
  function component(i: number) {
    while (parents[i] !== i) {
      const p = parents[i]!;
      i = parents[i] = parents[p]!;
    }
    return i;
  }
  for (const [a, b] of edges.values()) {
    requireThat(a >= 0 && b >= 0, "weld gap at " + faceIds[Math.max(a, b)]);
    const u = component(a),
      v = component(b);
    if (u !== v) {
      parents[Math.max(u, v)] = Math.min(u, v);
      components--;
    }
  }
  requireThat(components === 1, "disconnected indexed shell");
  requireThat(
    used.every((v) => v === 1),
    "unreferenced vertex",
  );
  return { vertices, faces, construction, edges, groups };
}

function assembly(
  s: BorageOriginalStaticInput,
  names: ReturnType<typeof owners>,
  graph: ReturnType<typeof meshGraph>,
) {
  const { vertexIds, vertexOwners, faceOwners, index } = s;
  const { vertices, faces, edges } = graph;
  type Weld = {
    readonly id: string;
    readonly owners: readonly [string, string];
    readonly rimVertexIds: readonly string[];
  };
  const welds: Weld[] = [];
  function ring(id: string, source: Ring, owner: string) {
    requireThat(
      Array.isArray(source) &&
        source.length === 24 &&
        new Set(source).size === 24 &&
        source.every(
          (v) =>
            Number.isInteger(v) &&
            v >= 0 &&
            v < vertexIds.length &&
            vertexOwners[v] === owner,
        ),
      "invalid rim " + id,
    );
    return Object.freeze(source.map((v) => vertexIds[v]!));
  }
  function bind(
    id: string,
    source: Ring,
    first: string,
    second: string,
    vertexOwner = first,
  ) {
    const rimVertexIds = ring(id, source, vertexOwner);
    for (const [i, a] of source.entries()) {
      const sides = edges.get(edgeKey(a, source[(i + 1) % source.length]!));
      requireThat(
        sides?.length === 2 &&
          ((faceOwners[sides[0]] === first &&
            faceOwners[sides[1]] === second) ||
            (faceOwners[sides[1]] === first &&
              faceOwners[sides[0]] === second)),
        "unmatched weld " + id,
      );
    }
    welds.push(
      Object.freeze({
        id,
        owners: Object.freeze([
          names.get(first)!.id,
          names.get(second)!.id,
        ] as const),
        rimVertexIds,
      }),
    );
  }
  function fan(
    id: string,
    p: Port,
    owner: string,
    centerId: string,
    facePrefix: string,
    rimOwner = owner,
  ) {
    requireThat(
      p &&
        vertices.get(centerId) === p.center &&
        vertexOwners[p.center] === owner &&
        !p.rim.includes(p.center),
      "invalid fan center " + id,
    );
    const rimVertexIds = ring(id, p.rim, rimOwner);
    const faceIds = p.rim.map((a, i) => {
      const key = facePrefix + i;
      const j = faces.get(key),
        b = p.rim[(i + 1) % p.rim.length]!;
      const triangle = [p.center, a, b];
      requireThat(
        j !== undefined &&
          faceOwners[j] === owner &&
          triangle.some((_, k) =>
            triangle.every((v, x) => index[3 * j + ((k + x) % 3)] === v),
          ),
        "wrong live fan face " + key,
      );
      return key;
    });
    return { rimVertexIds, faceIds: Object.freeze(faceIds) };
  }

  requireThat(
    Object.keys(s.ports).length === 2 &&
      Object.hasOwn(s.ports, "base") &&
      Object.hasOwn(s.ports, "terminal") &&
      graph.construction.size === 48,
    "invalid construction ports",
  );
  const ports = caps.map(({ name, owner, label }) =>
    Object.freeze({
      id: original + "port/" + name,
      ownerId: names.get(owner)!.id,
      status: "retained-construction-cap" as const,
      centerVertexId: owner + "/v/cap/" + label,
      ...fan(
        name,
        s.ports[name]!,
        owner,
        owner + "/v/cap/" + label,
        owner + "/f/cap/" + label + "/",
      ),
    }),
  );
  const middle = s.middleCyme?.branches,
    upper = s.upperCyme?.branches;
  requireThat(
    Array.isArray(middle) &&
      Array.isArray(upper) &&
      middle.length === 2 &&
      upper.length === 2 &&
      s.upperCyme.variant === "original-flared-upper",
    "invalid source lineage branches",
  );
  const mounts = [
    s.calyx.rim,
    s.secondPerianth.mountRim,
    s.thirdPerianth.mountRim,
    s.fourthPerianth.mountRim,
    s.youngBudFifth.mount,
    s.sixthYoungBud.mountRim,
  ];
  const frames = [
    null,
    s.secondPerianth.frame,
    s.thirdPerianth.frame,
    s.fourthPerianth.frame,
    null,
    s.sixthYoungBud.frame,
  ];
  requireThat(
    s.calyx.clusterId === previewCluster(1) &&
      s.youngBudFifth.sourceClusterId === previewCluster(5) &&
      s.youngBudFifth.sourceStalkId === previewStalk(5),
    "invalid source lineage of graft",
  );

  const descriptors = slots.map((n) => {
    const id = clusterId(n);
    const sourceClusterId = previewCluster(n);
    const sourceStalkId = previewStalk(n);
    const collar = "borage-fork/collar/0-" + n;
    const graftRim = mounts[n - 1]!;
    const stage = n < 5 ? "mature-static" : "young-outer-static";
    const locus =
      n === 3 || n === 4
        ? middle.find((b) => b.branchId === sourceStalkId)
        : undefined;
    const bud =
      n > 4 ? upper.find((b) => b.branchId === sourceStalkId) : undefined;
    const labeled = bud ?? locus;
    const branch = n === 1 ? s : n === 2 ? s.secondFork : labeled;
    requireThat(
      branch &&
        branch.tipClusterId === sourceClusterId &&
        branch.root?.axisT === rootStations[n] &&
        (n < 3 ||
          (labeled?.collarId === collar &&
            equal(labeled.rings.at(-1)?.ring, graftRim))),
      "invalid source lineage or mount for " + id,
    );
    let frame = frames[n - 1] ?? null;
    let sourcePlacement: Placement | null = null;
    if (bud) {
      const { tip } = bud;
      requireThat(
        tip &&
          tip.id === sourceClusterId &&
          tip.kind === "young" &&
          (!frame ||
            (frame.sourceScale === tip.scale &&
              frame.sourceDelay === tip.delay &&
              frame.sourceNod === tip.nod)),
        "invalid young source lineage " + id,
      );
      frame ??= {
        clusterId: tip.id,
        kind: tip.kind,
        sourceScale: tip.scale,
        sourceDelay: tip.delay,
        sourceNod: tip.nod,
      };
      sourcePlacement = scaledPlacement(tip, id);
    }
    requireThat(
      n === 1 ||
        (frame &&
          frame.clusterId === sourceClusterId &&
          frame.kind === (n <= 4 ? "mature" : "young") &&
          Number.isFinite(frame.sourceScale) &&
          frame.sourceScale > 0 &&
          (frame.sourceDelay === null || Number.isFinite(frame.sourceDelay)) &&
          Number.isFinite(frame.sourceNod)),
      "invalid source lineage frame " + id,
    );
    const sourcePoints =
      n < 3
        ? null
        : requiredPoints(
            bud ? bud.coefficients : locus?.publicPoints,
            vec(branch.root.position),
            bud?.tip.position,
            id,
          );
    bind(id + "/weld/mouth", branch.mouth, cyme, collar);
    bind(
      id + "/weld/throat",
      branch.throat,
      collar,
      sourceStalkId,
      sourceStalkId,
    );
    bind(
      id + "/weld/mount",
      graftRim,
      sourceStalkId,
      id + (n === 1 ? "/calyx" : "/receptacle"),
    );
    return {
      id,
      sourceClusterId,
      stage,
      carrierId: names.get(sourceStalkId)!.id,
      root: Object.freeze({
        axisT: branch.root.axisT,
        position: vec(branch.root.position),
      }),
      frame:
        frame &&
        Object.freeze({
          clusterId: frame.clusterId,
          kind: frame.kind,
          sourceScale: frame.sourceScale,
          sourceDelay: frame.sourceDelay,
          sourceNod: frame.sourceNod,
        }),
      sourcePlacement,
      sourcePoints,
    } as const;
  });
  const leaf = s.basalLeaf,
    bladeRoot = leaf.bladeRings[0];
  requireThat(
    bladeRoot &&
      equal(leaf.petioleRings.at(-1), bladeRoot) &&
      equal(leaf.petioleRings[0], leaf.throat),
    "invalid leaf attachment descriptors",
  );
  bind(original + "weld/cyme-base", leaf.cymeRim, cyme, lowerStem);
  bind(original + "weld/leaf-node", leaf.nodeRim, lowerStem, leafNode);
  bind(original + "weld/petiole-root", leaf.throat, leafNode, petiole, petiole);
  bind(original + "weld/blade-root", bladeRoot, petiole, blade);
  const sixth = clusterId(6);
  const sixthFloor = sixth + "/receptacle",
    chamber = sixth + "/corolla";
  fan(
    fifth,
    s.youngBudFifth.floor,
    fifthFloor,
    fifthFloor + "/v/center",
    fifthFloor + "/f/fan/",
    fifthLining,
  );
  requireThat(
    graph.groups.get(fifthFloor)?.faceIds.length === 24,
    "invalid fifth floor faces",
  );
  const included = s.fifthIncludedCorolla,
    host = s.youngBudFifth;
  const namedLining = (row: 20 | 21, rim: Ring) =>
    Array.isArray(rim) &&
    rim.length === 24 &&
    rim.every(
      (v, k) => vertexIds[v] === fifthLining + "/v/inner/" + row + "/" + k,
    );
  requireThat(
    included?.sourceClusterId === host.sourceClusterId &&
      namedLining(20, included.mount.outer) &&
      namedLining(21, included.mount.inner) &&
      equal(host.inner[20], included.mount.outer) &&
      equal(host.inner[21], included.mount.inner) &&
      equal(host.floor.rim, included.mount.inner),
    "invalid fifth included corolla lineage",
  );
  bind(
    fifth + "/weld/included-corolla-outer",
    included.mount.outer,
    fifthLining,
    fifthCorolla.outer,
  );
  bind(
    fifth + "/weld/chamber-floor",
    included.mount.inner,
    fifthCorolla.ret,
    fifthFloor,
    fifthLining,
  );
  const fifthLiningReplacements = [];
  // The current face identity and its directed boundary edge are both
  // checked. The retired name is a lineage link, never a live face index.
  for (const [k, a] of included.mount.outer.entries()) {
    const j = (k + 1) % 24;
    const b = included.mount.inner[k]!;
    for (const [u, v, owner, tag, slot] of [
      [a, included.mount.outer[j]!, fifthCorolla.outer, "band/0/", 2 * k],
      [included.mount.inner[j]!, b, fifthCorolla.ret, "seat/", 2 * k + 1],
    ] as const) {
      const liveFaceId = owner + "/f/" + tag + slot;
      const f = faces.get(liveFaceId);
      requireThat(
        f !== undefined &&
          faceOwners[f] === owner &&
          edges.get(edgeKey(u, v))?.[u < v ? 0 : 1] === f,
        "invalid fifth replaced lining mate " + liveFaceId,
      );
      fifthLiningReplacements.push(
        Object.freeze({ retiredFaceId: retiredFifthLining + slot, liveFaceId }),
      );
    }
  }
  fan(
    sixth,
    s.sixthYoungBud.proofFloor,
    sixthFloor,
    sixthFloor + "/v/chamber-floor/center",
    sixthFloor + "/f/chamber-floor/",
    chamber,
  );
  bind(
    sixth + "/weld/chamber-floor",
    s.sixthYoungBud.proofFloor.rim,
    chamber,
    sixthFloor,
  );
  return {
    ports: Object.freeze(ports),
    welds: Object.freeze(welds),
    descriptors,
    fifthLiningReplacements: Object.freeze(fifthLiningReplacements),
  };
}

// Exact reviewed #605 a8e026b2dbcf2081f7dd608069927040d0fe12db, tree
// a108a034de28c4cf8a8acb55a104552e168edf29, emitted by the accepted builder.
// The pin includes the deterministic manifest (including role mapping and
// source descriptors). It is not a signature or an arbitrary mesh validator.
const acceptedSnapshot =
  "114befe6197f661604b5d30991a5308a8b5eef81ec6762c59e213b75a3d75782";
function snapshotDigest(
  s: BorageOriginalStaticInput,
  graph: ReturnType<typeof meshGraph>,
  manifest: object,
) {
  const hash = createHash("sha256").update(
    "lc/borage/original-static-mesh-and-manifest/v1\n",
  );
  // UTF-8 JSON lines, string "-0" for negative zero in numeric fields.
  // Round-trip F64 is pinned; F32 was already checked as its exact cast.
  const row = (r: readonly unknown[]) =>
    hash.update(
      JSON.stringify(r, (_key, value: unknown) =>
        Object.is(value, -0) ? "-0" : value,
      ) + "\n",
    );
  for (const id of [...graph.vertices.keys()].sort(order)) {
    const i = graph.vertices.get(id)!,
      offset = 3 * i;
    const p = s.referencePosition;
    row(["v", id, s.vertexOwners[i], p[offset], p[offset + 1], p[offset + 2]]);
  }
  for (const id of [...graph.faces.keys()].sort(order)) {
    const i = graph.faces.get(id)!,
      offset = 3 * i;
    const a = s.vertexIds[s.index[offset]!]!,
      b = s.vertexIds[s.index[offset + 1]!]!,
      c = s.vertexIds[s.index[offset + 2]!]!;
    // Same winding and stable identity, independent of index row order or
    // a cyclic choice of the triangle's first corner.
    const oriented =
      b < a && b < c ? [b, c, a] : c < a && c < b ? [c, a, b] : [a, b, c];
    row(["f", id, s.faceOwners[i], ...oriented]);
  }
  row(["manifest", manifest]);
  return hash.digest("hex");
}

/**
 * Read this trusted producer's pinned head-local checkpoint into isolated
 * views for a Node consumer. This does not sample motion, split the mesh,
 * attribute tissue, or infer a physical root. Discrete incidence is not a
 * contact, physics, or legacy parity test.
 */
export function readBorageOriginalStatic(s: BorageOriginalStaticInput) {
  requireThat(
    s.coordinateSpace === "borage-head-local" &&
      s.units === "legacy-authored-units-unresolved",
    "missing head-local datum or unresolved units",
  );
  const names = owners();
  const graph = meshGraph(s, names);
  const { ports, welds, descriptors, fifthLiningReplacements } = assembly(
    s,
    names,
    graph,
  );
  const surfaces = [...names.values()]
    .map((name): Surface =>
      Object.freeze({
        ...name,
        kind: "surface",
        ...finish(graph.groups.get(name.sourceOwnerId)!.bounds, name.id),
      }),
    )
    .sort((a, b) => order(a.id, b.id));
  const groups = new Map(
    surfaces.map((row) => [
      row.id,
      Object.freeze(graph.groups.get(row.sourceOwnerId)!.faceIds.sort(order)),
    ]),
  );
  const axis = {
    id: clusterId(0),
    stage: "cyme",
    sourceClusterId: previewCluster(0),
    carrierId: null,
    root: null,
    frame: null,
    sourcePlacement: null,
    sourcePoints: null,
  } as const;
  const clusters = [axis, ...descriptors].map((d): Cluster => {
    const rows = surfaces.filter((row) => row.clusterId === d.id);
    const stats = measure(),
      roles = new Map<Role, number>();
    for (const row of rows) {
      accumulate(stats, row.bounds.min, row.bounds.max);
      stats.faceCount += row.faceCount;
      if (!stats.sample || row.sample.vertexId < stats.sample.vertexId)
        stats.sample = row.sample;
      roles.set(row.role, (roles.get(row.role) ?? 0) + row.faceCount);
    }
    return Object.freeze({
      ...d,
      kind: "cluster",
      ...finish(stats, d.id),
      surfaceIds: Object.freeze(rows.map((row) => row.id)),
      roles: Object.freeze(
        [...roles]
          .sort(([a], [b]) => order(a, b))
          .map(([role, faceCount]) => Object.freeze({ role, faceCount })),
      ),
    });
  });
  const nodes = new Map<string, Cluster | Surface>(
    [...clusters, ...surfaces].map((node) => [node.id, node]),
  );
  const manifest = Object.freeze({
    datum: Object.freeze({
      coordinateSpace: s.coordinateSpace,
      units: s.units,
      metersPerUnit: null,
      physicalRoot: null,
    }),
    clusters: Object.freeze(clusters),
    surfaces: Object.freeze(surfaces),
    ports,
    welds,
    fifthLiningReplacements,
  });
  requireThat(
    snapshotDigest(s, graph, manifest) === acceptedSnapshot,
    "data does not match the accepted static snapshot",
  );
  // Give the consumer its own raw typed views. The separately owned
  // indices and identity arrays for face queries cannot be changed via
  // either the input arrays or the consumer's delivered views.
  const lookupIndex = new Uint16Array(s.index);
  const lookupVertexIds = s.vertexIds.slice();
  const lookupFaceOwners = s.faceOwners.slice();
  const mesh = Object.freeze({
    position: new Float32Array(s.position) as ArrayView<Float32Array>,
    referencePosition: new Float64Array(
      s.referencePosition,
    ) as ArrayView<Float64Array>,
    index: lookupIndex.slice() as ArrayView<Uint16Array>,
  });
  return Object.freeze({
    mesh,
    manifest,
    node: (id: string) => nodes.get(id),
    faceIds(id: string) {
      const node = nodes.get(id);
      if (node?.kind === "surface") return groups.get(node.id);
      if (node?.kind === "cluster")
        return Object.freeze(
          node.surfaceIds
            .flatMap((surface) => groups.get(surface)!)
            .sort(order),
        );
    },
    face(id: string) {
      const faceIndex = graph.faces.get(id);
      if (faceIndex === undefined) return;
      const owner = names.get(lookupFaceOwners[faceIndex]!)!;
      return Object.freeze({
        id,
        faceIndex,
        ownerId: owner.id,
        clusterId: owner.clusterId,
        role: owner.role,
        kind: graph.construction.has(id)
          ? ("construction-cap" as const)
          : ("surface" as const),
        vertexIds: Object.freeze(
          [0, 1, 2].map(
            (j) => lookupVertexIds[lookupIndex[3 * faceIndex + j]!]!,
          ),
        ),
      });
    },
  });
}
