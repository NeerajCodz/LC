import { buildTulipOriginalOuterWhorl } from "../original-outer-whorl/index.mjs";
import { TulipSurface } from "../original-rooted/mesh.mjs";

export type Carrier = ReturnType<typeof buildTulipOriginalOuterWhorl>;
export type Port = Carrier["head"]["ports"][number];
const bad = () => new Error("Tulip carrier does not match the exact R1 donor");
function assertCarrier(ok: boolean): asserts ok {
  if (!ok) throw bad();
}

function records(ids: string[]) {
  const table = new Map<string, number>();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    assertCarrier(
      Object.hasOwn(ids, i) && typeof id === "string" && !table.has(id),
    );
    table.set(id, i);
  }
  return (id: string) => {
    const ordinal = table.get(id);
    assertCarrier(ordinal !== undefined);
    return ordinal;
  };
}

// Exact equality for the small, acyclic sealed metadata records. Preserve
// -0, reject sparse input and never give caller-owned data to the result.
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== "object" ||
    typeof b !== "object" ||
    a === null ||
    b === null
  )
    return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && (!Array.isArray(b) || a.length !== b.length))
    return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (k) => Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)),
    )
  );
}

function align(r: Carrier, raw: Carrier): Carrier {
  assertCarrier(raw !== null && typeof raw === "object");
  const {
    index,
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
  } = raw;
  assertCarrier(
    index instanceof Uint16Array &&
      index.length === r.index.length &&
      referencePosition instanceof Float64Array &&
      referencePosition.length === r.referencePosition.length &&
      position instanceof Float32Array &&
      position.length === r.position.length &&
      Array.isArray(vertexIds) &&
      vertexIds.length === r.vertexIds.length &&
      Array.isArray(vertexOwners) &&
      vertexOwners.length === r.vertexOwners.length &&
      Array.isArray(faceIds) &&
      faceIds.length === r.faceIds.length &&
      Array.isArray(faceOwners) &&
      faceOwners.length === r.faceOwners.length &&
      raw.head !== null &&
      typeof raw.head === "object" &&
      Array.isArray(raw.head.ports),
  );
  const vertices = records(vertexIds),
    faces = records(faceIds),
    indices = r.vertexIds.map(vertices);
  const remap = (i: number) => indices[i];
  for (const [i, j] of indices.entries()) {
    assertCarrier(
      r.vertexOwners[i] === vertexOwners[j] && Object.hasOwn(vertexOwners, j),
    );
    for (let d = 0; d < 3; d++) {
      const a = 3 * i + d,
        b = 3 * j + d;
      assertCarrier(
        Object.is(r.referencePosition[a], referencePosition[b]) &&
          Object.is(r.position[a], position[b]),
      );
      assertCarrier(Object.is(Math.fround(referencePosition[b]), position[b]));
    }
  }
  for (const [i, id] of r.faceIds.entries()) {
    const j = faces(id);
    assertCarrier(
      r.faceOwners[i] === faceOwners[j] && Object.hasOwn(faceOwners, j),
    );
    for (let d = 0; d < 3; d++)
      assertCarrier(indices[r.index[3 * i + d]] === index[3 * j + d]);
  }
  const canonicalPorts = r.head.ports.map((p) => ({
    ...p,
    rim: p.rim.map(remap),
  }));
  const ports = records(canonicalPorts.map((p) => p.owner));
  const expected: Carrier = {
    ...r,
    index,
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    root: { ...r.root, center: remap(r.root.center) },
    leaves: r.leaves.map((l) => ({
      ...l,
      tip: remap(l.tip),
      root: { ...l.root, rim: l.root.rim.map(remap) },
      sections: l.sections.map((s) => ({ ...s, ring: s.ring.map(remap) })),
    })),
    head: {
      ...r.head,
      shoulder: r.head.shoulder.map(remap),
      ports: raw.head.ports.map((p) => {
        assertCarrier(p !== null && typeof p === "object");
        return canonicalPorts[ports(p.owner)];
      }),
    },
    tepals: r.tepals.map((t) => ({
      ...t,
      tip: remap(t.tip),
      rim: t.rim.map(remap),
      throat: t.throat.map(remap),
      sections: t.sections.map((x) => x.map(remap)),
    })),
  };
  // A shared hole in expected and actual must not become a valid port.
  const returned = Array.from(raw.head.ports);
  assertCarrier(
    returned.length === canonicalPorts.length &&
      returned.every((p) => p !== null && typeof p === "object") &&
      new Set(returned.map((p) => p.owner)).size === canonicalPorts.length &&
      same(expected, raw),
  );
  return expected;
}

const innerMount = "tulip-original/mount/inner/";
const shoulder = "tulip-original/receptacle/v/plate/";
const roof = "tulip-original/receptacle/f/plate/";
const column = [5, 15, 26];
const adjacent = [
  ["3/5/b", "3/6/b", "3/7/b", "4/8/b", "5/7/a", "5/6/a", "5/5/a", "4/4/b"],
  [
    "3/15/b",
    "3/16/b",
    "3/17/b",
    "4/18/a",
    "5/17/a",
    "5/16/a",
    "5/15/a",
    "4/14/a",
  ],
  [
    "3/26/b",
    "3/27/b",
    "3/28/b",
    "4/29/b",
    "5/28/a",
    "5/27/a",
    "5/26/a",
    "4/25/a",
  ],
];

export function readCarrier(raw?: Carrier) {
  const baseline = buildTulipOriginalOuterWhorl(),
    r = raw === undefined ? baseline : align(baseline, raw);
  const face = records(r.faceIds),
    vertex = records(r.vertexIds),
    port = records(r.head.ports.map((p) => p.owner));
  const sources = column.map((k, s) => {
    const owner = innerMount + s,
      p = r.head.ports[port(owner)];
    const rimNames = [k, k + 1, k + 2, k + 3]
      .map((i) => shoulder + "3/" + i)
      .concat([k + 3, k + 2, k + 1, k].map((i) => shoulder + "4/" + i));
    const rim = rimNames.map(vertex);
    const names = [k, k + 1, k + 2].flatMap((i) =>
      ["a", "b"].map((j) => owner + "/f/plate/4/" + i + "/" + j),
    );
    assertCarrier(
      p.slot === s &&
        p.role === "inner" &&
        p.kind === "sacrificial-closure" &&
        same(rim, p.rim) &&
        same(names, p.faces),
    );
    assertCarrier(
      p.edges.length === rim.length &&
        p.edges.every(
          (e, i) =>
            e.retainedFace === roof + adjacent[s][i] &&
            names.includes(e.insertedFace),
        ),
    );
    assertCarrier(names.every((n) => r.faceOwners[face(n)] === owner));
    return p;
  });
  const mesh = new TulipSurface();
  for (const [i, id] of r.vertexIds.entries()) {
    const p = 3 * i;
    mesh.vertices.push([
      r.referencePosition[p],
      r.referencePosition[p + 1],
      r.referencePosition[p + 2],
    ]);
    mesh.vertexIds.push(id);
    mesh.vertexOwners.push(r.vertexOwners[i]);
  }
  for (const [i, id] of r.faceIds.entries()) {
    const p = 3 * i;
    mesh.triangles.push([r.index[p], r.index[p + 1], r.index[p + 2]]);
    mesh.faceIds.push(id);
    mesh.faceOwners.push(r.faceOwners[i]);
  }
  return { r, mesh, sources, face };
}
