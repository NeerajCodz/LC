import { createHash } from "node:crypto";
import type { buildBorageFifthYoungAndroecium } from "../../../geometry/src/borage/fifth-young-androecium/index.mjs";
import type { readBorageOriginalStatic } from "./original-static-reader.mjs";

type Input = ReturnType<typeof buildBorageFifthYoungAndroecium>;
type Historic = ReturnType<typeof readBorageOriginalStatic>["manifest"];
type Role =
  | Historic["surfaces"][number]["role"]
  | "young-staminal-stalk"
  | "young-staminal-paired-head"
  | "immature-staminal-pad";
type Vec = [number, number, number];
type Name = {
  kind: "surface";
  id: string;
  sourceOwnerId: string;
  clusterId: string;
  role: Role;
};
type Weld = Historic["welds"][number];
type Retired = {
  kind: "historical-fifth-lining" | "fifth-stalk-host" | "sixth-pad-host";
  retiredFaceId: string;
  liveFaceId: string;
  retiredOwnerId: string;
  liveOwnerId: string;
};
type History = Readonly<{
  manifest: Historic;
  descriptors: Readonly<Record<string, unknown>>;
  vertexIds: readonly string[];
  vertexOwners: readonly string[];
  faceIds: readonly string[];
  faceOwners: readonly string[];
}>;
const c5 = "borage-original/cluster/5";
const c6 = "borage-original/cluster/6";
const fifthLining = c5 + "/receptacle/lining";
const fifthReturn = c5 + "/young-corolla/return";
const sixthCorolla = c6 + "/corolla";
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const vertices = 46_992,
  faces = 93_980,
  edges = 140_970;
const snapshot = {
  commit: "705059508ffd3773d069e7b509dc3540a92a83e2",
  tree: "87843dc4745a679e9ee4d7f96d41a7655cc1f68d",
} as const;
const sourcePin =
  "752d3317a2a96ff80d3c61a348e8174bc22b79559a57b221ef9bfc658e36a3fb";
const manifestPin =
  "e3307501f53e6f93b99ee33730ab7cb5391741d8052340a96ae6b39f551e2577";
const historicalAnchorPin =
  "e33e641be5fda08662cd978350f938d489b771206f4b4a05a4409df7651a79d8";
const historicalAnchorBytes = 13_410_163;
const streamKeys = [
  "referencePosition",
  "position",
  "index",
  "vertexIds",
  "vertexOwners",
  "faceIds",
  "faceOwners",
] as const;

function requireThat(ok: unknown, why: string): asserts ok {
  if (!ok) throw new RangeError("combined Borage V1: " + why);
}

function record(a: unknown, id: string, needed?: readonly string[]) {
  requireThat(a && typeof a === "object", id + " must be an own data record");
  const proto: unknown = Object.getPrototypeOf(a);
  requireThat(
    proto === Object.prototype || proto === null,
    id + " must be a plain data record",
  );
  const keys = Reflect.ownKeys(a);
  if (needed)
    requireThat(
      keys.length === needed.length && needed.every((k) => Object.hasOwn(a, k)),
      id + " does not have the exact fields",
    );
  for (const k of keys) {
    const prop = Object.getOwnPropertyDescriptor(a, k);
    requireThat(
      typeof k === "string" && prop && "value" in prop,
      id + " requires own data fields",
    );
  }
  return a as Record<string, unknown>;
}
function dense(a: unknown, length: number, id: string): readonly unknown[] {
  requireThat(
    Array.isArray(a) &&
      Object.getPrototypeOf(a) === Array.prototype &&
      a.length === length &&
      Reflect.ownKeys(a).length === length + 1,
    id + " has wrong dense count",
  );
  for (let i = 0; i < length; i++) {
    const prop = Object.getOwnPropertyDescriptor(a, i);
    requireThat(
      prop && "value" in prop,
      id + " requires dense own data at " + i,
    );
  }
  return a;
}

