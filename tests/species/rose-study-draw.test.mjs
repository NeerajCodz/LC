import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { evaluateRose } from "../../packages/species/src/rose/index.mjs";
import { inspectRoseChart } from "../../packages/species/src/rose/frames.mts";
import {
  evaluateRoseStudyDraw,
  recoverRoseStudyBuffers,
} from "../../packages/species/src/rose/study-draw.mjs";

const find = (sample, id) => sample.meshes.find((m) => m.id === id);
const triangle = (mesh, face) => mesh.indices.subarray(face * 3, face * 3 + 3);
const area = (uv, a, b, c) =>
  (uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) -
  (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1]);
const end = (i) => (i % 3 === 2 ? i - 2 : i + 1);
const bytes = (view) => Buffer.from(view.buffer, view.byteOffset, view.byteLength);
const words = (view) => new Uint32Array(view.buffer, view.byteOffset, view.length);

test("actual raw rim, cap and angular faults survive in the donor only", () => {
  const source = evaluateRose(), draw = evaluateRoseStudyDraw();
  for (const [id, face, raw] of [
    ["hmgrasv", 7296, [1, 0, 1911]],
    ["qrfamdn", 3584, [0, 969, 986]],
    ["hwlptqr", 1296, [684, 1, 0]],
  ]) {
    const m = find(source, id), d = find(draw, id);
    assert.deepEqual([...triangle(m, face)], raw);
    assert.ok(area(m.uv, ...raw) === 0);
    assert.ok(area(d.localUv, ...triangle(d, face)) > 0);
  }
  for (const f of [70, 71]) {
    const m = find(source, "hwlptqr"), d = find(draw, "hwlptqr");
    assert.equal(inspectRoseChart(m.uv, triangle(m, f)).directedUWraps, 2);
    assert.equal(inspectRoseChart(d.localUv, triangle(d, f)).directedUWraps, 0);
  }
});

