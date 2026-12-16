import { sub, cross, type Vec } from "../rooted-fork/path.mjs";
import { checkPoint } from "../upper-cyme-original-variant/inlet.mjs";
import { fifthRoots, own, growth, type Host } from "./roots.mjs";
import { fifthStamenProfile } from "./profiles.mjs";

function assemble({ m, sites }: ReturnType<typeof fifthRoots>) {
  const vertexIds = m.vertexIds.slice(),
    vertexOwners = m.vertexOwners.slice();
  const faceIds = m.faceIds.slice(),
    faceOwners = m.faceOwners.slice();
  const referencePosition = new Float64Array(3 * (vertexIds.length + growth)),
    index = new Uint16Array(m.index.length + 6 * growth);
  referencePosition.set(m.referencePosition);
  index.set(m.index);
  const at = (i: number): Vec => [
    referencePosition[3 * i],
    referencePosition[3 * i + 1],
    referencePosition[3 * i + 2],
  ];
  const quality = (i: number, j: number, k: number) => {
    const a = at(i),
      b = at(j),
      c = at(k),
      u = sub(b, a),
      v = sub(c, b),
      w = sub(a, c);
    const x = Math.hypot(...u),
      y = Math.hypot(...v),
      z = Math.hypot(...w);
    return Math.hypot(...cross(u, v)) / Math.max(x * y, y * z, z * x);
  };
  const stamens = sites.map(({ rim, slots, triangles }, k) => {
    const spec = fifthStamenProfile(
      k,
      rim.map(at),
      triangles.map((q) => q.map(at)),
    );
    const stem = own + k + "/stalk",
      pair = own + k + "/paired-head";
    let previous = rim,
      used = 0;
    function vertex(owner: string, name: string, p: Vec) {
      const i = vertexIds.length;
      referencePosition.set(p, 3 * i);
      vertexIds.push(owner + "/v/" + name);
      vertexOwners.push(owner);
      return i;
    }
    function face(owner: string, name: string, q: Vec) {
      const f = used < slots.length ? slots[used++] : faceIds.length;
      index.set(q, 3 * f);
      faceIds[f] = owner + "/f/" + name;
      faceOwners[f] = owner;
    }
    function join(owner: string, row: Vec[], r: number) {
      const next = row.map((p, i) => vertex(owner, r + "/" + i, p));
      let t = 0;
      const put = (a: number, b: number, c: number) =>
        face(owner, r + "/" + t++, [a, b, c]);
      for (const [i, a] of previous.entries()) {
        const j = (i + 1) % previous.length,
          b = previous[j];
        if (previous.length === 6 && next.length === 12) {
          const mid = next[2 * i + 1];
          put(a, mid, next[2 * i]);
          put(a, b, mid);
          put(b, next[2 * j], mid);
        } else if (previous.length === next.length) {
          const c = next[i],
            d = next[j];
          if (
            Math.min(quality(a, b, c), quality(b, d, c)) >=
            Math.min(quality(a, b, d), quality(a, d, c))
          ) {
            put(a, b, c);
            put(b, d, c);
          } else {
            put(a, b, d);
            put(a, d, c);
          }
        } else throw new Error("Invalid fifth stamen ring");
      }
      previous = next;
      return next;
    }
    const stalk = spec.stalk.map((p, i) => join(stem, p, i));
    const head = spec.head.map((p, i) => join(pair, p, i));
    const tip = vertex(pair, "tip", spec.tip);
    for (const [i, a] of previous.entries())
      face(pair, "fan/" + i, [tip, a, previous[(i + 1) % previous.length]]);
    if (used !== 4) throw new Error("Unfilled fifth stamen slots");
    return { rim, stalk, head, tip };
  });
  if (
    3 * vertexIds.length !== referencePosition.length ||
    3 * faceIds.length !== index.length ||
    new Set(vertexIds).size !== vertexIds.length ||
    new Set(faceIds).size !== faceIds.length
  )
    throw new Error("Invalid fifth stamen assembly");
  const position = new Float32Array(referencePosition);
  for (let i = m.position.length; i < position.length; i++)
    checkPoint(referencePosition[i], position[i]);
  return {
    ...m,
    index,
    position,
    referencePosition,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    fifthYoungAndroecium: {
      sourceClusterId: m.fifthIncludedCorolla.sourceClusterId,
      stamens,
    },
  };
}

/** Five included staminal branches on the fifth inner return only.
 * The current donor already includes the sixth pads. A supplied host has
 * to carry that same composition, modulo face ordering. */
export function graftFifthYoungAndroecium(input: Host) {
  return assemble(fifthRoots(input));
}
export function buildBorageFifthYoungAndroecium() {
  return assemble(fifthRoots());
}
