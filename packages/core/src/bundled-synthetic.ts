/** Evidence-only static nominal proof. Not the existing CORE-002 wire format. */
import {
  CoreValidationError,
  parseInstanceId,
  parseOrganGraph,
  parseOrganId,
  placementKey,
  type OrganGraph,
  type Vector3,
} from "./index.js";

export type BundledSyntheticSceneErrorCode =
  | "schema"
  | "graph"
  | "binding"
  | "provenance"
  | "recipe"
  | "layout"
  | "checksum"
  | "canonical"
  | "recipe-mismatch"
  | "bounds"
  | "environment";

export class BundledSyntheticSceneError extends Error {
  readonly code: BundledSyntheticSceneErrorCode;
  readonly path: string;
  constructor(
    code: BundledSyntheticSceneErrorCode,
    path: string,
    message: string,
  ) {
    super(`${path}: ${message}`);
    this.name = "BundledSyntheticSceneError";
    this.code = code;
    this.path = path;
  }
}

type Recipe = Readonly<{ spanM: number; reachM: number; riseM: number }>;
type Anchor = Readonly<{
  organId: string;
  parentOrganId: string;
  localPosition: Vector3;
  parentPosition: Vector3;
}>;
export interface WrittenBundledSyntheticScene {
  readonly descriptorJson: string;
  readonly bytes: Uint8Array;
}
export interface BundledSyntheticScene {
  readonly graph: OrganGraph;
  readonly recipe: Recipe;
  readonly anchor: Anchor;
  readonly placementKey: string;
  getPosition(ordinal: number): Vector3;
  getTriangle(ordinal: number): readonly [number, number, number];
  serialize(): WrittenBundledSyntheticScene;
}

const schema = "lc-core002-bundled-synthetic-scene/1";
const representation = "evaluated-master";
const contractVersion = "lc-evaluation-1";
const members = [
  {
    role: "recipe-parameters",
    type: "float32",
    components: 3,
    count: 1,
    byteOffset: 0,
    byteStride: 12,
    byteLength: 12,
  },
  {
    role: "evaluated-position",
    type: "float32",
    components: 3,
    count: 4,
    byteOffset: 12,
    byteStride: 12,
    byteLength: 48,
  },
  {
    role: "evaluated-index",
    type: "uint16",
    components: 1,
    count: 6,
    byteOffset: 60,
    byteStride: 2,
    byteLength: 12,
  },
] as const;
const octets = 72;
const maxDescriptorCodeUnits = 16_384;
const order = [0, 1, 2, 1, 3, 2] as const;
const recipeContract = {
  algorithm: "nominal-wedge",
  version: 1,
  fields: ["spanM", "reachM", "riseM"],
} as const;
const dependencies = ["core-preview-1", contractVersion] as const;
const outputFields = [
  "schema",
  "representation",
  "definition",
  "instance",
  "anchor",
  "mesh",
  "provenance",
  "buffer",
] as const;

function check(
  ok: boolean,
  code: BundledSyntheticSceneErrorCode,
  path: string,
  message: string,
): asserts ok {
  if (!ok) throw new BundledSyntheticSceneError(code, path, message);
}
function object(
  raw: unknown,
  fields: readonly string[],
  code: BundledSyntheticSceneErrorCode,
  path: string,
) {
  check(
    raw !== null &&
      typeof raw === "object" &&
      !Array.isArray(raw) &&
      Object.keys(raw).length === fields.length &&
      fields.every((field) => Object.hasOwn(raw, field)),
    code,
    path,
    "expected exactly the supported fields",
  );
  return raw as Record<string, unknown>;
}
function checkJsonText(text: string) {
  check(
    typeof text === "string" &&
      text.length > 0 &&
      text.length <= maxDescriptorCodeUnits,
    "schema",
    "descriptor",
    "expected nonempty JSON within 16,384 UTF-16 code units",
  );
}
function json(text: string) {
  checkJsonText(text);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new BundledSyntheticSceneError(
      "schema",
      "descriptor",
      "invalid JSON",
    );
  }
}
function tag(raw: Record<string, unknown>) {
  check(
    raw.schema === schema && raw.representation === representation,
    "schema",
    "representation",
    "unsupported synthetic scene schema or representation",
  );
}
function identity(value: unknown, path: string): string {
  check(
    typeof value === "string" &&
      value.length > 0 &&
      value === value.trim() &&
      !/[\u0000-\u001f\u007f]/u.test(value),
    "binding",
    path,
    "expected an opaque nonempty identity",
  );
  return value;
}
function point(x: number, y: number, z: number): Vector3 {
  return Object.freeze([x, y, z]);
}
function metadata(defInput: unknown, instanceInput: unknown) {
  const d = object(
    defInput,
    ["contractVersion", "definitionId", "definitionVersion", "source", "graph"],
    "schema",
    "definition",
  );
  check(
    d.contractVersion === contractVersion,
    "schema",
    "definition.contractVersion",
    "unsupported evaluation definition contract",
  );
  check(
    d.source === null,
    "provenance",
    "definition.source",
    "rooted synthetic coordinates must declare source:null (not external calibration)",
  );
  let graph: OrganGraph;
  try {
    graph = parseOrganGraph(d.graph);
  } catch (e) {
    if (!(e instanceof CoreValidationError)) throw e;
    throw new BundledSyntheticSceneError("graph", e.path, e.message);
  }
  check(
    graph.origin === "rooted" && graph.calibration.status === "synthetic",
    "graph",
    "definition.graph",
    "legacy/head and unresolved source-scale graphs are not supported",
  );
  const i = object(
    instanceInput,
    ["instanceId", "organId"],
    "binding",
    "instance",
  );
  const instanceId = parseInstanceId(
    identity(i.instanceId, "instance.instanceId"),
  );
  const organId = parseOrganId(identity(i.organId, "instance.organId"));
  const node = graph.nodes.find((n) => n.id === organId);
  check(
    node !== undefined && node.parent !== null,
    "binding",
    "instance.organId",
    "choose an authored organ with an explicit parent frame",
  );
  const anchor: Anchor = Object.freeze({
    organId,
    parentOrganId: node.parent,
    localPosition: point(0, 0, 0),
    parentPosition: node.frame.translation,
  });
  return {
    definition: {
      contractVersion,
      definitionId: identity(d.definitionId, "definition.definitionId"),
      definitionVersion: identity(
        d.definitionVersion,
        "definition.definitionVersion",
      ),
      source: null,
      graph,
    },
    instance: {
      instanceId,
      organId,
      placementKey: placementKey(instanceId, organId),
    },
    anchor,
  };
}

