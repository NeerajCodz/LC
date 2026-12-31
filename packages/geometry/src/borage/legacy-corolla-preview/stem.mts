import {
  buildOrganicTube,
  type TubeMesh,
  type TubeOptions,
} from "../../organic-tube/index.mjs";
import { buildFrozenBorageHair } from "../../organic-tube/validate.mjs";
import type { Point } from "./samples.mjs";
import type { BoragePreviewQuality } from "./shell.mjs";

const stemLength = 1.72;
const stemRadius = 0.032;
const hairCount = { overview: 6, low: 16, medium: 28, high: 48, ultra: 72 };

// Frozen borageStemHairs uses three Mulberry32 draws per row, including repeats.
function hairRandom() {
  let seed = 6421;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pointAt(buffer: Float32Array, vertex: number): Point {
  const k = 3 * vertex;
  return [buffer[k], buffer[k + 1], buffer[k + 2]];
}

/**
 * Frozen Borage shoot and bristles at full growth, with no wind or motion.
 * Buffers are owned per call. Parts share Float32 views of the packed arrays;
 * their indices are part-local, while the packed index uses vertex offsets.
 * Construction and active-rest channels alias wherever the Float32 bytes agree.
 * Rooted placement uses the same rest buffers under the original parent-group
 * translation; only the anchors are also given in that space. These are legacy
 * authored coordinates, not physical units or the caller's plant transform.
 */
export function evaluateBorageStemPreview(quality: BoragePreviewQuality) {
  if (typeof quality !== "string" || !Object.hasOwn(hairCount, quality)) {
    throw new RangeError("Unsupported Borage preview quality");
  }
  const low = quality === "overview" || quality === "low";
  const stemSource = {
    organId: "borage-preview:stem",
    points: [
      [0, -stemLength, 0],
      [0.025, -stemLength * 0.55, 0],
      [0, 0, 0],
    ],
    radius: stemRadius * 1.2,
    endRadius: stemRadius,
    color: "#6b8b4d",
    tipColor: "#6b8b4d",
    grain: 0.05,
    segments: low ? 40 : 80,
    sides: low ? 10 : 18,
  } as const satisfies TubeOptions;
  // The undyed hair carrier has the same positions and construction normals.
  const stemTube = buildOrganicTube(stemSource);
  const hairSegments = low ? 22 : 44;
  const hairSides = low ? 6 : 10;
  const count = hairCount[quality];
  const hairRingVertices = (hairSegments + 1) * hairSides;
  const vertices = stemTube.metadata.vertices + count * (hairRingVertices + 2);
  const constructionPosition = new Float32Array(3 * vertices);
  const constructionNormal = new Float32Array(3 * vertices);
  const color = new Float32Array(3 * vertices);
  const index = new Uint16Array(
    stemTube.index.length + count * 6 * hairRingVertices,
  );
  let position = constructionPosition;
  let normal = constructionNormal;
  let nextVertex = 0;
  let nextIndex = 0;

  // Frozen joinOrgans concatenates the stem and each hair without welding.
  function append<T extends TubeOptions>(source: T, tube: TubeMesh) {
    const vertexOffset = nextVertex;
    const indexOffset = nextIndex;
    const start = 3 * vertexOffset;
    const end = start + tube.position.length;
    constructionPosition.set(tube.position, start);
    constructionNormal.set(tube.normal, start);
    color.set(tube.color, start);
    for (let i = 0; i < tube.index.length; i++)
      index[indexOffset + i] = vertexOffset + tube.index[i];
    nextVertex += tube.metadata.vertices;
    nextIndex += tube.index.length;
    const packedPosition = constructionPosition.subarray(start, end);
    const packedNormal = constructionNormal.subarray(start, end);
    return {
      source,
      metadata: tube.metadata,
      frames: tube.frames,
      vertexOffset,
      indexOffset,
      constructionPosition: packedPosition,
      constructionNormal: packedNormal,
      position: packedPosition,
      normal: packedNormal,
      color: color.subarray(start, end),
      index: tube.index,
    };
  }

  const stem = append(stemSource, stemTube);
  const random = hairRandom();
  const hairs = Array.from({ length: count }, (_, sourceHairOrdinal) => {
    const ring = Math.floor(stemSource.segments * (0.1 + random() * 0.85));
    const rootVertex =
      ring * stemSource.sides + Math.floor(random() * stemSource.sides);
    const root = pointAt(stem.constructionPosition, rootVertex);
    const k = 3 * rootVertex;
    const nx = stem.constructionNormal[k];
    const ny = stem.constructionNormal[k + 1];
    const nz = stem.constructionNormal[k + 2];
    // Three's descriptor uses Vector3.normalize(), not the active frame's hypot.
    const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    const reach = 0.022 + random() * 0.014;
    const tip: Point = [
      root[0] + nx * inv * reach,
      root[1] + ny * inv * reach + 0.004,
      root[2] + nz * inv * reach,
    ];
    const source = {
      organId: `borage-preview:stem-hair:${sourceHairOrdinal}`,
      points: [root, tip],
      radius: 0.0015,
      endRadius: 0.00025,
      color: "#c5cfb0",
      tipColor: "#eef2df",
      grain: 0.06,
      segments: hairSegments,
      sides: hairSides,
    } as const satisfies TubeOptions;
    return Object.assign(append(source, buildFrozenBorageHair(source)), {
      rootVertex,
      sourceHairOrdinal,
    });
  });

  function writeRest(part: ReturnType<typeof append>) {
    const start = 3 * part.vertexOffset;
    const end = start + part.constructionPosition.length;
    let moved = false;
    let normalized = false;
    for (let k = start; k < end; k += 3) {
      // BotanicalStem still writes Float32 positions at growth=1, motion=0.
      // The subtract/add round trip is observable near the head datum.
      const x = constructionPosition[k] + 0;
      const y = Math.fround(
        -stemLength + (constructionPosition[k + 1] + stemLength),
      );
      const z = constructionPosition[k + 2] + 0;
      if (
        !Object.is(x, constructionPosition[k]) ||
        !Object.is(y, constructionPosition[k + 1]) ||
        !Object.is(z, constructionPosition[k + 2])
      ) {
        if (position === constructionPosition)
          position = constructionPosition.slice();
        position[k] = x;
        position[k + 1] = y;
        position[k + 2] = z;
        moved = true;
      }

      const nx = constructionNormal[k];
      const nz = constructionNormal[k + 2];
      // The neutral bend correction is zero but retains IEEE-754 zero signs.
      const ny = constructionNormal[k + 1] - (nx * 0 + nz * 0);
      const inv = 1 / Math.hypot(nx, ny, nz);
      const rx = Math.fround(nx * inv);
      const ry = Math.fround(ny * inv);
      const rz = Math.fround(nz * inv);
      if (
        !Object.is(rx, nx) ||
        !Object.is(ry, constructionNormal[k + 1]) ||
        !Object.is(rz, nz)
      ) {
        if (normal === constructionNormal) normal = constructionNormal.slice();
        normal[k] = rx;
        normal[k + 1] = ry;
        normal[k + 2] = rz;
        normalized = true;
      }
    }
    if (moved) part.position = position.subarray(start, end);
    if (normalized) part.normal = normal.subarray(start, end);
  }
  writeRest(stem);
  for (const hair of hairs) writeRest(hair);

  const anchors = {
    root: stemSource.points[0],
    // Cyme insertion, not the framing/proxy center or the sampled tip cap.
    head: stemSource.points[2],
    baseCap: pointAt(stem.position, stem.metadata.vertices - 2),
    tipCap: pointAt(stem.position, stem.metadata.vertices - 1),
  };
  const translation: Point = [0, stemLength, 0];
  const lift = ([x, y, z]: Point): Point => [x, y + translation[1], z];
  return {
    quality,
    coordinateSpace: "borage-head-local" as const,
    units: "legacy-authored-units-unresolved" as const,
    constructionPosition,
    constructionNormal,
    position,
    normal,
    color,
    index,
    stem,
    hairs,
    anchors,
    rooted: {
      coordinateSpace: "borage-rooted-rest" as const,
      translation,
      anchors: {
        root: lift(anchors.root),
        head: lift(anchors.head),
        baseCap: lift(anchors.baseCap),
        tipCap: lift(anchors.tipCap),
      },
    },
  };
}
