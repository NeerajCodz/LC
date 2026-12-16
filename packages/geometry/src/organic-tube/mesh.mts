import { type Point, transport } from "./transport.mjs";

/** Trusted sampler input. Colors are sRGB #RRGGBB, roll is in radians. */
export type TubeOptions = {
  organId: string;
  points: readonly Point[];
  radius: number;
  endRadius?: number;
  flatten?: number;
  sectionRoll?: number;
  grain?: number;
  segments?: number;
  sides?: number;
  color?: string;
  tipColor?: string;
};

export function dimensions(organId: string, segments: number, sides: number) {
  if (
    typeof organId !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(organId)
  )
    throw new RangeError("tube organId: expected stable identifier");
  const meshId = organId + "/tube";
  if (!Number.isInteger(segments) || segments < 1 || segments > 4096)
    throw new RangeError(meshId + " segments: expected integer 1–4096");
  if (!Number.isInteger(sides) || sides < 3 || sides > 512)
    throw new RangeError(meshId + " sides: expected integer 3–512");
  const ringVertices = (segments + 1) * sides;
  const vertices = ringVertices + 2;
  if (vertices > 131072)
    throw new RangeError(meshId + " vertex budget exceeded");
  // 0xffff is reserved for primitive restart even though the mesh is indexed triangles.
  return {
    meshId,
    ringVertices,
    vertices,
    Index: vertices > 65535 ? Uint32Array : Uint16Array,
  };
}

export function metadataFor(organId: string, segments: number, sides: number) {
  const { meshId, vertices, Index } = dimensions(organId, segments, sides);
  return {
    meshId,
    organId,
    segments,
    sides,
    vertices,
    layout: "organic-tube/v1",
    axes: "right-handed +Y up +Z front",
    units: "legacy-unmeasured",
    sourceUnitScale: null,
    legacyToSI: null,
    sourceToLocalColumnMajor: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    attributes:
      "position:f32x3 normal:f32x3 color:linear-srgb-f32x3; owned per vertex",
    frameLayout: "center tangent normal binormal; f64x12 per ring",
    indices: Index === Uint16Array ? "u16" : "u32",
    winding: "outward CCW; ring-major, welded wrap, start and end fans",
    normalPolicy:
      "area-weighted; indexed Float32 accumulation, then normalized",
  } as const;
}

export type TubeSurface = {
  readonly metadata: ReturnType<typeof metadataFor>;
  readonly frames: Float64Array;
  readonly position: Float32Array;
  readonly color: Float32Array;
  readonly index: Uint16Array | Uint32Array;
};
export type TubeMesh = TubeSurface & { readonly normal: Float32Array };

// The side wall is an S by K grid with a welded circumferential seam.
// The only non-ring vertices are the two fan centers, in base-to-tip order.
export function tubeIndices(
  segments: number,
  sides: number,
  Index: Uint16ArrayConstructor | Uint32ArrayConstructor,
) {
  const wall = segments * sides;
  const centers = wall + sides;
  const out = new Index(6 * centers);
  for (let a = 0; a < wall; a++) {
    const b = (a + 1) % sides === 0 ? a + 1 - sides : a + 1;
    const offset = 6 * a;
    out[offset] = a;
    out[offset + 1] = b;
    out[offset + 2] = b + sides;
    out[offset + 3] = a;
    out[offset + 4] = b + sides;
    out[offset + 5] = a + sides;
  }
  for (let j = 0; j < sides; j++) {
    const next = (j + 1) % sides;
    out.set([centers, next, j], 6 * wall + 3 * j);
    out.set([centers + 1, wall + j, wall + next], 6 * wall + 3 * (sides + j));
  }
  return out;
}

function rgb(value: string, label: string): Point {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value))
    throw new RangeError(label + ": expected #RRGGBB");
  const decode = (start: number) => {
    const v = parseInt(value.slice(start, start + 2), 16) / 255;
    // Retain the reference transfer-function rounding, including 10/255.
    return v < 0.04045
      ? v * 0.0773993808
      : Math.pow(v * 0.9478672986 + 0.0521327014, 2.4);
  };
  return [decode(1), decode(3), decode(5)];
}

export function sampleTube(options: TubeOptions): TubeSurface {
  const {
    organId,
    segments = 28,
    sides = 10,
    radius,
    flatten = 1,
    sectionRoll = 0,
    grain = 0,
    color = "#e8bd41",
    tipColor = color,
  } = options;
  const { meshId, vertices, ringVertices, Index } = dimensions(
    organId,
    segments,
    sides,
  );
  const endRadius =
    options.endRadius === undefined ? radius * 0.6 : options.endRadius;
  for (const [name, value] of Object.entries({
    radius,
    endRadius,
    flatten,
    sectionRoll,
    grain,
  })) {
    if (
      !Number.isFinite(value) ||
      (name === "grain"
        ? Math.abs(value) >= 1
        : name !== "sectionRoll" && value <= 0)
    )
      throw new RangeError(
        meshId + " " + name + ": unsupported tube parameter",
      );
  }
  const from = rgb(color, meshId + " color"),
    to = rgb(tipColor, meshId + " tipColor");
  const frames = transport(options.points, segments, sectionRoll, meshId);
  const position = new Float32Array(3 * vertices),
    rgbBuffer = new Float32Array(3 * vertices);
  for (let ring = 0; ring <= segments; ring++) {
    const t = ring / segments;
    const falloff = Math.max(0.018, Math.sin(t * Math.PI)) ** 0.24;
    const thickness = (radius + (endRadius - radius) * t) * falloff;
    const offset = ring * 12;
    for (let side = 0; side < sides; side++) {
      const phase = (side / sides) * Math.PI * 2;
      const detail =
        1 +
        grain *
          Math.sin(9.17 * ring + 4.83 * side) *
          Math.sin(2.3 * ring - 8.3 * side);
      const alongN = Math.cos(phase) * thickness * detail;
      const alongB = Math.sin(phase) * thickness * flatten * detail;
      const illumination = 0.95 + 0.05 * Math.sin(2 * phase + 12 * t);
      const p = 3 * (ring * sides + side);
      for (const k of [0, 1, 2] as const) {
        position[p + k] =
          frames[offset + k]! +
          frames[offset + 6 + k]! * alongN +
          frames[offset + 9 + k]! * alongB;
        rgbBuffer[p + k] = (from[k] + (to[k] - from[k]) * t) * illumination;
      }
    }
  }
  position.set(frames.subarray(0, 3), 3 * ringVertices);
  position.set(
    frames.subarray(12 * segments, 12 * segments + 3),
    3 * (ringVertices + 1),
  );
  rgbBuffer.set(from, 3 * ringVertices);
  rgbBuffer.set(to, 3 * (ringVertices + 1));
  return {
    metadata: metadataFor(organId, segments, sides),
    position,
    frames,
    color: rgbBuffer,
    index: tubeIndices(segments, sides, Index),
  };
}
