// Independent cut-stem study, metres, right-handed Y-up. No engine types.
// Keys identify persistent organs, not array offsets or scientific identities.
export const middleCompoundLeafRachisId = "jvfkscr";
const axis = "vcavqwu";
const shoots = [
  {
    id: "wyxlsqc",
    blades: ["qrfamdn", "ebtndoq", "gckplws", "nxqrwha", "ytshqar"],
    node: 0.27,
    az: 2.75,
    pitch: 0.35,
    lift: 0.85,
    size: 0.96,
  },
  {
    id: middleCompoundLeafRachisId,
    blades: ["ypkhdbr", "rzgucqh", "fajyomw", "optudie", "zcmyqvd"],
    node: 0.465,
    az: -0.24,
    pitch: 0.42,
    lift: 0.61,
    size: 1.04,
  },
  {
    id: "bdvlksa",
    blades: ["gvyftzu", "lxnotvi", "wurodix", "mfyckew", "izctnqo"],
    node: 0.69,
    az: 3.86,
    pitch: 0.5,
    lift: 0.39,
    size: 0.76,
  },
];

const { cos, sin, exp, PI, abs, pow, sqrt } = Math;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, t) => [a[0] * t, a[1] * t, a[2] * t];
const off = (a, b, t) => add(a, mul(b, t));
const sub = (a, b) => off(a, b, -1);
const lerp = (a, b, s) => off(a, sub(b, a), s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a) => {
  const length = sqrt(dot(a, a));
  if (!(length > 0)) throw new RangeError("Invalid vegetation basis");
  return mul(a, 1 / length);
};
const up = [0, 1, 0];
const front = [0, 0, 1];
const radial = (t) => [cos(t), 0, sin(t)];
const bell = (x) => exp(-x * x);
const inPlane = (a, t) => unit(off(a, t, -dot(a, t)));
const p3 = (a, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];

function builder(id, parent, role, anchor) {
  const positions = [],
    colors = [],
    uv = [],
    indices = [];
  const vertex = (p, rgb, u, v) => {
    positions.push(...p);
    colors.push(...rgb);
    uv.push(u, v);
    return positions.length / 3 - 1;
  };
  const quad = (a, b, c, d) => indices.push(a, b, c, a, c, d);
  function finish() {
    // Accumulate corner-weighted face normals in double precision on the actual exported
    // Float32 surface. Keep shoulders rounded without splitting the topology.
    const pos = Float32Array.from(positions);
    const n = new Float64Array(pos.length);
    const fan =
      role === "leaflet"
        ? Array.from({ length: pos.length / 3 }, () => [])
        : null;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2],
        p = p3(pos, a);
      const q = p3(pos, b),
        r = p3(pos, c),
        pq = sub(q, p),
        pr = sub(r, p),
        qr = sub(r, q);
      const normal = cross(pq, pr),
        area2 = sqrt(dot(normal, normal));
      const outward = fan && mul(normal, 1 / area2);
      const angleP = Math.atan2(area2, dot(pq, pr)),
        angleQ = Math.atan2(area2, -dot(pq, qr));
      for (const [j, angle] of [
        [a, angleP],
        [b, angleQ],
        [c, PI - angleP - angleQ],
      ]) {
        if (fan) fan[j].push(outward);
        const weight = angle / area2;
        n[3 * j] += normal[0] * weight;
        n[3 * j + 1] += normal[1] * weight;
        n[3 * j + 2] += normal[2] * weight;
      }
    }
    for (let i = 0; i < n.length / 3; i++) {
      let direction = unit(p3(n, i));
      // A tight serration can put the angle average behind an incident face.
      // Only there, move it back inside the shared outward hemisphere. No
      // split vertices, moved positions or altered topology at the thin rim.
      if (fan && fan[i].some((f) => dot(direction, f) <= 0)) {
        for (let pass = 0; pass < 24; pass++) {
          let changed = false;
          for (const f of fan[i]) {
            const d = dot(direction, f);
            if (d <= 0) {
              direction = unit(off(direction, f, 0.05 - d));
              changed = true;
            }
          }
          if (!changed) break;
        }
        if (fan[i].some((f) => dot(direction, f) <= 0))
          throw new RangeError("Folded leaflet rim");
      }
      n.set(direction, 3 * i);
    }
    return {
      id,
      parent,
      role,
      anchor,
      positions: pos,
      normals: Float32Array.from(n),
      colors: Float32Array.from(colors),
      uv: Float32Array.from(uv),
      indices: Uint32Array.from(indices),
    };
  }
  return { positions, indices, vertex, quad, finish };
}

