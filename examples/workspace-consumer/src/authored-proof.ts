import {
  parseInstanceId,
  parseOrganGraph,
  parseOrganId,
  placementKey,
} from "@lc/core/preview";
import type { LocalFrame, Vector3 } from "@lc/core/preview";
import {
  AuthoredSceneError,
  migrateScene,
  readScene,
} from "@lc/core/preview/authored-scene";
import type { AuthoredSceneV2 } from "@lc/core/preview/authored-scene";

interface Input {
  text: string;
  bytes: Uint8Array;
}

interface SeedWitness {
  input: string;
  seed: number;
  uint32: readonly number[];
}

interface LegacyWitness {
  reference: string;
  metersPerSourceUnit: null;
  dimensionalReference: null;
  uncertaintyMeters: null;
  legacyToSI: null;
}

function requireThat(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function add(a: Vector3, b: Vector3): Vector3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function subtract(a: Vector3, b: Vector3): Vector3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale(a: Vector3, scalar: number): Vector3 {
  return [a[0] * scalar, a[1] * scalar, a[2] * scalar];
}

function cross(a: Vector3, b: Vector3): Vector3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Vector3, b: Vector3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function rotate(point: Vector3, frame: LocalFrame): Vector3 {
  const [x, y, z, w] = frame.rotationXYZW;
  const axis: Vector3 = [x, y, z];
  const twice = scale(cross(axis, point), 2);
  return add(point, add(scale(twice, w), cross(axis, twice)));
}

function place(point: Vector3, frame: LocalFrame): Vector3 {
  return add(rotate(point, frame), frame.translation);
}

function nearVec(a: Vector3, b: Vector3): boolean {
  return (
    Math.abs(a[0] - b[0]) < 1e-14 &&
    Math.abs(a[1] - b[1]) < 1e-14 &&
    Math.abs(a[2] - b[2]) < 1e-14
  );
}

function authoredPose(
  instance: AuthoredSceneV2["instances"][number],
  vertex: Readonly<{
    position: Vector3;
    normal: Vector3;
    deltaPosition?: Vector3;
  }>,
  weight: number,
) {
  const frame = instance.poses.find((item) => item.organId === "fan")?.frame;
  requireThat(
    frame && vertex.deltaPosition,
    "fan pose and shape delta are required",
  );
  const point = add(vertex.position, scale(vertex.deltaPosition, weight));
  return {
    id: instance.id,
    timeSeconds: instance.timeSeconds,
    weight,
    position: place(place(point, frame), instance.frame),
    normal: rotate(rotate(vertex.normal, frame), instance.frame),
  };
}

/** The consumer uses only the private exports, not runtime filesystem or rendering APIs. */
export async function probeAuthored(
  original: Input,
  expected: Input,
  seeds: readonly SeedWitness[],
  legacyWitness: LegacyWitness,
) {
  const before = await readScene(original.text, original.bytes);
  const after = await readScene(expected.text, expected.bytes);
  const migration = await migrateScene(original.text, original.bytes, 2);
  requireThat(
    migration.bytes && migration.descriptor,
    "authored v1→v2 was refused",
  );
  requireThat(
    migration.bytes.length === expected.bytes.length &&
      migration.bytes.every((byte, i) => byte === expected.bytes[i]),
    "migrated bytes must equal the emitted-package golden input",
  );
  const reread = await readScene(
    JSON.stringify(migration.descriptor),
    migration.bytes,
  );
  requireThat(before.descriptor.schemaVersion === 1, "v1 input is required");
  requireThat(after.descriptor.schemaVersion === 2, "v2 input is required");
  const wire = after.descriptor;
  const graph = parseOrganGraph(wire.graph);
  const root = wire.anchors.root.point;
  const head = wire.anchors.head.point;
  requireThat(
    nearVec(root, [0, 0, 0]) && nearVec(head, [0, 0.25, 0]),
    "unexpected anchors",
  );
  const legacy = parseOrganGraph({
    ...wire.graph,
    origin: "legacy-head",
    units: { length: "source-unit", angle: "rad", time: "s" },
    calibration: {
      status: "unknown",
      sourceReference: legacyWitness.reference,
      metersPerSourceUnit: legacyWitness.metersPerSourceUnit,
      dimensionalReference: legacyWitness.dimensionalReference,
      uncertaintyMeters: legacyWitness.uncertaintyMeters,
      legacyToSI: legacyWitness.legacyToSI,
    },
  });

  const blade = after.meshes.find((mesh) => mesh.id === "blade");
  requireThat(blade, "blade mesh missing");
  const vertex = blade.getVertex(1);
  requireThat(
    nearVec(vertex.position, [-0.0625, 0.0625, 0]),
    "reflected local point changed",
  );

  const identityWire: AuthoredSceneV2 = {
    ...wire,
    snapshot: {
      ...wire.snapshot,
      sourceToLocal: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      meshes: wire.snapshot.meshes.map((mesh) => ({
        ...mesh,
        bounds: {
          min: mesh.bounds.min,
          max: [mesh.bounds.max[0], mesh.bounds.max[1] / 2, mesh.bounds.max[2]],
        },
      })),
    },
  };
  const identity = await readScene(
    JSON.stringify(identityWire),
    expected.bytes,
  );
  const identityBlade = identity.meshes.find((mesh) => mesh.id === blade.id);
  requireThat(identityBlade, "identity blade missing");
  const identityVertex = identityBlade.getVertex(1);
  requireThat(
    nearVec(identityVertex.position, [0.0625, 0.03125, 0]),
    "identity point changed",
  );
  requireThat(
    nearVec(identityVertex.normal, [0, 0, 1]),
    "identity normal changed",
  );

  const shearMatrix = wire.snapshot.sourceToLocal.slice();
  shearMatrix[6] = 1; // z' = y + z in source coordinates, column-major storage.
  const shearWire: AuthoredSceneV2 = {
    ...wire,
    snapshot: {
      ...wire.snapshot,
      sourceToLocal: shearMatrix,
      meshes: wire.snapshot.meshes.map((mesh) => ({
        ...mesh,
        bounds: {
          min: mesh.bounds.min,
          max: [mesh.bounds.max[0], mesh.bounds.max[1], mesh.bounds.max[1] / 2],
        },
      })),
    },
  };
  const shear = await readScene(JSON.stringify(shearWire), expected.bytes);
  const shearBlade = shear.meshes.find((mesh) => mesh.id === blade.id);
  requireThat(shearBlade, "sheared blade missing");
  const sheared = shearBlade.getVertex(1);
  const winding = shearBlade.getTriangle(0);
  const p = shearBlade.getVertex(winding[0]).position;
  const q = shearBlade.getVertex(winding[1]).position;
  const r = shearBlade.getVertex(winding[2]).position;
  const orientedArea = cross(subtract(q, p), subtract(r, p));
  requireThat(
    nearVec(identityBlade.getTriangle(0), [0, 1, 2]),
    "identity winding",
  );
  requireThat(nearVec(blade.getTriangle(0), [0, 2, 1]), "reflection winding");
  requireThat(nearVec(winding, [0, 2, 1]), "sheared winding");
  requireThat(
    nearVec(sheared.position, [-0.0625, 0.0625, 0.03125]),
    "sheared position",
  );
  requireThat(
    nearVec(sheared.normal, [0, -1 / Math.sqrt(5), 2 / Math.sqrt(5)]),
    "inverse transpose",
  );
  requireThat(
    nearVec(
      [sheared.tangent[0], sheared.tangent[1], sheared.tangent[2]],
      [-1, 0, 0],
    ) &&
      sheared.tangent[3] === -1 &&
      dot(orientedArea, sheared.normal) > 0,
    "tangent handedness or oriented area",
  );

  const [left, right] = wire.instances;
  requireThat(left && right, "two authored instance examples are required");
  // This explicit test host supplies morph weights; wire bloom is not a morph weight.
  const posed = [
    authoredPose(left, vertex, 0.25),
    authoredPose(right, vertex, 0.75),
  ];
  requireThat(
    nearVec(posed[0]!.position, [-0.31640625, 0.3125, 0]),
    "open point for left",
  );
  requireThat(
    nearVec(posed[1]!.position, [0.32421875, 0.3125, 0]),
    "open point for right",
  );

  const timed = [];
  for (const sample of [left, { ...right, id: left.id, frame: left.frame }]) {
    // Two authored sample times of one test instance, not a physical simulation.
    const scene = await readScene(
      JSON.stringify({ ...wire, instances: [sample] }),
      expected.bytes,
    );
    requireThat(
      scene.descriptor.schemaVersion === 2,
      "timed fixture must remain v2",
    );
    const only = scene.descriptor.instances[0];
    requireThat(only, "timed instance missing");
    timed.push(authoredPose(only, vertex, timed.length === 0 ? 0.25 : 0.75));
  }
  requireThat(
    timed[0]?.id === timed[1]?.id &&
      timed[0]?.timeSeconds === 0.375 &&
      timed[1]?.timeSeconds === 0.625 &&
      nearVec(timed[1].position, [-0.17578125, 0.3125, 0]) &&
      nearVec(timed[1].normal, [0, 0, -1]),
    "same-instance timed rotation changed",
  );

  const reverse = await readScene(
    JSON.stringify({
      ...wire,
      graph: { ...wire.graph, nodes: [...wire.graph.nodes].reverse() },
    }),
    expected.bytes,
  );
  const order = after.summary.organIds;
  requireThat(
    order.join(",") === "fan,stem" &&
      reverse.summary.organIds.join(",") === order.join(","),
    "ordinal graph order",
  );
  const reverseBlade = reverse.meshes.find((mesh) => mesh.id === blade.id);
  requireThat(reverseBlade, "reversed-input blade missing");
  const evaluateSeed = (
    seed: SeedWitness,
    organOrder: readonly string[],
    bladeVertex: ReturnType<typeof blade.getVertex>,
  ) => {
    const records = organOrder.map((id, i) => {
      const draw = seed.uint32[i];
      requireThat(draw !== undefined, "one verified draw per organ required");
      return {
        id,
        key: placementKey(parseInstanceId(left.id), parseOrganId(id)),
        uint32: draw,
      };
    });
    return {
      input: seed.input,
      seed: seed.seed,
      records,
      evaluatedBladeVertex: authoredPose(
        left,
        bladeVertex,
        records[0]!.uint32 / 2 ** 32,
      ).position,
    };
  };
  const seeded = seeds.map((seed) => evaluateSeed(seed, order, vertex));
  const reversedSeeded = seeds.map((seed) =>
    evaluateSeed(seed, reverse.summary.organIds, reverseBlade.getVertex(1)),
  );
  requireThat(
    JSON.stringify(seeded) === JSON.stringify(reversedSeeded),
    "reordered input must preserve each draw and actual evaluated point",
  );
  const fixed = seeded.find((item) => item.input === "petal");
  const changed = seeded.find((item) => item.input === "🌱");
  requireThat(
    fixed &&
      changed &&
      !nearVec(fixed.evaluatedBladeVertex, changed.evaluatedBladeVertex),
    "changed seed must change a decoded fixture point",
  );
  const headRelative = subtract(posed[0]!.position, place(head, left.frame));
  requireThat(
    nearVec(add(headRelative, place(head, left.frame)), posed[0]!.position),
    "head-relative round trip",
  );

  return {
    originalSummary: before.summary,
    migratedSummary: reread.summary,
    migratedDescriptor: migration.descriptor,
    bytesEqual: true,
    coordinate: {
      coordinateFrame: graph.coordinateFrame,
      units: graph.units,
      root,
      head,
      headRelative,
      identity: {
        point: identityVertex.position,
        normal: identityVertex.normal,
        tangent: identityVertex.tangent,
        winding: identityBlade.getTriangle(0),
      },
      reflected: {
        point: vertex.position,
        normal: vertex.normal,
        tangent: vertex.tangent,
        winding: blade.getTriangle(0),
      },
      sheared: {
        point: sheared.position,
        normal: sheared.normal,
        tangent: sheared.tangent,
        winding,
        orientedNormalDot: dot(orientedArea, sheared.normal),
      },
      posed,
      timed,
      legacy: {
        origin: legacy.origin,
        units: legacy.units,
        calibration: legacy.calibration,
      },
    },
    seed: {
      algorithm: "legacy-raw",
      namespacePolicy: "raw input, no namespace prefix",
      order,
      reversedInputOrder: reverse.summary.organIds,
      reversedEvaluationExactlyMatches: true,
      seeded,
    },
  };
}

export async function probeMalformed(input: Input, migrate: boolean) {
  try {
    if (migrate) await migrateScene(input.text, input.bytes, 2);
    else await readScene(input.text, input.bytes);
  } catch (error) {
    if (error instanceof AuthoredSceneError)
      return {
        code: error.code,
        path: error.path,
        usableResult: false as const,
      };
    throw error;
  }
  throw new Error("Malformed descriptor returned a usable result");
}
