// @ts-check
// Offline, indexed UV companion to the three authored Rose study poses.
// It changes no physical surface. Equal chart cells give a diagnostic layout,
// not a texel-density, mip-safety, tangent or appearance guarantee.
import { evaluateRose } from "./index.mjs";

/**
 * @typedef {{id:string, parent:string|null, role:string, material:string,
 *   positions:Float32Array, normals:Float32Array, indices:Uint32Array,
 *   colors?:Float32Array, uv:Float32Array}} PhysicalMesh
 * @typedef {{id:string, part:string, patch:string, cell:number,
 *   first:number, count:number}} Chart
 * @typedef {{indices:Uint32Array, readonly count:number,
 *   chart:(part:string, patch:string)=>number,
 *   vertex:(p:number,x:number,dx:number,y:number,dy:number)=>void}} Writer
 * @typedef {Float32Array|Uint32Array} BufferView
 * @typedef {[string,number,number]} Sweep
 */

/** @param {unknown} ok @param {string} id @param {string} detail @returns {asserts ok} */
function check(ok, id, detail) {
  if (!ok) throw new Error("Rose study draw: " + id + ": " + detail);
}

// The current study has one draw mesh per organ. A stem and a rachis each
// contain several distinct solids: never coalesce them by distance or UV.
/** @param {string} role @returns {Sweep[]} */
function sweeps(role) {
  /** @param {number} n @param {string} key @param {number} sides @param {number} steps @returns {Sweep[]} */
  const repeat = (n, key, sides, steps) =>
    Array.from({ length: n }, (_, i) => [key + i, sides, steps]);
  switch (role) {
    case "collar":
      return [["collar", 36, 18]];
    case "stem":
      return [["spine", 24, 200], ...repeat(6, "prickle-", 12, 12)];
    case "rachis":
      return [["axis", 12, 50], ...repeat(5, "petiolule-", 10, 5)];
    default:
      throw new Error("Unsupported sweep: " + role);
  }
}

// Walk the directed perimeter of the first skin starting at its minimum
// ordinal. A leaflet walks up its left edge first, a head organ along its base.
/** @param {Uint32Array} first @param {number} size @param {number} expected @param {string} id */
function boundary(first, size, expected, id) {
  const edges = new Set();
  for (let i = 0; i < first.length; i++) {
    const a = first[i], b = first[i % 3 === 2 ? i - 2 : i + 1];
    check(a < size && b < size && a !== b, id, "first skin index");
    if (!edges.delete(b * size + a)) {
      check(!edges.has(a * size + b), id, "duplicate directed edge");
      edges.add(a * size + b);
    }
  }
  check(edges.size === expected, id, "perimeter size");
  /** @type {Map<number, number>} */
  const next = new Map();
  for (const e of edges) next.set(Math.floor(e / size), e % size);
  /** @type {Map<number, number>} */
  const rank = new Map();
  let p = 0;
  while (!rank.has(p)) {
    const to = next.get(p);
    check(to !== undefined, id, "invalid boundary");
    rank.set(p, rank.size);
    p = to;
  }
  check(p === 0 && rank.size === expected, id, "perimeter loop");
  return rank;
}

