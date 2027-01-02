import {
  dimensions,
  metadataFor,
  sampleTube,
  tubeIndices,
  type TubeMesh,
  type TubeOptions,
  type TubeSurface,
} from "./mesh.mjs";
import { cross, delta, dot, type Point } from "./transport.mjs";

function triple(data: Float32Array | Float64Array, base: number): Point {
  // All calls follow exact view-length and vertex-range validation.
  return [data[base]!, data[base + 1]!, data[base + 2]!];
}

const strictFrameTolerance = 1e-10;

function assertFrames(
  { frames, metadata, position }: TubeSurface,
  tangentNormalTolerance: number,
) {
  const { segments, meshId } = metadata;
  for (let i = 0; i <= segments; i++) {
    const p = i * 12,
      t = triple(frames, p + 3),
      n = triple(frames, p + 6),
      b = triple(frames, p + 9);
    const right = cross(t, n);
    if (
      [t, n, b].some((v) => Math.abs(dot(v, v) - 1) > strictFrameTolerance) ||
      Math.abs(dot(t, n)) > tangentNormalTolerance ||
      Math.abs(dot(t, b)) > strictFrameTolerance ||
      Math.abs(dot(n, b)) > strictFrameTolerance ||
      right.some((x, j) => Math.abs(x - b[j]!) > strictFrameTolerance)
    )
      throw new RangeError(
        meshId + " frames[" + i + "]: require right-handed orthonormal section",
      );
    // The frame must actually own this ring. Orthonormality alone accepts
    // a perfectly valid basis facing 180 degrees away from sample zero.
    const center = triple(frames, p);
    for (let j = 0; j < metadata.sides; j++) {
      const offset = 3 * (i * metadata.sides + j);
      const xyz = triple(position, offset);
      const radial: Point = [
        xyz[0] - center[0],
        xyz[1] - center[1],
        xyz[2] - center[2],
      ];
      // Four binary32 roundoff units at the largest coordinate magnitude.
      const bound =
        4 *
        2 ** -23 *
        Math.max(
          2 ** -126,
          Math.abs(xyz[0]),
          Math.abs(xyz[1]),
          Math.abs(xyz[2]),
          Math.abs(center[0]),
          Math.abs(center[1]),
          Math.abs(center[2]),
        );
      if (
        Math.abs(dot(radial, t)) > bound ||
        (j === 0 && (dot(radial, n) <= 0 || Math.abs(dot(radial, b)) > bound))
      )
        throw new RangeError(
          meshId +
            " frames[" +
            i +
            "]: section disagrees with position[" +
            offset +
            "]",
        );
    }
  }
}

function checkLayout(
  mesh: TubeSurface,
  tangentNormalTolerance: number,
  normal?: Float32Array,
) {
  const { metadata: m } = mesh;
  const { organId, segments, sides } = m;
  const { meshId, vertices, Index, ringVertices } = dimensions(
    organId,
    segments,
    sides,
  );
  const expected = metadataFor(organId, segments, sides);
  const keys = Object.keys(expected) as Array<keyof typeof expected>;
  if (
    Object.keys(m).length !== keys.length ||
    keys.some(
      (k) => m[k] !== expected[k] && k !== "sourceToLocalColumnMajor",
    ) ||
    !Array.isArray(m.sourceToLocalColumnMajor) ||
    m.sourceToLocalColumnMajor.length !== 16 ||
    expected.sourceToLocalColumnMajor.some(
      (x, i) => x !== m.sourceToLocalColumnMajor[i],
    )
  )
    throw new RangeError(
      meshId + " metadata: unknown source transform, ownership or layout",
    );
  const buffers = new Set<ArrayBufferLike>();
  const check = (
    name: string,
    view: Float32Array | Float64Array | Uint16Array | Uint32Array,
    ctor:
      | typeof Float32Array
      | typeof Float64Array
      | typeof Uint16Array
      | typeof Uint32Array,
    size: number,
  ) => {
    if (
      !ArrayBuffer.isView(view) ||
      view.constructor !== ctor ||
      view.length !== size ||
      view.byteOffset !== 0 ||
      view.byteLength !== view.buffer.byteLength ||
      !(view.buffer instanceof ArrayBuffer) ||
      buffers.has(view.buffer) ||
      ("resizable" in view.buffer && view.buffer.resizable)
    )
      throw new RangeError(
        meshId + " " + name + ": wrong precision, count or buffer ownership",
      );
    buffers.add(view.buffer);
    for (let i = 0; i < view.length; i++) {
      if (
        !Number.isFinite(view[i]) ||
        (name === "color" && (view[i]! < 0 || view[i]! > 1))
      )
        throw new RangeError(
          meshId + " " + name + "[" + i + "]: invalid sample",
        );
    }
  };
  check("frames", mesh.frames, Float64Array, 12 * (segments + 1));
  check("position", mesh.position, Float32Array, 3 * vertices);
  check("color", mesh.color, Float32Array, 3 * vertices);
  check("index", mesh.index, Index, 6 * ringVertices);
  if (normal !== undefined) check("normal", normal, Float32Array, 3 * vertices);
  assertFrames(mesh, tangentNormalTolerance);
  for (let i = 0; i < 6; i++) {
    const p = ringVertices * 3 + i;
    if (
      mesh.position[p] !==
      Math.fround(mesh.frames[(i < 3 ? 0 : segments * 12) + (i % 3)]!)
    )
      throw new RangeError(
        meshId + " position[" + p + "]: cap center does not match endpoint",
      );
  }
}

