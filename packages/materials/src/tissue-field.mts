/** Renderer-neutral MAT-002 CPU field. Input records are validated by the MAT-001 bridge. */
type Vec3 = [number, number, number];
type Field = { state: string; unit: string; encoding: string; value?: number | Vec3 };
type Tissue = {
  id: string;
  role: string;
  organId: string;
  coordinateFrame: string;
  side: string;
  seed: number;
  fields: Record<string, Field>;
};
type Rect = [number, number, number, number]; // u0, v0, u1, v1
type Region = { id: number; record: Tissue; rects: Rect[] };
type Format = "float32-le" | "float64-le" | "uint16-le" | "unorm8";
type Channel = {
  name: string;
  meaning: string;
  components: string[];
  format: Format;
  encoding: string;
  unit: string;
  range: [number, number];
  filter: string;
  source: string;
};
type Probe = number | Vec3;
type Request = {
  recipe: string;
  surface: string;
  seed: number;
  width: number;
  height: number;
  extentMeters: [number, number];
  featureMeters: number;
  intent: "preview" | "reference";
  srgb: boolean;
  probes: Record<string, Probe>;
};
type Tile = { tileWidth: number; tileHeight: number };
const MAX_AXIS = 65536;
const MAX_BYTES = 256 * 1024 * 1024;
const RECIPE = "lc.tissue.cpu/1";
const byteWidth = { "float32-le": 4, "float64-le": 8, "uint16-le": 2, unorm8: 1 };
const rgb = ["R", "G", "B"];

// Explicit, disjoint, authored mask rectangles. No segmentation or measurement is inferred
// from the MAT-001 point samples. ID assignments are independent of record traversal order.
const layout: [string, Rect[]][] = [
  ["petal-root-upper", [[0, 0, 1, 1 / 8]]],
  [
    "petal-body-upper",
    [
      [0, 1 / 8, 3 / 8, 7 / 32],
      [5 / 8, 1 / 8, 1, 7 / 32],
      [0, 7 / 32, 1, 1 / 4],
      [0, 1 / 4, 11 / 16, 7 / 16],
      [3 / 4, 1 / 4, 1, 7 / 16],
      [0, 7 / 16, 1, 1 / 2],
      [0, 1 / 2, 143 / 512, 13 / 16],
      [144 / 512, 1 / 2, 1, 13 / 16],
      [0, 13 / 16, 1, 7 / 8],
    ],
  ],
  ["petal-tip-upper", [[0, 7 / 8, 1, 1]]],
  ["petal-basal-mark-upper", [[3 / 8, 1 / 8, 5 / 8, 7 / 32]]],
  ["petal-vein-upper", [[143 / 512, 1 / 2, 144 / 512, 13 / 16]]],
  ["petal-nectar-guide-upper", [[11 / 16, 1 / 4, 3 / 4, 7 / 16]]],
  ["petal-body-lower", [[0, 0, 1, 1]]],
  ["petaloid-sepal-upper", [[0, 0, 1, 1]]],
  ["calyx-upper", [[0, 0, 1, 1]]],
  ["stigma-none", [[0, 0, 1, 1]]],
  ["pollen-none", [[0, 0, 1, 1]]],
  ["leaf-upper", [[0, 0, 1, 1]]],
  ["leaf-lower", [[0, 0, 1, 1]]],
];

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RangeError("MAT-002: " + message);
}
function keys(input: object, allowed: string[], optional = false) {
  check(
    input &&
      Object.getPrototypeOf(input) === Object.prototype &&
      (optional || Object.keys(input).length === allowed.length) &&
      Reflect.ownKeys(input).every(
        (k) =>
          typeof k === "string" &&
          allowed.includes(k) &&
          Object.prototype.propertyIsEnumerable.call(input, k) &&
          "value" in Object.getOwnPropertyDescriptor(input, k)!,
      ),
    "unexpected or missing keys: " + allowed.join(", "),
  );
}
function integer(x: number, min: number, max: number) {
  check(Number.isSafeInteger(x) && x >= min && x <= max, "integer out of range");
}
function tuple(x: unknown, n: number): asserts x is number[] {
  check(Array.isArray(x) && x.length === n && Object.keys(x).length === n, "tuple length");
  for (let i = 0; i < n; i++) check(Object.hasOwn(x, i) && Number.isFinite(x[i]), "tuple value");
}
export function texelCenter(x: number, y: number, width: number, height: number) {
  integer(width, 1, MAX_AXIS);
  integer(height, 1, MAX_AXIS);
  integer(x, 0, width - 1);
  integer(y, 0, height - 1);
  return [(x + 0.5) / width, (y + 0.5) / height];
}

