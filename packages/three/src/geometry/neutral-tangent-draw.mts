import { BufferAttribute, type BufferGeometry, type Matrix4 } from "three";
import { recomputeCornerTangents } from "../../../geometry/src/uv-tangents/index.mjs";
import { toRoleGroupedNeutralBufferGeometry } from "./neutral-material-groups.mjs";

type NeutralMesh = Parameters<typeof toRoleGroupedNeutralBufferGeometry>[0];
type RoleOptions = Parameters<typeof toRoleGroupedNeutralBufferGeometry>[1];
type Index = NeutralMesh["index"];
type Sample = Readonly<{
  bloom: number;
  cornerUV?: Readonly<{ index: Index; uv: Float32Array }>;
}>;

const viewFields = ["buffer", "length", "byteLength", "byteOffset"] as const;

function dataRecord(value: unknown, keys: readonly string[], label: string) {
  if (
    !value ||
    typeof value !== "object" ||
    (Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null)
  )
    throw new RangeError(
      `neutral tangent draw ${label}: expected a plain record`,
    );
  for (const key of Reflect.ownKeys(value)) {
    const field = Object.getOwnPropertyDescriptor(value, key)!;
    if (typeof key !== "string" || !keys.includes(key) || !("value" in field))
      throw new RangeError(
        `neutral tangent draw ${label}: unexpected field or accessor`,
      );
  }
}

function validateChart(
  chart: NonNullable<Sample["cornerUV"]>,
  mesh: NeutralMesh,
) {
  if (!Object.hasOwn(chart, "index") || chart.index !== mesh.index)
    throw new RangeError(
      "neutral tangent draw cornerUV.index: expected the neutral source index view",
    );
  const uv = Object.hasOwn(chart, "uv") ? chart.uv : undefined;
  if (
    !ArrayBuffer.isView(uv) ||
    !(uv instanceof Float32Array) ||
    Object.getPrototypeOf(uv) !== Float32Array.prototype ||
    viewFields.some((key) => Object.hasOwn(uv, key)) ||
    !(uv.buffer instanceof ArrayBuffer) ||
    ("resizable" in uv.buffer && uv.buffer.resizable) ||
    uv.length !== 2 * mesh.index.length ||
    uv.byteOffset !== 0 ||
    uv.byteLength !== uv.buffer.byteLength
  )
    throw new RangeError(
      "neutral tangent draw cornerUV.uv: expected packed Float32 pairs per source index corner",
    );
  return uv;
}

function floats(geometry: BufferGeometry, name: string) {
  // The exact role-grouped converter supplies packed, owned Float32 channels.
  return geometry.getAttribute(name).array as Float32Array;
}

function selectPose(geometry: BufferGeometry, bloom: number, id: string) {
  const closedPosition = geometry.morphAttributes.position?.[0];
  const closedNormal = geometry.morphAttributes.normal?.[0];
  const towardClosed = 1 - bloom;
  if (closedPosition && bloom === 0) {
    geometry.setAttribute("position", closedPosition);
    geometry.setAttribute("normal", closedNormal!);
  } else if (closedPosition && bloom < 1) {
    const position = floats(geometry, "position");
    const target = closedPosition.array;
    for (let i = 0; i < position.length; i++)
      position[i] = bloom * position[i]! + towardClosed * target[i]!;
  }

  // The affine transfer preserves inverse-transpose magnitudes at each end.
  // Blend those unnormalized endpoints first, then normalize the sample.
  const normal = floats(geometry, "normal");
  const target = bloom > 0 && bloom < 1 ? closedNormal?.array : undefined;
  for (let i = 0; i < normal.length; i += 3) {
    let x = normal[i]!,
      y = normal[i + 1]!,
      z = normal[i + 2]!;
    if (target) {
      x = bloom * x + towardClosed * target[i]!;
      y = bloom * y + towardClosed * target[i + 1]!;
      z = bloom * z + towardClosed * target[i + 2]!;
    }
    const length = Math.hypot(x, y, z);
    if (length === 0)
      throw new RangeError(
        `${id} bloom ${bloom} normal[${i / 3}]: undefined sample direction`,
      );
    normal[i] = x / length;
    normal[i + 1] = y / length;
    normal[i + 2] = z / length;
  }
  geometry.morphAttributes = {};
}