// Transport the same normal along the centreline instead of recomputing a
// Frenet frame (which flips at a nearly straight point). Positive winding
// follows increasing azimuth first, then increasing centreline distance.
function sweep(mesh, steps, sides, path, radius, color, hint = front) {
  const samples = Array.from({ length: steps + 1 }, (_, j) => path(j / steps));
  const start = mesh.positions.length / 3;
  let normal = hint;
  for (let j = 0; j <= steps; j++) {
    const t = j / steps;
    const tangent =
      path === spine && (j === 0 || j === steps)
        ? up
        : unit(
            sub(samples[Math.min(j + 1, steps)], samples[Math.max(0, j - 1)]),
          );
    normal = inPlane(normal, tangent);
    const binormal = cross(tangent, normal);
    for (let k = 0; k < sides; k++) {
      const u = k / sides,
        theta = u * 2 * PI,
        r = radius(t, theta);
      const p = off(
        off(samples[j], normal, r[0] * cos(theta)),
        binormal,
        r[1] * sin(theta),
      );
      const index = mesh.vertex(p, color(t, theta), u, t);
      if (j > 0) {
        const next = k + 1 === sides ? index + 1 - sides : index + 1;
        mesh.quad(index - sides, next - sides, next, index);
      }
    }
  }
  const near = mesh.vertex(samples[0], color(0, 0), 0.5, 0);
  const far = mesh.vertex(samples[steps], color(1, 0), 0.5, 1);
  for (let k = 0; k < sides; k++) {
    const a = start + k,
      b = start + ((k + 1) % sides);
    mesh.indices.push(near, b, a, far, a + sides * steps, b + sides * steps);
  }
}
const round = (r) => [r, r];
const spine = (t) => {
  if (t === 0 || t === 1) return [0, t * 0.238, 0];
  return [
    0.0062 * sin(2.08 * PI * t) * sin(PI * t) - 0.0023 * sin(PI * t) ** 2,
    0.238 * t,
    0.0036 * sin(1.4 * PI * t) * sin(PI * t),
  ];
};
function girth(t) {
  const node = shoots.reduce((s, o) => s + bell((t - o.node) / 0.017), 0);
  return (
    0.00325 - 0.00126 * t + 0.00061 * bell((1 - t) / 0.039) + 0.00044 * node
  );
}
function makeStem(phase) {
  const stem = builder(axis, null, "stem", spine(0));
  sweep(
    stem,
    200,
    24,
    spine,
    (t, a) => round(girth(t) * (1 + 0.013 * sin(7 * a + 3 * t) * sin(PI * t))),
    (t, a) =>
      mul(
        lerp([0.049, 0.093, 0.029], [0.112, 0.2, 0.047], t),
        0.96 + 0.05 * sin(7 * a + 3 * t) + 0.026 * cos(3 * a),
      ),
  );
  // Low, recurved, irregularly spaced outgrowths; each flared base is sunk
  // into the stem. They constitute solid subparts, not detached decor.
  for (const [t, theta, size] of [
    [0.102, 2.9, 0.92],
    [0.19, 0.45, 0.76],
    [0.373, 1.74, 0.85],
    [0.552, 3.2, 1],
    [0.635, -1, 0.7],
    [0.81, 0.23, 0.54],
  ]) {
    const n = radial(theta + 0.13 * phase),
      base = off(spine(t), n, girth(t) - 0.00077);
    sweep(
      stem,
      12,
      12,
      (s) =>
        off(off(base, n, 0.0048 * size * s), up, -0.00225 * size * s * s * s),
      (s) => [
        0.000035 + size * 0.00255 * pow(1 - s, 2.15),
        0.000038 + size * 0.00129 * pow(1 - s, 1.85),
      ],
      (s) => lerp([0.093, 0.119, 0.036], [0.232, 0.068, 0.039], sqrt(s)),
      up,
    );
  }
  return stem.finish();
}

