import { buildTulipOriginalInnerWhorl } from "../original-inner-whorl/index.mjs";
import { TulipSurface } from "../original-rooted/mesh.mjs";

export type Carrier = ReturnType<typeof buildTulipOriginalInnerWhorl>;
const mount = "tulip-original/mount/ovary/0",
  receptacle = "tulip-original/receptacle";
export const owner = "tulip-original/pistil";
const count = 32,
  clock = Array.from({ length: count }, (_, i) => i);
function exact(ok: boolean): asserts ok {
  if (!ok)
    throw new Error("Tulip carrier does not match its exact R2 central seat");
}
function ordinals(ids: string[]) {
  const by = new Map<string, number>();
  for (const [i, id] of ids.entries()) {
    exact(typeof id === "string" && Object.hasOwn(ids, i) && !by.has(id));
    by.set(id, i);
  }
  return (id: string) => {
    const i = by.get(id);
    exact(i !== undefined);
    return i;
  };
}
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
  exact(raw !== null && typeof raw === "object");
  const {
    index,
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
  } = raw;
  exact(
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
      !!raw.head &&
      Array.isArray(raw.head.ports),
  );
  const V = ordinals(vertexIds),
    F = ordinals(faceIds),
    lookup = r.vertexIds.map(V),
    v = (i: number) => lookup[i];
  for (const [i, j] of lookup.entries()) {
    exact(
      r.vertexOwners[i] === vertexOwners[j] && Object.hasOwn(vertexOwners, j),
    );
    for (let q = 0; q < 3; q++) {
      const a = i * 3 + q,
        b = j * 3 + q;
      exact(
        Object.is(r.referencePosition[a], referencePosition[b]) &&
          Object.is(r.position[a], position[b]) &&
          Object.is(Math.fround(referencePosition[b]), position[b]),
      );
    }
  }
  for (const [i, id] of r.faceIds.entries()) {
    const j = F(id);
    exact(r.faceOwners[i] === faceOwners[j] && Object.hasOwn(faceOwners, j));
    for (let a = 0; a < 3; a++)
      exact(v(r.index[3 * i + a]) === index[3 * j + a]);
  }
  const ports = r.head.ports.map((p) => ({ ...p, rim: p.rim.map(v) })),
    port = ordinals(ports.map((p) => p.owner)),
    real = Array.from(raw.head.ports);
  exact(
    real.length === ports.length &&
      real.every((p) => p !== null && typeof p === "object") &&
      new Set(real.map((p) => p.owner)).size === ports.length,
  );
  type Blade = Carrier["tepals"][number];
  const remap = (p: Blade) => ({
    ...p,
    rim: p.rim.map(v),
    throat: p.throat.map(v),
    sections: p.sections.map((a) => a.map(v)),
    tip: v(p.tip),
  });
  const result = {
    ...r,
    index,
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    root: { ...r.root, center: v(r.root.center) },
    head: {
      ...r.head,
      shoulder: r.head.shoulder.map(v),
      ports: real.map((p) => ports[port(p.owner)]),
    },
    tepals: r.tepals.map(remap),
    innerTepals: r.innerTepals.map(remap),
    leaves: r.leaves.map((l) => ({
      ...l,
      tip: v(l.tip),
      root: { ...l.root, rim: l.root.rim.map(v) },
      sections: l.sections.map((a) => ({ ...a, ring: a.ring.map(v) })),
    })),
  };
  exact(same(result, raw));
  return result;
}
export function readCarrier(raw?: Carrier) {
  const baseline = buildTulipOriginalInnerWhorl(),
    r = raw === undefined ? baseline : align(baseline, raw);
  const v = ordinals(r.vertexIds),
    f = ordinals(r.faceIds);
  const port = r.head.ports.find((p) => p.owner === mount);
  exact(
    !!port &&
      port.role === "ovary" &&
      port.slot === 0 &&
      port.kind === "sacrificial-closure",
  );
  const rim = clock.map((i) => v(receptacle + "/v/plate/9/" + i));
  const retiredInteriorVertexIds = [
    ...[10, 11].flatMap((row) =>
      clock.map((i) => receptacle + "/v/plate/" + row + "/" + i),
    ),
    mount + "/v/closure-center",
  ];
  const retiredFaceIds = [
    ...[10, 11].flatMap((row) =>
      clock.flatMap((i) =>
        ["a", "b"].map(
          (side) => mount + "/f/plate/" + row + "/" + i + "/" + side,
        ),
      ),
    ),
    ...clock.map((i) => mount + "/f/closure/" + i),
  ];
  const allocatedByCut = new Set([...rim, ...retiredInteriorVertexIds.map(v)]),
    innerUsed = new Set<number>();
  const faceSlots = retiredFaceIds.map(f),
    vertexSlots = retiredInteriorVertexIds.map(v),
    exactF = new Set(faceSlots),
    exactV = new Set(vertexSlots);
  exact(
    same(port.rim, rim) &&
      same(port.faces, retiredFaceIds) &&
      port.edges.length === count,
  );
  const selected = (i: number) => [
    r.index[3 * i],
    r.index[3 * i + 1],
    r.index[3 * i + 2],
  ];
  for (const [i, a] of rim.entries()) {
    const b = rim[(i + 1) % count],
      out = receptacle + "/f/plate/9/" + i + "/b",
      inside = mount + "/f/plate/10/" + i + "/a";
    const oriented = (w: string, a: number, b: number) =>
      selected(f(w)).some((x, j, t) => x === a && t[(j + 1) % 3] === b);
    exact(
      port.edges[i].insertedFace === inside &&
        port.edges[i].retainedFace === out &&
        oriented(inside, a, b) &&
        oriented(out, b, a),
    );
  }
  const mesh = new TulipSurface();
  for (const [i, id] of r.vertexIds.entries()) {
    const j = 3 * i;
    mesh.vertices.push([
      r.referencePosition[j],
      r.referencePosition[j + 1],
      r.referencePosition[j + 2],
    ]);
    mesh.vertexIds.push(id);
    mesh.vertexOwners.push(r.vertexOwners[i]);
  }
  for (const [i, id] of r.faceIds.entries()) {
    const a = selected(i) as [number, number, number];
    if (exactF.has(i)) {
      exact(r.faceOwners[i] === mount && a.every((x) => allocatedByCut.has(x)));
      for (const x of a) innerUsed.add(x);
    } else exact(!a.some((x) => exactV.has(x)));
    mesh.triangles.push(a);
    mesh.faceIds.push(id);
    mesh.faceOwners.push(r.faceOwners[i]);
  }
  exact(
    innerUsed.size === 97 &&
      exactV.size === 65 &&
      exactF.size === 160 &&
      [...allocatedByCut].every((i) => innerUsed.has(i)),
  );
  return {
    r,
    mesh,
    rim,
    retiredInteriorVertexIds,
    retiredFaceIds,
    vertexSlots,
    faceSlots,
    port,
  };
}
