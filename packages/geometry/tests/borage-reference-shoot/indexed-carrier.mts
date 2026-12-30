import assert from "node:assert/strict";

type Indices = Uint16Array | Uint32Array;
type Position = Float32Array | Float64Array;
type Edge = { forward?: number; reverse?: number };

const next = (corner: number) => corner - (corner % 3) + ((corner + 1) % 3);
const faceAt = (corner: number) => Math.floor(corner / 3);

export function indexedCarrier(index: Indices, vertexCount: number) {
  assert.ok(index.length > 0 && index.length % 3 === 0, "triangular carrier");
  const key = (a: number, b: number) =>
    Math.min(a, b) * vertexCount + Math.max(a, b);
  const edges = new Map<number, Edge>();
  const links = Array.from({ length: vertexCount }, () => new Map<number, number>());
  for (let corner = 0; corner < index.length; corner++) {
    const a = index[corner], b = index[next(corner)], c = index[next(next(corner))];
    assert.ok(a < vertexCount && a !== b, `invalid corner ${corner}`);
    assert.ok(!links[a].has(b), `repeated directed edge ${a} -> ${b}`);
    links[a].set(b, c);
    const id = key(a, b);
    let edge = edges.get(id);
    if (!edge) edges.set(id, (edge = {}));
    edge[a < b ? "forward" : "reverse"] = corner;
  }

  const neighbors = new Uint32Array(index.length);
  for (const [id, { forward, reverse }] of edges) {
    assert.ok(forward !== undefined && reverse !== undefined, `unpaired edge ${id}`);
    neighbors[forward] = faceAt(reverse);
    neighbors[reverse] = faceAt(forward);
  }

  // Opposite half-edges alone still admit two surface fans pinched at a vertex.
  for (const [vertex, link] of links.entries()) {
    const start = link.keys().next().value;
    assert.ok(start !== undefined && link.size >= 3, `unused or invalid vertex ${vertex}`);
    let sample = start;
    for (let step = 1; step <= link.size; step++) {
      const successor = link.get(sample);
      assert.ok(successor !== undefined, `open link at vertex ${vertex}`);
      assert.equal(successor === start, step === link.size, `split link at vertex ${vertex}`);
      sample = successor;
    }
  }

  function assertConnected(removed: ReadonlySet<number> = new Set()) {
    const count = index.length / 3;
    let start = 0;
    while (removed.has(start)) start++;
    assert.ok(start < count, "empty surface");
    const seen = new Set([start]);
    for (const face of seen) {
      for (let corner = 3 * face; corner < 3 * face + 3; corner++) {
        const adjacent = neighbors[corner];
        if (!removed.has(adjacent)) seen.add(adjacent);
      }
    }
    assert.equal(seen.size, count - removed.size, "faces share edges in one component");
  }

  return { edges, key, faceAt, assertConnected };
}

export function assertOutward(index: Indices, p: Position) {
  let volume6 = 0;
  for (let f = 0; f < index.length; f += 3) {
    const a = 3 * index[f], b = 3 * index[f + 1], c = 3 * index[f + 2];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    assert.ok(Math.hypot(x, y, z) > 0, `nondegenerate triangle ${f / 3}`);
    volume6 += p[a] * x + p[a + 1] * y + p[a + 2] * z;
  }
  assert.ok(Number.isFinite(volume6) && volume6 > 0, "outward carrier winding");
}
