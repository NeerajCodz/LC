import { buildTulipOriginalRooted } from "../original-rooted/index.mjs";
import { TulipSurface } from "../original-rooted/mesh.mjs";

type Carrier = ReturnType<typeof buildTulipOriginalRooted>;
export type Port = Carrier["head"]["ports"][number];
function requireCarrier(ok: boolean): asserts ok {
  if (!ok) throw new Error("Tulip carrier is not the original rooted surface");
}
// Compare the small, ordinal-bearing descriptors against an independently
// regenerated R0. JSON stringification would silently equate -0 and +0.
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    (!Array.isArray(a) || (Array.isArray(b) && a.length === b.length)) &&
    keys.every(
      (k) => Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)),
    )
  );
}
function lookup(ids: string[]) {
  const keys = new Map(ids.map((id, i) => [id, i]));
  requireCarrier(keys.size === ids.length);
  return (id: string) => {
    const i = keys.get(id);
    requireCarrier(i !== undefined);
    return i;
  };
}
function aligned(r: Carrier, raw: Carrier) {
  const {
    index,
    referencePosition,
    position,
    faceIds,
    vertexIds,
    vertexOwners,
    faceOwners,
  } = raw;
  requireCarrier(
    index instanceof Uint16Array &&
      referencePosition instanceof Float64Array &&
      position instanceof Float32Array &&
      index.length === r.index.length &&
      referencePosition.length === r.referencePosition.length &&
      position.length === r.position.length &&
      faceIds.length === r.faceIds.length &&
      faceOwners.length === faceIds.length &&
      vertexIds.length === r.vertexIds.length &&
      vertexOwners.length === vertexIds.length,
  );
  const vertex = lookup(vertexIds),
    face = lookup(faceIds);
  const v = r.vertexIds.map(vertex),
    remap = (i: number) => v[i];
  for (const [i, j] of v.entries()) {
    requireCarrier(r.vertexOwners[i] === vertexOwners[j]);
    for (let d = 0; d < 3; d++)
      requireCarrier(
        Object.is(
          r.referencePosition[i * 3 + d],
          referencePosition[j * 3 + d],
        ) && Object.is(r.position[i * 3 + d], position[j * 3 + d]),
      );
  }
  for (const [i, id] of r.faceIds.entries()) {
    const j = face(id);
    requireCarrier(r.faceOwners[i] === faceOwners[j]);
    for (let d = 0; d < 3; d++)
      requireCarrier(v[r.index[3 * i + d]] === index[3 * j + d]);
  }
  const ports = r.head.ports.map((p) => ({ ...p, rim: p.rim.map(remap) }));
  const byOwner = lookup(ports.map((p) => p.owner));
  const expected = {
    ...r,
    index,
    referencePosition,
    position,
    faceIds,
    vertexIds,
    vertexOwners,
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
      ports: raw.head.ports.map((p) => ports[byOwner(p.owner)]),
    },
  };
  requireCarrier(
    ports.length === raw.head.ports.length &&
      new Set(raw.head.ports.map((p) => p.owner)).size === ports.length &&
      same(expected, raw),
  );
  return expected;
}
export function readCarrier(raw?: Carrier) {
  requireCarrier(
    raw === undefined || (raw !== null && typeof raw === "object"),
  );
  const reference = buildTulipOriginalRooted(),
    r = raw ? aligned(reference, raw) : reference;
  const mesh = new TulipSurface();
  for (const [i, id] of r.vertexIds.entries()) {
    const p = i * 3;
    mesh.vertices.push([
      r.referencePosition[p],
      r.referencePosition[p + 1],
      r.referencePosition[p + 2],
    ]);
    mesh.vertexIds.push(id);
    mesh.vertexOwners.push(r.vertexOwners[i]);
  }
  for (const [i, id] of r.faceIds.entries()) {
    const p = i * 3;
    mesh.triangles.push([r.index[p], r.index[p + 1], r.index[p + 2]]);
    mesh.faceIds.push(id);
    mesh.faceOwners.push(r.faceOwners[i]);
  }
  const face = lookup(r.faceIds),
    sources = r.head.ports
      .filter((p) => p.role === "outer")
      .sort((a, b) => a.slot - b.slot);
  return { mesh, r, sources, face };
}