// This exact face ordering fixes both cap fans, every diagonal and every
// paired half-edge at the seam. A topologically equivalent reorder is not a
// valid correspondence: Float32 sums depend on face order.
function assertIndex(mesh: TubeSurface) {
  const { organId, segments, sides } = mesh.metadata;
  const { meshId, Index } = dimensions(organId, segments, sides);
  const expected = tubeIndices(segments, sides, Index);
  for (let i = 0; i < expected.length; i++)
    if (mesh.index[i] !== expected[i])
      throw new RangeError(
        meshId + " index[" + i + "]: outside canonical wall/cap topology",
      );
}

// Check local orientation in the evaluated Float32 surface, not just the
// analytical chart. This is not a global self-contact or anatomy certificate.
function accumulateIndexedNormals(mesh: TubeSurface) {
  const {
    position: p,
    frames,
    index,
    metadata: { segments, sides, meshId },
  } = mesh;
  const sum = new Float32Array(p.length);
  const wall = segments * sides * 6;
  for (let i = 0; i < index.length; i += 3) {
    const a = 3 * index[i]!,
      b = 3 * index[i + 1]!,
      c = 3 * index[i + 2]!;
    const origin = triple(p, b);
    const face = cross(
      delta(triple(p, c), origin),
      delta(triple(p, a), origin),
    );
    let outward = 0;
    if (i < wall) {
      for (const v of [a, b, c]) {
        const anchor = 12 * Math.floor(v / (3 * sides));
        for (const k of [0, 1, 2] as const)
          outward += (p[v + k]! - frames[anchor + k]!) * face[k];
      }
    } else {
      const end = i >= wall + 3 * sides;
      outward =
        (end ? 1 : -1) *
        dot(face, triple(frames, (end ? segments * 12 : 0) + 3));
    }
    if (!Number.isFinite(outward) || outward <= 0)
      throw new RangeError(
        meshId +
          " position[" +
          a +
          "]: degenerate or inverted triangle " +
          i / 3,
      );
    // One rounding per indexed face contribution, never a binary64 total
    // rounded after summation. Cap and wall vertices intentionally share rims.
    for (const v of [a, b, c])
      for (const k of [0, 1, 2] as const) sum[v + k] = sum[v + k]! + face[k];
  }
  for (let i = 0; i < sum.length; i += 3) {
    const v = triple(sum, i);
    const length = Math.sqrt(dot(v, v));
    if (!(length > 0) || !Number.isFinite(length))
      throw new RangeError(
        meshId + " normal[" + i + "]: collapsed or non-finite face sum",
      );
    const inverse = 1 / length;
    for (let k = 0; k < 3; k++) sum[i + k] = sum[i + k]! * inverse;
  }
  return sum;
}

export function evaluatedNormals(mesh: TubeSurface, prior?: Float32Array) {
  checkLayout(mesh, strictFrameTolerance, prior);
  if (prior !== undefined) assertIndex(mesh);
  return accumulateIndexedNormals(mesh);
}

/** Internal construction for authored frozen Borage bristles, not strict tube admission. */
export function buildFrozenBorageHair(
  options: TubeOptions & {
    readonly points: readonly [Point, Point];
    readonly flatten?: never;
    readonly sectionRoll?: never;
  },
): TubeMesh {
  if (
    !Array.isArray(options.points) ||
    options.points.length !== 2 ||
    options.flatten !== undefined ||
    options.sectionRoll !== undefined
  )
    throw new RangeError(
      options.organId + "/tube: frozen Borage hair requires two controls and an unrolled circular section",
    );

  // The legacy transport can tip N toward T when acos magnifies roundoff
  // on an almost parallel tangent turn. Across the frozen hairs, |T·N|
  // reaches 9.12e-8; only that term gets one binary32 epsilon. Retain the
  // sampled frames, and use the sampler's canonical welded walls and fans.
  const sampled = sampleTube(options);
  checkLayout(sampled, 2 ** -23);
  return { ...sampled, normal: accumulateIndexedNormals(sampled) };
}

/** Validate a trusted, sampled tube after hand-off. Reject rather than repair. */
export function assertOrganicTube(mesh: TubeMesh): void {
  const id = mesh.metadata.meshId;
  if (
    Object.keys(mesh).length !== 6 ||
    !["metadata", "position", "color", "normal", "index", "frames"].every((k) =>
      Object.hasOwn(mesh, k),
    ) ||
    mesh.normal === undefined
  )
    throw new RangeError(id + " layout: unexpected or missing attribute");
  const normals = evaluatedNormals(mesh, mesh.normal);
  for (let i = 0; i < normals.length; i++)
    if (!Object.is(mesh.normal[i], normals[i]))
      throw new RangeError(
        id + " normal[" + i + "]: inconsistent with evaluated positions",
      );
}
