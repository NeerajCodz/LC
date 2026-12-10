import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  Matrix4,
  Euler,
  Vector3,
  Mesh,
  MeshBasicMaterial,
  REVISION,
} from "three";
import { createParametricShell } from "../../../../lib/three/parametricShell";
import {
  createCagePatch,
  PetalDynamics,
  type CagePatch,
} from "../../../../lib/three/petalDynamics";
import {
  bindCageGeometry,
  bindCageRaycast,
  CageDeformation,
} from "../../../../lib/three/petalDeformation";
import {
  specimenCages,
  specimenGeometry,
} from "../../../../lib/three/specimenModel";
import { TORENIA_MODEL } from "../../../../components/flowers/torenia/toreniaGeometry";
import type * as Runtime from "../../src/legacy-cage-transfer-preview/index";
const api: typeof Runtime = await import(
  process.env.LC_CAGE_RUNTIME ??
    "../../src/legacy-cage-transfer-preview/index.ts"
);
const { bindLegacyCage, packLegacyCageState, deformLegacyCagePositions } = api;
const root = new URL("../../../../", import.meta.url);
let comparedVertices = 0;
const sample = (
  u: number,
  v: number,
  open: number,
): [number, number, number] => [u * 0.08, v * 0.1, open * v * v * 0.02];
const identity = () => new Matrix4();
const rigid = () =>
  new Matrix4()
    .makeRotationFromEuler(new Euler(0.37, -0.51, 0.23))
    .setPosition(0.7, -0.4, 0.2)
    .invert();
const uniform = () =>
  new Matrix4()
    .makeRotationFromEuler(new Euler(0.37, -0.51, 0.23))
    .scale(new Vector3(1.15, 1.15, 1.15))
    .setPosition(0.7, -0.4, 0.2)
    .invert();
const matrixBuffers = (matrices: Matrix4[]) =>
  matrices.map((m) => Float64Array.from(m.elements));
const bind = (
  uv: Float32Array,
  patch: CagePatch,
  offset = 0,
  mapping?: {
    mapUv: (u: number, v: number) => [number, number];
    thickness: number;
  },
) => bindLegacyCage(uv, patch, offset, mapping);
function state(sim: PetalDynamics) {
  return {
    positions: sim.positions,
    rest: sim.rest,
    normals: sim.normals,
    restNormals: sim.restNormals,
    surface: sim.surface,
  };
}
function perturb(sim: PetalDynamics) {
  for (let i = 0; i < sim.surface.length; i++)
    if (sim.inverseMass[i]) {
      sim.positions[i * 3] += 0.013 * Math.sin(i + 0.2);
      sim.positions[i * 3 + 1] -= 0.02;
      sim.positions[i * 3 + 2] += 0.009 * Math.cos(i + 0.7);
      sim.normals[i * 3] += 0.14;
      sim.normals[i * 3 + 1] -= 0.11;
    }
}
function compare(
  geometry: ReturnType<typeof createParametricShell>,
  patch: CagePatch,
  sim: PetalDynamics,
  matrices: Matrix4[],
  offset = 0,
  mapping?: {
    mapUv: (u: number, v: number) => [number, number];
    thickness: number;
  },
) {
  const uv = geometry.getAttribute("uv").array as Float32Array;
  const binding = bind(uv, patch, offset, mapping);
  bindCageGeometry(geometry, patch, offset, mapping);
  assert.deepEqual(binding.indices, geometry.getAttribute("cageIndices").array);
  assert.deepEqual(binding.weights, geometry.getAttribute("cageWeights").array);
  assert.deepEqual(binding.sides, geometry.getAttribute("cageSide").array);
  const before = [
    sim.positions.slice(),
    sim.rest.slice(),
    sim.normals.slice(),
    sim.restNormals.slice(),
  ];
  const packed = new Float32Array(Math.max(1, sim.surface.length) * 8).fill(42);
  const actual = packLegacyCageState(
    state(sim),
    matrixBuffers(matrices),
    packed,
  );
  assert.equal(actual, packed, "caller-owned output reused");
  const oracle = new CageDeformation(sim);
  oracle.update(matrices);
  assert.deepEqual(
    packed,
    oracle.data,
    "packed displacement and normal delta exact Float32 equality",
  );
  assert.deepEqual(
    [sim.positions, sim.rest, sim.normals, sim.restNormals],
    before,
    "packing must not mutate solver state",
  );
  const material = new MeshBasicMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.updateMorphTargets();
  const original = mesh.getVertexPosition;
  const cleanup = bindCageRaycast(mesh, oracle);
  let vertices = 0;
  try {
    for (const influence of [0, 0.5, 1]) {
      mesh.morphTargetInfluences![0] = influence;
      const count = uv.length / 2;
      const base = new Float64Array(count * 3);
      const p = new Vector3();
      for (let i = 0; i < count; i++)
        original.call(mesh, i, p).toArray(base, i * 3);
      for (const enabled of [false, true]) {
        oracle.setEnabled(enabled);
        const target = new Float64Array(base.length).fill(123);
        assert.equal(
          deformLegacyCagePositions(
            base,
            binding,
            packed,
            sim.surface.length,
            enabled,
            target,
          ),
          target,
        );
        for (let i = 0; i < count; i++) {
          const expected = mesh.getVertexPosition(i, p);
          assert.equal(target[i * 3], expected.x, `x ${i}`);
          assert.equal(target[i * 3 + 1], expected.y, `y ${i}`);
          assert.equal(target[i * 3 + 2], expected.z, `z ${i}`);
        }
        const inPlace = base.slice();
        deformLegacyCagePositions(
          inPlace,
          binding,
          packed,
          sim.surface.length,
          enabled,
          inPlace,
        );
        assert.deepEqual(inPlace, target);
        vertices += count;
      }
    }
  } finally {
    cleanup();
    material.dispose();
    oracle.dispose();
    geometry.dispose();
  }
  comparedVertices += vertices;
  return vertices;
}

