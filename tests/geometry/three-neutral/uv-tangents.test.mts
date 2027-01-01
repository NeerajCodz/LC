import assert from "node:assert/strict";
import test from "node:test";
import { recomputeCornerTangents } from "../../../packages/geometry/src/uv-tangents/index.mjs";

type XYZ = readonly [number, number, number];
type TangentInput = Parameters<typeof recomputeCornerTangents>[0];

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

function assertFrame(
  output: Float32Array,
  corner: number,
  normal: XYZ,
  tangent: XYZ,
  parity: 1 | -1,
  increasingV: XYZ,
) {
  const offset = corner * 4;
  const x = output[offset]!,
    y = output[offset + 1]!,
    z = output[offset + 2]!;
  const [nx, ny, nz] = normal;
  assert.ok(
    Math.hypot(x - tangent[0], y - tangent[1], z - tangent[2]) < 1e-7,
    `corner ${corner}: expected analytic +U, got (${x}, ${y}, ${z})`,
  );
  assert.ok(
    Math.abs(Math.hypot(x, y, z) - 1) < 1e-7,
    `corner ${corner}: unit tangent`,
  );
  assert.ok(
    Math.abs(nx * x + ny * y + nz * z) < 1e-7,
    `corner ${corner}: orthogonal tangent`,
  );
  assert.equal(output[offset + 3], parity, `corner ${corner}: parity`);
  assert.ok(
    parity * acrossV(normal, [x, y, z], increasingV) > 0,
    `corner ${corner}: +V agreement`,
  );
}

function affineTriangle(reflected: boolean) {
  // Rest derivatives are U=(1,1,0), V=(0,1,1) with the skew chart below.
  // Bake diag(±3,2,4) and a translation; transform normals by its inverse
  // transpose, then normalize. Reverse the reflected winding before recompute.
  const sign = reflected ? -1 : 1;
  const surface = unit(4 * sign, -6, 3);
  // The indexed cross is (40*sign,-60,30), so slanted opposes the
  // winding while surface and side agree with it.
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
  assertFrame(tangent, 0, input.slanted, unit(3, 1, -1), -1, v);
  assertFrame(tangent, 1, input.side, [0, 1, 0], 1, v);
  assertFrame(tangent, 2, input.surface, u, 1, v);
});

test("reflected static bake accounts for both index winding and UV orientation", () => {
  const input = affineTriangle(true);
  const tangent = recomputeCornerTangents(input);
  const u = unit(-3, 2, 0);
  const v = [0, 2, 4] as const;
  const slantedU = unit(-3, 1, -1);
  assertFrame(tangent, 0, input.slanted, slantedU, 1, v);
  assertFrame(tangent, 1, input.surface, u, -1, v);
  assertFrame(tangent, 2, input.side, [0, 1, 0], -1, v);

  // Winding reversal flips both determinants, not parity relative to the
  // same authored normals. Do not silently flip the normals.
  const reversed = recomputeCornerTangents({
    ...input,
    index: new Uint32Array([1, 2, 0]),
  });
  assertFrame(reversed, 0, input.slanted, slantedU, 1, v);
  assertFrame(reversed, 1, input.side, [0, 1, 0], -1, v);
  assertFrame(reversed, 2, input.surface, u, -1, v);
});

