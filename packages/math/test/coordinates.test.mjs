import { test } from "node:test";
import assert from "node:assert/strict";
import { createSyntheticTransform } from "../src/index.mts";
const frame = {
  handedness: "right",
  up: "+Y",
  front: "+Z",
  units: "m",
  calibration: "synthetic-not-measured",
};
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const scaled = [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 1, 2, 3, 1];
const near = (a, b) => {
  assert.equal(a.length, b.length);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-12, `${v} != ${b[i]}`));
};
const triangle = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
];

test("points use translation while vectors remain linear", () => {
  const tx = createSyntheticTransform(frame, scaled);
  near(tx.point([1, 2, 3]), [3, 8, 15]);
  near(tx.vector([1, 2, 3]), [2, 6, 12]);
  near(tx.vector([0, 0, 0]), [0, 0, 0]);
});
test("nonuniform normal is inverse-transpose, not linear or affine", () => {
  const tx = createSyntheticTransform(frame, scaled);
  near(tx.normal([1, 1, 0]), [3 / Math.sqrt(13), 2 / Math.sqrt(13), 0]);
  near(tx.tangentFrame([1, 1, 0], [1, -1, 0], 1).tangent, [
    2 / Math.sqrt(13),
    -3 / Math.sqrt(13),
    0,
  ]);
});
test("shear independently catches transpose errors", () => {
  const tx = createSyntheticTransform(
    frame,
    [1, 0, 0, 0, 2, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  );
  near(tx.point([1, 2, 3]), [5, 2, 3]);
  near(tx.normal([1, 0, 0]), [1 / Math.sqrt(5), -2 / Math.sqrt(5), 0]);
  near(tx.tangentFrame([1, 0, 0], [0, 1, 0], -1).tangent, [
    2 / Math.sqrt(5),
    1 / Math.sqrt(5),
    0,
  ]);
});
test("reflection reverses winding and tangent parity, not the normal convention", () => {
  const tx = createSyntheticTransform(
    frame,
    [-2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 1, 2, 3, 1],
  );
  const r = tx.triangle(triangle, [0, 1, 2]);
  assert.deepEqual(r.indices, [0, 2, 1]);
  near(r.positions[0], [1, 2, 3]);
  near(r.positions[1], [-1, 2, 3]);
  near(r.positions[2], [1, 5, 3]);
  near(tx.normal([0, 0, 1]), [0, 0, 1]);
  assert.equal(tx.tangentFrame([0, 0, 1], [1, 0, 0], 1).sign, -1);
  assert.equal(tx.tangentFrame([0, 0, 1], [1, 0, 0], -1).sign, 1);
  const [a, b, c] = r.indices.map((i) => r.positions[i]);
  assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0);
});
test("rotation and translation move distinct root/head anchors analytically", () => {
  const tx = createSyntheticTransform(
    frame,
    [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 10, 20, 30, 1],
  );
  near(tx.vector([0, 0, 1]), [1, 0, 0]);
  near(tx.point([0, 0, 0]), [10, 20, 30]);
  near(tx.point([0, 0.1, 0]), [10, 20.1, 30]);
  near(tx.point([0, 0, 1]), [11, 20, 30]);
});
test("three explicit sampled transforms do not imply animation interpolation", () => {
  for (const [x, y] of [
    [0, 0],
    [2, 3],
    [4, 6],
  ]) {
    const matrix = [...identity];
    matrix[12] = x;
    matrix[13] = y;
    const tx = createSyntheticTransform(frame, matrix);
    near(tx.point([0, 0.1, 0]), [x, y + 0.1, 0]);
  }
});
test("identity returns independent values and snapshots inputs", () => {
  const f = { ...frame },
    m = [...identity],
    p = [1, 2, 3];
  const tx = createSyntheticTransform(f, m);
  m[0] = 999;
  f.units = "unknown";
  const result = tx.point(p);
  result[0] = 999;
  near(tx.point(p), [1, 2, 3]);
  near(p, [1, 2, 3]);
  assert.equal(tx.frame.calibration, "synthetic-not-measured");
  assert.ok(Object.isFrozen(tx.frame));
  assert.ok(Object.isFrozen(tx));
  const mesh = tx.triangle(triangle, [0, 1, 2]);
  mesh.positions[0][0] = 9;
  mesh.indices[0] = 9;
  assert.deepEqual(triangle, [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
  ]);
});
for (const [name, patch] of [
  ["left", { handedness: "left" }],
  ["missing front", { front: undefined }],
  ["Z-up", { up: "+Z" }],
  ["centimeters", { units: "cm" }],
  ["unknown scale", { units: null, calibration: "unknown" }],
  ["measured", { calibration: "measured" }],
])
  test(`rejects unsupported frame: ${name}`, () =>
    assert.throws(
      () => createSyntheticTransform({ ...frame, ...patch }, identity),
      /frame/,
    ));
