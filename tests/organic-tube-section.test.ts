import test from "node:test";
import assert from "node:assert/strict";
import { Matrix4, Vector3, type BufferGeometry } from "three";
import { createOrganicTube } from "../lib/three/organicTube";
import { specimenOrganGeometry } from "../lib/three/specimenModel";
import type { Vec3 } from "../lib/flowers/types";

test("organic tube section roll rotates a flattened tissue section while preserving capped topology", () => {
  const options = {
    points: [
      [0, -0.02, 0],
      [0, 0, 0],
      [0, 0.02, 0],
    ] as [number, number, number][],
    radius: 0.026,
    endRadius: 0.018,
    flatten: 0.32,
    segments: 12,
    sides: 12,
  };
  const base = createOrganicTube(options);
  const rolled = createOrganicTube({ ...options, sectionRoll: Math.PI / 2 });
  const unchanged = createOrganicTube({ ...options, sectionRoll: 0 });
  try {
    assert.deepEqual(
      unchanged.getAttribute("position").array,
      base.getAttribute("position").array,
    );
    assert.deepEqual(
      unchanged.getAttribute("normal").array,
      base.getAttribute("normal").array,
    );
    assert.deepEqual(rolled.index!.array, base.index!.array);
    const rotate = new Matrix4().makeRotationY(Math.PI / 2),
      p = new Vector3();
    for (const name of ["position", "normal"] as const) {
      const a = base.getAttribute(name),
        b = rolled.getAttribute(name);
      for (let i = 0; i < a.count; i++) {
        p.fromBufferAttribute(a, i).applyMatrix4(rotate);
        assert.ok(
          p.distanceTo(new Vector3().fromBufferAttribute(b, i)) < 1e-6,
          `${name} ${i} must follow the transported section roll`,
        );
      }
    }
    const edges = new Map<string, number>(),
      indices = rolled.index!.array;
    for (let i = 0; i < indices.length; i += 3)
      for (let edge = 0; edge < 3; edge++) {
        const a = indices[i + edge],
          b = indices[i + ((edge + 1) % 3)];
        const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    assert.ok([...edges.values()].every((count) => count === 2));
  } finally {
    base.dispose();
    rolled.dispose();
    unchanged.dispose();
  }
});

test("overview triangular and quadrilateral caps retain the sealed tube and both morph endpoints", () => {
  const points: Vec3[] = [
    [0, 0, 0],
    [0.006, 0.02, 0.001],
    [0.01, 0.036, 0.005],
  ];
  const foldedPoints: Vec3[] = [
    [0, 0, 0],
    [0.003, 0.016, 0.002],
    [0.004, 0.031, 0.004],
  ];
  const first = new Vector3(),
    second = new Vector3(),
    third = new Vector3();
  const signedVolume = (g: BufferGeometry, folded: boolean) => {
    const indices = g.index!.array;
    const p = folded
      ? g.morphAttributes.position?.[0]
      : g.getAttribute("position");
    assert.ok(p, "the requested endpoint must have position data");
    let volume = 0;
    const edges = new Map<string, number>();
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
      volume +=
        first
          .fromBufferAttribute(p, a)
          .dot(
            second
              .fromBufferAttribute(p, b)
              .cross(third.fromBufferAttribute(p, c)),
          ) / 6;
      for (const [start, end] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const key = start < end ? `${start}:${end}` : `${end}:${start}`;
        const previous = edges.get(key) ?? 0;
        edges.set(key, previous + (start < end ? 1 : -1));
      }
    }
    assert.ok(
      edges.size > 0 && [...edges.values()].every((balance) => balance === 0),
    );
    return volume;
  };
  for (const sides of [3, 4]) {
    const organ = {
      cluster: 0,
      name: "stamen",
      radius: 0.003,
      color: "#b99656",
      points,
      foldedPoints,
      overviewSides: sides,
    };
    const overview = specimenOrganGeometry(organ, "overview", true);
    const reference = createOrganicTube({
      ...organ,
      sides,
      segments: 2,
      grain: 0.025,
    });
    const folded = createOrganicTube({
      ...organ,
      points: foldedPoints,
      sides,
      segments: 2,
      grain: 0.025,
    });
    try {
      const ringValues = 3 * sides * 3;
      assert.deepEqual(
        overview.getAttribute("position").array,
        reference.getAttribute("position").array.slice(0, ringValues),
      );
      assert.deepEqual(
        overview.morphAttributes.position?.[0]?.array,
        folded.getAttribute("position").array.slice(0, ringValues),
      );
      assert.equal(overview.index!.count, reference.index!.count - 12);
      for (const [isFolded, expected] of [
        [false, reference],
        [true, folded],
      ] as const) {
        const volume = signedVolume(overview, isFolded);
        assert.ok(
          volume > 0 &&
            Math.abs(volume - signedVolume(expected, false)) < 1e-14,
        );
      }
    } finally {
      overview.dispose();
      reference.dispose();
      folded.dispose();
    }
  }
});
