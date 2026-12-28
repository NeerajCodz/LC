import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseOrganGraph } from "../../packages/core/src/index.ts";
import {
  evaluateRose,
  evaluateRoseFixedBasalRims,
} from "../../packages/species/src/rose/index.mjs";

const poses = [0, 0.5, 1];
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const digest = (a) => createHash("sha256").update(bytes(a)).digest("hex");

// Deliberately compare within the current runtime; this is not a cross-platform
// guarantee about transcendental math or a hash of a distributed asset.
function fingerprint(meshes) {
  const hash = createHash("sha256").update("rose-study-r3:1\n");
  for (const m of meshes.toSorted((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )) {
    hash.update(m.id + "\n");
    for (const a of [m.positions, m.normals, m.uv, m.indices, m.colors])
      if (a) hash.update(bytes(a));
  }
  return hash.digest("hex");
}

function checkGeometry(m) {
  const { positions: p, normals: n, uv, indices: q, colors } = m;
  const count = p.length / 3;
  assert.ok(
    p instanceof Float32Array &&
      n instanceof Float32Array &&
      uv instanceof Float32Array,
  );
  assert.ok(q instanceof Uint32Array && q.length % 3 === 0);
  assert.ok(count > 0 && Number.isInteger(count));
  assert.equal(p.length, n.length);
  assert.equal(uv.length, 2 * count);
  if (colors) {
    assert.ok(colors instanceof Float32Array && colors.length === p.length);
    assert.ok(colors.every((x) => Number.isFinite(x) && x >= 0 && x <= 1));
  }
  assert.ok(p.every(Number.isFinite));
  assert.ok(uv.every((x) => Number.isFinite(x) && x >= 0 && x <= 1));
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map((x) => -x);
  for (let i = 0; i < p.length; i += 3) {
    assert.ok(Math.abs(1 - Math.hypot(n[i], n[i + 1], n[i + 2])) < 1e-6);
    for (let j = 0; j < 3; j++) {
      lo[j] = Math.min(lo[j], p[i + j]);
      hi[j] = Math.max(hi[j], p[i + j]);
    }
  }
  assert.deepEqual(m.bounds, { min: lo, max: hi });
  const edges = new Set();
  const edge = (a, b) => {
    assert.ok(a !== b && a < count && b < count);
    const key = a * count + b;
    assert.ok(!edges.has(key), "duplicate directed edge: " + m.id);
    edges.add(key);
  };
  let volume = 0;
  for (let i = 0; i < q.length; i += 3) {
    const a = q[i],
      b = q[i + 1],
      c = q[i + 2];
    edge(a, b);
    edge(b, c);
    edge(c, a);
    const A = 3 * a,
      B = 3 * b,
      C = 3 * c;
    const u = p[B] - p[A],
      v = p[B + 1] - p[A + 1],
      w = p[B + 2] - p[A + 2];
    const r = p[C] - p[A],
      s = p[C + 1] - p[A + 1],
      t = p[C + 2] - p[A + 2];
    const x = v * t - w * s,
      y = w * r - u * t,
      z = u * s - v * r;
    for (const j of [A, B, C])
      assert.ok(
        x * n[j] + y * n[j + 1] + z * n[j + 2] > 0,
        "degenerate or reversed corner: " + m.id,
      );
    volume += (p[A] * x + p[A + 1] * y + p[A + 2] * z) / 6;
  }
  assert.ok(volume > 0);
  for (const key of edges)
    assert.ok(
      edges.has((key % count) * count + Math.floor(key / count)),
      "unsealed edge: " + m.id,
    );
  if (m.role === "petal" || m.role === "sepal") {
    const half = count / 2;
    for (let i = 0; i < half; i++) {
      const a = i * 3,
        b = (i + half) * 3,
        s = 2 * uv[2 * i] - 1,
        v = uv[2 * i + 1];
      assert.equal(uv[2 * i], uv[2 * (i + half)]);
      assert.equal(v, uv[2 * (i + half) + 1]);
      const widthMicrons =
        1e6 * Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
      const expected =
        m.role === "petal"
          ? 119 + 125 * (1 - v) ** 2 + 18 * (1 - s * s)
          : 145 + 170 * (1 - s * s) * (1 - v);
      assert.ok(Math.abs(widthMicrons - expected) < 0.04);
    }
  }
}

// Cast from the stem axis through the requested point using the actual
// tessellated collar, not its smooth generator or a radius approximation.
function collarProbe(collar, { axis, crownBase }) {
  const transverse = cross(axis, [0, 0, 1]);
  const length = Math.hypot(...transverse);
  const right = transverse.map((v) => v / length);
  const front = cross(right, axis);
  const relative = (p, k) => crownBase.map((v, j) => p[k + j] - v);
  const { positions, indices } = collar;
  const local = new Float64Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const d = relative(positions, i);
    local[i] = dot(d, right);
    local[i + 1] = dot(d, axis);
    local[i + 2] = dot(d, front);
  }
  return (p, k) => {
    const d = relative(p, k);
    const h = dot(d, axis);
    const x = dot(d, right),
      z = dot(d, front);
    const r = Math.hypot(x, z),
      ux = x / r,
      uz = z / r;
    let hit = Infinity;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3,
        b = indices[i + 1] * 3,
        c = indices[i + 2] * 3;
      const ah = local[a + 1],
        bh = local[b + 1],
        ch = local[c + 1];
      if (h < Math.min(ah, bh, ch) || h > Math.max(ah, bh, ch)) continue;
      // Solve the two barycentric constraints: height and lateral ray offset.
      const ax = local[a] * uz - local[a + 2] * ux;
      const bx = local[b] * uz - local[b + 2] * ux;
      const cx = local[c] * uz - local[c + 2] * ux;
      const du = bh - ah,
        dv = ch - ah,
        sx = bx - ax,
        tx = cx - ax;
      const det = du * tx - dv * sx;
      if (det === 0) continue;
      const u = ((h - ah) * tx + dv * ax) / det;
      const v = (-du * ax - (h - ah) * sx) / det;
      if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue;
      const rayX = local[a] * (1 - u - v) + local[b] * u + local[c] * v;
      const rayZ =
        local[a + 2] * (1 - u - v) + local[b + 2] * u + local[c + 2] * v;
      const distance = rayX * ux + rayZ * uz;
      if (distance > 0) hit = Math.min(hit, distance);
    }
    assert.ok(Number.isFinite(hit), "no collar surface along radial ray");
    return hit - r;
  };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

