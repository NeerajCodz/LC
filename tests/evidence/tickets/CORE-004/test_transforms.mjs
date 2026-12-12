import { test } from "node:test";
import assert from "node:assert/strict";
import { convert } from "./transforms.mjs";
const frame = {
  handedness: "right",
  up: "+Y",
  front: "+Z",
  units: "m",
  calibration: "synthetic-not-measured",
};
const input = {
  frame,
  matrix: [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 1, 2, 3, 1],
  point: [1, 2, 3],
  normal: [1, 1, 0],
  tangent: [1, -1, 0],
  tangentSign: 1,
  indices: [0, 1, 2],
};
const near = (a, b) => {
  assert.equal(a.length, b.length);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-12, `${v} != ${b[i]}`));
};
test("nonuniform scale uses inverse-transpose normal, not point transform", () => {
  const r = convert(input);
  near(r.point, [3, 8, 15]);
  near(r.normal, [3 / Math.sqrt(13), 2 / Math.sqrt(13), 0]);
  near(r.tangent, [2 / Math.sqrt(13), -3 / Math.sqrt(13), 0]);
  assert.equal(r.tangentSign, 1);
  assert.deepEqual(r.indices, [0, 1, 2]);
});
test("reflection reverses winding and tangent parity", () => {
  const r = convert({
    ...input,
    matrix: [-2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 1, 2, 3, 1],
  });
  near(r.point, [-1, 8, 15]);
  near(r.normal, [-3 / Math.sqrt(13), 2 / Math.sqrt(13), 0]);
  assert.deepEqual(r.indices, [0, 2, 1]);
  assert.equal(r.tangentSign, -1);
});
test("shear detects transpose mistakes", () => {
  const r = convert({
    ...input,
    matrix: [1, 0, 0, 0, 2, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    normal: [1, 0, 0],
    tangent: [0, 1, 0],
  });
  near(r.point, [5, 2, 3]);
  near(r.normal, [1 / Math.sqrt(5), -2 / Math.sqrt(5), 0]);
  near(r.tangent, [2 / Math.sqrt(5), 1 / Math.sqrt(5), 0]);
});
test("synthetic root and head anchors remain distinct in animated samples", () => {
  for (const [t, x, y] of [
    [0, 0, 0],
    [0.5, 2, 3],
    [1, 4, 6],
  ]) {
    const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, 0, 1];
    near(convert({ ...input, matrix, point: [0, 0, 0] }).point, [x, y, 0]);
    near(convert({ ...input, matrix, point: [0, 0.1, 0] }).point, [
      x,
      y + 0.1,
      0,
    ]);
    assert.ok(t >= 0);
  }
});
for (const [name, patch, error] of [
  ["singular", { matrix: Array(16).fill(0) }, /affine|singular/],
  [
    "unknown scale",
    { frame: { ...frame, units: null, calibration: "unknown" } },
    /frame/,
  ],
  ["missing front", { frame: { ...frame, front: null } }, /frame/],
  ["unknown handedness", { frame: { ...frame, handedness: "left" } }, /frame/],
  [
    "projective",
    { matrix: input.matrix.map((v, i) => (i === 3 ? 1 : v)) },
    /affine/,
  ],
  ["nonfinite point", { point: [NaN, 0, 0] }, /point/],
  ["zero normal", { normal: [0, 0, 0] }, /normal/],
  ["parallel tangent", { tangent: [1, 1, 0] }, /orthogonal/],
  ["invalid parity", { tangentSign: 0 }, /tangentSign/],
  ["malformed matrix", { matrix: [1] }, /matrix/],
  ["invalid index", { indices: [0, -1, 2] }, /indices/],
  ["degenerate triangle", { indices: [0, 1, 1] }, /indices/],
])
  test(`rejects ${name} without output`, () =>
    assert.throws(() => convert({ ...input, ...patch }), error));
test("identity preserves values and does not mutate input", () => {
  const v = {
    ...input,
    matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  };
  const before = structuredClone(v);
  const r = convert(v);
  near(r.point, v.point);
  near(r.normal, [Math.SQRT1_2, Math.SQRT1_2, 0]);
  assert.deepEqual(v, before);
  r.indices[0] = 99;
  assert.equal(v.indices[0], 0);
});
test("90-degree Y rotation explicitly maps +Z front to +X", () => {
  near(
    convert({
      ...input,
      matrix: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1],
      point: [0, 0, 1],
    }).point,
    [1, 0, 0],
  );
});
test("triangle winding agrees with transformed normal after reflection", () => {
  const v = {
    ...input,
    matrix: [-2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 0, 0, 0, 1],
    normal: [0, 0, 1],
    tangent: [1, 0, 0],
  };
  const vertices = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
  ].map((point) => convert({ ...v, point }).point);
  const r = convert(v);
  const [a, b, c] = r.indices.map((i) => vertices[i]);
  const ab = b.map((x, i) => x - a[i]),
    ac = c.map((x, i) => x - a[i]);
  const cross = [
    ab[1] * ac[2] - ab[2] * ac[1],
    ab[2] * ac[0] - ab[0] * ac[2],
    ab[0] * ac[1] - ab[1] * ac[0],
  ];
  assert.ok(cross.reduce((s, x, i) => s + x * r.normal[i], 0) > 0);
});
for (const field of ["matrix", "point", "normal", "tangent", "indices"]) {
  test(`rejects sparse ${field} at input boundary`, () => {
    const a = [...input[field]];
    delete a[0];
    assert.throws(
      () => convert({ ...input, [field]: a }),
      (error) => error.message === field,
    );
  });
}
test("affine singular linear transform reaches determinant rejection", () => {
  const matrix = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  assert.throws(
    () => convert({ ...input, matrix }),
    /^Error: singular or unsupported near-singular transform$/,
  );
});