function probe(name: string, meaning: string, range: [number, number] = [0, 1], unit = "1"): Channel {
  const normal = name === "normalTS";
  return {
    name,
    meaning,
    components: normal ? ["X", "Y", "Z"] : ["value"],
    format: unit === "m" ? "float64-le" : "float32-le",
    encoding: "linear-data",
    unit,
    range,
    filter: "constant at all levels",
    source: "MAT-002 synthetic encoding probe only; not a tissue estimate",
  };
}
// Optional caller-authored transport tests, never inferred from unknown lc.tissue/1 fields.
const probeSpecs = [
  probe("normalTS", "unit tangent normal, +Y", [-1, 1]),
  probe("displacementMeters", "signed offset along +N, zero at reference surface", [-0.01, 0.01], "m"),
  probe("thicknessMeters", "path length, zero means no thickness", [0, 0.1], "m"),
  probe("opacity", "straight coverage, zero transparent"),
  probe("transmission", "transmission weight, not opacity"),
  probe("metallic", "dielectric = 0"),
  probe("sheen", "sheen weight"),
  probe("coat", "coat weight"),
  probe("ao", "ambient occlusion, 1 unoccluded"),
];
function normalize(input: Request) {
  keys(input, [
    "recipe",
    "surface",
    "seed",
    "width",
    "height",
    "extentMeters",
    "featureMeters",
    "intent",
    "srgb",
    "probes",
  ]);
  const { recipe, surface, seed, width, height, extentMeters, featureMeters, intent, srgb } = input;
  check(
    recipe === RECIPE && typeof surface === "string" && typeof srgb === "boolean",
    "recipe version, surface or derivative",
  );
  integer(seed, 0, 0xffffffff);
  integer(width, 1, MAX_AXIS);
  integer(height, 1, MAX_AXIS);
  tuple(extentMeters, 2);
  check(
    extentMeters.every((v) => v >= 1e-9 && v <= 1000) &&
      Number.isFinite(featureMeters) &&
      featureMeters >= 1e-9 &&
      featureMeters <= 1000,
    "reference scales in m",
  );
  check(intent === "reference" || intent === "preview", "output intent");
  const samplesPerFeature = intent === "reference" ? 4 : 2;
  const minimum = extentMeters.map((v) => Math.ceil((v * samplesPerFeature) / featureMeters));
  check(width >= minimum[0]! && height >= minimum[1]!, "resolution below requested feature sampling");
  keys(
    input.probes,
    probeSpecs.map((p) => p.name),
    true,
  );
  const probes: Record<string, Probe> = {};
  for (const {
    name,
    range: [lo, hi],
  } of probeSpecs) {
    if (!Object.hasOwn(input.probes, name)) continue;
    const value = input.probes[name]!;
    if (name === "normalTS") {
      tuple(value, 3);
      check(
        value.every((x) => x >= lo && x <= hi) && Math.abs(Math.hypot(...value) - 1) < 1e-7,
        "unit normal required",
      );
      // Canonical JSON has one zero; do not allow a -0 sign bit to change the byte digest.
      probes[name] = [value[0] + 0, value[1] + 0, value[2] + 0];
    } else {
      check(
        typeof value === "number" && Number.isFinite(value) && value >= lo && value <= hi,
        "invalid " + name,
      );
      probes[name] = value === 0 ? 0 : value;
    }
  }
  const request: Request = {
    recipe,
    surface,
    seed: seed + 0,
    width,
    height,
    extentMeters: [...extentMeters],
    featureMeters,
    intent,
    srgb,
    probes,
  };
  return {
    request,
    resolution: {
      samplesPerFeature,
      minimum,
      texelPitchMeters: [extentMeters[0] / width, extentMeters[1] / height],
    },
  };
}