/** @param {PhysicalMesh} mesh @param {Writer} out */
function lamina(mesh, out) {
  const leaf = mesh.role === "leaflet";
  const [cols, rows] = leaf ? [16, 56] : mesh.role === "petal" ? [48, 38] : [18, 32];
  const size = (cols + 1) * (rows + 1);
  const skinCorners = 6 * cols * rows, perimeter = 2 * (cols + rows);
  const { indices, id, uv } = mesh;
  const ranks = boundary(indices.subarray(0, skinCorners), size, perimeter, id);
  check(mesh.positions.length === 6 * size &&
    indices.length === 2 * skinCorners + 6 * perimeter, id, "lamina layout");

  for (const side of [0, 1]) {
    out.chart("lamina", "skin-" + side);
    // Preserve the nonuniform transverse stations of the authored leaf.
    const flip = side === (leaf ? 0 : 1);
    for (let i = side * size; i < (side + 1) * size; i++) {
      const u = uv[2 * i];
      out.vertex(i, flip ? 1 - u : u, 1, uv[2 * i + 1], 1);
    }
  }
  out.indices.set(indices.subarray(0, 2 * skinCorners));

  // A rim is one strip, not a chart per edge. Duplicate only station zero
  // at the turn. Adjacent rim triangles can be far apart in the source.
  const start = out.chart("lamina", "rim");
  for (const p of [...ranks.keys(), 0]) {
    const j = (out.count - start) / 2;
    out.vertex(p, j, perimeter, 1, 1);
    out.vertex(p + size, j, perimeter, 0, 1);
  }
  for (let i = 2 * skinCorners; i < indices.length; i += 3) {
    const a = ranks.get(indices[i] % size);
    const b = ranks.get(indices[i + 1] % size);
    const c = ranks.get(indices[i + 2] % size);
    check(a !== undefined && b !== undefined && c !== undefined, id, "rim edge");
    const low = Math.min(a, b, c), high = Math.max(a, b, c);
    const closing = low === 0 && high === perimeter - 1;
    check(closing || high === low + 1, id, "rim crossing");
    for (let k = i; k < i + 3; ++k) {
      const j = k === i ? a : k === i + 1 ? b : c;
      const station = closing && j === 0 ? perimeter : j;
      out.indices[k] = start + 2 * station + Number(indices[k] >= size);
    }
  }
}

/** @param {PhysicalMesh} mesh @param {Writer} out */
function periodic(mesh, out) {
  let base = 0, corner = 0;
  for (const [part, sides, steps] of sweeps(mesh.role)) {
    const wall = out.chart(part, "wall");
    for (let j = 0; j <= steps; ++j) {
      for (let k = 0; k <= sides; ++k) {
        out.vertex(base + j * sides + (k % sides), k, sides, j, steps);
      }
    }
    // Keep both supported diagonals: the collar's differs from the stem's.
    for (let i = 0; i < 6 * steps * sides; ++i, ++corner) {
      const p = mesh.indices[corner] - base, k = p % sides;
      const closing = Math.floor(i / 6) % sides === sides - 1;
      out.indices[corner] = wall + Math.floor(p / sides) * (sides + 1)
        + (closing && k === 0 ? sides : k);
    }
    const near = base + (steps + 1) * sides;
    // Centered diamond, sampled at k/sides, including 10-sided fans.
    // Reflect the near fan, not the physical winding.
    for (const side of [0, 1]) {
      const cap = out.chart(part, side ? "far" : "near");
      out.vertex(near + side, 1, 2, 1, 2);
      const ring = base + side * steps * sides;
      for (let k = 0; k < sides; ++k) {
        const x = Math.abs(4 * k - 2 * sides);
        const y = Math.abs(((4 * k + 3 * sides) % (4 * sides)) - 2 * sides);
        out.vertex(ring + k, x, 2 * sides, side ? y : 2 * sides - y, 2 * sides);
        const i = corner + 6 * k + 3 * side;
        check(mesh.indices[i] === near + side, mesh.id, "cap center");
        out.indices[i] = cap;
        for (let c = i + 1; c < i + 3; ++c) {
          const station = mesh.indices[c] - ring;
          check(station >= 0 && station < sides, mesh.id, "cap edge");
          out.indices[c] = cap + 1 + station;
        }
      }
    }
    base = near + 2;
    corner += 6 * sides;
  }
  check(3 * base === mesh.positions.length && corner === mesh.indices.length,
    mesh.id, "sweep layout");
}

/** @param {Float32Array} source @param {Uint32Array} physicalVertex @param {number} stride */
function copyAttribute(source, physicalVertex, stride) {
  const values = new Float32Array(physicalVertex.length * stride);
  for (let i = 0; i < physicalVertex.length; ++i) {
    const p = physicalVertex[i];
    for (let k = 0; k < stride; k++) values[i * stride + k] = source[p * stride + k];
  }
  return values;
}