// Review #597: row 3 = row 1 + row 2 exactly. Every entry is an exact
// safe integer, but the old binary64 cofactor expansion leaves det = -4.
const dependentRows = [
  [490668, 685055, 678029],
  [323573, 536547, 396304],
  [814241, 1221602, 1074333],
];
const affine = (rows) => [
  rows[0][0],
  rows[1][0],
  rows[2][0],
  0,
  rows[0][1],
  rows[1][1],
  rows[2][1],
  0,
  rows[0][2],
  rows[1][2],
  rows[2][2],
  0,
  0,
  0,
  0,
  1,
];
test("rejects the exactly dependent review matrix despite cofactor cancellation", () => {
  assert.deepEqual(
    dependentRows[2],
    dependentRows[0].map((x, i) => x + dependentRows[1][i]),
  );
  assert.throws(
    () => convert({ ...input, matrix: affine(dependentRows) }),
    /singular or unsupported near-singular transform/,
  );
});
test("rejects exact dependent dyadic scalings and reflections", () => {
  // Multiplication by these powers of two is exact; rank stays two.
  for (const scale of [2 ** -20, 0.5, 1, 2 ** 20]) {
    for (const reflection of [1, -1]) {
      const rows = dependentRows.map((row) =>
        row.map((x, col) => x * scale * (col === 0 ? reflection : 1)),
      );
      assert.throws(
        () => convert({ ...input, matrix: affine(rows) }),
        /singular or unsupported near-singular transform/,
        `scale=${scale}; reflection=${reflection}`,
      );
    }
  }
});
test("nonzero cancellation keeps analytically positive and negative parity", () => {
  // N*N - (N-1)*(N+1) = 1 exactly, but binary64 rounds both products
  // to N*N. Expected values are derived from this identity, not the oracle.
  const N = 2 ** 27;
  for (const sign of [1, -1]) {
    const r = convert({
      ...input,
      matrix: affine([
        [sign * N, N - 1, 0],
        [sign * (N + 1), N, 0],
        [0, 0, 1],
      ]),
      point: [0, 0, 0],
      normal: [1, 0, 0],
      tangent: [0, 1, 0],
    });
    const length = Math.hypot(N, N - 1);
    near(r.normal, [(sign * N) / length, (-sign * (N - 1)) / length, 0]);
    near(r.tangent, [(N - 1) / length, N / length, 0]);
    assert.equal(r.tangentSign, sign);
    assert.deepEqual(r.indices, sign === 1 ? [0, 1, 2] : [0, 2, 1]);
  }
});
test("fractional scale retains the independent analytic normal direction", () => {
  const r = convert({
    ...input,
    matrix: affine([
      [0.5, 0, 0],
      [0, 1, 0],
      [0, 0, 2],
    ]),
  });
  near(r.point, [0.5, 2, 6]);
  near(r.normal, [2 / Math.sqrt(5), 1 / Math.sqrt(5), 0]);
  near(r.tangent, [1 / Math.sqrt(5), -2 / Math.sqrt(5), 0]);
});
test("exact determinant domain retains its absolute lower boundary", () => {
  for (const scale of [1e-12, -1e-12]) {
    assert.equal(
      convert({
        ...input,
        matrix: affine([
          [scale, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ]),
        normal: [1, 0, 0],
        tangent: [0, 1, 0],
      }).tangentSign,
      Math.sign(scale),
    );
  }
  for (const scale of [1e-12 * (1 - Number.EPSILON), Number.MIN_VALUE]) {
    assert.throws(
      () =>
        convert({
          ...input,
          matrix: affine([
            [scale, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ]),
        }),
      /singular or unsupported near-singular transform/,
    );
  }
});
test("exact determinant domain retains its finite upper boundary", () => {
  const v = {
    ...input,
    point: [0, 0, 0],
    normal: [0, 1, 0],
    tangent: [0, 0, 1],
  };
  const r = convert({
    ...v,
    matrix: affine([
      [Number.MAX_VALUE, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]),
  });
  near(r.normal, [0, 1, 0]);
  assert.equal(r.tangentSign, 1);
  assert.throws(
    () =>
      convert({
        ...v,
        matrix: affine([
          [Number.MAX_VALUE, 0, 0],
          [0, 2, 0],
          [0, 0, 1],
        ]),
      }),
    /singular or unsupported near-singular transform/,
  );
});