test("fixed basal rims seat both physical skins without changing the lower collar or topology", () => {
  const reference = evaluateRose({ bloom: 0.5 });
  const originalClearance = collarProbe(
    reference.meshes.find((m) => m.role === "collar"),
    reference,
  );
  let outsideOriginal = 0;
  for (const bloom of poses) {
    let rootPoints = 0;
    let changed = 0;
    const original = evaluateRose({ bloom });
    const corrected = evaluateRoseFixedBasalRims({ bloom });
    const collar = corrected.meshes.find((m) => m.role === "collar");
    const correctedClearance = collarProbe(collar, corrected);
    assert.deepEqual(corrected.graph, original.graph);
    for (const [i, mesh] of corrected.meshes.entries()) {
      const base = original.meshes[i];
      const donor = reference.meshes[i];
      assert.equal(mesh.id, base.id);
      assert.deepEqual(mesh.indices, base.indices);
      assert.deepEqual(mesh.uv, base.uv);
      if (mesh === collar) {
        for (let k = 0; k < mesh.positions.length; k += 3) {
          const h = dot(
            mesh.anchor.map((v, j) => base.positions[k + j] - v),
            corrected.axis,
          );
          if (Math.abs(h) >= 0.0012) {
            for (let j = 0; j < 3; j++)
              assert.equal(mesh.positions[k + j], base.positions[k + j]);
          }
        }
        checkGeometry(mesh);
        continue;
      }
      const moving = mesh.role === "sepal" || mesh.role === "petal";
      for (let k = 0; k < mesh.positions.length; k += 3) {
        const root = moving && mesh.uv[(k / 3) * 2 + 1] === 0;
        const expected = root ? donor : base;
        assert.equal(mesh.positions[k], expected.positions[k], mesh.id);
        assert.equal(mesh.positions[k + 1], expected.positions[k + 1], mesh.id);
        assert.equal(mesh.positions[k + 2], expected.positions[k + 2], mesh.id);
        if (root) {
          rootPoints++;
          if (bloom === 0.5 && originalClearance(expected.positions, k) < 0)
            outsideOriginal++;
          assert.ok(correctedClearance(mesh.positions, k) >= 0.00002, mesh.id);
          if (
            base.positions[k] !== expected.positions[k] ||
            base.positions[k + 1] !== expected.positions[k + 1] ||
            base.positions[k + 2] !== expected.positions[k + 2]
          )
            changed++;
        }
      }
      if (moving) checkGeometry(mesh);
      else assert.deepEqual(mesh.normals, base.normals);
    }
    assert.equal(rootPoints, 4306);
    assert.equal(changed === 0, bloom === 0.5);
  }
  assert.equal(outsideOriginal, 53);
});

