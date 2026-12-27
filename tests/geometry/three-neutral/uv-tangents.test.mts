import assert from "node:assert/strict";
import test from "node:test";
import { recomputeCornerTangents } from "../../../packages/geometry/src/uv-tangents/index.mjs";

type XYZ = readonly [number, number, number];

function unit(x: number, y: number, z: number): XYZ {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

function acrossV([nx, ny, nz]: XYZ, [tx, ty, tz]: XYZ, [vx, vy, vz]: XYZ) {
  return (
    (ny * tz - nz * ty) * vx +
    (nz * tx - nx * tz) * vy +
    (nx * ty - ny * tx) * vz
  );
}

function frame(
  output: Float32Array,
  corner: number,
  normal: XYZ,
  tangent: XYZ,
  parity: 1 | -1,
  increasingV: XYZ,
) {
  // Use the analytic +U direction, not the returned tangent or an index/UV
  // determinant, to verify the fixture's parity before checking the result.
  assert.ok(
    parity * acrossV(normal, tangent, increasingV) > 0,
    "fixture parity",
  );
  const offset = corner * 4;
  const x = output[offset]!,
    y = output[offset + 1]!,
    z = output[offset + 2]!;
  const [nx, ny, nz] = normal;
  assert.ok(Math.hypot(x - tangent[0], y - tangent[1], z - tangent[2]) < 1e-7);
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-7);
  assert.ok(Math.abs(nx * x + ny * y + nz * z) < 1e-7);
  assert.equal(output[offset + 3], parity);
  assert.ok(parity * acrossV(normal, [x, y, z], increasingV) > 0);
}

function affineTriangle(reflected: boolean) {
  // Rest derivatives are U=(1,1,0), V=(0,1,1) with the skew chart below.
  // Bake diag(±3,2,4) and a translation; transform normals by its inverse
  // transpose, then normalize. Reverse the reflected winding before recompute.
  const sign = reflected ? -1 : 1;
  const surface = unit(4 * sign, -6, 3);
  // In both bakes the indexed cross is (40*sign,-60,30), so this
  // authored normal opposes the winding while surface and side agree.
  const slanted = unit(0, 1, 1);
  const side = [sign, 0, 0] as const;
  return {
    position: new Float32Array([sign, -2, 3, 7 * sign, 4, 7, 4 * sign, 6, 15]),
    normal: new Float32Array([...surface, ...slanted, ...side]),
    uv: new Float32Array([0, 0, 2, 1, 1, 3]),
    index: new Uint32Array(reflected ? [1, 0, 2] : [1, 2, 0]),
    surface,
    slanted,
    side,
  };
}

test("nonuniform static bake projects analytic +U against each authored normal", () => {
  const input = affineTriangle(false);
  const tangent = recomputeCornerTangents(input);
  const u = unit(3, 2, 0);
  const v = [0, 2, 4] as const;
  assert.equal(tangent.length, 12);
  frame(tangent, 0, input.slanted, unit(3, 1, -1), -1, v);
  frame(tangent, 1, input.side, [0, 1, 0], 1, v);
  frame(tangent, 2, input.surface, u, 1, v);
});

test("reflected static bake accounts for both index winding and UV orientation", () => {
  const input = affineTriangle(true);
  const tangent = recomputeCornerTangents(input);
  const u = unit(-3, 2, 0);
  const v = [0, 2, 4] as const;
  const slantedU = unit(-3, 1, -1);
  frame(tangent, 0, input.slanted, slantedU, 1, v);
  frame(tangent, 1, input.surface, u, -1, v);
  frame(tangent, 2, input.side, [0, 1, 0], -1, v);

  // Winding reversal alone flips both determinants, not parity relative
  // to the same authored normals. Do not silently flip the normals.
  const reversed = recomputeCornerTangents({
    ...input,
    index: new Uint32Array([1, 2, 0]),
  });
  frame(reversed, 0, input.slanted, slantedU, 1, v);
  frame(reversed, 1, input.side, [0, 1, 0], -1, v);
  frame(reversed, 2, input.surface, u, -1, v);
});