test("oracle production modules match frozen 6c3604f and Three r185", () => {
  assert.equal(REVISION, "185");
  const manifest = JSON.parse(
    readFileSync(new URL("./oracle-sha256.json", import.meta.url), "utf8"),
  ) as Record<string, string>;
  for (const [path, hash] of Object.entries(manifest))
    assert.equal(
      createHash("sha256")
        .update(readFileSync(new URL(path, root)))
        .digest("hex"),
      hash,
      path,
    );
});

for (const periodic of [false, true])
  for (const grid of [8, 24])
    for (const [name, matrix] of [
      ["identity", identity],
      ["rigid", rigid],
      ["uniform", uniform],
    ] as const) {
      test(`synthetic ${periodic ? "periodic" : "open"} grid ${grid} ${name}: binding, packing and actual morphed Mesh vertices`, () => {
        const patch = createCagePatch({
          columns: 3,
          rows: 4,
          thickness: 0.012,
          sample,
          periodic,
        });
        const sim = new PetalDynamics([patch]);
        sim.setRest(0, 0.5);
        sim.reset();
        perturb(sim);
        const geometry = createParametricShell({
          columns: grid,
          rows: grid,
          thickness: 0.012,
          sample,
          periodic,
        });
        assert.ok(compare(geometry, patch, sim, [matrix()]) > 0);
      });
    }
for (const constrained of [false, true])
  for (const quality of ["low", "high"] as const) {
    test(`authored Torenia first trumpet ${constrained ? "constrained" : "full"} cage / ${quality} display`, () => {
      const surface = TORENIA_MODEL.surfaces[0];
      const { patches } = specimenCages(
        { clusters: TORENIA_MODEL.clusters, surfaces: [surface], organs: [] },
        constrained,
      );
      const patch = patches[0];
      assert.deepEqual(
        [patch.columns, patch.rows],
        constrained ? [8, 5] : [16, 7],
      );
      const sim = new PetalDynamics(patches, constrained);
      sim.setRest(0, 0.5);
      sim.reset();
      perturb(sim);
      assert.equal(sim.surface.length, constrained ? 48 : 128);
      assert.ok(
        compare(specimenGeometry(surface, quality), patch, sim, [uniform()]) >
          0,
      );
    });
  }