// Each half-edge is its start corner offset: face = floor(h/3), corner = h%3.
// Paired offsets give the seam across charts AND the strip cut within one chart.
/** @param {PhysicalMesh} mesh @param {Uint32Array} q @param {Uint32Array} physicalVertex */
function cutPairs(mesh, q, physicalVertex) {
  /** @type {Map<number, number>} */
  const pending = new Map();
  const seams = [];
  const length = mesh.positions.length / 3;
  for (let i = 0; i < q.length; ++i) {
    const j = i % 3 === 2 ? i - 2 : i + 1;
    const a = mesh.indices[i], b = mesh.indices[j];
    check(physicalVertex[q[i]] === a, mesh.id, "corner " + i);
    const key = Math.min(a, b) * length + Math.max(a, b);
    const first = pending.get(key);
    if (first === undefined) {
      pending.set(key, i);
    } else {
      pending.delete(key);
      const last = first % 3 === 2 ? first - 2 : first + 1;
      check(mesh.indices[first] === b && mesh.indices[last] === a, mesh.id, "edge order");
      if (q[first] !== q[j] || q[last] !== q[i]) seams.push(first, i);
    }
  }
  check(!pending.size, mesh.id, "open physical seam");
  return Uint32Array.from(seams);
}

/** @param {PhysicalMesh} mesh @param {number} firstCell */
function split(mesh, firstCell) {
  const { id, role, parent, material } = mesh;
  /** @type {Chart[]} */
  const charts = [];
  /** @type {number[]} */
  const map = [];
  /** @type {number[]} */
  const local = [];
  /** @type {number[]} */
  const packed = [];
  const indices = new Uint32Array(mesh.indices.length);
  /** @type {Chart} */
  let chart;
  /** @type {Writer} */
  const out = {
    indices,
    get count() { return map.length; },
    chart(part, patch) {
      chart = {
        id: [id, part, patch].join("/"), part, patch,
        cell: firstCell + charts.length, first: map.length, count: 0,
      };
      charts.push(chart);
      return chart.first;
    },
    vertex(p, x, dx, y, dy) {
      check(x >= 0 && y >= 0 && x <= dx && y <= dy, id, "chart extent");
      map.push(p);
      chart.count++;
      local.push(x / dx, y / dy);
      // 1/64 inset on all sides. Pack directly from rational stations (or
      // exact authored binary32 skin UVs), NOT a pre-rounded local float.
      const cx = chart.cell % 16, cy = Math.floor(chart.cell / 16);
      packed.push(
        ((64 * cx + 1) * dx + 62 * x) / (64 * 16 * dx),
        ((64 * cy + 1) * dy + 62 * y) / (64 * 17 * dy),
      );
    },
  };
  if (role === "leaflet" || role === "petal" || role === "sepal") lamina(mesh, out);
  else periodic(mesh, out);

  const physicalVertex = Uint32Array.from(map);
  return {
    id, role, parent, material, charts, indices, physicalVertex,
    seamHalfedges: cutPairs(mesh, indices, physicalVertex),
    positions: copyAttribute(mesh.positions, physicalVertex, 3),
    normals: copyAttribute(mesh.normals, physicalVertex, 3),
    ...(mesh.colors ? { colors: copyAttribute(mesh.colors, physicalVertex, 3) } : {}),
    botanicalUv: copyAttribute(mesh.uv, physicalVertex, 2),
    localUv: Float32Array.from(local),
    uv: Float32Array.from(packed),
  };
}

/**
 * One deterministic draw-only chart stream per owner. Every draw corner i
 * addresses the original corner i, and physicalVertex[indices[i]] is the
 * original owner-local vertex. Chart ranges are [first, first + count).
 * @param {{bloom?: 0 | 0.5 | 1, seed?: 1234}} [options]
 */