test("mirrored UV neighbors keep distinct, independently owned frames at shared indices", () => {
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
  assert.ok(tangent instanceof Float32Array);
  assert.equal(tangent.length, 24);
  for (const source of streams) assert.notEqual(tangent.buffer, source.buffer);
  assert.notEqual(tangent.buffer, second.buffer);
  assert.deepEqual(tangent, second);
  const mirroredU = unit(-1, 1, 0);
  for (let i = 0; i < 3; i++) {
    assertFrame(tangent, i, up, [0, -1, 0], 1, [1, 0, 0]);
    assertFrame(tangent, i + 3, up, mirroredU, -1, [1, 0, 0]);
  }
  tangent.fill(0);
  assert.deepEqual(streams, original);
  assertFrame(second, 3, up, mirroredU, -1, [1, 0, 0]);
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
    assertFrame(tangent, i, z, [0, -1, 0], 1, [1, 0, 0]);
    assertFrame(tangent, i + 3, y, [0, 0, 1], 1, [1, 0, 0]);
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

function rejectsOperand(
  input: TangentInput,
  field: keyof TangentInput,
  label: string,
) {
  assert.throws(
    () => recomputeCornerTangents(input),
    { name: "RangeError", message: new RegExp(`^uv tangents ${field}:`) },
    label,
  );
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

test("a shadowed index length is refused rather than emitting non-finite frames", () => {
  const input = triangle();
  for (const [index, length] of [
    [new Uint16Array([0, 1]), 3],
    [input.index, 6],
  ] as const) {
    Object.defineProperty(index, "length", { value: length });
    rejectsOperand({ ...input, index }, "index", "spoofed triangle count");
  }
  const valid = recomputeCornerTangents(triangle());
  assert.equal(valid.length, 12);
  assert.ok(valid.every(Number.isFinite));
});

test("shadowed typed-array metadata is refused without invoking accessors or coercion", () => {
  const input = triangle();
  for (const key of [
    "length",
    "buffer",
    "byteLength",
    "byteOffset",
    Symbol.toStringTag,
  ]) {
    const index = input.index.slice();
    let reads = 0;
    Object.defineProperty(index, key, {
      get() {
        reads++;
        return 3;
      },
    });
    rejectsOperand({ ...input, index }, "index", String(key));
    assert.equal(reads, 0, String(key));
  }
  let coercions = 0;
  Object.defineProperty(input.index, "length", {
    value: {
      [Symbol.toPrimitive]() {
        coercions++;
        return 3;
      },
    },
  });
  rejectsOperand(input, "index", "coercible length");
  assert.equal(coercions, 0);
});

test("typed-array prototypes, tags, and proxies cannot stand in for intrinsic operand types", () => {
  const input = triangle();
  const index = Object.setPrototypeOf(
    new Int16Array(input.index),
    Uint16Array.prototype,
  );
  rejectsOperand({ ...input, index }, "index", "forged unsigned index prototype");
  Object.defineProperty(index, Symbol.toStringTag, { value: "Uint16Array" });
  rejectsOperand({ ...input, index }, "index", "forged unsigned index tag");

  const position = Object.setPrototypeOf(
    new Int32Array(input.position),
    Float32Array.prototype,
  );
  rejectsOperand({ ...input, position }, "position", "forged float position prototype");

  let reads = 0;
  const uv = new Proxy(input.uv, {
    get(target, key) {
      reads++;
      return Reflect.get(target, key);
    },
  });
  rejectsOperand({ ...input, uv }, "uv", "proxied UV operand");
  assert.equal(reads, 0);
});

test("detached, resizable, and shared backing stores are refused at the affected field", () => {
  const input = triangle();
  for (const field of ["position", "normal", "uv", "index"] as const) {
    const source = input[field];
    const bytes = source.byteLength;
    for (const [kind, buffer] of [
      ["detached", new ArrayBuffer(bytes)],
      ["resizable", new ArrayBuffer(bytes, { maxByteLength: bytes + 4 })],
      ["shared", new SharedArrayBuffer(bytes)],
    ] as const) {
      const view =
        field === "index" ? new Uint16Array(buffer) : new Float32Array(buffer);
      view.set(source);
      if (kind === "detached") structuredClone(null, { transfer: [buffer] });
      rejectsOperand({ ...input, [field]: view }, field, kind);
    }
  }
});

test("fixed nonzero-offset windows use only the selected position, normal, UV and index elements", () => {
  const input = triangle();
  const buffer = new ArrayBuffer(128);
  new Float32Array(buffer).fill(NaN);
  const position = new Float32Array(buffer, 4, input.position.length);
  const normal = new Float32Array(buffer, 44, input.normal.length);
  const uv = new Float32Array(buffer, 84, input.uv.length);
  const index = new Uint16Array(buffer, 112, input.index.length);
  position.set(input.position);
  normal.set(input.normal);
  uv.set(input.uv);
  index.set(input.index);
  const tangent = recomputeCornerTangents({ position, normal, uv, index });
  assert.equal(tangent.length, 12);
  for (let i = 0; i < 3; i++) {
    assertFrame(tangent, i, [0, 0, 1], [1, 0, 0], 1, [0, 1, 0]);
  }
});