function tangentsOf(geometry: BufferGeometry, index: Index) {
  return recomputeCornerTangents({
    position: floats(geometry, "position"),
    normal: floats(geometry, "normal"),
    uv: floats(geometry, "uv"),
    index,
  });
}

function authoredTangents(
  geometry: BufferGeometry,
  chart: Float32Array,
  corners: number,
  reflected: boolean,
) {
  const uv = new Float32Array(chart);
  if (reflected) {
    for (let i = 2; i < uv.length; i += 6) {
      uv[i] = chart[i + 2]!;
      uv[i + 1] = chart[i + 3]!;
      uv[i + 2] = chart[i]!;
      uv[i + 3] = chart[i + 1]!;
    }
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2, false));
  const identity =
    corners <= 0xffff ? new Uint16Array(corners) : new Uint32Array(corners);
  for (let i = 0; i < corners; i++) identity[i] = i;
  return tangentsOf(geometry, identity);
}

/**
 * Opt-in non-indexed draw at one explicit bloom in [0, 1] (0 = closed/folded,
 * 1 = open). Absolute endpoints are sampled, not exposed as morph targets;
 * the result says nothing about animated tangents or MikkTSpace compatibility.
 * `cornerUV`, if supplied, replaces the vertex UVs with authored Float32 pairs
 * in the bound neutral index's original order. Bloom has no effect for a
 * sampler with no closed pose. Nothing unwraps, welds, smooths, or repairs a
 * chart; missing and ill-conditioned charts throw.
 *
 * Each draw vertex is one post-transform index corner. Material group starts
 * and counts retain those same units, and `sourceVertex` maps each draw vertex
 * back to the neutral vertex. The returned owned buffers use 64 bytes per
 * corner (at most 96 MiB under the role bridge's triangle cap). In addition to
 * grouped conversion, authored corner charts need at most four temporary bytes
 * per corner for the kernel index; the ordinary vertex-UV path reuses the
 * grouped index. This is a draw representation, not neutral topology.
 */
export function toRoleGroupedNeutralTangentBufferGeometry(
  mesh: NeutralMesh,
  options: RoleOptions,
  sample: Sample,
  transform?: Matrix4,
) {
  dataRecord(sample, ["bloom", "cornerUV"], "sample");
  const bloom = Object.hasOwn(sample, "bloom") ? sample.bloom : NaN;
  if (!Number.isFinite(bloom) || bloom < 0 || bloom > 1)
    throw new RangeError(
      "neutral tangent draw bloom: expected a finite sample in [0, 1]",
    );
  const cornerUV = Object.hasOwn(sample, "cornerUV")
    ? sample.cornerUV
    : undefined;
  if (cornerUV !== undefined) dataRecord(cornerUV, ["index", "uv"], "cornerUV");

  const { geometry: grouped, sourceVertex: groupedSource } =
    toRoleGroupedNeutralBufferGeometry(mesh, options, transform);
  const chart =
    cornerUV === undefined ? undefined : validateChart(cornerUV, mesh);
  const id = mesh.metadata.meshId;
  if (!chart && !grouped.hasAttribute("uv"))
    throw new RangeError(
      `${id} uv: a static tangent draw requires an authored UV chart`,
    );
  selectPose(grouped, bloom, id);

  const index = grouped.getIndex()!.array as Index;
  const tangent = chart ? undefined : tangentsOf(grouped, index);
  if (chart) grouped.deleteAttribute("uv");
  const geometry = grouped.toNonIndexed();
  const sourceVertex = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++)
    sourceVertex[i] = groupedSource[index[i]!]!;
  // The role bridge has proven canonical triangles and only swaps B/C for
  // reflection. Read that swap from its actual corner mapping, not the matrix.
  const reflected = sourceVertex[1] !== mesh.index[1];
  geometry.setAttribute(
    "tangent",
    new BufferAttribute(
      tangent ?? authoredTangents(geometry, chart!, index.length, reflected),
      4,
      false,
    ),
  );
  return { geometry, sourceVertex };
}