// A blade is a thin closed lamina. UV u crosses the central rib, v runs from
// petiolule to tip. The teeth deform only the outer band to leave the raised
// central vein, secondary vein tracks and proximal attachment undisturbed.
const across = [
  -1, -0.968, -0.8, -0.59, -0.38, -0.2, -0.087, -0.035, 0, 0.035, 0.087, 0.2,
  0.38, 0.59, 0.8, 0.968, 1,
];
function blade(id, parent, anchor, along, facing, length, young, phase) {
  const mesh = builder(id, parent, "leaflet", anchor);
  const width = unit(cross(facing, along)),
    normal = cross(along, width);
  const columns = across.length,
    rows = 57,
    half = columns * rows;
  const spin = 0.24 * sin(phase * 2.3),
    curve = 0.089 * cos(phase);
  const halfWidth = length * (0.292 + 0.018 * sin(3 * phase));
  const upper = lerp([0.02, 0.09, 0.027], [0.066, 0.164, 0.039], young);
  const lower = lerp([0.053, 0.133, 0.047], [0.104, 0.19, 0.06], young);
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < rows; i++) {
      const t = i / (rows - 1),
        envelope = pow(Math.max(0, sin(PI * t)), 0.73);
      const halfSpan =
        0.00021 - 0.000157 * t + halfWidth * envelope * (1.14 - 0.31 * t);
      const arch =
        length *
        (0.063 * sin(PI * t) - (0.112 + 0.036 * sin(phase)) * t * t * t);
      const center = off(
        off(off(anchor, along, length * t), normal, arch),
        width,
        length * curve * sin(PI * t) * t,
      );
      const roll = spin * t + 0.048 * sin(2 * PI * t + phase);
      const acrossAxis = add(mul(width, cos(roll)), mul(normal, sin(roll)));
      const heightAxis = add(mul(width, -sin(roll)), mul(normal, cos(roll)));
      for (const x of across) {
        const r = abs(x);
        const period = t * 14 + (x < 0 ? 0.24 : 0);
        const tooth = period - Math.floor(period);
        const saw = tooth <= 0.75 ? tooth / 0.75 : 4 * (1 - tooth);
        const reach =
          halfSpan *
          x *
          (1 +
            0.03 * x * cos(phase + t * PI) +
            0.108 * (saw - 0.52) * r ** 5 * envelope);
        const line =
          t * 8.5 -
          r * (1.1 + 0.96 * t) +
          0.055 * sin(phase) +
          (x < 0 ? 0.19 : 0);
        const raised =
          bell((line - Math.round(line)) / 0.115) * r ** 0.42 * (1 - r);
        const rib = bell(x / 0.065);
        const fold =
          halfSpan *
          (0.128 * r -
            0.195 * r * r +
            0.041 * sin(11 * t + phase + 2 * x) * r * r +
            0.018 * rib +
            0.025 * raised);
        const thickness =
          (side === 0 ? 1 : -1) *
          (0.000037 +
            envelope * (0.000034 + 0.00006 * rib + 0.000018 * raised));
        const pos = off(
          off(center, acrossAxis, reach),
          heightAxis,
          fold + thickness,
        );
        const tint =
          0.048 * sin(17 * t + 4 * x + phase) +
          0.023 * cos(32 * t - 7 * x) -
          0.115 * r;
        const rgb = mul(side === 0 ? upper : lower, 1 + tint + 0.12 * t);
        const veined = lerp(
          rgb,
          [0.207, 0.256, 0.073],
          (0.39 * rib + 0.2 * raised) * (1 - 0.74 * t),
        );
        const color = lerp(
          veined,
          [0.27, 0.088, 0.043],
          young * young * (0.045 + 0.27 * pow(r, 8) + 0.064 * t * t),
        );
        const k = mesh.vertex(pos, color, 0.5 + 0.5 * x, t);
        if (i > 0 && x !== -1) {
          const a = k - columns - 1,
            b = k - 1,
            c = k,
            d = k - columns;
          if (side === 0) mesh.quad(a, b, c, d);
          else mesh.quad(a, d, c, b);
        }
      }
    }
  }
  const rim = (a, b) => mesh.quad(a, a + half, b + half, b);
  for (let i = 0; i < rows - 1; i++) {
    const a = columns * i,
      b = a + columns - 1;
    rim(a, a + columns);
    rim(b + columns, b);
  }
  for (let j = 0; j < columns - 1; j++) {
    const a = half - columns + j;
    rim(j + 1, j);
    rim(a, a + 1);
  }
  return mesh.finish();
}

