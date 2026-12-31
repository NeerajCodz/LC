import assert from "node:assert/strict";
import test from "node:test";
import {
  Box3,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Scene,
  Sphere,
  Texture,
  Vector3,
  type BufferAttribute,
} from "three";
import {
  createLegacyRoseShellPreview,
  type LegacyRoseShellBuffers,
} from "../../../geometry/src/rose/legacy-shell-preview";
import {
  legacyShell,
  roseLayers,
} from "../../../geometry/tests/rose-shell-preview/oracle";
import { createRoseShellMeshPreview } from "./index";

function buffers() {
  return createLegacyRoseShellPreview(0, 1607, "overview");
}

function attributes(geometry: BufferGeometry) {
  return [
    geometry.getAttribute("position"),
    geometry.getAttribute("normal"),
    geometry.getAttribute("uv"),
    geometry.getAttribute("color"),
    geometry.getIndex(),
    geometry.morphAttributes.position?.[0],
    geometry.morphAttributes.normal?.[0],
  ] as const;
}

function sourceArrays(source: LegacyRoseShellBuffers) {
  return [
    source.positions,
    source.normals,
    source.uvs,
    source.colors,
    source.indices,
    source.closedPositions,
    source.closedNormals,
  ] as const;
}

test("wraps real neutral shell buffers in Three without changing legacy layout or folded normals", (t) => {
  const material = new MeshBasicMaterial();
  t.after(() => material.dispose());

  // Include a different profile, tessellation and seed to reject a hard-coded fixture.
  for (const [layer, seed, quality] of [
    [0, 1607, "overview"],
    [4, 413, "low"],
  ] as const) {
    const source = createLegacyRoseShellPreview(layer, seed, quality);
    const legacy = legacyShell(roseLayers[layer]!.profile, seed, quality);
    const instance = createRoseShellMeshPreview(source, material);
    try {
      assert.equal(
        instance.mesh.constructor,
        Mesh,
        "uses a plain Mesh, not InstancedMesh",
      );
      assert.equal(instance.mesh.material, material);
      assert.equal(instance.mesh.geometry.morphTargetsRelative, false);
      assert.deepEqual(instance.mesh.morphTargetInfluences, [0]);
      const oracle = attributes(legacy);
      const actual = attributes(instance.mesh.geometry);
      const inputs = sourceArrays(source);

      for (let i = 0; i < inputs.length; i++) {
        const observed = actual[i];
        const expected = oracle[i];
        const input = inputs[i]!;
        assert.ok(observed && expected, `missing attribute ${i}`);
        assert.equal(observed.itemSize, [3, 3, 2, 3, 1, 3, 3][i]);
        assert.equal(observed.normalized, expected.normalized);
        assert.deepEqual(
          observed.array,
          expected.array,
          `legacy attribute ${i}`,
        );
        assert.deepEqual(observed.array, input, `neutral attribute ${i}`);
        assert.notEqual(
          observed.array.buffer,
          input.buffer,
          `aliased attribute ${i}`,
        );
      }
    } finally {
      instance.dispose();
      legacy.dispose();
    }
  }
});

test("fold updates reject nonfinite and out-of-range weights without changing the pose", (t) => {
  const material = new MeshBasicMaterial();
  const instance = createRoseShellMeshPreview(buffers(), material);
  t.after(() => {
    instance.dispose();
    material.dispose();
  });
  instance.setFoldWeight(0.25);
  for (const bad of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    -0.01,
    -0.0072,
    -Number.MIN_VALUE,
    1.01,
  ]) {
    assert.throws(() => instance.setFoldWeight(bad), RangeError, String(bad));
    assert.equal(instance.mesh.morphTargetInfluences?.[0], 0.25);
  }
  instance.setFoldWeight(1);
  assert.equal(instance.mesh.morphTargetInfluences?.[0], 1);
  instance.setFoldWeight(0);
  assert.equal(instance.mesh.morphTargetInfluences?.[0], 0);
});

type XYZ = [number, number, number];
const foldOnlyOrigin: XYZ = [2.6, 0.023, 0.023];
const foldOnlyOutsideOpenBox: XYZ = [0.03, 3, 0.303];
const alongX: XYZ = [-1, 0, 0];
const alongY: XYZ = [0, -1, 0];

function cast(mesh: Mesh, origin: XYZ, direction: XYZ) {
  return new Raycaster(
    new Vector3(...origin),
    new Vector3(...direction),
  ).intersectObject(mesh, false)[0];
}

const signedFoldOptions = {
  foldWeightProfile: "frozen-authored-no-motion",
} as const;
const signedMinimum = -0.0072;