test("mapping preserves periodic wrap, clamped V and original-UV side taper with nonzero cage offset", () => {
  const patch = createCagePatch({
    columns: 3,
    rows: 4,
    thickness: 0.012,
    sample,
    periodic: true,
  });
  const sim = new PetalDynamics([patch, patch]);
  sim.setRest(0, 0.8);
  sim.setRest(1, 0.4);
  sim.reset();
  perturb(sim);
  compare(
    createParametricShell({ columns: 8, rows: 8, thickness: 0.006, sample }),
    patch,
    sim,
    [identity(), uniform()],
    sim.offsets[1],
    { mapUv: (u, v) => [u * 3 - 1.25, v * 2 - 0.3], thickness: 0.006 },
  );
});
test("edge UV values preserve legacy periodic seam without mapping vs wrap with mapping", () => {
  const patch = createCagePatch({
    columns: 3,
    rows: 4,
    thickness: 0.012,
    sample,
    periodic: true,
  });
  const uv = new Float32Array([-1, -0.5, 0, 0, 1, 1, 2, 1.5]);
  const a = bind(uv, patch),
    b = bind(uv, patch, 0, { mapUv: (u, v) => [u, v], thickness: 0.012 });
  assert.deepEqual([...a.indices.slice(8, 12)], [11, 9, 14, 12]);
  assert.deepEqual([...a.weights.slice(8, 12)], [0, 0, 0, 1]);
  assert.deepEqual([...b.indices.slice(8, 12)], [9, 10, 12, 13]);
  assert.deepEqual([...b.weights.slice(8, 12)], [0, 0, 1, 0]);
  assert.ok(a.sides[0] > 0 && a.sides[3] < 0);
});
test("zero normals use the legacy length fallback without NaN; independent output buffers", () => {
  const patch = createCagePatch({
    columns: 1,
    rows: 1,
    thickness: 0.01,
    sample,
  });
  const sim = new PetalDynamics([patch]);
  sim.normals.fill(0);
  sim.restNormals.fill(0);
  const a = new Float32Array(32),
    b = new Float32Array(32);
  packLegacyCageState(state(sim), matrixBuffers([identity()]), a);
  packLegacyCageState(state(sim), matrixBuffers([identity()]), b);
  assert.deepEqual(a, b);
  a[0] = 123;
  assert.notEqual(a[0], b[0]);
  assert.ok([...b].every(Number.isFinite));
});
test("empty state and empty display are supported with the legacy eight-float minimum", () => {
  const s = {
    positions: new Float64Array(),
    rest: new Float64Array(),
    normals: new Float64Array(),
    restNormals: new Float64Array(),
    surface: new Uint16Array(),
  };
  const packed = new Float32Array(8).fill(17);
  packLegacyCageState(s, [], packed);
  assert.deepEqual(packed, new Float32Array(8));
  const binding = {
    indices: new Float32Array(),
    weights: new Float32Array(),
    sides: new Float32Array(),
  };
  const out = new Float64Array();
  assert.equal(
    deformLegacyCagePositions(out, binding, packed, 0, true, out),
    out,
  );
});
const patch = createCagePatch({ columns: 1, rows: 1, thickness: 0.01, sample });
for (const [label, uv, p] of [
  ["odd UV", new Float32Array([0]), patch],
  ["NaN UV", new Float32Array([NaN, 0]), patch],
  ["bad columns", new Float32Array([0, 0]), { ...patch, columns: 0 }],
  ["oversized cage", new Float32Array([0, 0]), { ...patch, columns: 2048 }],
  ["negative thickness", new Float32Array([0, 0]), { ...patch, thickness: -1 }],
] as const)
  test(`reject ${label}`, () => assert.throws(() => bind(uv, p), RangeError));
test("reject malformed mapping and unrepresentable node offsets", () => {
  assert.throws(() => bind(new Float32Array([0, 0]), patch, 2048), RangeError);
  assert.throws(
    () =>
      bind(new Float32Array([0, 0]), patch, 0, {
        mapUv: () => [NaN, 0],
        thickness: 0.01,
      }),
    RangeError,
  );
});
for (const [name, matrix] of [
  ["nonuniform", new Matrix4().makeScale(1, 2, 1)],
  [
    "shear",
    new Matrix4().set(1, 0.1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1),
  ],
  ["reflection", new Matrix4().makeScale(-1, 1, 1)],
  ["singular", new Matrix4().makeScale(0, 0, 0)],
  ["perspective", new Matrix4().makePerspective(-1, 1, 1, -1, 1, 10)],
] as const)
  test(`reject unsupported ${name} inverse before writing output`, () => {
    const sim = new PetalDynamics([patch]);
    const out = new Float32Array(32).fill(17);
    assert.throws(
      () => packLegacyCageState(state(sim), matrixBuffers([matrix]), out),
      RangeError,
    );
    assert.ok(out.every((v) => v === 17));
  });