export function evaluateRoseStudyDraw(options = {}) {
  const { seed, bloom, frame, units, meshes } = evaluateRose(options);
  let cell = 0;
  const draws = meshes.map((mesh) => {
    const draw = split(mesh, cell);
    cell += draw.charts.length;
    return draw;
  });
  check(cell === 264, "layout", "study chart count");
  return { format: "lc-rose-study-draw/1", seed, bloom, frame, units, meshes: draws };
}

/** @param {Record<string, unknown>} actual @param {Record<string, unknown>} expected */
function matchRecord(actual, expected) {
  const keys = Object.keys(expected);
  return actual !== null && typeof actual === "object" &&
    Object.keys(actual).length === keys.length &&
    keys.every((k) => Object.hasOwn(actual, k) && Object.is(actual[k], expected[k]));
}

/** @param {string} id @param {string} name @param {BufferView|undefined} actual @param {BufferView} expected */
function matchBuffer(id, name, actual, expected) {
  check(actual !== undefined && actual instanceof expected.constructor &&
    actual.length === expected.length, id, name);
  for (let i = 0; i < expected.length; i++) {
    if (!Object.is(actual[i], expected[i])) throw new Error(id + ": " + name + " at " + i);
  }
}

/** @param {ReturnType<typeof split>} m @param {ReturnType<typeof split>} template */
function recover(m, template) {
  const { id } = template;
  check(m.role === template.role && m.parent === template.parent &&
    m.material === template.material, id, "owner binding");
  check(Array.isArray(m.charts) && m.charts.length === template.charts.length, id, "charts");
  template.charts.forEach((c, i) => check(matchRecord(m.charts[i], c), id, "chart " + i));
  check(Object.hasOwn(m, "colors") === Object.hasOwn(template, "colors"), id, "colors");
  const channels = /** @type {const} */ (["physicalVertex", "indices", "seamHalfedges",
    "localUv", "uv", "botanicalUv", "positions", "normals", "colors"]);
  for (const name of channels) {
    if (template[name]) matchBuffer(id, name, m[name], template[name]);
  }

  // Recover from the caller's split buffers, not by returning reference
  // geometry. Template validation above includes every duplicate copy.
  const physical = m.physicalVertex;
  let count = 0;
  for (const p of physical) count = Math.max(count, p + 1);
  /** @param {Float32Array} values @param {number} stride */
  function scatter(values, stride) {
    const restored = new Float32Array(count * stride);
    for (let i = 0; i < physical.length; i++) {
      for (let k = 0; k < stride; k++) restored[physical[i] * stride + k] = values[i * stride + k];
    }
    return restored;
  }
  return {
    positions: scatter(m.positions, 3),
    normals: scatter(m.normals, 3),
    ...(m.colors ? { colors: scatter(m.colors, 3) } : {}),
    uv: scatter(m.botanicalUv, 2),
    indices: m.indices.map((i) => physical[i]),
  };
}

/**
 * Offline same-runtime integrity replay for the study output, keyed by owner.
 * This is not a parser for untrusted files or a per-frame render operation.
 * @param {ReturnType<typeof evaluateRoseStudyDraw>} draw
 */
export function recoverRoseStudyBuffers(draw) {
  const { meshes, ...metadata } = draw;
  const { meshes: original, ...expected } = evaluateRoseStudyDraw({
    seed: draw.seed, bloom: draw.bloom,
  });
  check(matchRecord(metadata, expected), "header", "sample mismatch");
  check(Array.isArray(meshes) && meshes.length === original.length, "owners", "count");
  /** @type {Map<string, ReturnType<typeof split>>} */
  const source = new Map();
  for (const m of meshes) {
    check(!source.has(m.id), m.id, "duplicate owner");
    source.set(m.id, m);
  }
  /** @type {Map<string, ReturnType<typeof recover>>} */
  const recovered = new Map();
  for (const template of original) {
    const actual = source.get(template.id);
    check(actual !== undefined, template.id, "missing owner");
    recovered.set(template.id, recover(actual, template));
  }
  return recovered;
}