function extrapolatingTriangle(): LegacyRoseShellBuffers {
  // Independent arithmetic fixture, not legacy or botanical evidence. At the
  // signed minimum, the right edge moves from x=2 to x=2+4*0.0072.
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  return {
    sourceRevision: "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5",
    sourceLayerIndex: 0,
    coordinateSpace: "legacy-unmeasured",
    columns: 1,
    rows: 1,
    positions: new Float32Array([-2, 0, 0, 2, -1, 0, 2, 1, 0]),
    normals,
    uvs: new Float32Array([0, 0.5, 1, 0, 1, 1]),
    colors: new Float32Array(9).fill(1),
    indices: new Uint16Array([0, 1, 2]),
    closedPositions: new Float32Array([-1, 0, 0, -2, -1, 0, -2, 1, 0]),
    closedNormals: normals.slice(),
  };
}

test("frozen no-motion Rose profile preserves raw signed binary64 weights", (t) => {
  const material = new MeshBasicMaterial();
  const instance = createRoseShellMeshPreview(
    buffers(),
    material,
    signedFoldOptions,
  );
  t.after(() => {
    instance.dispose();
    material.dispose();
  });

  assert.equal(instance.mesh.morphTargetInfluences?.[0], 0);
  const signedSample = -0.003123456789123456;
  assert.notEqual(Math.fround(signedSample), signedSample);
  for (const weight of [
    signedMinimum,
    signedSample,
    -Number.MIN_VALUE,
    -0,
    0,
    0.5,
    1,
  ]) {
    instance.setFoldWeight(weight);
    assert.equal(instance.mesh.morphTargetInfluences?.[0], weight);
  }
  instance.setFoldWeight(signedSample);
  for (const weight of [
    -0.007200000000000001,
    1 + Number.EPSILON,
    Infinity,
    -Infinity,
    NaN,
  ]) {
    assert.throws(
      () => instance.setFoldWeight(weight),
      RangeError,
      String(weight),
    );
    assert.equal(instance.mesh.morphTargetInfluences?.[0], signedSample);
  }
});

for (const bound of ["box", "sphere"] as const) {
  test(`signed ${bound} independently keeps an extrapolated CPU hit`, (t) => {
    const material = new MeshBasicMaterial({ side: DoubleSide });
    const instance = createRoseShellMeshPreview(
      extrapolatingTriangle(),
      material,
      signedFoldOptions,
    );
    // An independent Mesh isolates bounds from the handle's input validation.
    const geometry = instance.mesh.geometry.clone();
    const mesh = new Mesh(geometry, material);
    mesh.morphTargetInfluences![0] = signedMinimum;
    t.after(() => {
      geometry.dispose();
      instance.dispose();
      material.dispose();
    });

    // The ray hits the signed triangle, but is outside x<=2 and outside the
    // original sphere (its squared distance from the Z axis exceeds 5).
    const origin: XYZ = [2.025, 0.99, 4];
    const direction: XYZ = [0, 0, -1];
    if (bound === "box") {
      geometry.boundingSphere = new Sphere(new Vector3(), 100);
    } else {
      geometry.boundingBox = null;
    }
    assert.equal(
      cast(mesh, origin, direction)?.faceIndex,
      0,
      `${bound} clipped the signed hit`,
    );

    if (bound === "box") geometry.computeBoundingBox();
    else geometry.computeBoundingSphere();
    assert.equal(
      cast(mesh, origin, direction),
      undefined,
      `the original ${bound} must cull`,
    );
  });
}

test("signed box rounds the extrapolated endpoint outward instead of rounding it in", (t) => {
  const material = new MeshBasicMaterial();
  const instance = createRoseShellMeshPreview(
    extrapolatingTriangle(),
    material,
    signedFoldOptions,
  );
  t.after(() => {
    instance.dispose();
    material.dispose();
  });
  const box = instance.mesh.geometry.boundingBox;
  assert.ok(box);
  // 2 + 4*abs(-0.0072) rounds DOWN to 2.0288 in binary64. Its next
  // representable neighbor on the high side is the first safe upper bound.
  assert.ok(box.max.x >= 2.0288000000000004, String(box.max.x));
});

test("signed box includes CPU subtraction cancellation at the folded endpoint", (t) => {
  const source = extrapolatingTriangle();
  for (let i = 2; i < source.positions.length; i += 3) {
    source.positions[i] = 1;
    source.closedPositions[i] = 2 ** -60;
  }
  const material = new MeshBasicMaterial();
  const instance = createRoseShellMeshPreview(
    source,
    material,
    signedFoldOptions,
  );
  t.after(() => {
    instance.dispose();
    material.dispose();
  });

  instance.setFoldWeight(1);
  const point = instance.mesh.getVertexPosition(0, new Vector3());
  assert.equal(
    point.z,
    0,
    "Three's binary64 closed-open subtraction rounds to -1",
  );
  assert.ok(instance.mesh.geometry.boundingBox?.containsPoint(point));
  assert.ok(instance.mesh.geometry.boundingSphere?.containsPoint(point));
});