function compoundLeaf(spec, phase) {
  const { id, blades, node, az, pitch, lift, size } = spec;
  const out = radial(az + 0.057 * phase);
  const base = spine(node);
  const upright = unit(off(out, up, pitch));
  const side = cross(out, up);
  const path = (t) =>
    off(
      off(
        off(base, upright, 0.064 * size * t),
        up,
        size * (0.0066 * sin(PI * t) - 0.0033 * t * t),
      ),
      side,
      0.0059 * size * sin(0.81 * PI * t),
    );
  const color = lerp([0.057, 0.118, 0.027], [0.134, 0.185, 0.04], node);
  const rachis = builder(id, axis, "rachis", base);
  sweep(
    rachis,
    50,
    12,
    path,
    (t) =>
      round(
        size *
          (0.00122 -
            0.000805 * t +
            0.00023 * bell(t / 0.09) +
            0.00012 * bell((t - 0.32) / 0.047) +
            0.00011 * bell((t - 0.7) / 0.041)),
      ),
    (t, a) => mul(color, 1 + 0.13 * t + 0.12 * cos(a)),
    up,
  );
  const tips = [];
  const pairs = [
    [0.3, -1, 1.1, 0.026],
    [0.34, 1, 1.13, 0.027],
    [0.68, -1, 0.99, 0.031],
    [0.72, 1, 0.94, 0.03],
    [1, 0, 0, 0.04],
  ];
  for (const [i, [t, direction, angle, sizeM]] of pairs.entries()) {
    const origin = path(t),
      tangent = unit(sub(path(t + 0.001), path(t - 0.001)));
    const normal = inPlane(
      add(mul(up, lift), mul(front, 1 - lift * 0.55)),
      tangent,
    );
    const transverse = cross(normal, tangent);
    const wind = phase + 1.31 * i + node * 19;
    const spread = angle + 0.067 * sin(wind);
    const along = unit(
      off(
        add(
          mul(tangent, cos(spread)),
          mul(transverse, direction * sin(spread)),
        ),
        normal,
        0.08 + 0.117 * cos(wind),
      ),
    );
    const facing = off(normal, transverse, 0.26 * sin(wind));
    const anchor = off(origin, along, (i === 4 ? 0.0042 : 0.0049) * size);
    const end = off(anchor, along, 0.00022);
    sweep(
      rachis,
      5,
      10,
      (s) => off(lerp(origin, end, s), normal, -0.00017 * sin(PI * s)),
      (s) => round(size * (0.00048 - 0.00016 * s)),
      (s) => mul(color, 1 + 0.25 * s),
      normal,
    );
    tips.push(
      blade(
        blades[i],
        id,
        anchor,
        along,
        facing,
        sizeM * size * (1 + 0.047 * cos(wind)),
        node * 1.19 + 0.1 * t,
        wind,
      ),
    );
  }
  return [rachis.finish(), ...tips];
}

/** Cut foliage stays fixed as the independently authored corolla opens. */
export function vegetation({ bloom = 1, seed = 1234 } = {}) {
  if (seed !== 1234 || ![0, 0.5, 1].includes(bloom))
    throw new RangeError("Unsupported rose study sample");
  const phase = sin(seed * 0.712391);
  return [
    makeStem(phase),
    ...shoots.flatMap((spec) => compoundLeaf(spec, phase)),
  ];
}