function selectRegions(records: Tissue[], surface: string) {
  const byId = new Map(records.map((r) => [r.id, r]));
  check(records.length === layout.length && byId.size === layout.length, "invalid region inventory");
  const regions: Region[] = [];
  for (const [i, [name, rects]] of layout.entries()) {
    const record = byId.get(name);
    check(
      record &&
        record.coordinateFrame === "anatomical-organ-uv" &&
        typeof record.organId === "string" &&
        record.organId.length,
      "invalid MAT-001 record: " + name,
    );
    integer(record.seed, 0, Number.MAX_SAFE_INTEGER);
    if (record.role + "-" + record.side === surface)
      regions.push({ id: i + 1, record, rects: rects.map((r) => [...r]) });
  }
  check(regions.length > 0, "unknown anatomical surface");
  const first = regions[0]!.record;
  check(
    regions.every(({ record: r }) => r.organId === first.organId && r.seed === first.seed),
    "inconsistent organ seed",
  );
  return regions;
}
function descriptors(regions: Region[], srgb: boolean, probes: Record<string, Probe>) {
  const channels: Channel[] = [
    {
      name: "pigment",
      meaning: "side pigment proxy, D65",
      components: [...rgb],
      format: "float32-le",
      unit: "1",
      range: [0, 1],
      encoding: "linear-sRGB-D65",
      filter: "linear analytic box",
      source: "corresponding side RGB, else baseRGB; authored variation where known",
    },
    {
      name: "roughness",
      meaning: "perceptual roughness, not GGX alpha",
      components: ["value"],
      format: "float32-le",
      unit: "1",
      range: [0, 1],
      encoding: "linear-data",
      filter: "linear area",
      source: "roughness.perceptual",
    },
    {
      name: "regionId",
      meaning: "dominant anatomical region",
      components: ["id"],
      format: "uint16-le",
      unit: "id",
      range: [1, layout.length],
      encoding: "linear-data",
      filter: "nearest only; max stored coverage, lowest ID wins ties",
      source: "regions.id",
    },
  ];
  for (const { id, record } of regions)
    channels.push({
      name: "mask-" + id,
      meaning: "area fraction of " + record.id,
      components: ["coverage"],
      format: "float32-le",
      unit: "1",
      range: [0, 1],
      encoding: "linear-data",
      filter: "analytic rectangle coverage",
      source: "regions.rects",
    });
  if (srgb)
    channels.push({
      name: "pigmentSrgb",
      meaning: "optional display derivative only, D65",
      components: [...rgb],
      format: "unorm8",
      unit: "1",
      range: [0, 1],
      encoding: "sRGB",
      filter: "encode after each linear mip; decode before sampling",
      source: "pigment",
    });
  for (const p of probeSpecs)
    if (Object.hasOwn(probes, p.name))
      channels.push({ ...p, components: [...p.components], range: [...p.range] });
  return channels;
}