function recipe(raw: unknown): Recipe {
  const r = object(raw, recipeContract.fields, "recipe", "recipe");
  const f32 = (key: keyof Recipe, positive: boolean) => {
    const authored = r[key];
    check(
      typeof authored === "number" &&
        Number.isFinite(authored) &&
        authored >= 0,
      "recipe",
      `recipe.${key}`,
      "expected finite nonnegative authored metres",
    );
    const n = Math.fround(authored);
    check(
      Number.isFinite(n) && (!positive || n > 0),
      "recipe",
      `recipe.${key}`,
      "extent must be finite after float32 encoding; span and reach must remain positive",
    );
    return n === 0 ? 0 : n;
  };
  return Object.freeze({
    spanM: f32("spanM", true),
    reachM: f32("reachM", true),
    riseM: f32("riseM", false),
  });
}

function pack(r: Recipe): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(octets);
  const view = new DataView(bytes.buffer);
  const { spanM, reachM, riseM } = r;
  for (const [ordinal, row] of [
    [spanM, reachM, riseM],
    [0, 0, 0],
    [spanM, 0, 0],
    [0, reachM, riseM],
    [spanM, reachM, riseM],
  ].entries()) {
    row.forEach((value, axis) =>
      view.setFloat32(ordinal * 12 + axis * 4, value, true),
    );
  }
  order.forEach((value, ordinal) =>
    view.setUint16(members[2].byteOffset + ordinal * 2, value, true),
  );
  return bytes;
}

async function hash(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  try {
    const crypto: unknown = Reflect.get(globalThis, "crypto");
    if (crypto !== null && typeof crypto === "object") {
      const subtle: unknown = Reflect.get(crypto, "subtle");
      if (subtle !== null && typeof subtle === "object") {
        const digest: unknown = Reflect.get(subtle, "digest");
        if (typeof digest === "function") {
          const result: unknown = await Reflect.apply(digest, subtle, [
            "SHA-256",
            bytes.buffer,
          ]);
          if (result instanceof ArrayBuffer && result.byteLength === 32)
            return Array.from(new Uint8Array(result), (byte) =>
              byte.toString(16).padStart(2, "0"),
            ).join("");
        }
      }
    }
  } catch {
    /* Report unavailable/failed/untyped host capability consistently. */
  }
  throw new BundledSyntheticSceneError(
    "environment",
    "sha256",
    "SHA-256 host capability required",
  );
}

async function describe(
  meta: ReturnType<typeof metadata>,
  r: Recipe,
  bytes: Uint8Array<ArrayBuffer>,
) {
  const memberDigests = await Promise.all(
    members.map(async (m) => ({
      ...m,
      sha256: await hash(
        bytes.slice(m.byteOffset, m.byteOffset + m.byteLength),
      ),
    })),
  );
  return JSON.stringify({
    schema,
    representation,
    ...meta,
    mesh: {
      coordinateFrame: "RH_Y_UP_Z_FRONT",
      units: "m",
      origin: "organ-local",
      measured: false,
      vertexCount: 4,
      triangleCount: 2,
      topology: {
        mode: "static-triangles",
        winding: "CCW-in-positive-Z-projection",
        degenerate: "reject",
      },
      bounds: { min: [0, 0, 0], max: [r.spanM, r.reachM, r.riseM] },
    },
    provenance: {
      kind: "bundled-synthetic",
      recipe: recipeContract,
      dependencies,
      members: memberDigests,
    },
    buffer: {
      byteOrder: "little",
      byteLength: octets,
      sha256: await hash(bytes),
    },
  });
}