// Traverse the checked historical descriptor's keys and lengths, not keys
// declared by the current caller. No getter, extra field or hole is admitted.
function sameDescriptor(actual: unknown, known: unknown, id: string) {
  if (Array.isArray(known)) {
    const array = dense(actual, known.length, id);
    for (const [i, v] of known.entries())
      sameDescriptor(array[i], v, id + "[" + i + "]");
  } else if (known !== null && typeof known === "object") {
    const keys = Object.keys(known);
    const typed = record(actual, id, keys);
    for (const [k, v] of Object.entries(known))
      sameDescriptor(typed[k], v, id + "." + k);
  } else {
    requireThat(
      Object.is(actual, known),
      id + " does not match the inherited descriptor",
    );
  }
}

function digest(
  kind: "source" | "manifest" | "historical-anchor",
  chunks: readonly (Buffer | string)[],
) {
  const hash = createHash("sha256").update(
    "lc/borage/combined-static-v1/" + kind + "\0",
  );
  const length = Buffer.alloc(4);
  for (const chunk of chunks) {
    const data = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
    length.writeUInt32LE(data.byteLength);
    hash.update(length).update(data);
  }
  return hash.digest("hex");
}

let seed: { text: string; data: History } | undefined;
function history(anchor: string) {
  requireThat(
    typeof anchor === "string" &&
      anchor.length <= historicalAnchorBytes &&
      Buffer.byteLength(anchor, "utf8") === historicalAnchorBytes,
    "historical anchor requires exact canonical text length",
  );
  if (seed?.text === anchor) return seed.data;
  requireThat(
    digest("historical-anchor", [anchor]) === historicalAnchorPin,
    "historical anchor digest mismatch",
  );
  // The fixed digest is checked before parsing any field, and the anchor
  // contains only historical descriptor and ownership data, not mesh views.
  const parsed: unknown = JSON.parse(anchor);
  const p = record(parsed, "historical anchor", [
    "manifest",
    "descriptors",
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
  ]);
  const m = record(p.manifest, "historical anchor manifest", [
    "datum",
    "clusters",
    "surfaces",
    "ports",
    "welds",
    "fifthLiningReplacements",
  ]);
  record(p.descriptors, "historical anchor descriptors");
  dense(p.vertexIds, 46_232, "historical vertex IDs");
  dense(p.vertexOwners, 46_232, "historical vertex owners");
  dense(p.faceIds, 92_460, "historical face IDs");
  dense(p.faceOwners, 92_460, "historical face owners");
  dense(m.clusters, 7, "historical clusters");
  dense(m.surfaces, 172, "historical owners");
  dense(m.ports, 2, "historical ports");
  dense(m.welds, 25, "historical welds");
  dense(m.fifthLiningReplacements, 48, "historical lining replacements");
  const data = parsed as History;
  seed = { text: anchor, data };
  return data;
}

function meshStreams(s: Input) {
  requireThat(
    new Uint8Array(new Uint16Array([1]).buffer)[0] === 1,
    "expected little-endian Node",
  );
  record(s, "snapshot");
  const buffers = new Set<ArrayBuffer>();
  for (const [key, Constructor, count] of [
    ["referencePosition", Float64Array, 3 * vertices],
    ["position", Float32Array, 3 * vertices],
    ["index", Uint16Array, 3 * faces],
  ] as const) {
    const a = s[key];
    requireThat(
      Object.hasOwn(s, key) &&
        ArrayBuffer.isView(a) &&
        a instanceof Constructor &&
        Object.getPrototypeOf(a) === Constructor.prototype &&
        !["buffer", "byteOffset", "byteLength", "length"].some((k) =>
          Object.hasOwn(a, k),
        ),
      "expected ordinary typed packed snapshot stream " + key,
    );
    requireThat(
      a.buffer instanceof ArrayBuffer &&
        !("resizable" in a.buffer && a.buffer.resizable) &&
        !buffers.has(a.buffer),
      "expected separate ordinary backing for " + key,
    );
    requireThat(a.length === count, "packed snapshot count " + key);
    buffers.add(a.buffer);
  }
  for (const key of [
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
  ] as const) {
    requireThat(Object.hasOwn(s, key), "missing packed snapshot " + key);
    dense(s[key], key.startsWith("vertex") ? vertices : faces, key);
  }
  for (const [i, x] of s.referencePosition.entries())
    requireThat(
      Number.isFinite(x) &&
        Number.isFinite(s.position[i]) &&
        Object.is(Math.fround(x), s.position[i]),
      "invalid Float32 cast at " + i,
    );
}

