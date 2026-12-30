import assert from "node:assert/strict";
import { test } from "node:test";
import {
  sampleParametricShell,
  validateParametricShell,
  type ShellOptions,
} from "../../../packages/geometry/src/parametric-shell/index.mjs";
import { plane, strip, cuff } from "./controls.mjs";

test("reject invalid dimensions, thickness and budgets before sampling", () => {
  let calls = 0;
  for (const [property, value] of [
    ["columns", 0],
    ["rows", 1.5],
    ["columns", Number.MAX_SAFE_INTEGER],
    ["rows", Infinity],
    ["thickness", -0],
    ["thickness", NaN],
    ["periodic", 1],
  ] as const) {
    assert.throws(
      () =>
        sampleParametricShell("bounds", {
          ...strip,
          [property]: value,
          sample() {
            calls++;
            return [0, 0, 0];
          },
        }),
      new RegExp("bounds/shell " + property),
    );
  }
  assert.throws(
    () =>
      sampleParametricShell("bounds", {
        ...plane,
        columns: 512,
        rows: 512,
        sample() {
          calls++;
          return [0, 0, 0];
        },
      }),
    /bounds\/shell vertices/,
  );
  assert.throws(
    () => sampleParametricShell("bounds", { ...cuff, columns: 2 }),
    /bounds\/shell columns/,
  );
  assert.equal(calls, 0);
  assert.throws(() => sampleParametricShell("../unknown", plane), /organId/);
});

test("both poses reject non-finite samples, singular differential, slivers and inverted skin", () => {
  const reject = (sample: ShellOptions["sample"], diagnostic: RegExp) => {
    assert.throws(
      () => sampleParametricShell("bad", { ...plane, sample }),
      diagnostic,
    );
  };
  reject((u, v) => [u, v, NaN], /bad\/shell position\[0\].*finite/);
  reject(
    (u, v, o) => [u, v, o ? 0 : Infinity],
    /bad\/shell closedPosition\[0\].*finite/,
  );
  reject((u, v) => [u, v, 1e40], /bad\/shell position\[0\].*Float32/);
  reject((u) => [u, u, 0], /bad\/shell position\[0\].*differential/);
  reject((u, v) => [1e-8 * u, v, 0], /bad\/shell position\[0\].*sliver/);
  reject(
    (u, v) => [u - 0.5 * Math.sin(2 * Math.PI * u), v, 0],
    /bad\/shell position\[0\].*winding/,
  );
  assert.throws(
    () => sampleParametricShell("bad", { ...plane, thickness: 1e-70 }),
    /bad\/shell position.*collaps/,
  );
});

test("revalidation rejects out-of-range or wrong indices, including a collapsed wall and a false seam", () => {
  const model = sampleParametricShell("loop", cuff);
  const wall = 12 * cuff.columns * cuff.rows;
  const seam = 6 * (cuff.columns - 1);
  const mutate = (at: number, value: number) => {
    const index = model.index.slice();
    index[at] = value;
    assert.throws(
      () => validateParametricShell({ ...model, index }),
      new RegExp("loop/shell index\\[" + at + "\\]"),
    );
  };
  mutate(0, model.metadata.vertices);
  mutate(wall + 1, model.index[wall + 2]);
  mutate(seam + 1, cuff.columns);
});

test("layout, uncalibrated provenance, normals, UV and genuine geometry corruption are diagnosed", () => {
  const model = sampleParametricShell("petal", strip);
  validateParametricShell(model);
  assert.throws(
    () =>
      validateParametricShell({ ...model, position: model.position.slice(3) }),
    /petal\/shell position.*layout/,
  );
  assert.throws(
    () => validateParametricShell({ ...model, closedNormal: model.normal }),
    /petal\/shell closedNormal.*own/,
  );
  const closedPosition = model.closedPosition.slice();
  closedPosition.copyWithin(3, 0, 3);
  assert.throws(
    () => validateParametricShell({ ...model, closedPosition }),
    /petal\/shell closedPosition\[0\].*area/,
  );
  for (const attr of [
    "position",
    "closedPosition",
    "normal",
    "closedNormal",
    "color",
    "uv",
  ] as const) {
    const data = model[attr].slice();
    data[2] = Infinity;
    assert.throws(
      () => validateParametricShell({ ...model, [attr]: data }),
      new RegExp("petal/shell " + attr),
    );
  }
  const flipped = model.closedNormal.map((x) => -x);
  assert.throws(
    () => validateParametricShell({ ...model, closedNormal: flipped }),
    /petal\/shell closedNormal/,
  );
  const meta = { ...model.metadata, sourceUnitScale: 1 };
  assert.throws(
    () =>
      validateParametricShell({
        ...model,
        metadata: meta,
      } as unknown as typeof model),
    /petal\/shell metadata/,
  );
});

test("a full-span resizable color buffer is rejected alongside fixed buffers", () => {
  const shell = sampleParametricShell("mixed", strip);
  const bytes = shell.color.byteLength;
  const buffer = new ArrayBuffer(bytes, {
    maxByteLength: bytes + Float32Array.BYTES_PER_ELEMENT,
  });
  const color = new Float32Array(buffer);
  color.set(shell.color);
  assert.throws(
    () => validateParametricShell({ ...shell, color }),
    /mixed\/shell color.*layout/,
  );
});

