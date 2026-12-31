import { buildTulipOriginalPistil } from "../original-pistil/index.mjs";
import { TulipSurface } from "../original-rooted/mesh.mjs";

export type Carrier = ReturnType<typeof buildTulipOriginalPistil>;
export type Seat = Carrier["head"]["ports"][number];
const mount = "tulip-original/mount/stamen/",
  roof = "tulip-original/receptacle";
const starts = [1, 6, 12, 17, 22, 28];
const opposite = [
  ["6/1/b", "6/2/b", "7/3/a", "8/2/a", "8/1/a", "7/0/a"],
  ["6/6/b", "6/7/b", "7/8/b", "8/7/a", "8/6/a", "7/5/b"],
  ["6/12/b", "6/13/b", "7/14/b", "8/13/a", "8/12/a", "7/11/a"],
  ["6/17/b", "6/18/b", "7/19/a", "8/18/a", "8/17/a", "7/16/b"],
  ["6/22/b", "6/23/b", "7/24/b", "8/23/a", "8/22/a", "7/21/b"],
  ["6/28/b", "6/29/b", "7/30/b", "8/29/a", "8/28/a", "7/27/a"],
];
function exact(ok: boolean): asserts ok {
  if (!ok)
    throw new Error("Tulip carrier is not the exact R3 reproductive roof");
}
function ordinals(ids: string[]) {
  const table = new Map<string, number>();
  for (const [i, id] of ids.entries()) {
    exact(Object.hasOwn(ids, i) && typeof id === "string" && !table.has(id));
    table.set(id, i);
  }
  return (id: string) => {
    const i = table.get(id);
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
  const keys = ordinals(vertexIds),
    f = ordinals(faceIds),
    lut = r.vertexIds.map(keys),
    v = (i: number) => lut[i];
  const remap = (a: number[]) => a.map(v),
    rows = (a: number[][]) => a.map(remap);
  for (const [i, j] of lut.entries()) {
    exact(
      r.vertexOwners[i] === vertexOwners[j] && Object.hasOwn(vertexOwners, j),
    );
    for (let d = 0; d < 3; d++) {
      const a = i * 3 + d,
        b = j * 3 + d;
      exact(
        Object.is(r.referencePosition[a], referencePosition[b]) &&
          Object.is(r.position[a], position[b]) &&
          Object.is(Math.fround(referencePosition[b]), position[b]),
      );
    }
  }
  for (const [i, id] of r.faceIds.entries()) {
    const j = f(id);
    exact(r.faceOwners[i] === faceOwners[j] && Object.hasOwn(faceOwners, j));
    for (let d = 0; d < 3; d++)
      exact(v(r.index[3 * i + d]) === index[3 * j + d]);
  }
  const ports = r.head.ports.map((p) => ({ ...p, rim: remap(p.rim) })),
    p = ordinals(ports.map((a) => a.owner)),
    live = Array.from(raw.head.ports);
  exact(
    live.length === ports.length &&
      live.every((a) => a !== null && typeof a === "object") &&
      new Set(live.map((a) => a.owner)).size === ports.length,
  );
  type Blade = Carrier["tepals"][number];
  const blade = (b: Blade) => ({
    ...b,
    rim: remap(b.rim),
    throat: remap(b.throat),
    sections: rows(b.sections),
    tip: v(b.tip),
  });
  const old = r.pistil,
    st = old.stigma;
  const x = {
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
      shoulder: remap(r.head.shoulder),
      ports: live.map((a) => ports[p(a.owner)]),
    },
    leaves: r.leaves.map((l) => ({
      ...l,
      tip: v(l.tip),
      root: { ...l.root, rim: remap(l.root.rim) },
      sections: l.sections.map((s) => ({ ...s, ring: remap(s.ring) })),
    })),
    tepals: r.tepals.map(blade),
    innerTepals: r.innerTepals.map(blade),
    pistil: {
      ...old,
      rim: remap(old.rim),
      collar: remap(old.collar),
      ovary: { rows: rows(old.ovary.rows) },
      style: { rows: rows(old.style.rows) },
      stigma: {
        rim: remap(st.rim),
        center: v(st.center),
        capRows: rows(st.capRows),
        shoulderRows: rows(st.shoulderRows),
      },
    },
  };
  exact(same(x, raw));
  return x;
}
export function readCarrier(raw?: Carrier) {
  const base = buildTulipOriginalPistil(),
    r = raw === undefined ? base : align(base, raw);
  const v = ordinals(r.vertexIds),
    f = ordinals(r.faceIds),
    p = ordinals(r.head.ports.map((x) => x.owner));
  exact(r.head.ports.length === 6);
  const triangle = (k: number): [number, number, number] => [
    r.index[3 * k],
    r.index[3 * k + 1],
    r.index[3 * k + 2],
  ];
  const goes = (face: string, a: number, b: number) =>
    triangle(f(face)).some((v, k, t) => v === a && t[(k + 1) % 3] === b);
  const sources = starts.map((a, s) => {
    const slotOwner = mount + s,
      port = r.head.ports[p(slotOwner)];
    const rim = [a, a + 1, a + 2]
      .map((i) => v(roof + "/v/plate/6/" + i))
      .concat([a + 2, a + 1, a].map((i) => v(roof + "/v/plate/7/" + i)));
    const faces = [a, a + 1].flatMap((i) =>
      ["a", "b"].map((j) => slotOwner + "/f/plate/7/" + i + "/" + j),
    );
    exact(
      port.role === "stamen" &&
        port.slot === s &&
        port.kind === "sacrificial-closure" &&
        same(rim, port.rim) &&
        same(faces, port.faces) &&
        port.edges.length === 6,
    );
    const inUse = new Set(faces.flatMap((id) => triangle(f(id))));
    exact(
      faces.every((id) => r.faceOwners[f(id)] === slotOwner) &&
        inUse.size === 6 &&
        rim.every((i) => inUse.has(i)),
    );
    for (const [i, a] of rim.entries()) {
      const b = rim[(i + 1) % 6],
        e = port.edges[i];
      exact(
        e.retainedFace === roof + "/f/plate/" + opposite[s][i] &&
          faces.includes(e.insertedFace) &&
          goes(e.insertedFace, a, b) &&
          goes(e.retainedFace, b, a),
      );
    }
    return port;
  });
  const m = new TulipSurface();
  for (const [i, id] of r.vertexIds.entries()) {
    const j = 3 * i;
    m.vertices.push([
      r.referencePosition[j],
      r.referencePosition[j + 1],
      r.referencePosition[j + 2],
    ]);
    m.vertexIds.push(id);
    m.vertexOwners.push(r.vertexOwners[i]);
  }
  for (const [i, id] of r.faceIds.entries()) {
    m.triangles.push(triangle(i));
    m.faceIds.push(id);
    m.faceOwners.push(r.faceOwners[i]);
  }
  return { r, m, sources, face: f };
}