for (const [name, matrix, regex] of [
  [
    "singular",
    [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    /matrix.*singular/,
  ],
  [
    "near singular",
    [1e-13, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    /matrix.*singular/,
  ],
  ["projective", identity.map((v, i) => (i === 3 ? 1 : v)), /matrix.*affine/],
  ["NaN", identity.map((v, i) => (i === 2 ? NaN : v)), /matrix/],
  [
    "overflow determinant",
    [1e300, 0, 0, 0, 0, 1e300, 0, 0, 0, 0, 1e300, 0, 0, 0, 0, 1],
    /matrix/,
  ],
  ["wrong length", [1, 2, 3], /matrix/],
])
  test(`rejects matrix: ${name}`, () =>
    assert.throws(() => createSyntheticTransform(frame, matrix), regex));
test("rejects all 16 matrix hole positions", () => {
  for (let i = 0; i < 16; i++) {
    const m = [...identity];
    delete m[i];
    assert.throws(() => createSyntheticTransform(frame, m), /matrix/);
  }
});
for (const method of ["point", "vector", "normal"]) {
  test(`${method} rejects malformed, sparse and nonfinite values`, () => {
    const tx = createSyntheticTransform(frame, identity);
    for (const v of [null, {}, [1, 2], [Infinity, 0, 1], [0, NaN, 1]])
      assert.throws(() => tx[method](v), new RegExp(method));
    for (let i = 0; i < 3; i++) {
      const p = [1, 2, 3];
      delete p[i];
      assert.throws(() => tx[method](p), new RegExp(method));
    }
  });
}
test("normal rejects zero length", () =>
  assert.throws(
    () => createSyntheticTransform(frame, identity).normal([0, 0, 0]),
    /normal/,
  ));
test("tangent frame rejects invalid normal, tangent and parity", () => {
  const tx = createSyntheticTransform(frame, identity);
  assert.throws(() => tx.tangentFrame([1, 0, 0], [1, 1, 0], 1), /orthogonal/);
  assert.throws(() => tx.tangentFrame([1, 0, 0], [0, 0, 0], 1), /tangent/);
  assert.throws(() => tx.tangentFrame([1, 0, 0], [0, 1, 0], 0), /sign/);
  for (let i = 0; i < 3; i++) {
    const t = [0, 1, 0];
    delete t[i];
    assert.throws(() => tx.tangentFrame([1, 0, 0], t, 1), /tangent/);
  }
});
test("triangle validates counts, dense indices and index range", () => {
  const tx = createSyntheticTransform(frame, identity);
  for (const indices of [
    [0, 1, 3],
    [-1, 1, 2],
    [0, 1, 1],
    [0, 1, 1.5],
    [0, 1],
    [0, Number.MAX_SAFE_INTEGER + 1, 2],
  ])
    assert.throws(() => tx.triangle(triangle, indices), /indices/);
  for (let i = 0; i < 3; i++) {
    const indices = [0, 1, 2];
    delete indices[i];
    assert.throws(() => tx.triangle(triangle, indices), /indices/);
  }
  assert.throws(
    () => tx.triangle(triangle.slice(0, 2), [0, 1, 2]),
    /positions/,
  );
  for (let i = 0; i < 3; i++) {
    const p = [...triangle];
    delete p[i];
    assert.throws(() => tx.triangle(p, [0, 1, 2]), /positions/);
  }
  assert.throws(
    () =>
      tx.triangle(
        [
          [0, 0, 0],
          [1, 0, 0],
          [2, 0, 0],
        ],
        [0, 1, 2],
      ),
    /degenerate/,
  );
  assert.throws(
    () =>
      tx.triangle(
        [
          [0, 0, 0],
          [NaN, 0, 0],
          [0, 1, 0],
        ],
        [0, 1, 2],
      ),
    /positions/,
  );
});
test("finite input overflow returns no point or triangle", () => {
  const tx = createSyntheticTransform(frame, scaled);
  assert.throws(() => tx.point([Number.MAX_VALUE, 1, 1]), /point.*finite/);
  assert.throws(
    () =>
      tx.triangle(
        [
          [0, 0, 0],
          [Number.MAX_VALUE, 0, 0],
          [0, 1, 0],
        ],
        [0, 1, 2],
      ),
    /finite/,
  );
});