function seedHash(namespace: string) {
  let h = 2166136261;
  for (let i = 0; i < namespace.length; i++) h = Math.imul(h ^ namespace.charCodeAt(i), 16777619);
  return h >>> 0;
}
function lattice(seed: number, x: number, y: number) {
  let h = seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (((h ^ (h >>> 16)) >>> 0) / 0xffffffff) * 2 - 1;
}
function smooth(t: number) {
  return t * t * (3 - 2 * t);
}
function meanSmooth(a: number, b: number) {
  // Simpson is exact for the cubic, without subtracting nearly equal antiderivatives.
  return (smooth(a) + 4 * smooth((a + b) / 2) + smooth(b)) / 6;
}
function noiseMean(seed: number, f: number, u: number, v: number, endU: number, endV: number) {
  const x0 = u * f,
    y0 = v * f,
    x1 = endU * f,
    y1 = endV * f;
  let sum = 0;
  // Split the footprint at every lattice boundary, then integrate both separable weights.
  for (let j = Math.floor(y0); j < y1; j++) {
    const a = Math.max(j, y0),
      b = Math.min(j + 1, y1),
      wy = meanSmooth(a - j, b - j);
    for (let i = Math.floor(x0); i < x1; i++) {
      const c = Math.max(i, x0),
        d = Math.min(i + 1, x1),
        wx = meanSmooth(c - i, d - i);
      const lower = lattice(seed, i, j) * (1 - wx) + lattice(seed, i + 1, j) * wx;
      const upper = lattice(seed, i, j + 1) * (1 - wx) + lattice(seed, i + 1, j + 1) * wx;
      sum += (lower * (1 - wy) + upper * wy) * (d - c) * (b - a);
    }
  }
  return sum / ((x1 - x0) * (y1 - y0));
}
function properties({ record: r, rects, id }: Region) {
  const side = r.fields["sides." + r.side + "RGB"];
  const pigment = side?.state === "known" ? side : r.fields["pigment.baseRGB"]!;
  const roughness = r.fields["roughness.perceptual"]!;
  const amp = r.fields["pigment.variationAmplitude"]!,
    freq = r.fields["pigment.variationFrequency"]!;
  check(
    pigment.state === "known" &&
      Array.isArray(pigment.value) &&
      roughness.state === "known" &&
      typeof roughness.value === "number",
    "missing pigment or roughness",
  );
  // Recheck numeric, unit and encoding preconditions of the pure kernel too;
  // an unbounded directly supplied frequency must never enter the integration loop.
  tuple(pigment.value, 3);
  check(
    pigment.unit === "1" &&
      pigment.encoding === "linear-sRGB-D65" &&
      pigment.value.every((x) => x >= 0 && x <= 1),
    "invalid linear pigment",
  );
  check(
    roughness.unit === "1" &&
      roughness.encoding === "scalar" &&
      roughness.value >= 0 &&
      roughness.value <= 1,
    "invalid roughness",
  );
  const variation = amp.state === "known";
  check(variation === (freq.state === "known"), "incomplete variation");
  if (variation) {
    check(
      amp.unit === "1" &&
        amp.encoding === "scalar" &&
        typeof amp.value === "number" &&
        amp.value >= 0 &&
        amp.value <= 0.2,
      "invalid amplitude",
    );
    check(
      freq.unit === "cycles/organ-uv" &&
        freq.encoding === "scalar" &&
        typeof freq.value === "number" &&
        freq.value >= 0 &&
        freq.value <= 64,
      "invalid frequency",
    );
  }
  return {
    rects,
    id,
    rgb: pigment.value,
    roughness: roughness.value,
    amplitude: variation ? Number(amp.value) : 0,
    frequency: variation ? Number(freq.value) : 0,
  };
}
function srgbByte(linear: number) {
  return Math.round(255 * (linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055));
}