test("reject malformed state, missing surface matrix and nonfinite state without partial writes", () => {
  const sim = new PetalDynamics([patch]);
  const out = new Float32Array(32).fill(17);
  assert.throws(
    () =>
      packLegacyCageState(
        { ...state(sim), positions: new Float64Array(1) },
        matrixBuffers([identity()]),
        out,
      ),
    RangeError,
  );
  sim.surface[3] = 1;
  assert.throws(
    () => packLegacyCageState(state(sim), matrixBuffers([identity()]), out),
    RangeError,
  );
  sim.surface[3] = 0;
  sim.positions[11] = Infinity;
  assert.throws(
    () => packLegacyCageState(state(sim), matrixBuffers([identity()]), out),
    RangeError,
  );
  assert.ok(out.every((v) => v === 17));
});
test("reject malformed bindings, packed lengths and partially overlapping targets before writes", () => {
  const binding = bind(new Float32Array([0, 0, 1, 1]), patch);
  const base = new Float64Array(6),
    target = new Float64Array(6).fill(17),
    packed = new Float32Array(32);
  binding.indices[7] = 4;
  assert.throws(
    () => deformLegacyCagePositions(base, binding, packed, 4, true, target),
    RangeError,
  );
  binding.indices[7] = 3;
  binding.weights[7] = NaN;
  assert.throws(
    () => deformLegacyCagePositions(base, binding, packed, 4, true, target),
    RangeError,
  );
  binding.weights[7] = 1;
  assert.throws(
    () =>
      deformLegacyCagePositions(
        base,
        binding,
        new Float32Array(31),
        4,
        true,
        target,
      ),
    RangeError,
  );
  assert.ok(target.every((v) => v === 17));
  const buffer = new ArrayBuffer(56);
  const src = new Float64Array(buffer, 0, 6),
    dst = new Float64Array(buffer, 8, 6);
  assert.throws(
    () => deformLegacyCagePositions(src, binding, packed, 4, true, dst),
    RangeError,
  );
});
test("runtime has no imports or host/renderer dependencies", () => {
  const source = readFileSync(
    new URL("../../src/legacy-cage-transfer-preview/index.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /\b(?:import|require)\s*(?:\(|[{'"*])/);
  assert.doesNotMatch(
    source,
    /\b(?:document|window|DataTexture|BufferGeometry|PetalDynamics)\b/,
  );
  assert.ok(fileURLToPath(root).length > 0);
});

for (const constrained of [false, true])
  test(`solved Torenia state after twelve wind steps, ${constrained ? "constrained" : "full"} tier`, () => {
    const surface = TORENIA_MODEL.surfaces[0];
    const { patches } = specimenCages(
      { clusters: TORENIA_MODEL.clusters, surfaces: [surface], organs: [] },
      constrained,
    );
    const sim = new PetalDynamics(patches, constrained);
    const inverse = uniform();
    sim.setRest(0, 0.5, inverse.clone().invert().elements);
    sim.reset();
    for (let frame = 0; frame < 12; frame++)
      sim.step(1 / 60, {
        wind: 1,
        time: frame / 60,
        pulse: 0,
        x: 0,
        y: 0,
        z: 0,
        proximity: 0,
      });
    assert.ok(
      sim.positions.some((value, i) => value !== sim.rest[i]),
      "actual solved state is nontrivial",
    );
    for (const quality of ["low", "high"] as const)
      compare(specimenGeometry(surface, quality), patches[0], sim, [inverse]);
  });

test("packing rejects overlapping state/output buffers and excess inverse capacity without writes", () => {
  const sim = new PetalDynamics([patch]);
  const buffer = new ArrayBuffer(128);
  const rest = new Float64Array(buffer, 0, 12);
  const target = new Float32Array(buffer, 0, 32).fill(17);
  assert.throws(
    () =>
      packLegacyCageState(
        { ...state(sim), rest },
        matrixBuffers([identity()]),
        target,
      ),
    RangeError,
  );
  assert.ok(target.every((v) => v === 17));
  const out = new Float32Array(32).fill(17);
  assert.throws(
    () =>
      packLegacyCageState(
        state(sim),
        Array.from({ length: 2049 }, () =>
          Float64Array.from(identity().elements),
        ),
        out,
      ),
    RangeError,
  );
  assert.ok(out.every((v) => v === 17));
});
test("preview rejects numeric extremes, invalid enabled state and nonfinite packed data", () => {
  assert.throws(() => bind(new Float32Array([1e7, 0]), patch), RangeError);
  const sim = new PetalDynamics([patch]);
  const out = new Float32Array(32).fill(17);
  sim.positions[0] = 1e7;
  assert.throws(
    () => packLegacyCageState(state(sim), matrixBuffers([identity()]), out),
    RangeError,
  );
  const binding = bind(new Float32Array([0, 0]), patch),
    base = new Float64Array(3),
    target = new Float64Array(3).fill(17);
  assert.throws(
    () =>
      deformLegacyCagePositions(
        base,
        binding,
        out,
        4,
        1 as unknown as boolean,
        target,
      ),
    RangeError,
  );
  out[31] = NaN;
  assert.throws(
    () => deformLegacyCagePositions(base, binding, out, 4, true, target),
    RangeError,
  );
  assert.ok(target.every((v) => v === 17));
});

test("reports exact CPU position comparisons", (t) => {
  assert.ok(comparedVertices > 0);
  t.diagnostic(
    `${comparedVertices} exact Mesh.getVertexPosition comparisons across the full fixture matrix`,
  );
});