function capture(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  check(
    bytes instanceof Uint8Array && ArrayBuffer.isView(bytes),
    "layout",
    "buffer",
    "expected a genuine typed byte view",
  );
  const typed = Object.getPrototypeOf(Uint8Array.prototype) as object;
  const buffer: unknown = Object.getOwnPropertyDescriptor(
    typed,
    "buffer",
  )!.get!.call(bytes);
  const length: unknown = Object.getOwnPropertyDescriptor(
    typed,
    "byteLength",
  )!.get!.call(bytes);
  check(
    buffer instanceof ArrayBuffer && length === octets,
    "layout",
    "buffer",
    "expected exactly 72 attached nonshared bytes",
  );
  return new Uint8Array(bytes);
}

export async function writeBundledSyntheticScene(
  input: string,
): Promise<WrittenBundledSyntheticScene> {
  const d = object(
    json(input),
    ["schema", "representation", "definition", "instance", "recipe"],
    "schema",
    "input",
  );
  tag(d);
  const meta = metadata(d.definition, d.instance);
  const r = recipe(d.recipe);
  const bytes = pack(r);
  const descriptorJson = await describe(meta, r, bytes);
  // Check the actual serialized output: escaped strings and tuple-encoded
  // placement IDs can be longer than the input recipe that supplied them.
  checkJsonText(descriptorJson);
  return Object.freeze({ descriptorJson, bytes });
}

export async function readBundledSyntheticScene(
  descriptorJson: string,
  input: Uint8Array,
): Promise<BundledSyntheticScene> {
  const bytes = capture(input);
  const d = object(json(descriptorJson), outputFields, "schema", "descriptor");
  tag(d);
  const i = object(
    d.instance,
    ["instanceId", "organId", "placementKey"],
    "binding",
    "instance",
  );
  const meta = metadata(d.definition, {
    instanceId: i.instanceId,
    organId: i.organId,
  });
  const p = object(
    d.provenance,
    ["kind", "recipe", "dependencies", "members"],
    "provenance",
    "provenance",
  );
  check(
    p.kind === "bundled-synthetic" &&
      Array.isArray(p.members) &&
      p.members.length === members.length,
    "provenance",
    "provenance.members",
    "expected the supported bundled-only provenance",
  );
  const b = object(
    d.buffer,
    ["byteOrder", "byteLength", "sha256"],
    "layout",
    "buffer",
  );
  check(
    b.byteLength === octets && b.byteOrder === "little",
    "layout",
    "buffer",
    "incorrect exact payload layout",
  );
  check(
    b.sha256 === (await hash(bytes)),
    "checksum",
    "buffer.sha256",
    "aggregate SHA-256 mismatch",
  );
  const views: unknown[] = p.members;
  for (const [idx, m] of members.entries()) {
    const path = `provenance.members[${idx}]`;
    const raw = object(
      views[idx],
      [...Object.keys(m), "sha256"],
      "layout",
      path,
    );
    check(
      Object.entries(m).every(([key, value]) => raw[key] === value),
      "layout",
      path,
      "incorrect member type, role or contiguous bounds",
    );
    const actual = await hash(
      bytes.slice(m.byteOffset, m.byteOffset + m.byteLength),
    );
    check(raw.sha256 === actual, "checksum", path, "member SHA-256 mismatch");
  }
  const view = new DataView(bytes.buffer);
  const r = recipe({
    spanM: view.getFloat32(0, true),
    reachM: view.getFloat32(4, true),
    riseM: view.getFloat32(8, true),
  });
  check(
    pack(r).every((value, idx) => value === bytes[idx]),
    "recipe-mismatch",
    "payload",
    "evaluated bytes do not match the declared included recipe",
  );
  check(
    descriptorJson === (await describe(meta, r, bytes)),
    "canonical",
    "descriptor",
    "metadata, placements, dependencies or canonical descriptor do not match the verified scene",
  );
  const index = (ordinal: number, count: number) => {
    check(
      Number.isInteger(ordinal) && ordinal >= 0 && ordinal < count,
      "bounds",
      "ordinal",
      "mesh ordinal out of bounds",
    );
  };
  return Object.freeze({
    graph: meta.definition.graph,
    recipe: r,
    anchor: meta.anchor,
    placementKey: meta.instance.placementKey,
    getPosition(ordinal: number) {
      index(ordinal, 4);
      const off = members[1].byteOffset + ordinal * members[1].byteStride;
      return point(
        view.getFloat32(off, true),
        view.getFloat32(off + 4, true),
        view.getFloat32(off + 8, true),
      );
    },
    getTriangle(ordinal: number) {
      index(ordinal, 2);
      const off = members[2].byteOffset + ordinal * 6;
      return Object.freeze([
        view.getUint16(off, true),
        view.getUint16(off + 2, true),
        view.getUint16(off + 4, true),
      ] as const);
    },
    serialize: () => Object.freeze({ descriptorJson, bytes: bytes.slice() }),
  });
}