test("mirrored UV neighbors keep distinct frames even at shared vertex indices", () => {
  const up = [0, 0, 1] as const;
  const input = {
    position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, -1, 0]),
    normal: new Float32Array([...up, ...up, ...up, ...up]),
    uv: new Float32Array([0, 0, 0, 1, -1, 0, -1, 0]),
    index: new Uint16Array([0, 1, 2, 1, 0, 3]),
  };
  const streams = Object.values(input);
  const original = streams.map((stream) => stream.slice());
  const tangent = recomputeCornerTangents(input);
  const second = recomputeCornerTangents(input);
  assert.equal(tangent.length, 24);
  assert.deepEqual(tangent, second);
  const mirroredU = unit(-1, 1, 0);
  for (let i = 0; i < 3; i++) {
    frame(tangent, i, up, [0, -1, 0], 1, [1, 0, 0]);
    frame(tangent, i + 3, up, mirroredU, -1, [1, 0, 0]);
  }
  tangent.fill(0);
  assert.deepEqual(streams, original);
  frame(second, 3, up, mirroredU, -1, [1, 0, 0]);
});

test("coincident seam positions retain their authored UVs and hard-fold normals", () => {
  const z = [0, 0, 1] as const;
  const y = [0, 1, 0] as const;
  const tangent = recomputeCornerTangents({
    position: new Float32Array([
      ...[0, 0, 0, 1, 0, 0, 0, 1, 0],
      ...[1, 0, 0, 0, 0, 0, 0, 0, 1],
    ]),
    normal: new Float32Array([...z, ...z, ...z, ...y, ...y, ...y]),
    uv: new Float32Array([0, 0, 0, 1, -1, 0, 10, 2, 10, 0, 11, 0]),
    index: new Uint16Array([0, 1, 2, 3, 4, 5]),
  });
  for (let i = 0; i < 3; i++) {
    frame(tangent, i, z, [0, -1, 0], 1, [1, 0, 0]);
    frame(tangent, i + 3, y, [0, 0, 1], 1, [1, 0, 0]);
  }
});

function triangle() {
  return {
    position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uv: new Float32Array([0, 0, 1, 0, 0, 1]),
    index: new Uint16Array([0, 1, 2]),
  };
}

test("malformed input fields are located before making a basis", () => {
  const input = triangle();
  assert.throws(
    () => recomputeCornerTangents({ ...input, uv: new Float32Array(0) }),
    /uv:.*pairs/,
  );
  assert.throws(
    () =>
      recomputeCornerTangents({
        ...input,
        index: new Uint16Array([0, 1, 2, 0]),
      }),
    /index:.*triangles/,
  );
  assert.throws(
    () =>
      recomputeCornerTangents({
        ...input,
        index: new Uint16Array([0, 1, 2, 0, 1, 3]),
      }),
    /triangle\[1\]: index outside vertex range/,
  );

  input.position[4] = Infinity;
  assert.throws(
    () => recomputeCornerTangents(input),
    /position\[4\]: non-finite/,
  );
  input.position[4] = 0;
  input.uv[4] = NaN;
  assert.throws(() => recomputeCornerTangents(input), /uv\[4\]: non-finite/);
  input.uv[4] = 0;
  input.normal[5] = 2;
  assert.throws(
    () => recomputeCornerTangents(input),
    /normal\[1\]: expected finite unit/,
  );
});

test("degenerate or tiny geometric, UV, and projected axes fail without fallback", () => {
  const input = triangle();
  for (const y of [0, 2 ** -22]) {
    input.position[7] = y;
    assert.throws(
      () => recomputeCornerTangents(input),
      /triangle\[0\]: degenerate or tiny geometric axis/,
    );
  }
  input.position[7] = 1;
  for (const [u, v] of [
    [1, 0],
    [2 ** -22, 2 ** -22],
    [1024, 2 ** -11],
  ] as const) {
    input.uv[2] = u;
    input.uv[5] = v;
    assert.throws(
      () => recomputeCornerTangents(input),
      /triangle\[0\]: degenerate or tiny UV chart axis/,
    );
  }
  input.uv[2] = 1024;
  input.uv[5] = 1;
  input.position[3] = 2 ** -11;
  assert.throws(
    () => recomputeCornerTangents(input),
    /corner\[0\]: degenerate or tiny projected chart axis/,
  );

  input.position[3] = 1;
  input.uv[2] = 1;
  for (const z of [0, 2 ** -22]) {
    input.normal.set([1, 0, z], 3);
    assert.throws(
      () => recomputeCornerTangents(input),
      /corner\[1\]: normal is tangent or too close/,
    );
  }
});
