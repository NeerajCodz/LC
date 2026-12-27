// LC / Rose, authored study. All dimensions of the design surface below are in mm.
// These are art-directed controls, not scanner or species measurements.
const { sin, cos, PI, hypot, exp } = Math,
  tau = 2 * PI;
export const crownBase = Object.freeze([0, 0.238, 0]);
export const axis = Object.freeze([
  cos(0.44) * sin(0.083),
  cos(0.44) * cos(0.083),
  sin(0.44),
]);
const collarId = "hwlptqr";
const petalColumns = 48;
const sepalColumns = 18;
const whorls = [
  "hmgrasv lclqwze ooycvut pnltnwj strykfj wrgptou ytbaagc",
  "viiwvsm knxqsva prdyjka awtyljp zjlrflf fcxhqtv kqolfsf zhrlwkw",
  "fbpqjze vjmggob ruqqydu rjtsckt scvllob allqlpp yunwdji",
  "wgisjjn wowbsxf qtxciug yyipxis zygygdb vccnlrn jctptzf ykhhtrt",
  "oujbkxl bgagstb eflpyqy qjpxvgn eusqoin kmigbup ewdkrbs",
  "dduvltr pxmbzik odwmvxh sqgkgtk ynaipit",
].map((s) => s.split(" "));
const sepals = "whnpxwx udjjjqy qwnubrf jawelwp rpfhogx".split(" ");
const mix = (a, b, t) => a + (b - a) * t;
function noise(id, seed) {
  let x = seed >>> 0;
  for (const c of id) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 2147483648 - 1;
  };
}
const cubic = ([a, b, c, d], t) => {
  const s = 1 - t;
  return s * s * s * a + 3 * s * s * t * b + 3 * s * t * t * c + t * t * t * d;
};
function polar(a, r, y) {
  const x = r * sin(a),
    z = r * cos(a),
    h = y * cos(0.44) - z * sin(0.44);
  return [
    (x * cos(0.083) + h * sin(0.083)) * 0.001,
    0.238 + (h * cos(0.083) - x * sin(0.083)) * 0.001,
    (y * sin(0.44) + z * cos(0.44)) * 0.001,
  ];
}
function normals(p, q, unitFace = false) {
  const n = new Float64Array(p.length);
  for (let i = 0; i < q.length; i += 3) {
    const a = 3 * q[i],
      b = 3 * q[i + 1],
      c = 3 * q[i + 2];
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    const area = unitFace ? hypot(x, y, z) : 1;
    for (const j of [a, b, c]) {
      n[j] += x / area;
      n[j + 1] += y / area;
      n[j + 2] += z / area;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const d = hypot(n[i], n[i + 1], n[i + 2]);
    if (!(d > 0)) throw new Error("undefined normal");
    n[i] /= d;
    n[i + 1] /= d;
    n[i + 2] /= d;
  }
  return n;
}
// Skin, reverse skin, and a continuous rim. No implicit renderer solidify modifier.
function shell(meta, cols, rows, point, thickness) {
  const width = cols + 1,
    size = width * (rows + 1),
    p = [],
    uv = [],
    q = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const u = i / cols,
        v = j / rows;
      p.push(...point(2 * u - 1, v));
      uv.push(u, v);
      if (i < cols && j < rows) {
        const a = j * width + i,
          b = a + 1,
          c = a + width,
          d = c + 1;
        q.push(a, b, d, a, d, c);
      }
    }
  const n = normals(p, q);
  const pos = new Float32Array(size * 6);
  for (let k = 0; k < size; k++) {
    const h = 0.0005 * thickness(uv[k * 2] * 2 - 1, uv[k * 2 + 1]);
    for (let i = 3 * k; i < 3 * k + 3; i++) {
      pos[i] = p[i] + n[i] * h;
      pos[i + 3 * size] = p[i] - n[i] * h;
    }
  }
  const faceEnd = q.length;
  for (let i = 0; i < faceEnd; i += 3)
    q.push(size + q[i], size + q[i + 2], size + q[i + 1]);
  function turn(a, b) {
    q.push(b, a, a + size, b, a + size, b + size);
  }
  for (let i = 0; i < cols; i++) {
    turn(i, i + 1);
    turn(size - i - 1, size - i - 2);
  }
  for (let j = 0; j < rows; j++) {
    turn(j * width + cols, (j + 1) * width + cols);
    turn((j + 1) * width, j * width);
  }
  return {
    ...meta,
    anchor: point(0, 0),
    positions: pos,
    normals: Float32Array.from(normals(pos, q, true)),
    uv: Float32Array.from([...uv, ...uv]),
    indices: Uint32Array.from(q),
  };
}
// Cubic profiles vary by whorl. Rim reflex is strongest in the guard petals,
// whereas the heart advances on a much tighter, ascending helix.
const profile = [
  [[6.9, 18, 24, 47.5], [0, 7, 22, 10], 0.69, 0.79, 0.14],
  [[5.8, 16.1, 22.8, 39], [0.25, 8.2, 27.7, 20.6], 0.78, 0.77, 0.22],
  [[4.8, 13.9, 21.4, 29.3], [0.6, 9.5, 30.1, 28.6], 0.88, 0.89, 0.26],
  [[3.9, 11.3, 15.7, 20.2], [0.83, 13.8, 30.5, 33.6], 0.98, 1.0, 0.31],
  [[2.8, 8.3, 13.1, 12.3], [1.13, 14.1, 31.4, 37], 1.18, 1.1, 0.38],
  [[1.5, 5.2, 7.1, 4.85], [1.5, 15.2, 32.2, 39.4], 1.48, 1.2, 0.51],
];
function petal(id, whorl, slot, seed, bloom) {
  const [radii, heights, spread, twist, skew] = profile[whorl];
  const rand = noise(id, seed),
    [asym, scale, phase, jitter, lift, undulation, ruffle, fold, lip, sk] =
      Array.from({ length: 10 }, rand);
  const a0 =
    [0.19, 1.37, 0.91, 0.29, 1.75, 1.04][whorl] +
    (slot * tau) / whorls[whorl].length +
    0.055 * jitter;
  const m = whorl / 5,
    openness = bloom + (0.5 - 0.97 * m + 0.11 * scale) * bloom * (1 - bloom);
  const shutter = 1 - openness;
  const belly = 17.2 - 2.42 * whorl;
  const budR = [radii[0], belly + 0.7, belly * 1.13, 3 + 0.6 * (5 - whorl)];
  const budH = [heights[0], 11.5, 33, 44.5 - whorl * 0.82];
  function point(s, v) {
    // Broad oval top and unequal shoulders, centred notch and a shallow fan of veins.
    const a = s * s,
      v2 = v * v;
    const notch = exp(-((s - 0.19 * asym) ** 2) / 0.023);
    const t =
      v *
      (1 -
        (0.145 + 0.045 * asym * s) * a -
        0.159 * a * a * a -
        0.037 * notch * v2);
    const edge = t ** 4 * (0.56 + 0.44 * openness);
    const sweep =
      spread * (0.48 + 0.74 * sin(2.36 * t)) * (1 + 0.06 * scale) * s;
    const A =
      a0 +
      (0.21 + 0.09 * twist + 0.32 * m + 0.064 * sk) * t +
      sweep +
      0.09 * asym * t * t +
      0.27 * shutter * t;
    const radius = mix(cubic(budR, t), cubic(radii, t), openness);
    const height = mix(cubic(budH, t), cubic(heights, t), openness);
    const wave =
      (whorl === 3 ? 0.54 : 1) *
      (0.66 * sin(4.8 * s + 2.9 * phase) +
        0.28 * sin(10.7 * s + 2 * ruffle) +
        0.13 * sin(24.7 * s + 3 * lip) +
        0.045 * sin(43 * s - 2.6 * sk));
    const vein =
      0.078 * sin(33 * s + phase + t * 0.6) + 0.022 * sin(78 * s + 1.2 * phase);
    const reach =
      1 +
      0.042 * scale * t +
      (0.028 + 0.7 * skew) * s * (0.45 + 0.55 * t) -
      (0.09 - 0.045 * m) * a * t;
    const roll =
      (whorl === 3 ? 0.68 : 1) *
      openness *
      (1 - 0.55 * m) *
      (1 + 0.28 * lift) *
      edge *
      (1.5 + 1.85 * wave + 0.91 * fold * s);
    let r = radius * reach + vein * t + roll * (0.23 + 0.64 * m);
    let y =
      height * (1 + (0.059 - 0.024 * m) * lift * t) +
      (0.65 + 1.3 * openness) * t * (asym * s + undulation * a) +
      (0.7 + 0.55 * openness) * wave * edge -
      roll * (1.04 - m);
    // Central ornamental scroll, with a continuous width-dependent return under the lip.
    if (whorl === 5) r += 1.28 * sk * v2 + 1.16 * s * v2;
    return polar(A, r, y);
  }
  return shell(
    { id, parent: collarId, role: "petal", whorl, slot },
    petalColumns,
    38,
    point,
    (s, v) => 0.119 + 0.125 * (1 - v) ** 2 + 0.018 * (1 - s * s),
  );
}
function sepal(id, slot, seed, bloom) {
  const rand = noise(id, seed),
    a0 = (slot * tau) / 5 + 1.05 + 0.103 * rand(),
    length = 1 + 0.08 * rand(),
    slant = rand();
  function point(s, t) {
    const r = mix(
      cubic([5.8, 19, 20, 5], t),
      cubic([5.8, 15, 24, 25.8], t),
      bloom,
    );
    const y =
      mix(cubic([-1, 7, 28, 39], t), cubic([-1, 4, 0, -12], t), bloom) * length;
    const w =
      (0.36 + 3.27 * (1 - t) + 1.7 * sin(PI * t)) * (1 + 0.03 * sin(t * 70));
    const k = w / 4;
    return polar(
      a0 + 0.19 * t * slant + (s * w) / r,
      r + k * (0.35 * s * s + 0.21 * exp(-23 * s * s)),
      y + k * (0.65 * s * s + 0.21 * sin(t * 8 + slant) * s),
    );
  }
  return shell(
    { id, parent: collarId, role: "sepal", slot },
    sepalColumns,
    32,
    point,
    (s, t) => 0.145 + 0.17 * (1 - s * s) * (1 - t),
  );
}
function collar(seatRims = false) {
  const p = [],
    uv = [],
    q = [],
    rings = 18,
    cols = 36;
  for (let j = 0; j <= rings; j++)
    for (let i = 0; i < cols; i++) {
      const t = j / rings,
        a = (i * tau) / cols;
      const y = -11.7 + 13.6 * t;
      // Edit only the narrow insertion band around the first petal whorl.
      // This is an authored allowance in millimetres, not measured tissue.
      const allowance = seatRims
        ? 0.34 * Math.max(0, 1 - (y / 1.2) ** 2) ** 2
        : 0;
      const r = cubic([2.1, 2.7, 8.5, 7.1], t) * (1 + 0.016 * sin(5 * a));
      p.push(...polar(a, r + allowance, y));
      uv.push(i / cols, t);
      if (j < rings) {
        const b = j * cols + i,
          c = j * cols + ((i + 1) % cols);
        q.push(b, c, b + cols, c, c + cols, b + cols);
      }
    }
  const b = p.length / 3;
  p.push(...polar(0, 0, -11.7), ...polar(0, 0, 1.9));
  uv.push(0.5, 0, 0.5, 1);
  for (let i = 0; i < cols; i++) {
    const k = (i + 1) % cols;
    q.push(b, k, i, b + 1, rings * cols + i, rings * cols + k);
  }
  return {
    id: collarId,
    parent: "vcavqwu",
    role: "collar",
    anchor: [...crownBase],
    positions: Float32Array.from(p),
    normals: Float32Array.from(normals(p, q)),
    uv: Float32Array.from(uv),
    indices: Uint32Array.from(q),
  };
}
export function head({ seed = 1234, bloom = 1 } = {}) {
  if (seed !== 1234 || ![0, 0.5, 1].includes(bloom))
    throw new RangeError("Unsupported rose study sample");
  return [
    collar(),
    ...sepals.map((id, i) => sepal(id, i, seed, bloom)),
    ...whorls.flatMap((ids, w) =>
      ids.map((id, i) => petal(id, w, i, seed, bloom)),
    ),
  ];
}

// Fix both skins to the same authored half-open basal row and seat them in
// the collar. This is a static edit, not a weld or a collision solver.
export function headWithFixedBasalRims(options) {
  const organs = head(options);
  organs[0] = collar(true);
  if (options.bloom === 0.5) return organs;
  const donors = head({ seed: options.seed, bloom: 0.5 });
  for (const [i, organ] of organs.entries()) {
    const { positions, indices, role } = organ;
    if (role === "collar") continue;
    const donor = donors[i].positions;
    const columns = role === "petal" ? petalColumns : sepalColumns;
    const scalarsPerRow = 3 * (columns + 1);
    const reverseSkin = positions.length / 2;
    positions.set(donor.subarray(0, scalarsPerRow));
    positions.set(
      donor.subarray(reverseSkin, reverseSkin + scalarsPerRow),
      reverseSkin,
    );
    organ.normals = Float32Array.from(normals(positions, indices, true));
  }
  return organs;
}