// Independent incidence census: each chart must be a single oriented disk,
// including its one simple boundary cycle. A seam is a pair of half-edges
// with identical source endpoints in reverse order, never a coordinate match.
function inspectDisks(d, donor) {
  const count = d.physicalVertex.length, edges = new Map();
  const chartAt = new Array(count), seam = [];
  const parent = Uint32Array.from({ length: count }, (_, i) => i);
  function representative(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (const chart of d.charts) {
    assert.equal(chart.id, [d.id, chart.part, chart.patch].join("/"));
    const stats = { chart, triangles: 0, boundary: new Map(), vertices: new Set() };
    const u = chart.cell % 16, v = Math.floor(chart.cell / 16);
    for (let i = chart.first; i < chart.first + chart.count; ++i) {
      if (chartAt[i] || i >= count) throw Error("chart range");
      chartAt[i] = stats;
      if (!(d.uv[2 * i] * 16 > u && d.uv[2 * i] * 16 < u + 1 &&
            d.uv[2 * i + 1] * 17 > v && d.uv[2 * i + 1] * 17 < v + 1))
        throw Error("chart escapes its assigned cell");
    }
  }
  const q = d.indices, p = donor.indices;
  for (let h = 0; h < q.length; ++h) {
    const a = q[h], b = q[end(h)], stats = chartAt[a];
    if (stats !== chartAt[b] || d.physicalVertex[a] !== p[h]) throw Error("corner");
    stats.vertices.add(a);
    parent[representative(a)] = representative(b);
    if (h % 3 === 0) {
      ++stats.triangles;
      if (!(area(d.localUv, a, b, q[h + 2]) > 0 && area(d.uv, a, b, q[h + 2]) > 0))
        throw Error(d.id + " nonpositive UV face " + h / 3);
    }
    if (Math.abs(d.localUv[2 * a] - d.localUv[2 * b]) > 0.5) throw Error("wrap");
    const key = p[h] * count + p[end(h)], opposite = p[end(h)] * count + p[h];
    if (edges.has(key)) throw Error("duplicate directed physical half-edge");
    if (!edges.has(opposite)) {
      edges.set(key, h);
      continue;
    }
    const j = edges.get(opposite);
    edges.delete(opposite);
    if (a !== q[end(j)] || b !== q[j]) {
      seam.push(j, h);
      for (const s of [j, h]) {
        const ring = chartAt[q[s]].boundary;
        if (ring.has(q[s])) throw Error("branched boundary");
        ring.set(q[s], q[end(s)]);
      }
    }
  }
  assert.equal(edges.size, 0);
  assert.deepEqual(d.seamHalfedges, Uint32Array.from(seam));
  for (const c of d.charts) {
    const { boundary, vertices, triangles } = chartAt[c.first];
    assert.equal(vertices.size, c.count);
    for (const v of vertices) {
      if (representative(v) !== representative(c.first)) throw Error("disconnected chart");
    }
    assert.equal(vertices.size - (3 * triangles + boundary.size) / 2 + triangles, 1);
    const start = boundary.keys().next().value;
    let v = start;
    do {
      const next = boundary.get(v);
      assert.ok(boundary.delete(v));
      v = next;
    } while (v !== start);
    assert.equal(boundary.size, 0);
  }
}

function audit(d, donor) {
  const n = d.physicalVertex.length;
  assert.equal(d.indices.length, donor.indices.length);
  for (const [attribute, original, stride] of [
    ["positions", "positions", 3],
    ["normals", "normals", 3],
    ["colors", "colors", 3],
    ["botanicalUv", "uv", 2],
  ]) {
    if (!donor[original]) {
      assert.equal(d[attribute], undefined);
      continue;
    }
    const before = words(donor[original]), after = words(d[attribute]);
    assert.equal(after.length, n * stride);
    for (let v = 0; v < n; ++v) {
      const p = d.physicalVertex[v];
      for (let k = 0; k < stride; ++k)
        if (before[p * stride + k] !== after[v * stride + k])
          throw Error(d.id + " changed " + attribute + " " + v);
    }
  }
  inspectDisks(d, donor);
}

test("every physical corner and attribute reopens at all three exact study keys", () => {
  let stable;
  for (const bloom of [0, 0.5, 1]) {
    const source = evaluateRose({ bloom });
    const draw = evaluateRoseStudyDraw({ bloom });
    const restored = recoverRoseStudyBuffers({ ...draw, meshes: draw.meshes.toReversed() });
    const hash = createHash("sha256");
    let rawZero = 0, rawWrap = 0, physical = 0, drawn = 0, corners = 0, cuts = 0;
    const cells = [], names = new Set();
    assert.equal(draw.meshes.length, 67);
    assert.equal(restored.size, 67);
    for (const donor of source.meshes) {
      const d = find(draw, donor.id), m = restored.get(d.id);
      for (const key of ["positions", "normals", "uv", "indices", "colors"])
        assert.deepEqual(m[key], donor[key]);
      assert.equal(d.parent, donor.parent);
      assert.equal(d.role, donor.role);
      assert.equal(d.material, donor.material);
      audit(d, donor);
      const report = inspectRoseChart(donor.uv, donor.indices);
      rawZero += report.zeroAreaFaces;
      rawWrap += report.directedUWraps;
      physical += donor.positions.length / 3;
      drawn += d.physicalVertex.length;
      corners += d.indices.length;
      cuts += d.seamHalfedges.length / 2;
      for (const c of d.charts) {
        cells.push(c.cell);
        names.add(c.id);
      }
      hash.update(d.id + JSON.stringify(d.charts));
      for (const a of [d.indices, d.physicalVertex, d.uv, d.localUv, d.botanicalUv, d.seamHalfedges])
        hash.update(bytes(a));
    }
    assert.deepEqual([rawZero, rawWrap, physical, drawn, corners, cuts],
      [20404, 2112, 205096, 226165, 1229520, 20981]);
    assert.equal(names.size, 264);
    assert.deepEqual(cells, Array.from({ length: 264 }, (_, i) => i));
    const digest = hash.digest("hex");
    stable ??= digest;
    assert.equal(digest, stable);
  }
});

test("a bad cut, changed corner or even one ULP must not replay", () => {
  const draw = evaluateRoseStudyDraw();
  const h = find(draw, "hmgrasv"), c = find(draw, "hwlptqr"), r = find(draw, "wyxlsqc");
  const reject = (view, index, bad, reason) => {
    const old = view[index];
    assert.notEqual(old, bad);
    try {
      view[index] = bad;
      assert.throws(() => recoverRoseStudyBuffers(draw), reason);
    } finally {
      view[index] = old;
    }
  };
  const rim = triangle(h, 7296);
  reject(h.localUv, 2 * rim[2] + 1, h.localUv[2 * rim[1] + 1], /hmgrasv.*localUv/);
  const near = triangle(c, 1296);
  reject(c.localUv, 2 * near[1] + 1, 1 - c.localUv[2 * near[1] + 1], /hwlptqr.*localUv/);
  const closing = triangle(c, 70);
  assert.equal(c.localUv[2 * closing[1]], 1);
  reject(c.indices, 70 * 3 + 1, 0, /hwlptqr.*indices/);
  reject(c.localUv, 2 * closing[1], 0, /hwlptqr.*localUv/);
  const ordered = h.indices.slice(0, 3);
  h.indices.set([ordered[1], ordered[2], ordered[0]]);
  assert.throws(() => recoverRoseStudyBuffers(draw), /hmgrasv.*indices/);
  h.indices.set(ordered);
  reject(h.indices, 0, h.indices[1], /hmgrasv.*indices/);
  reject(h.seamHalfedges, 0, h.seamHalfedges[1], /hmgrasv.*seamHalfedges/);
  reject(words(h.uv), 3, words(h.uv)[3] + 1, /hmgrasv.*uv/);
  reject(words(c.normals), 0, words(c.normals)[0] + 1, /hwlptqr.*normals/);
  reject(words(r.colors), 0, words(r.colors)[0] + 1, /wyxlsqc.*colors/);
  reject(h.charts[0], "id", h.charts[1].id, /hmgrasv.*chart/);
  reject(h, "id", r.id, /duplicate owner/);
  reject(draw, "bloom", 0.5, /positions/);
  const a = r.physicalVertex.indexOf(613), b = r.physicalVertex.indexOf(922);
  assert.ok(a >= 0 && b >= 0 && a !== b);
  assert.deepEqual(r.positions.slice(3 * a, 3 * a + 3), r.positions.slice(3 * b, 3 * b + 3));
  reject(r.physicalVertex, b, 613, /wyxlsqc.*physicalVertex/);
  // This is a new caller-owned draw, even if a previous caller damaged theirs.
  h.uv[0] = NaN;
  assert.ok(Number.isFinite(find(evaluateRoseStudyDraw(), h.id).uv[0]));
});

test("no extra seed, preview pose or interpolation API", () => {
  for (const options of [{ seed: 42 }, { bloom: 0.25 }, { bloom: 0.75 }, { bloom: NaN }])
    assert.throws(() => evaluateRoseStudyDraw(options), RangeError);
});

// A separate integer oracle checks the emitted words, including ties-to-even.
// All nonzero coordinates here are normal binary32 values between 1/2048 and 1.
function nearest(n, d) {
  if (n === 0) return 0;
  const shift = 23 - Math.floor(Math.log2(n / d));
  const num = BigInt(n) << BigInt(shift), den = BigInt(d);
  const significand = num / den, twice = 2n * (num % den);
  const roundUp = twice > den || (twice === den && (significand & 1n) !== 0n);
  return (Number(significand) + Number(roundUp)) * 2 ** -shift;
}

test("all diagnostic cells round once from the intended local station", () => {
  let differsFromRepacking = 0;
  for (const m of evaluateRoseStudyDraw().meshes) {
    const diamond = [1, 0, -1, 0];
    for (const [ci, c] of m.charts.entries()) {
      const check = (i, axis, n, d) => {
        const dim = axis ? 17 : 16;
        const cell = axis ? Math.floor(c.cell / 16) : c.cell % 16;
        const j = 2 * i + axis;
        const coordinate = nearest(n, d);
        const packed = nearest(64 * d * cell + d + 62 * n, dim * d * 64);
        if (m.localUv[j] !== coordinate || m.uv[j] !== packed)
          throw Error(c.id + " bad local or packed coordinate " + j);
        if (Math.fround((cell + (1 + 62 * coordinate) / 64) / dim) !== packed)
          ++differsFromRepacking;
      };
      for (let k = 0; k < c.count; ++k) {
        const i = c.first + k;
        if (c.patch === "skin-0" || c.patch === "skin-1") {
          const flip = (m.role === "leaflet") === (c.patch === "skin-0");
          const u = m.botanicalUv[2 * i], v = m.botanicalUv[2 * i + 1];
          const denominator = 2 ** 29;
          check(i, 0, (flip ? 1 - u : u) * denominator, denominator);
          check(i, 1, v * denominator, denominator);
        } else if (c.patch === "rim") {
          check(i, 0, Math.floor(k / 2), c.count / 2 - 1);
          check(i, 1, 1 - k % 2, 1);
        } else if (c.patch === "wall") {
          const width = m.charts[ci + 1].count;
          check(i, 0, k % width, width - 1);
          check(i, 1, Math.floor(k / width), c.count / width - 1);
        } else {
          assert.ok(c.patch === "near" || c.patch === "far");
          const sides = c.count - 1, step = (k - 1) * 4;
          const q = Math.floor(step / sides), t = step % sides;
          const interpolate = (j) => k === 0 ? 0 :
            diamond[j % 4] * (sides - t) + diamond[(j + 1) % 4] * t;
          check(i, 0, sides + interpolate(q), 2 * sides);
          const y = interpolate(q + 3);
          check(i, 1, sides + (c.patch === "near" ? -y : y), 2 * sides);
        }
      }
    }
  }
  assert.ok(differsFromRepacking > 0, "packing a rounded local UV is detectably wrong");
});
