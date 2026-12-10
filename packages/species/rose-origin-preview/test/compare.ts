import assert from "node:assert/strict";
import { THREE, type evaluateFrozenRose } from "./frozen-oracle";
import type { LegacyRoseOriginPreview, AvailableInstance } from "../index";
export function near(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  tolerance: number,
  label = "value",
) {
  assert.equal(a.length, b.length, `${label} length`);
  for (let i = 0; i < a.length; i++)
    assert.ok(
      Math.abs(a[i] - b[i]) <= tolerance,
      `${label}[${i}]: ${a[i]} vs ${b[i]}, tolerance ${tolerance}`,
    );
}
type Oracle = ReturnType<typeof evaluateFrozenRose>;
/** Expectations come only from actual source objects and real Three methods. */
export function compare(result: LegacyRoseOriginPreview, oracle: Oracle) {
  const space =
    result.coordinateSpace === "head-local"
      ? oracle.head.matrixWorld.clone().invert()
      : new THREE.Matrix4();
  const worldStem = oracle.head.parent!.matrixWorld;
  near(result.frames.worldFromStem, worldStem.elements, 5e-14, "world stem");
  near(
    result.frames.worldFromHead,
    oracle.head.matrixWorld.elements,
    5e-14,
    "world head",
  );
  near(result.frames.spaceFromWorld, space.elements, 5e-14, "inverse head");
  near(
    result.frames.head,
    space.clone().multiply(oracle.head.matrixWorld).elements,
    5e-14,
    "head frame",
  );
  near(
    result.frames.stem,
    space.clone().multiply(worldStem).elements,
    5e-14,
    "stem frame",
  );
  near(
    result.frames.axisBase,
    new THREE.Vector3(0, -2.15, 0)
      .applyMatrix4(worldStem)
      .applyMatrix4(space)
      .toArray(),
    5e-14,
    "axis base",
  );
  const expectedSources: AvailableInstance["source"][] = [];
  oracle.whorls.forEach((w, sourceLayerIndex) => {
    for (
      let sourcePetalIndex = 0;
      sourcePetalIndex < w.count;
      sourcePetalIndex++
    )
      expectedSources.push({
        kind: "petal",
        sourceLayerIndex,
        sourcePetalIndex,
      });
  });
  expectedSources.push({ kind: "collar" });
  if (oracle.stemMesh) expectedSources.push({ kind: "stem" });
  oracle.leafGroups.forEach((_, sourceSprigIndex) =>
    expectedSources.push({ kind: "rachis", sourceSprigIndex }),
  );
  oracle.sepals.forEach((_, sourceSepalIndex) =>
    expectedSources.push({ kind: "sepal", sourceSepalIndex }),
  );
  oracle.leafGroups.forEach((g, sourceSprigIndex) =>
    g.leaflets.forEach((_, sourceLeafletIndex) =>
      expectedSources.push({
        kind: "leaflet",
        sourceSprigIndex,
        sourceLeafletIndex,
      }),
    ),
  );
  assert.equal(result.assemblyRevision, "mature-support-bodies-v1");
  assert.equal(
    result.supersedesAssemblyRevision,
    "mature-transform-only-preview",
  );
  assert.ok(!("transformOnly" in result));
  assert.ok(!("unresolvedSepalPrototype" in result));
  assert.deepEqual(
    JSON.parse(JSON.stringify(result.instances.map((i) => i.source))),
    expectedSources,
    "available instances only; only actual source meshes; no invented center, branch or root",
  );
  assert.equal(
    result.geometries.length,
    8 + Number(!!oracle.stemMesh) + 2 * Number(oracle.leafGroups.length > 0),
  );
  const priorBounds = new THREE.Box3();
  const actualBounds = new THREE.Box3(),
    previewBounds = new THREE.Box3();
  let vertices = 0,
    float32Difference = 0;
  const geometryByIndex = new Map<number, THREE.BufferGeometry>();
  const meshFor = (
    instance: AvailableInstance,
  ): { mesh: THREE.Mesh; matrix: THREE.Matrix4 } => {
    const s = instance.source;
    if (s.kind === "petal") {
      const whorl = oracle.whorls[s.sourceLayerIndex],
        local = new THREE.Matrix4();
      whorl.getMatrixAt(s.sourcePetalIndex, local);
      const mesh = new THREE.Mesh(whorl.geometry, whorl.material);
      whorl.getMorphAt(s.sourcePetalIndex, mesh);
      assert.equal(
        Math.fround(instance.foldedWeight!),
        mesh.morphTargetInfluences![0],
        "signed Float32 morph storage witness",
      );
      const color = new THREE.Color();
      whorl.getColorAt(s.sourcePetalIndex, color);
      near(
        instance.linearRgbMultiplier!.map(Math.fround),
        color.toArray(),
        0,
        "Float32 instance color",
      );
      const matrix = space.clone().multiply(whorl.matrixWorld).multiply(local);
      const recovered = new THREE.Matrix4()
        .fromArray(result.frames.head)
        .invert()
        .multiply(new THREE.Matrix4().fromArray(instance.matrix));
      float32Difference = Math.max(
        float32Difference,
        ...local.elements.map((v, i) => Math.abs(v - recovered.elements[i])),
      );
      return { mesh, matrix };
    }
    if (s.kind === "sepal" || s.kind === "leaflet") {
      const mesh =
        s.kind === "sepal"
          ? oracle.sepals[s.sourceSepalIndex]
          : oracle.leafGroups[s.sourceSprigIndex].leaflets[
              s.sourceLeafletIndex
            ];
      assert.ok(mesh instanceof THREE.Mesh);
      assert.equal(
        mesh.morphTargetInfluences?.[0],
        0,
        "real support body zero fold",
      );
      assert.equal(
        instance.foldedWeight,
        0,
        "explicit neutral support-body zero fold",
      );
      return { mesh, matrix: space.clone().multiply(mesh.matrixWorld) };
    }
    assert.equal(instance.foldedWeight, undefined);
    const mesh =
      s.kind === "stem"
        ? oracle.stemMesh!
        : s.kind === "collar"
          ? oracle.collar
          : oracle.leafGroups[s.sourceSprigIndex].rachis;
    return { mesh, matrix: space.clone().multiply(mesh.matrixWorld) };
  };
  for (const instance of result.instances) {
    const { mesh, matrix } = meshFor(instance),
      geometry = result.geometries[instance.geometryIndex];
    assert.ok(geometry, "resolved available geometry ref");
    // Frozen LeafSprig creates three equal rachis objects; neutral data deduplicates them.
    if (
      (instance.source.kind === "petal" || instance.source.kind === "sepal") &&
      geometryByIndex.has(instance.geometryIndex)
    )
      assert.equal(
        geometryByIndex.get(instance.geometryIndex),
        mesh.geometry,
        "shared petal geometry binding",
      );
    geometryByIndex.set(instance.geometryIndex, mesh.geometry);
    if (
      instance.source.kind === "sepal" ||
      instance.source.kind === "leaflet"
    ) {
      const seed = instance.source.kind === "sepal" ? 32 : 73;
      assert.equal(
        oracle.geometryCalls.get(mesh.geometry)?.seed,
        seed,
        "observed unchanged frozen caller seed",
      );
      assert.equal(geometry.sourceSeed, seed);
      assert.equal(geometry.supportKind, seed === 32 ? "sepal" : "leaf-blade");
      assert.equal(mesh.geometry.morphTargetsRelative, false);
      const arrays = [
        ["positions", mesh.geometry.getAttribute("position").array],
        ["normals", mesh.geometry.getAttribute("normal").array],
        ["uvs", mesh.geometry.getAttribute("uv").array],
        ["colors", mesh.geometry.getAttribute("color").array],
        ["indices", mesh.geometry.index!.array],
        ["closedPositions", mesh.geometry.morphAttributes.position![0].array],
        ["closedNormals", mesh.geometry.morphAttributes.normal![0].array],
      ] as const;
      const buffers = new Set<ArrayBufferLike>();
      for (const [name, expected] of arrays) {
        const actual = geometry[name];
        assert.ok(actual);
        buffers.add(actual.buffer);
        assert.deepEqual(
          Buffer.from(actual.buffer, actual.byteOffset, actual.byteLength),
          Buffer.from(
            expected.buffer,
            expected.byteOffset,
            expected.byteLength,
          ),
          `support ${instance.source.kind} ${name} exact bytes`,
        );
      }
      assert.equal(
        buffers.size,
        7,
        "seven independently stored support buffers",
      );
      near(
        instance.matrix,
        matrix.elements,
        2e-14,
        "support body exact mount composition",
      );
    }

    near(
      instance.matrix,
      matrix.elements,
      2.5e-7,
      "composed instance matrix (Float32 petal boundary)",
    );
    near(
      geometry.positions,
      mesh.geometry.getAttribute("position").array,
      2e-8,
      "source base positions",
    );
    near(
      geometry.normals,
      mesh.geometry.getAttribute("normal").array,
      3e-7,
      "source normals",
    );
    near(geometry.indices, mesh.geometry.index!.array, 0, "topology");
    if (geometry.closedPositions)
      near(
        geometry.closedPositions,
        mesh.geometry.morphAttributes.position![0].array,
        0,
        "absolute fold positions",
      );
    const neutralMatrix = new THREE.Matrix4().fromArray(instance.matrix);
    for (let i = 0; i < geometry.positions.length / 3; i++) {
      const actual = mesh
        .getVertexPosition(i, new THREE.Vector3())
        .applyMatrix4(matrix);
      const p = new THREE.Vector3().fromArray(geometry.positions, i * 3);
      if (geometry.closedPositions)
        p.add(
          new THREE.Vector3()
            .fromArray(geometry.closedPositions, i * 3)
            .sub(p)
            .multiplyScalar(instance.foldedWeight!),
        );
      p.applyMatrix4(neutralMatrix);
      near(
        p.toArray(),
        actual.toArray(),
        instance.source.kind === "sepal" || instance.source.kind === "leaflet"
          ? 2e-14
          : 4e-7,
        "evaluated vertex (signed morph + Float32 petal instance)",
      );
      if (
        instance.source.kind !== "sepal" &&
        instance.source.kind !== "leaflet"
      )
        priorBounds.expandByPoint(actual);
      actualBounds.expandByPoint(actual);
      previewBounds.expandByPoint(p);
      vertices++;
    }
  }
  assert.equal(
    geometryByIndex.size,
    result.geometries.length,
    "no unreferenced available meshes",
  );
  assert.ok(
    float32Difference > 1e-9 && float32Difference < 6e-8,
    `Float32 witness absent or too large: ${float32Difference}`,
  );
  assert.equal(result.bounds.scope, "available-mesh-only");
  assert.equal(result.bounds.vertexCount, vertices);
  near(
    result.bounds.min,
    actualBounds.min.toArray(),
    4e-7,
    "actual tight bounds min",
  );
  near(
    result.bounds.max,
    actualBounds.max.toArray(),
    4e-7,
    "actual tight bounds max",
  );
  near(
    result.bounds.min,
    previewBounds.min.toArray(),
    1e-14,
    "neutral tight bounds min",
  );
  near(
    result.bounds.max,
    previewBounds.max.toArray(),
    1e-14,
    "neutral tight bounds max",
  );
  return { vertices, float32Difference, priorBounds };
}
