import assert from "node:assert/strict";

export type V = [number, number, number];
export type P = Float64Array | Float32Array;
export type Trip = [number, number, number];
export const sum = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const size = (a: V) => Math.hypot(...a);
export const angle = (a: V, b: V) =>
  (Math.atan2(size(cross(a, b)), dot(a, b)) * 180) / Math.PI;
export const xyz = (p: P, i: number): V => [
  p[3 * i],
  p[3 * i + 1],
  p[3 * i + 2],
];
export const tri = (index: Uint16Array, f: number): Trip => [
  index[3 * f],
  index[3 * f + 1],
  index[3 * f + 2],
];
export const edge = (a: number, b: number) =>
  Math.min(a, b) * 65536 + Math.max(a, b);
const oriented = (a: number, b: number) => a * 65536 + b;
export interface Raw {
  index: Uint16Array;
  referencePosition: Float64Array;
  position: Float32Array;
  faceIds: string[];
  faceOwners: string[];
  vertexIds: string[];
  vertexOwners: string[];
}
export const loadTulip =
  await import("../../src/tulip/original-rooted/index.mjs").catch(
    (e: unknown) => {
      if ((e as { code?: string }).code !== "ERR_MODULE_NOT_FOUND") throw e;
      return null;
    },
  );
export function buildActual() {
  assert.ok(loadTulip, "missing original rooted Tulip source");
  return loadTulip.buildTulipOriginalRooted();
}
export function custody(m: Raw) {
  assert.ok(m.index instanceof Uint16Array && !m.index.includes(65535));
  assert.ok(
    m.referencePosition instanceof Float64Array &&
      m.position instanceof Float32Array,
  );
  assert.equal(m.vertexIds.length * 3, m.position.length);
  assert.equal(m.position.length, m.referencePosition.length);
  assert.equal(m.faceIds.length * 3, m.index.length);
  assert.equal(m.vertexIds.length, m.vertexOwners.length);
  assert.equal(m.faceIds.length, m.faceOwners.length);
  for (const [ids, owners] of [
    [m.vertexIds, m.vertexOwners],
    [m.faceIds, m.faceOwners],
  ]) {
    assert.equal(new Set(ids).size, ids.length, "duplicate semantic identity");
    assert.ok(
      ids.every((id, i) => id.startsWith(owners[i] + "/")),
      "stolen ownership",
    );
  }
  assert.ok(
    m.index.every((i) => i < m.vertexIds.length),
    "out-of-range vertex",
  );
  assert.ok(
    m.referencePosition.every(
      (v, i) =>
        Number.isFinite(v) &&
        Number.isFinite(m.position[i]) &&
        Object.is(Math.fround(v), m.position[i]),
    ),
    "improper typed rounding",
  );
}
type Use = { a: number; b: number; f: number };
export function topology(m: Raw, p: P) {
  const n = m.vertexIds.length,
    faces = m.faceIds.length;
  const links = Array.from({ length: n }, () => new Map<number, number>());
  const edges = new Map<number, [Use, Use?]>(),
    dirs = new Set<number>();
  const normals: V[] = [];
  let minimum = Infinity,
    altitude = Infinity,
    volume = 0,
    bend = 0,
    seamTurn = 0,
    sharedLeaf = 0;
  let smallFace = "";
  for (let f = 0; f < faces; f++) {
    const q = tri(m.index, f),
      [a, b, c] = q.map((i) => xyz(p, i));
    const nrm = cross(sub(b, a), sub(c, a)),
      area2 = size(nrm);
    assert.ok(
      area2 > 0 && Number.isFinite(area2),
      "flat or nonfinite " + m.faceIds[f],
    );
    normals.push(nrm);
    volume += dot(a, cross(b, c)) / 6;
    for (let k = 0; k < 3; k++) {
      const i = q[k],
        j = q[(k + 1) % 3],
        l = q[(k + 2) % 3];
      assert.ok(
        !dirs.has(oriented(i, j)),
        "same-direction edge " + m.faceIds[f],
      );
      dirs.add(oriented(i, j));
      links[i].set(j, l);
      const side = sub(xyz(p, j), xyz(p, i)),
        theta = angle(side, sub(xyz(p, l), xyz(p, i)));
      if (theta < minimum) {
        minimum = theta;
        smallFace = m.faceIds[f];
      }
      altitude = Math.min(altitude, area2 / size(side));
      const key = edge(i, j),
        value = { a: i, b: j, f },
        pair = edges.get(key);
      if (!pair) {
        edges.set(key, [value]);
        continue;
      }
      assert.ok(
        pair[1] === undefined && pair[0].a === j && pair[0].b === i,
        "invalid opposite mate",
      );
      pair[1] = value;
      const phi = angle(nrm, normals[pair[0].f]),
        o = m.faceOwners[f],
        other = m.faceOwners[pair[0].f];
      bend = Math.max(phi, bend);
      if ((o.includes("/leaf/") || other.includes("/leaf/")) && o !== other) {
        seamTurn = Math.max(seamTurn, phi);
        sharedLeaf++;
      }
    }
  }
  assert.ok(
    [...edges.values()].every((a) => a[1]),
    "open raw edge",
  );
  for (const a of links) {
    assert.ok(a.size >= 3, "unused or bowtie vertex");
    const i = a.keys().next().value!;
    let k = i;
    for (let j = 0; j < a.size; j++) {
      const v = a.get(k);
      assert.ok(
        v !== undefined && (v === i) === (j === a.size - 1),
        "noncyclic link",
      );
      k = v;
    }
  }
  const seen = new Set([0]);
  for (const i of seen) for (const j of links[i].keys()) seen.add(j);
  assert.equal(seen.size, n);
  assert.equal(n - edges.size + faces, 2);
  assert.ok(volume > 0, "inverted stem or total shell");
  assert.equal(sharedLeaf, 62);
  assert.ok(
    minimum >= 5 && altitude > 0.0012 && seamTurn <= 110 && bend <= 125,
    "facet quality " +
      JSON.stringify({ minimum, altitude, seamTurn, bend, smallFace }),
  );
  return {
    edges,
    summary: {
      vertices: n,
      faces,
      e: edges.size,
      minimum,
      altitude,
      volume,
      seamTurn,
      bend,
      sharedLeaf,
      smallFace,
    },
  };
}
export function winding(m: Raw, p: P, at: V) {
  let s = 0;
  for (let f = 0; f < m.faceIds.length; f++) {
    const [a, b, c] = tri(m.index, f).map((i) => sub(xyz(p, i), at));
    const x = size(a),
      y = size(b),
      z = size(c);
    s +=
      2 *
      Math.atan2(
        dot(a, cross(b, c)),
        x * y * z + dot(a, b) * z + dot(a, c) * y + dot(b, c) * x,
      );
  }
  return s / (4 * Math.PI);
}
