import { BufferAttribute, BufferGeometry, type Matrix4 } from "three";
import {
  assertOrganicTube,
  type TubeMesh,
} from "../../../geometry/src/organic-tube/index.mjs";
import {
  validateParametricShell,
  type ParametricShell,
} from "../../../geometry/src/parametric-shell/index.mjs";
import {
  assertPetal,
  type Petal,
} from "../../../geometry/src/sealed-petal/index.mjs";
import {
  checkTangentCorners,
  fixedFloat32Length,
  fixedFloat64Length,
  recomputeCornerTangents,
} from "../../../geometry/src/uv-tangents/index.mjs";
import {
  captureNeutralAffineFrame,
  sampleCapturedNeutralStaticDraw,
} from "./neutral-static-sample.mjs";

type NeutralMesh = TubeMesh | ParametricShell | Petal;
type DrawOptions = {
  bloom: number;
  chart: { index: Uint16Array | Uint32Array; uv: Float32Array };
  slots: Readonly<Record<string, number>>;
  materialCount: number;
  transform?: Matrix4;
};
type Fail = (field: string, reason: string) => never;

const drawFields = ["bloom", "chart", "slots", "materialCount"];
const chartFields = ["index", "uv"];
const sourceSamples = ["position", "normal", "color"];
const petalSamples = ["uv", "foldedPosition", "foldedNormal"];
const shellSamples = ["uv", "closedPosition", "closedNormal"];
const tubeRoles = ["wall", "baseCap", "tipCap"] as const;
const skinRoles = ["front", "back", "rim"] as const;
const maxMaterialSlots = 65_536;

// Capture only the data references, not the source views. Both the producer
// validator and the draw must read the same attributes, even if handed a Proxy.
function snapshotData<T extends object>(
  input: T,
  field: string,
  fail: Fail,
  required?: readonly string[],
  optional?: string,
): T {
  if (
    !input ||
    typeof input !== "object" ||
    Object.getPrototypeOf(input) !== Object.prototype
  )
    fail(field, "expected a plain data record");
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const keys = Reflect.ownKeys(descriptors);
  if (
    required &&
    (!required.every((key) => Object.hasOwn(descriptors, key)) ||
      keys.some(
        (key) =>
          typeof key !== "string" ||
          (!required.includes(key) && key !== optional),
      ))
  )
    fail(
      field,
      "expected own data fields: " +
        required.join(", ") +
        (optional === undefined ? "" : ` (optional ${optional})`),
    );
  for (const key of keys) {
    const property = Reflect.get(descriptors, key) as PropertyDescriptor;
    if (!property.enumerable || !("value" in property))
      fail(`${field}.${String(key)}`, "expected an own data field");
    property.configurable = true;
  }
  return Object.create(Object.prototype, descriptors) as T;
}

function snapshotSourceTransform(metadata: object, key: string, fail: Fail) {
  const field = `metadata.${key}`;
  const input: unknown = Object.getOwnPropertyDescriptor(metadata, key)?.value;
  if (
    !Array.isArray(input) ||
    Object.getPrototypeOf(input) !== Array.prototype ||
    Object.getOwnPropertyDescriptor(input, "length")?.value !== 16 ||
    Reflect.ownKeys(input).length !== 17
  )
    return fail(field, "expected a dense 16-number array");
  const values: number[] = [];
  for (let i = 0; i < 16; i++) {
    const property = Object.getOwnPropertyDescriptor(input, i);
    const value: unknown = property?.value;
    if (!property?.enumerable || !("value" in property) || typeof value !== "number")
      return fail(`${field}[${i}]`, "expected an own numeric data field");
    values.push(value);
  }
  Object.defineProperty(metadata, key, { value: values });
}

function checkSourceSamples(mesh: NeutralMesh, fields: readonly string[]) {
  for (const field of fields)
    fixedFloat32Length(
      `source.${field}`,
      Object.getOwnPropertyDescriptor(mesh, field)?.value,
    );
}

function failSource(field: string, reason: string): never {
  throw new RangeError(`neutral static draw ${field}: ${reason}`);
}

function withTangentContext<T>(meshId: string, bloom: number, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new RangeError(`${meshId} bloom=${bloom}: ${error.message}`, {
      cause: error,
    });
  }
}