/** No filesystem, renderer, time or global random inputs. Each level owns fresh byte storage. */
export function evaluateTissue(
  input: Request,
  records: Tissue[],
  tile: Tile = { tileWidth: 128, tileHeight: 128 },
) {
  const { request, resolution } = normalize(input);
  keys(tile, ["tileWidth", "tileHeight"]);
  const { tileWidth, tileHeight } = tile;
  integer(tileWidth, 1, MAX_AXIS);
  integer(tileHeight, 1, MAX_AXIS);
  const regions = selectRegions(records, request.surface);
  const { organId, role, side, seed } = regions[0]!.record;
  const namespace = JSON.stringify([RECIPE, organId, role, side, seed]);
  // Distinct uint32 variants have distinct lattice keys within a fixed namespace.
  const hash = seedHash(namespace) ^ request.seed;
  const fields = regions.map(properties);
  const channels = descriptors(regions, request.srgb, request.probes);
  const stride = channels.reduce((n, c) => n + c.components.length * byteWidth[c.format], 0);
  const levels = [];
  let width = request.width,
    height = request.height,
    bytes = 0;
  for (;;) {
    bytes += width * height * stride;
    check(bytes <= MAX_BYTES, "mip chain exceeds 256 MiB output budget");
    levels.push({ width, height, mip: levels.length });
    if (width === 1 && height === 1) break;
    width = Math.max(1, Math.floor(width / 2));
    height = Math.max(1, Math.floor(height / 2));
  }
  const outputs = levels.map(({ width: w, height: h, mip }) => {
    const maps = new Map(
      channels.map((c) => [
        c.name,
        new DataView(new ArrayBuffer(w * h * c.components.length * byteWidth[c.format])),
      ]),
    );
    const pigment = maps.get("pigment")!,
      display = maps.get("pigmentSrgb");
    const roughness = maps.get("roughness")!,
      labels = maps.get("regionId")!;
    const layers = fields.map((f) => ({ ...f, mask: maps.get("mask-" + f.id)! }));
    const color = [0, 0, 0];
    function writePixel(x: number, y: number) {
      const i = y * w + x;
      // Exact boundaries of the footprint centred at ((x+.5)/w, (y+.5)/h).
      const u0 = x / w,
        u1 = (x + 1) / w,
        v0 = y / h,
        v1 = (y + 1) / h;
      const area = (u1 - u0) * (v1 - v0);
      let rough = 0,
        largest = -1,
        dominant = 0;
      color.fill(0);
      for (const f of layers) {
        let coverage = 0,
          variation = 0;
        for (const [a, b, c, d] of f.rects) {
          const l = Math.max(a, u0),
            r = Math.min(c, u1),
            t = Math.max(b, v0),
            s = Math.min(d, v1);
          if (l >= r || t >= s) continue;
          const fraction = ((r - l) * (s - t)) / area;
          coverage += fraction;
          if (f.frequency > 0)
            variation += fraction * f.amplitude * noiseMean(hash, f.frequency, l, t, r, s);
        }
        if (!coverage) continue;
        const stored = Math.fround(coverage);
        f.mask.setFloat32(4 * i, stored, true);
        if (stored > largest) {
          largest = stored;
          dominant = f.id;
        }
        rough += f.roughness * coverage;
        for (let k = 0; k < 3; k++) {
          const base = f.rgb[k]!;
          color[k] = color[k]! + base * coverage + Math.min(base, 1 - base) * variation;
        }
      }
      labels.setUint16(2 * i, dominant, true);
      roughness.setFloat32(4 * i, rough, true);
      for (let k = 0; k < 3; k++) {
        const linear = Math.fround(color[k]!);
        pigment.setFloat32(4 * (3 * i + k), linear, true);
        display?.setUint8(3 * i + k, srgbByte(linear));
      }
    }
    for (let ty = 0; ty < h; ty += tileHeight)
      for (let tx = 0; tx < w; tx += tileWidth) {
        for (let y = ty; y < Math.min(h, ty + tileHeight); y++)
          for (let x = tx; x < Math.min(w, tx + tileWidth); x++) writePixel(x, y);
      }
    for (const { name, format } of probeSpecs) {
      const out = maps.get(name);
      if (!out) continue;
      const p = request.probes[name]!;
      const values = Array.isArray(p) ? p : [p];
      for (let i = 0; i < w * h * values.length; i++) {
        const v = values[i % values.length]!;
        if (format === "float64-le") out.setFloat64(8 * i, v, true);
        else out.setFloat32(4 * i, v, true);
      }
    }
    return { width: w, height: h, mip, maps };
  });
  return { request, resolution, regions, channels, namespace, outputs };
}
