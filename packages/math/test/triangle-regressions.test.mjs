import assert from "node:assert/strict";
import { test } from "node:test";
import { createSyntheticTransform } from "../src/index.mts";

const frame = {
  handedness: "right",
  up: "+Y",
  front: "+Z",
  units: "m",
  calibration: "synthetic-not-measured",
};
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const tx = createSyntheticTransform(frame, identity);
const indices = [0, 1, 2];
const rightTriangle = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
];
const e = 2 ** -53;
// Exactly y = 3x at all three binary64 vertices.
const collinear = [
  [-e, -3 * e, 0],
  [1, 3, 0],
  [2, 6, 0],
];
const translated = createSyntheticTransform(frame, [
  ...identity.slice(0, 12),
  e,
  3 * e,
  0,
  1,
]);

test("rejects exactly collinear source even when rounded edge cross is nonzero", () => {
  assert.throws(
    () => tx.triangle(collinear, indices),
    /^RangeError: positions: .*degenerate/,
  );
  // Translation makes the rounded output noncollinear, so validating only
  // after the transform is not enough.
  assert.deepEqual(
    collinear.map((p) => translated.point(p)),
    [
      [0, 0, 0],
      [1, 3 + 4 * e, 0],
      [2, 6, 0],
    ],
  );
  assert.throws(
    () => translated.triangle(collinear, indices),
    /^RangeError: positions: .*degenerate/,
  );
});

test("rejects exactly collinear rounded output from a noncollinear source", () => {
  // The middle vertex is e below y = 3x, before the translation rounds it
  // back onto that line. The original source guard accepts this input.
  const source = [
    [-2 * e, -6 * e, 0],
    [1 - e, 3 - 4 * e, 0],
    [2, 6, 0],
  ];
  assert.deepEqual(tx.triangle(source, indices).positions, source);
  assert.deepEqual(
    source.map((p) => translated.point(p)),
    collinear,
  );
  assert.throws(
    () => translated.triangle(source, indices),
    /^RangeError: positions output: .*degenerate/,
  );
});

test("nearby noncollinear inputs stay valid in all planes and after rounding", () => {
  const near = [
    [-e, -3 * e, 0],
    [1, 3 + 4 * e, 0],
    [2, 6, 0],
  ];
  for (const axes of [
    [0, 1, 2],
    [0, 2, 1],
    [2, 0, 1],
  ]) {
    const plane = near.map((p) => axes.map((i) => p[i]));
    assert.deepEqual(tx.triangle(plane, indices), {
      positions: plane,
      indices,
    });
  }
  const source = [
    [-2 * e, -6 * e, 0],
    [1 - e, 3, 0],
    [2, 6, 0],
  ];
  assert.deepEqual(translated.triangle(source, indices), {
    positions: near,
    indices,
  });
});

test("retains supported subnormal and mixed-exponent triangles", () => {
  for (const [x, y] of [
    [1, Number.MIN_VALUE],
    [Number.MAX_VALUE, Number.MIN_VALUE],
  ]) {
    const positions = [
      [0, 0, 0],
      [x, 0, 0],
      [0, y, 0],
    ];
    assert.deepEqual(tx.triangle(positions, indices), { positions, indices });
  }
});

test("retains rejection of triangles with rounded area underflow or overflow", () => {
  for (const size of [Number.MIN_VALUE, 1e200]) {
    assert.throws(
      () =>
        tx.triangle(
          [
            [0, 0, 0],
            [size, 0, 0],
            [0, size, 0],
          ],
          indices,
        ),
      /^RangeError: positions:/,
    );
  }
});

test("rejects an index getter without executing it or returning a sparse result", () => {
  const labels = [0, 1, 2];
  let reads = 0;
  Object.defineProperty(labels, 0, {
    get() {
      reads++;
      delete labels[2];
      return 0;
    },
  });
  assert.throws(
    () => tx.triangle(rightTriangle, labels),
    /^RangeError: indices:/,
  );
  assert.equal(reads, 0);
  assert.equal(labels[2], 2);
});

test("rejects accessors on outer positions and numeric vertex slots without reading them", () => {
  const positions = [...rightTriangle];
  const vertex = [1, 0, 0];
  let reads = 0;
  Object.defineProperty(positions, 0, {
    get() {
      reads++;
      return rightTriangle[0];
    },
  });
  Object.defineProperty(vertex, 0, {
    get() {
      reads++;
      return 1;
    },
  });
  assert.throws(
    () => tx.triangle(positions, indices),
    /^RangeError: positions:/,
  );
  assert.throws(
    () => tx.triangle([rightTriangle[0], vertex, rightTriangle[2]], indices),
    /^RangeError: positions\[1\]:/,
  );
  assert.equal(reads, 0);
});

test("never trusts caller .map when validating numeric labels", () => {
  let calls = 0;
  const labels = [NaN, 1, 2];
  labels.map = () => {
    calls++;
    return [0, 1, 2];
  };
  assert.throws(
    () => tx.triangle(rightTriangle, labels),
    /^RangeError: indices:/,
  );
  assert.equal(calls, 0);
});

test("never trusts caller .map when validating numeric vertices", () => {
  let calls = 0;
  const vertex = [NaN, 0, 0];
  vertex.map = () => {
    calls++;
    return [1, 0, 0];
  };
  assert.throws(
    () => tx.triangle([rightTriangle[0], vertex, rightTriangle[2]], indices),
    /^RangeError: positions\[1\]:/,
  );
  assert.equal(calls, 0);
});

test("uses valid own data even if a caller's map property cannot be read", () => {
  const labels = [2, 0, 1];
  Object.defineProperty(labels, "map", {
    get() {
      throw new Error("unexpected map property read");
    },
  });
  assert.deepEqual(tx.triangle(rightTriangle, labels), {
    positions: rightTriangle,
    indices: [2, 0, 1],
  });
});