/** Copy one validated neutral pose and its authored corner chart into an owned draw. */
export function toNeutralStaticTangentDraw(
  input: NeutralMesh,
  options: DrawOptions,
): { geometry: BufferGeometry; sourceVertex: Uint32Array } {
  const config = snapshotData(options, "options", failSource, drawFields, "transform");
  const { bloom, materialCount } = config;
  if (!Number.isFinite(bloom) || bloom < 0 || bloom > 1)
    failSource("bloom", "expected a finite value in [0, 1]");
  if (
    !Number.isInteger(materialCount) ||
    materialCount < 1 ||
    materialCount > maxMaterialSlots
  )
    failSource("materialCount", `expected an integer in [1, ${maxMaterialSlots}]`);

  // Reading caller-supplied matrix coefficients can run getters. Finish
  // capturing the affine frame before inspecting any mutable source views.
  const frame = captureNeutralAffineFrame(
    Object.hasOwn(config, "transform") ? config.transform : undefined,
    "neutral static draw",
    bloom,
  );

  const mesh = snapshotData(input, "source", failSource);
  const metadata = snapshotData(mesh.metadata, "metadata", failSource);
  const { meshId } = metadata;
  if (!Object.hasOwn(metadata, "meshId") || typeof meshId !== "string")
    failSource("metadata.meshId", "expected a source identifier");
  const fail: Fail = (field, reason) => {
    throw new RangeError(`${meshId} ${field}: ${reason}`);
  };
  Object.defineProperty(mesh, "metadata", { value: metadata });

  const chart = snapshotData(config.chart, "chart", fail, chartFields);
  const { index, position, normal, color } = mesh;
  const authoredUV = chart.uv;
  if (!Object.hasOwn(mesh, "index") || chart.index !== index)
    fail("chart.index", "expected the original source index view");

  const tube = !("foldedPosition" in mesh) && !("closedPosition" in mesh);
  const roles = tube ? tubeRoles : skinRoles;
  const slots = snapshotData(config.slots, "slots", fail, roles);
  const materialSlot = (role: string) => {
    const slot = slots[role]!;
    if (!Number.isSafeInteger(slot) || slot < 0 || slot >= materialCount)
      fail(`slots.${role}`, "expected a material slot within materialCount");
    return slot;
  };
  const firstSlot = materialSlot(roles[0]);
  const secondSlot = materialSlot(roles[1]);
  const thirdSlot = materialSlot(roles[2]);

  if ("foldedPosition" in mesh) {
    snapshotSourceTransform(metadata, "sourceToLocal", fail);
    const layout = snapshotData(mesh.metadata.layout, "metadata.layout", fail);
    Object.defineProperty(metadata, "layout", { value: layout });
  } else {
    snapshotSourceTransform(metadata, "sourceToLocalColumnMajor", fail);
  }

  const corners = withTangentContext(meshId, bloom, () => {
    const count = checkTangentCorners(index, "chart.index");
    if (fixedFloat32Length("chart.uv", authoredUV) !== 2 * count)
      throw new RangeError(
        "chart.uv: expected one packed Float32 pair per source corner",
      );
    checkSourceSamples(mesh, sourceSamples);
    if (tube) {
      fixedFloat64Length(
        "source.frames",
        Object.getOwnPropertyDescriptor(mesh, "frames")?.value,
      );
    } else {
      checkSourceSamples(
        mesh,
        "foldedPosition" in mesh ? petalSamples : shellSamples,
      );
    }
    return count;
  });

  let firstCount: number;
  let secondCount: number;
  let thirdCount: number;
  let closedPosition: Float32Array | undefined;
  let closedNormal: Float32Array | undefined;
  if (tube) {
    assertOrganicTube(mesh);
    const { segments, sides } = mesh.metadata;
    firstCount = 6 * segments * sides;
    secondCount = thirdCount = 3 * sides;
  } else {
    if ("foldedPosition" in mesh) {
      assertPetal(mesh);
      closedPosition = mesh.foldedPosition;
      closedNormal = mesh.foldedNormal;
    } else {
      validateParametricShell(mesh);
      closedPosition = mesh.closedPosition;
      closedNormal = mesh.closedNormal;
    }
    const { columns, rows } = mesh.metadata;
    firstCount = secondCount = 6 * columns * rows;
    thirdCount = corners - firstCount - secondCount;
  }
  if (
    firstCount <= 0 ||
    secondCount <= 0 ||
    thirdCount <= 0 ||
    firstCount + secondCount + thirdCount !== corners
  )
    fail("index", "canonical role ranges do not cover the source corners");

  const draw = sampleCapturedNeutralStaticDraw(
    {
      meshId,
      bloom,
      index,
      position,
      normal,
      ...(closedPosition === undefined || closedNormal === undefined
        ? {}
        : { closedPosition, closedNormal }),
    },
    frame,
  );
  const uv = new Float32Array(2 * corners);
  const drawColor = new Float32Array(3 * corners);
  const identity =
    corners <= 0xffff ? new Uint16Array(corners) : new Uint32Array(corners);
  for (let i = 0; i < corners; i += 3) {
    for (let j = 0; j < 3; j++) {
      const corner = i + j;
      const sourceCorner = i + (draw.reflected && j !== 0 ? 3 - j : j);
      uv[2 * corner] = authoredUV[2 * sourceCorner]!;
      uv[2 * corner + 1] = authoredUV[2 * sourceCorner + 1]!;
      const sourceColor = 3 * draw.sourceVertex[corner]!;
      const targetColor = 3 * corner;
      drawColor[targetColor] = color[sourceColor]!;
      drawColor[targetColor + 1] = color[sourceColor + 1]!;
      drawColor[targetColor + 2] = color[sourceColor + 2]!;
      identity[corner] = corner;
    }
  }
  const tangent = withTangentContext(meshId, bloom, () =>
    recomputeCornerTangents({
      position: draw.position,
      normal: draw.normal,
      uv,
      index: identity,
    }),
  );

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(draw.position, 3));
  geometry.setAttribute("normal", new BufferAttribute(draw.normal, 3));
  geometry.setAttribute("color", new BufferAttribute(drawColor, 3));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setAttribute("tangent", new BufferAttribute(tangent, 4));
  geometry.addGroup(0, firstCount, firstSlot);
  geometry.addGroup(firstCount, secondCount, secondSlot);
  geometry.addGroup(firstCount + secondCount, thirdCount, thirdSlot);
  return { geometry, sourceVertex: draw.sourceVertex };
}