test("signed box and sphere contain vertices from all six public authored shell layers", (t) => {
  const material = new MeshBasicMaterial();
  t.after(() => material.dispose());
  const point = new Vector3();
  for (let layer = 0; layer < 6; layer++) {
    const source = createLegacyRoseShellPreview(layer, 1607, "overview");
    const instance = createRoseShellMeshPreview(
      source,
      material,
      signedFoldOptions,
    );
    try {
      const mesh = instance.mesh;
      const { boundingBox, boundingSphere } = mesh.geometry;
      assert.ok(boundingBox && boundingSphere);
      for (const weight of [signedMinimum, -0.003123456789123456, 0, 0.5, 1]) {
        instance.setFoldWeight(weight);
        for (let i = 0; i < source.positions.length / 3; i++) {
          mesh.getVertexPosition(i, point);
          const label = `layer ${layer}, weight ${weight}, vertex ${i}`;
          assert.ok(boundingBox.containsPoint(point), `box: ${label}`);
          assert.ok(boundingSphere.containsPoint(point), `sphere: ${label}`);
        }
      }
    } finally {
      instance.dispose();
    }
  }
});

test("CPU picking agrees with the independent legacy mesh at open, intermediate and folded poses", (t) => {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const instance = createRoseShellMeshPreview(buffers(), material);
  const legacy = legacyShell(roseLayers[0]!.profile, 1607, "overview");
  const oracleMesh = new Mesh(legacy, material);
  t.after(() => {
    instance.dispose();
    legacy.dispose();
    material.dispose();
  });

  const probes = [
    {
      origin: [2.6, 0.075, 0.013] as XYZ,
      direction: alongX,
      hits: [null, [11, 2.47626528], null],
    },
    {
      origin: foldOnlyOrigin,
      direction: alongX,
      hits: [null, null, [6, 2.58481585]],
    },
    {
      origin: foldOnlyOutsideOpenBox,
      direction: alongY,
      hits: [null, null, [55, 2.40870824]],
    },
  ] as const;
  for (const [i, weight] of [0, 0.5, 1].entries()) {
    instance.setFoldWeight(weight);
    oracleMesh.morphTargetInfluences![0] = weight;
    for (const { origin, direction, hits } of probes) {
      const expected = hits[i];
      const oracle = cast(oracleMesh, origin, direction);
      const actual = cast(instance.mesh, origin, direction);
      const label = `weight ${weight}; ray ${origin} => ${direction}`;
      if (expected === null) {
        assert.equal(oracle, undefined, label);
        assert.equal(actual, undefined, label);
      } else {
        assert.ok(expected && actual && oracle, label);
        assert.equal(oracle.faceIndex, expected[0], label);
        assert.ok(Math.abs(oracle.distance - expected[1]!) <= 1e-7, label);
        assert.equal(actual.faceIndex, oracle.faceIndex, label);
        assert.equal(actual.distance, oracle.distance, label);
        assert.deepEqual(actual.point.toArray(), oracle.point.toArray(), label);
      }
    }
  }
});

test("broad-phase bounds contain both endpoints and do not cull an outside-open-box folded hit", (t) => {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const instance = createRoseShellMeshPreview(buffers(), material);
  t.after(() => {
    instance.dispose();
    material.dispose();
  });
  const mesh = instance.mesh;
  const { boundingBox, boundingSphere } = mesh.geometry;
  assert.ok(
    boundingBox && boundingSphere,
    "adapter must compute both bounds up front",
  );
  for (const weight of [0, 0.5, 1]) {
    instance.setFoldWeight(weight);
    const vertex = new Vector3();
    const vertexCount = mesh.geometry.getAttribute("position").count;
    for (let i = 0; i < vertexCount; i++) {
      mesh.getVertexPosition(i, vertex);
      assert.ok(
        boundingBox.containsPoint(vertex),
        `box: pose ${weight}, vertex ${i}`,
      );
      assert.ok(
        boundingSphere.distanceToPoint(vertex) <= 1e-12,
        `sphere: pose ${weight}, vertex ${i}`,
      );
    }
  }

  assert.equal(cast(mesh, foldOnlyOutsideOpenBox, alongY)?.faceIndex, 55);
  mesh.geometry.boundingBox = new Box3().setFromBufferAttribute(
    mesh.geometry.getAttribute("position") as BufferAttribute,
  );
  assert.equal(
    cast(mesh, foldOnlyOutsideOpenBox, alongY),
    undefined,
    "regression control: an open-only AABB hides the folded hit",
  );
  mesh.geometry.boundingBox = boundingBox;
  assert.equal(cast(mesh, foldOnlyOutsideOpenBox, alongY)?.faceIndex, 55);
});