test("intermediate controls catch endpoint-valid but collapsing morphs", () => {
  // Half-turn in the XY plane: both ends are valid, but linear morphing
  // collapses the sampled grid at 50%. Re-sampling the callback would hide it.
  for (const width of [1, 3]) {
    assert.throws(
      () =>
        sampleParametricShell("twist", {
          ...plane,
          sample(u, v, o) {
            return o ? [u, v, 0] : [-width * u, -width * v, 0];
          },
        }),
      /twist\/shell position.*weight.*area/,
    );
  }
});

test("declared thickness must describe the actual pair of skins", () => {
  const mesh = sampleParametricShell("pair", cuff);
  validateParametricShell(mesh);
  assert.throws(
    () =>
      validateParametricShell({
        ...mesh,
        metadata: { ...mesh.metadata, thickness: cuff.thickness * 1.25 },
      }),
    /pair\/shell thickness/,
  );
});

test("a reversed wall is rejected even when its vertices remain in range", () => {
  const mesh = sampleParametricShell("wrap", cuff);
  const wall = 12 * cuff.rows * cuff.columns;
  const index = mesh.index.slice();
  [index[wall + 1], index[wall + 2]] = [index[wall + 2], index[wall + 1]];
  assert.throws(
    () => validateParametricShell({ ...mesh, index }),
    /wrap\/shell index/,
  );
});

const thinPlane: ShellOptions = {
  columns: 16,
  rows: 16,
  thickness: 1e-7,
  sample: (u, v) => [1 + u, v, 0],
};

test("translated shells cannot disguise stale thickness in either direction", () => {
  const mesh = sampleParametricShell("thin", thinPlane);
  validateParametricShell(mesh);
  // A tangential X translation cannot spend its large ULP on a Z gap.
  for (const m of [3, 0.5, 0.998]) {
    assert.throws(
      () =>
        validateParametricShell({
          ...mesh,
          metadata: { ...mesh.metadata, thickness: m * thinPlane.thickness },
        }),
      /thin\/shell thickness\[0\]/,
    );
  }
});

test("reject unresolved Float32 thickness without moving the source plane", () => {
  const z = 1.5000000596046448;
  const thickness = 2e-7;
  const quantized =
    Math.fround(z + thickness / 2) - Math.fround(z - thickness / 2);
  assert.equal(quantized, 2 ** -23);
  assert.ok(quantized < 0.79 * thickness);
  assert.throws(
    () =>
      sampleParametricShell("coarse", {
        ...thinPlane,
        thickness,
        sample: (u, v) => [1 + u, v, z],
      }),
    /coarse\/shell thickness\[0\].*Float32/,
  );
});

test("an apparently long pair cannot hide transverse loss of normal separation", () => {
  const slope = 0.10050378152592121;
  const nz = 1 / Math.hypot(slope, 1);
  const dz = 2 * Math.fround((nz * thinPlane.thickness) / 2);
  assert.ok(1 - dz / thinPlane.thickness < 1 / 128);
  assert.ok(1 - (nz * dz) / thinPlane.thickness > 1 / 128);
  assert.throws(
    () =>
      sampleParametricShell("oblique", {
        ...thinPlane,
        sample: (u, v) => [1 + u, v, -slope * u],
      }),
    /oblique\/shell thickness\[0\].*projected/,
  );
  const slopeAtLargeX = 0.14;
  const nzAtLargeX = 1 / Math.hypot(slopeAtLargeX, 1);
  const tapered = 0.8 * 0.001;
  const quantizedAtTip = 2 * Math.fround((nzAtLargeX * tapered) / 2);
  assert.ok(quantizedAtTip > 0.79 * 0.001);
  assert.ok(quantizedAtTip * nzAtLargeX < 0.79 * 0.001);
  assert.throws(
    () =>
      sampleParametricShell("far-skew", {
        ...thinPlane,
        thickness: 0.001,
        sample: (u, v) => [1e6 + u, v, slopeAtLargeX * (u - 0.5)],
      }),
    /far-skew\/shell thickness\[0\].*projected/,
  );
});

test("supported translated and oblique shells keep coordinates and projected thickness at both endpoints", () => {
  for (const x of [1024, 1e6]) {
    const parallel = sampleParametricShell("tangent-shift", {
      ...thinPlane,
      sample: (u, v) => [x + u, 64 + v, 0],
    });
    validateParametricShell(parallel);
    assert.deepEqual([...parallel.position.subarray(0, 2)], [x, 64]);
  }
  const thickness = 0.026;
  const model = sampleParametricShell("translated-skew", {
    ...thinPlane,
    thickness,
    sample: (u, v, o) => [8 + u, -4 + v, 2.03 - 0.03 * o + 0.23 * u - 0.11 * v],
  });
  validateParametricShell(model);
  const l = Math.hypot(-0.23, 0.11, 1);
  const layer = model.metadata.vertices / 2;
  for (const positions of [model.position, model.closedPosition]) {
    for (let i = 0; i < layer; i++) {
      const j = i * 3,
        k = (i + layer) * 3;
      const along =
        (-0.23 * (positions[j] - positions[k]) +
          0.11 * (positions[j + 1] - positions[k + 1]) +
          (positions[j + 2] - positions[k + 2])) /
        l;
      const v = Math.floor(i / model.metadata.stride) / model.metadata.rows;
      assert.ok(along > 0.79 * thickness);
      assert.ok(Math.abs(along - thickness * (1 - 0.2 * v)) <= 1e-6);
    }
  }
});