test("three closed-shell samples have stable identity, graph and parameterization", () => {
  let reference;
  const shapes = new Map(),
    topology = new Map(),
    radii = [];
  for (const bloom of poses) {
    const sample = evaluateRose({ bloom });
    assert.equal(sample.seed, 1234);
    assert.equal(sample.bloom, bloom);
    assert.equal(sample.meshes.length, 67);
    const graph = parseOrganGraph(sample.graph);
    assert.equal(graph.nodes.length, 67);
    assert.equal(graph.coordinateFrame, "RH_Y_UP_Z_FRONT");
    assert.equal(graph.origin, "rooted");
    assert.equal(graph.calibration.status, "synthetic");
    assert.equal(graph.units.length, "m");
    reference ??= graph;
    assert.deepEqual(graph, reference);
    const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
    assert.equal(nodes.get("vcavqwu").parent, null);
    assert.equal(nodes.get("hwlptqr").parent, "vcavqwu");
    const world = (n) =>
      n.parent === null
        ? n.frame.translation
        : world(nodes.get(n.parent)).map((v, i) => v + n.frame.translation[i]);
    assert.deepEqual(world(nodes.get("vcavqwu")), [0, 0, 0]);
    assert.deepEqual(world(nodes.get("hwlptqr")), [0, 0.238, 0]);
    assert.deepEqual(
      sample.meshes.filter((m) => m.role === "petal").map((m) => m.whorl),
      [7, 8, 7, 8, 7, 5].flatMap((count, k) => Array(count).fill(k)),
    );
    const counts = {},
      whorls = new Map();
    let maxRadius = 0;
    for (const m of sample.meshes) {
      const node = nodes.get(m.id);
      assert.equal(m.role, node.role);
      assert.equal(m.parent, node.parent);
      if (m.parent !== null) assert.equal(node.attachment.carrier, m.parent);
      assert.ok(world(node).every((v, i) => Math.abs(v - m.anchor[i]) < 1e-12));
      assert.ok(sample.materials[m.role]);
      counts[m.role] = (counts[m.role] ?? 0) + 1;
      checkGeometry(m);
      const signature = [digest(m.indices), digest(m.uv), m.positions.length];
      if (topology.has(m.id)) assert.deepEqual(signature, topology.get(m.id));
      topology.set(m.id, signature);
      const states = shapes.get(m.id) ?? new Set();
      states.add(digest(m.positions));
      shapes.set(m.id, states);
      if (m.role === "petal") {
        assert.equal(node.symmetry.member, m.slot);
        if (whorls.has(m.whorl))
          assert.equal(whorls.get(m.whorl), node.symmetry.group);
        whorls.set(m.whorl, node.symmetry.group);
        for (let i = 0; i < m.positions.length; i += 3) {
          const d = sample.crownBase.map((x, j) => m.positions[i + j] - x);
          const axial = d.reduce((a, x, j) => a + x * sample.axis[j], 0);
          maxRadius = Math.max(
            maxRadius,
            Math.hypot(...d.map((x, j) => x - axial * sample.axis[j])),
          );
        }
      }
    }
    assert.equal(new Set(whorls.values()).size, 6);
    assert.deepEqual(counts, {
      stem: 1,
      rachis: 3,
      leaflet: 15,
      collar: 1,
      sepal: 5,
      petal: 42,
    });
    assert.equal(topology.size, 67);
    assert.equal(
      fingerprint(sample.meshes),
      fingerprint(evaluateRose({ bloom }).meshes),
    );
    radii.push(maxRadius);
  }
  for (const node of reference.nodes)
    assert.equal(
      shapes.get(node.id).size,
      ["petal", "sepal"].includes(node.role) ? 3 : 1,
    );
  assert.ok(radii[0] < radii[1] && radii[1] < radii[2]);
});

test("a caller may alter its sample without contaminating the next evaluation", () => {
  const a = evaluateRose(),
    expected = fingerprint(a.meshes);
  a.meshes[0].positions[0] = NaN;
  a.meshes.find((m) => m.role === "collar").anchor[1] = 0;
  a.materials.petal.base[0] = 1;
  a.axis[1] = 0;
  a.crownBase[1] = 1;
  a.graph.nodes[0].frame.translation[0] = 1;
  const b = evaluateRose();
  assert.equal(fingerprint(b.meshes), expected);
  assert.equal(b.materials.petal.base[0], 0.55);
  assert.ok(b.axis[1] > 0.9);
  assert.deepEqual(b.crownBase, [0, 0.238, 0]);
  assert.deepEqual(
    b.meshes.find((m) => m.role === "collar").anchor,
    b.crownBase,
  );
  assert.deepEqual(
    parseOrganGraph(b.graph).nodes.find((n) => n.parent === null).frame
      .translation,
    [0, 0, 0],
  );
});

test("out-of-scope poses and alternate seeds fail closed", () => {
  for (const bloom of [-1, 0.25, 0.75, 2, Infinity, NaN, "1", null])
    assert.throws(() => evaluateRose({ bloom }), RangeError);
  for (const seed of [-1, 0, 1, 2 ** 32, 1234.1, "1234", null])
    assert.throws(() => evaluateRose({ seed }), RangeError);
});