test("the folded sphere reaches beyond an open-only sphere on the inner authored profile", (t) => {
  const material = new MeshBasicMaterial();
  const instance = createRoseShellMeshPreview(
    createLegacyRoseShellPreview(5, 1607, "overview"),
    material,
  );
  const open = new BufferGeometry();
  t.after(() => {
    instance.dispose();
    open.dispose();
    material.dispose();
  });

  const mesh = instance.mesh;
  open.setAttribute("position", mesh.geometry.getAttribute("position"));
  open.computeBoundingSphere();
  assert.ok(open.boundingSphere && mesh.geometry.boundingSphere);
  const openSphere = open.boundingSphere;
  const fullSphere = mesh.geometry.boundingSphere;
  instance.setFoldWeight(1);

  let farthestOutsideOpenSphere = -Infinity;
  const vertex = new Vector3();
  for (let i = 0; i < mesh.geometry.getAttribute("position").count; i++) {
    mesh.getVertexPosition(i, vertex);
    farthestOutsideOpenSphere = Math.max(
      farthestOutsideOpenSphere,
      openSphere.distanceToPoint(vertex),
    );
    assert.ok(
      fullSphere.distanceToPoint(vertex) <= 1e-12,
      `folded vertex ${i}`,
    );
  }
  assert.ok(
    farthestOutsideOpenSphere > 0.002,
    "open-only sphere does not cover this real folded shell",
  );
});

test("instances share no mutable buffers or pose, even when a host reuses inputs", (t) => {
  const source = buffers();
  const material = new MeshBasicMaterial();
  const first = createRoseShellMeshPreview(source, material);
  const second = createRoseShellMeshPreview(source, material);
  t.after(() => {
    first.dispose();
    second.dispose();
    material.dispose();
  });

  first.setFoldWeight(1);
  assert.deepEqual(second.mesh.morphTargetInfluences, [0]);
  const firstAttributes = attributes(first.mesh.geometry);
  const secondAttributes = attributes(second.mesh.geometry);
  for (const [i, sourceArray] of sourceArrays(source).entries()) {
    const firstArray = firstAttributes[i]?.array;
    const secondArray = secondAttributes[i]?.array;
    assert.ok(firstArray && secondArray);
    const expected = secondArray[0]!;
    const other = expected === 255 ? 254 : 255;
    sourceArray[0] = other;
    assert.equal(
      firstArray[0],
      expected,
      `source aliases first attribute ${i}`,
    );
    assert.equal(
      secondArray[0],
      expected,
      `source aliases second attribute ${i}`,
    );
    firstArray[0] = other;
    assert.equal(secondArray[0], expected, `instances alias attribute ${i}`);
  }
});

test("dispose detaches once and releases only owned geometry, preventing stale handle access", (t) => {
  // CPU-only host under Node, with no renderer, DOM, app or scheduler.
  assert.equal(typeof globalThis.document, "undefined");
  const host = new Scene();
  const map = new Texture();
  const material = new MeshBasicMaterial({ map });
  const source = buffers();
  const first = createRoseShellMeshPreview(source, material);
  const second = createRoseShellMeshPreview(source, material);
  t.after(() => {
    first.dispose();
    second.dispose();
    material.dispose();
    map.dispose();
  });

  const mesh = first.mesh;
  host.add(mesh, second.mesh);
  let detaches = 0;
  let geometryDisposals = 0;
  let materialDisposals = 0;
  let mapDisposals = 0;
  let secondDisposals = 0;
  mesh.addEventListener("removed", () => {
    detaches++;
  });
  mesh.geometry.addEventListener("dispose", () => {
    geometryDisposals++;
  });
  second.mesh.geometry.addEventListener("dispose", () => {
    secondDisposals++;
  });
  material.addEventListener("dispose", () => {
    materialDisposals++;
  });
  map.addEventListener("dispose", () => {
    mapDisposals++;
  });

  first.dispose();
  first.dispose();
  assert.equal(mesh.parent, null);
  assert.deepEqual(host.children, [second.mesh]);
  assert.deepEqual(
    [
      detaches,
      geometryDisposals,
      materialDisposals,
      mapDisposals,
      secondDisposals,
    ],
    [1, 1, 0, 0, 0],
  );
  assert.throws(() => first.mesh, /disposed/);
  assert.throws(() => first.setFoldWeight(0.5), /disposed/);
  second.setFoldWeight(0.5);
  assert.equal(second.mesh.morphTargetInfluences?.[0], 0.5);
});