function namedOwners(h: History) {
  const out = new Map<string, Name>();
  for (const { kind, id, sourceOwnerId, clusterId, role } of h.manifest
    .surfaces)
    out.set(sourceOwnerId, { kind, id, sourceOwnerId, clusterId, role });
  function put(id: string, clusterId: string, role: Role) {
    requireThat(!out.has(id), "duplicate approved owner " + id);
    out.set(id, { kind: "surface", id, sourceOwnerId: id, clusterId, role });
  }
  for (let k = 0; k < 5; k++) {
    put(c5 + "/young-androecium/" + k + "/stalk", c5, "young-staminal-stalk");
    put(
      c5 + "/young-androecium/" + k + "/paired-head",
      c5,
      "young-staminal-paired-head",
    );
    put(c6 + "/immature-staminal-pad/" + k, c6, "immature-staminal-pad");
  }
  return out;
}

type Measure = {
  ownedVertexCount: number;
  faceCount: number;
  min: Vec;
  max: Vec;
  sample: number;
  faceIds: string[];
};
const measure = (): Measure => ({
  ownedVertexCount: 0,
  faceCount: 0,
  min: [Infinity, Infinity, Infinity],
  max: [-Infinity, -Infinity, -Infinity],
  sample: -1,
  faceIds: [],
});
const axes = [0, 1, 2] as const;
function point(p: Float64Array | Float32Array, i: number): Vec {
  return [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
}
function compareSample(s: Input, m: Measure, i: number) {
  if (m.sample < 0 || s.vertexIds[i]! < s.vertexIds[m.sample]!) m.sample = i;
}
function include(m: Measure, min: Vec, max: Vec) {
  for (const k of axes) {
    m.min[k] = Math.min(m.min[k], min[k]);
    m.max[k] = Math.max(m.max[k], max[k]);
  }
}
function summary(s: Input, m: Measure) {
  requireThat(m.faceCount > 0 && m.sample >= 0, "empty live owner");
  return {
    ownedVertexCount: m.ownedVertexCount,
    faceCount: m.faceCount,
    bounds: { min: m.min, max: m.max },
    sample: {
      vertexId: s.vertexIds[m.sample]!,
      position: point(s.referencePosition, m.sample),
    },
  };
}
const edgeKey = (a: number, b: number) =>
  Math.min(a, b) * 65_536 + Math.max(a, b);
function orientation(
  p: Float64Array | Float32Array,
  a: number,
  b: number,
  c: number,
  id: string,
) {
  const [x, y, z] = point(p, a),
    [u, v, w] = point(p, b),
    [r, t, h] = point(p, c);
  const nx = (v - y) * (h - z) - (w - z) * (t - y);
  const ny = (w - z) * (r - x) - (u - x) * (h - z);
  const nz = (u - x) * (t - y) - (v - y) * (r - x);
  requireThat(nx * nx + ny * ny + nz * nz > 0, "degenerate triangle " + id);
  return x * nx + y * ny + z * nz;
}

function meshGraph(s: Input, h: History, names: Map<string, Name>) {
  const byVertex = new Map<string, number>();
  const byFace = new Map<string, number>();
  const edgePairs = new Map<number, [number, number]>();
  const groups = new Map(Array.from(names.keys(), (id) => [id, measure()]));
  const used = new Uint8Array(vertices);
  const capIds = new Set(h.manifest.ports.flatMap((p) => p.faceIds));
  function identify(
    id: unknown,
    owner: unknown,
    sep: "/v/" | "/f/",
    seen: Map<string, number>,
    i: number,
  ) {
    const kind = sep === "/v/" ? "vertex" : "face";
    requireThat(typeof id === "string", "invalid " + kind + " identity");
    requireThat(!seen.has(id), "duplicate " + kind + " " + id);
    requireThat(
      typeof owner === "string" &&
        names.has(owner) &&
        id.startsWith(owner + sep) &&
        id.length > owner.length + sep.length,
      "unknown or invalid " + kind + " owner " + id,
    );
    seen.set(id, i);
  }
  for (const [i, id] of s.vertexIds.entries()) {
    const owner = s.vertexOwners[i]!;
    identify(id, owner, "/v/", byVertex, i);
    requireThat(
      i >= h.vertexIds.length ||
        (id === h.vertexIds[i] && owner === h.vertexOwners[i]),
      "changed canonical inherited vertex " + id,
    );
    groups.get(owner)!.ownedVertexCount++;
  }
  let v64 = 0,
    v32 = 0;
  for (const [i, id] of s.faceIds.entries()) {
    const owner = s.faceOwners[i]!;
    identify(id, owner, "/f/", byFace, i);
    requireThat(
      !id.startsWith(owner + "/f/cap/") || capIds.has(id),
      "retired construction cap " + id,
    );
    const a = s.index[3 * i]!,
      b = s.index[3 * i + 1]!,
      c = s.index[3 * i + 2]!;
    requireThat(
      a < vertices &&
        b < vertices &&
        c < vertices &&
        a !== b &&
        b !== c &&
        c !== a,
      "dangling or degenerate corners " + id,
    );
    for (const [x, y] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = edgeKey(x, y);
      let pair = edgePairs.get(k);
      if (!pair) edgePairs.set(k, (pair = [-1, -1]));
      const dir = x < y ? 0 : 1;
      requireThat(pair[dir] === -1, "edge repeats one direction at " + id);
      pair[dir] = i;
    }
    v64 += orientation(s.referencePosition, a, b, c, id);
    v32 += orientation(s.position, a, b, c, id);
    const group = groups.get(owner)!;
    group.faceIds.push(id);
    group.faceCount++;
    for (const v of [a, b, c]) {
      used[v] = 1;
      const p = point(s.referencePosition, v);
      include(group, p, p);
      compareSample(s, group, v);
    }
  }
  const components = Uint32Array.from(s.faceIds.keys());
  function root(i: number) {
    while (components[i] !== i) i = components[i] = components[components[i]!]!;
    return i;
  }
  let joins = 0;
  for (const [a, b] of edgePairs.values()) {
    requireThat(a >= 0 && b >= 0, "edge missing its opposite face");
    const x = root(a),
      y = root(b);
    if (x !== y) {
      components[Math.max(x, y)] = Math.min(x, y);
      joins++;
    }
  }
  requireThat(
    used.every((v) => v === 1),
    "unreferenced vertex",
  );
  requireThat(joins === faces - 1, "disconnected face-edge shell");
  requireThat(
    edgePairs.size === edges &&
      vertices - edgePairs.size + faces === 2 &&
      Number.isFinite(v64) &&
      Number.isFinite(v32) &&
      v64 > 0 &&
      v32 > 0,
    "invalid oriented snapshot shell",
  );
  return { byVertex, byFace, edgePairs, groups, capIds };
}

function attachments(
  s: Input,
  h: History,
  names: Map<string, Name>,
  g: ReturnType<typeof meshGraph>,
) {
  const welds: Weld[] = [...h.manifest.welds];
  const ownerAt = (f: number) => names.get(s.faceOwners[f]!)!.id;
  const p = h.manifest.ports;
  const pads = s.sixthYoungPads,
    stamens = s.fifthYoungAndroecium;
  record(pads, "sixth pad descriptor", ["pads"]);
  record(stamens, "fifth stamen descriptor", ["sourceClusterId", "stamens"]);
  requireThat(
    stamens.sourceClusterId === "borage-preview/cluster/5",
    "wrong fifth source lineage descriptor",
  );
  dense(pads.pads, 5, "sixth pad descriptors");
  dense(stamens.stamens, 5, "fifth stamen descriptors");

  function link(r: number, owner: string, id: string) {
    requireThat(
      Number.isInteger(r) &&
        r >= 0 &&
        r < vertices &&
        s.vertexOwners[r] === owner,
      "wrong vertex owner at " + id + " descriptor",
    );
    return s.vertexIds[r]!;
  }
  function ring(a: readonly number[], size: number, owner: string, id: string) {
    dense(a, size, id + " descriptor");
    requireThat(
      new Set(a).size === size,
      "duplicate ring vertex at " + id + " descriptor",
    );
    return a.map((v) => link(v, owner, id));
  }
  function rows(
    set: readonly (readonly number[])[],
    count: number,
    size: number,
    owner: string,
    id: string,
  ) {
    dense(set, count, id + " descriptor");
    return set.map((a, i) => ring(a, size, owner, id + "/" + i));
  }
  for (const [k, st] of stamens.stamens.entries()) {
    record(st, "fifth stamen " + k + " descriptor", [
      "rim",
      "stalk",
      "head",
      "tip",
    ]);
    record(pads.pads[k], "sixth pad " + k + " descriptor", [
      "owner",
      "sector",
      "rim",
      "rings",
      "crest",
    ]);
  }
  const fifth = {
    sourceClusterId: stamens.sourceClusterId,
    stamens: stamens.stamens.map((st, k) => {
      const stalk = c5 + "/young-androecium/" + k + "/stalk",
        head = c5 + "/young-androecium/" + k + "/paired-head";
      const tip = link(st.tip, head, head + "/tip");
      requireThat(tip === head + "/v/tip", "wrong paired-head tip descriptor");
      return {
        stalkOwnerId: stalk,
        pairedHeadOwnerId: head,
        rimVertexIds: ring(st.rim, 6, fifthReturn, stalk),
        stalkRows: rows(st.stalk, 3, 6, stalk, stalk),
        headRows: rows(st.head, 7, 12, head, head),
        tipVertexId: tip,
      };
    }),
  };
  const sixth = {
    pads: pads.pads.map((pad, k) => {
      const owner = c6 + "/immature-staminal-pad/" + k;
      requireThat(
        pad.owner === owner && pad.sector === [4, 11, 18, 25, 32][k],
        "wrong sixth pad sector or owner descriptor",
      );
      const crest = link(pad.crest, owner, owner + "/crest");
      requireThat(crest === owner + "/v/crest", "wrong pad crest descriptor");
      return {
        ownerId: owner,
        sector: pad.sector,
        rimVertexIds: ring(pad.rim, 6, sixthCorolla, owner),
        rings: rows(pad.rings, 4, 12, owner, owner),
        crestVertexId: crest,
      };
    }),
  };
  for (const [k, st] of fifth.stamens.entries()) {
    const pad = sixth.pads[k]!;
    welds.push(
      {
        id: st.stalkOwnerId + "/weld/return",
        owners: [fifthReturn, st.stalkOwnerId],
        rimVertexIds: st.rimVertexIds,
      },
      {
        id: st.pairedHeadOwnerId + "/weld/stalk",
        owners: [st.stalkOwnerId, st.pairedHeadOwnerId],
        rimVertexIds: st.stalkRows.at(-1)!,
      },
      {
        id: pad.ownerId + "/weld/hollow",
        owners: [sixthCorolla, pad.ownerId],
        rimVertexIds: pad.rimVertexIds,
      },
    );
  }
  requireThat(welds.length === 40, "wrong weld count");
  for (const w of welds) {
    for (const [i, v] of w.rimVertexIds.entries()) {
      const a = g.byVertex.get(v),
        b = g.byVertex.get(w.rimVertexIds[(i + 1) % w.rimVertexIds.length]!);
      requireThat(
        a !== undefined && b !== undefined,
        "dangling weld vertex " + w.id,
      );
      const e = g.edgePairs.get(edgeKey(a, b));
      requireThat(
        e &&
          ((ownerAt(e[0]) === w.owners[0] && ownerAt(e[1]) === w.owners[1]) ||
            (ownerAt(e[1]) === w.owners[0] && ownerAt(e[0]) === w.owners[1])),
        "unmatched weld " + w.id,
      );
    }
  }
  const floorSpecs = [
    [
      c5,
      c5 + "/receptacle/chamber-floor",
      s.youngBudFifth.floor,
      fifthLining,
      "/f/fan/",
    ],
    [
      c6,
      c6 + "/receptacle",
      s.sixthYoungBud.proofFloor,
      sixthCorolla,
      "/f/chamber-floor/",
    ],
  ] as const;
  const floors = floorSpecs.map(([cid, owner, source, rimOwner, tag]) => {
    const id = cid + "/proof/chamber-floor";
    const rimVertexIds = ring(source.rim, 24, rimOwner, id);
    return {
      id,
      ownerId: owner,
      centerVertexId: link(source.center, owner, id),
      rimVertexIds,
      faceIds: rimVertexIds.map((_, k) => owner + tag + k),
    };
  });

  function checkFan(fan: {
    id: string;
    ownerId: string;
    centerVertexId: string;
    rimVertexIds: readonly string[];
    faceIds: readonly string[];
  }) {
    const center = g.byVertex.get(fan.centerVertexId);
    requireThat(
      center !== undefined &&
        fan.faceIds.length === 24 &&
        fan.rimVertexIds.length === 24,
      "invalid cap or floor " + fan.id,
    );
    for (const [i, id] of fan.faceIds.entries()) {
      const f = g.byFace.get(id),
        a = g.byVertex.get(fan.rimVertexIds[i]!),
        b = g.byVertex.get(fan.rimVertexIds[(i + 1) % 24]!);
      const q = [center, a, b];
      requireThat(
        f !== undefined &&
          a !== undefined &&
          b !== undefined &&
          ownerAt(f) === fan.ownerId &&
          axes.some((w) =>
            q.every((v, k) => s.index[3 * f + ((w + k) % 3)] === v),
          ),
        "invalid cap or floor face " + id,
      );
    }
  }
  for (const fan of [...p, ...floors]) checkFan(fan);
  requireThat(g.capIds.size === 48, "wrong cap face count");
  return { ports: p, floors, welds, youngStructures: { fifth, sixth } };
}

function retiredRows(
  s: Input,
  h: History,
  names: Map<string, Name>,
  g: ReturnType<typeof meshGraph>,
): Retired[] {
  const result: Retired[] = [];
  const baseIds = new Set(h.faceIds);
  for (const { retiredFaceId, liveFaceId } of h.manifest
    .fifthLiningReplacements) {
    const f = g.byFace.get(liveFaceId);
    requireThat(
      f !== undefined && !g.byFace.has(retiredFaceId),
      "unresolved inherited retired lining " + retiredFaceId,
    );
    result.push({
      kind: "historical-fifth-lining",
      retiredFaceId,
      liveFaceId,
      retiredOwnerId: fifthLining,
      liveOwnerId: names.get(s.faceOwners[f]!)!.id,
    });
  }
  let fifth = 0,
    sixth = 0,
    added = 0;
  for (const [i, retiredFaceId] of h.faceIds.entries()) {
    const oldOwner = h.faceOwners[i]!,
      liveFaceId = s.faceIds[i]!,
      liveOwner = s.faceOwners[i]!;
    if (liveFaceId === retiredFaceId) {
      requireThat(
        liveOwner === oldOwner,
        "changed inherited face owner " + retiredFaceId,
      );
      continue;
    }
    const newName = names.get(liveOwner)!;
    requireThat(
      !baseIds.has(liveFaceId) &&
        !g.byFace.has(retiredFaceId) &&
        ((oldOwner === fifthReturn &&
          newName.role === "young-staminal-stalk") ||
          (oldOwner === sixthCorolla &&
            newName.role === "immature-staminal-pad")),
      "changed canonical retired host slot " + retiredFaceId,
    );
    const kind =
      oldOwner === fifthReturn
        ? (fifth++, "fifth-stalk-host")
        : (sixth++, "sixth-pad-host");
    result.push({
      kind,
      retiredFaceId,
      liveFaceId,
      retiredOwnerId: names.get(oldOwner)!.id,
      liveOwnerId: newName.id,
    });
  }
  for (const id of s.faceIds) if (!baseIds.has(id)) added++;
  requireThat(
    fifth === 20 && sixth === 20 && added === 1560 && result.length === 88,
    "retired host count and new owned faces differ from snapshot",
  );
  return result.sort((a, b) => order(a.retiredFaceId, b.retiredFaceId));
}

type Frozen<T> = T extends object
  ? { readonly [K in keyof T]: Frozen<T[K]> }
  : T;
function freeze<T>(a: T): Frozen<T> {
  if (a && typeof a === "object" && !Object.isFrozen(a)) {
    for (const x of Object.values(a)) freeze(x);
    Object.freeze(a);
  }
  return a as Frozen<T>;
}

// Only called for checked data or reader-generated summaries. Sorted keys
// and ordered dense arrays form canonical UTF-8 JSON; -0 is a number token.
function canonical(a: unknown): string {
  if (Array.isArray(a)) return "[" + a.map(canonical).join(",") + "]";
  if (a && typeof a === "object") {
    const r = a as Record<string, unknown>;
    return (
      "{" +
      Object.keys(r)
        .sort(order)
        .map((k) => JSON.stringify(k) + ":" + canonical(r[k]))
        .join(",") +
      "}"
    );
  }
  if (typeof a === "number") {
    requireThat(Number.isFinite(a), "non-finite canonical number");
    return Object.is(a, -0) ? "-0" : String(a);
  }
  const v = JSON.stringify(a);
  requireThat(typeof v === "string", "unsupported canonical data");
  return v;
}
const raw = (a: Float32Array | Float64Array | Uint16Array) =>
  Buffer.from(a.buffer, a.byteOffset, a.byteLength);

/** Opt-in, private Node checkout reader for one reviewed original static
 * snapshot. The caller injects only the separately verified historical
 * descriptor/ownership anchor text, not geometry buffers or a callback.
 * Exact little-endian custody pins do not authenticate a producer, sandbox
 * executable inputs, or claim calibration, rendering, legacy parity or export. */
export function readBorageCombinedStaticV1(s: Input, historicalAnchor: string) {
  meshStreams(s);
  const h = history(historicalAnchor);
  const fields = Object.keys(h.descriptors);
  const data = record(s, "snapshot", [
    ...streamKeys,
    ...fields,
    "sixthYoungPads",
    "fifthYoungAndroecium",
  ]);
  for (const k of fields)
    sameDescriptor(data[k], h.descriptors[k], "inherited descriptor " + k);
  const names = namedOwners(h);
  const g = meshGraph(s, h, names);
  const attachmentsData = attachments(s, h, names, g);
  const retiredFaces = retiredRows(s, h, names, g);
  const oldCounts = new Map(
    h.manifest.surfaces.map((x) => [x.sourceOwnerId, x.faceCount]),
  );
  const surfaces = Array.from(names.values(), (n) => {
    const m = g.groups.get(n.sourceOwnerId)!;
    const old = oldCounts.get(n.sourceOwnerId);
    if (old !== undefined)
      requireThat(
        m.faceCount ===
          old - (n.id === fifthReturn || n.id === sixthCorolla ? 20 : 0),
        "wrong inherited face owner count " + n.id,
      );
    else {
      const expected =
        n.role === "young-staminal-stalk"
          ? [18, 36]
          : n.role === "young-staminal-paired-head"
            ? [85, 174]
            : [49, 102];
      requireThat(
        m.ownedVertexCount === expected[0] && m.faceCount === expected[1],
        "wrong new face or vertex owner count " + n.id,
      );
    }
    return { ...n, ...summary(s, m) };
  }).sort((a, b) => order(a.id, b.id));
  const clusters = h.manifest.clusters.map((old, i) => {
    const found = surfaces.filter((x) => x.clusterId === old.id);
    const m = measure(),
      roles = new Map<Role, number>();
    for (const row of found) {
      const stats = g.groups.get(row.sourceOwnerId)!;
      include(m, stats.min, stats.max);
      compareSample(s, m, stats.sample);
      m.ownedVertexCount += stats.ownedVertexCount;
      m.faceCount += stats.faceCount;
      roles.set(row.role, (roles.get(row.role) ?? 0) + row.faceCount);
    }
    return {
      ...old,
      stage:
        i === 5
          ? "young-static-included-stalks-and-heads"
          : i === 6
            ? "young-static-with-immature-pads"
            : old.stage,
      ...summary(s, m),
      surfaceIds: found.map((row) => row.id),
      roles: [...roles]
        .sort(([a], [b]) => order(a, b))
        .map(([role, faceCount]) => ({ role, faceCount })),
    };
  });
  const manifest = freeze({
    schema: "lc.borage.combined-static/v1" as const,
    snapshot,
    datum: h.manifest.datum,
    counts: {
      vertices,
      edges,
      faces,
      clusters: clusters.length,
      owners: surfaces.length,
      welds: attachmentsData.welds.length,
      retiredFaces: retiredFaces.length,
    },
    clusters,
    surfaces,
    ...attachmentsData,
    retiredFaces,
  });
  const sourceSha256 = digest("source", [
    raw(s.referencePosition),
    raw(s.position),
    raw(s.index),
    canonical(s.vertexIds),
    canonical(s.vertexOwners),
    canonical(s.faceIds),
    canonical(s.faceOwners),
    canonical({
      ...h.descriptors,
      sixthYoungPads: s.sixthYoungPads,
      fifthYoungAndroecium: s.fifthYoungAndroecium,
    }),
  ]);
  requireThat(sourceSha256 === sourcePin, "snapshot digest mismatch");
  const manifestSha256 = digest("manifest", [canonical(manifest)]);
  requireThat(
    manifestSha256 === manifestPin,
    "snapshot manifest digest mismatch",
  );

  const groupIds = new Map(
    surfaces.map((row) => [
      row.id,
      Object.freeze(g.groups.get(row.sourceOwnerId)!.faceIds.sort(order)),
    ]),
  );
  type Node =
    (typeof manifest.clusters)[number] | (typeof manifest.surfaces)[number];
  const nodes = new Map<string, Node>(
    [...manifest.surfaces, ...manifest.clusters].map((row) => [row.id, row]),
  );
  const retiredMap = new Map(
    manifest.retiredFaces.map((row) => [row.retiredFaceId, row]),
  );
  const weldMap = new Map(manifest.welds.map((row) => [row.id, row]));
  const floorSet = new Set(manifest.floors.flatMap((row) => row.faceIds));
  const index = new Uint16Array(s.index),
    vertexIds = s.vertexIds.slice(),
    faceOwners = s.faceOwners.slice();
  return Object.freeze({
    proof: Object.freeze({
      historicalAnchorSha256: historicalAnchorPin,
      sourceSha256,
      manifestSha256,
    }),
    manifest,
    mesh: Object.freeze({
      referencePosition: new Float64Array(s.referencePosition),
      position: new Float32Array(s.position),
      index: new Uint16Array(index),
    }),
    node: (id: string) => nodes.get(id),
    weld: (id: string) => weldMap.get(id),
    retiredFace: (id: string) => retiredMap.get(id),
    faceIds(id: string) {
      const row = nodes.get(id);
      if (row?.kind === "cluster")
        return Object.freeze(
          row.surfaceIds.flatMap((id) => groupIds.get(id)!).sort(order),
        );
      return groupIds.get(id);
    },
    face(id: string) {
      const i = g.byFace.get(id);
      if (i === undefined) return;
      const owner = names.get(faceOwners[i]!)!;
      return freeze({
        id,
        faceIndex: i,
        ownerId: owner.id,
        sourceOwnerId: owner.sourceOwnerId,
        clusterId: owner.clusterId,
        role: owner.role,
        kind: g.capIds.has(id)
          ? "construction-cap"
          : floorSet.has(id)
            ? "chamber-floor"
            : "surface",
        vertexIds: axes.map((a) => vertexIds[index[3 * i + a]!]!),
      });
    },
  });
}
