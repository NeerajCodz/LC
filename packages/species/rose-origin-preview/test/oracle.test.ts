import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateFrozenRose } from "./frozen-oracle";
test("hash-checked real Rose runs all active children, ordered layouts and priority -2 frame", () => {
  const r = evaluateFrozenRose({
    quality: "overview",
    rooted: true,
    position: [1, 2, 3],
    rotation: [0.3, -0.4, 0.7],
    scale: 1.7,
  });
  assert.equal(
    r.whorls.reduce((n, w) => n + w.count, 0),
    42,
  );
  assert.notDeepEqual(
    r.attachment.elements,
    r.head.matrixWorld.elements,
    "attachment must be parent-local, not world",
  );
  assert.ok(
    r.leafGroups.every((g, i) =>
      g.rachis.matrixWorld.elements.some(
        (v, j) => v !== r.beforeSprigMatrices[i].elements[j],
      ),
    ),
    "evaluated stem sprig pitch differs from JSX",
  );
  r.dispose();
});
import { createLegacyRoseOriginPreview as build } from "../index";
import { compare, near } from "./compare";
import { THREE } from "./frozen-oracle";
const transforms = [
  {},
  {
    position: [1.3, -2.7, 4.2] as const,
    rotation: [0.31, -0.47, 0.83] as const,
    scale: 1.7,
  },
];
for (const rooted of [false, true])
  for (const coordinateSpace of ["world", "head-local"] as const)
    for (const transform of transforms)
      for (const [stem, leaves] of [
        [true, true],
        [true, false],
        [false, true],
        [false, false],
      ])
        test(`source parity ${rooted}/${coordinateSpace}/${"scale" in transform}/${stem}/${leaves}`, () => {
          const options = {
            ...transform,
            rooted,
            coordinateSpace,
            stem,
            leaves,
            quality: "overview" as const,
          };
          const oracle = evaluateFrozenRose(options);
          try {
            compare(build(options), oracle);
          } finally {
            oracle.dispose();
          }
        });
for (const quality of ["low", "medium", "high", "ultra"] as const)
  for (const coordinateSpace of ["world", "head-local"] as const)
    test(`source parity ${quality}/${coordinateSpace} support-body assembly`, () => {
      const options = {
        ...transforms[1],
        rooted: true,
        quality,
        coordinateSpace,
      };
      const oracle = evaluateFrozenRose(options);
      try {
        compare(build(options), oracle);
      } finally {
        oracle.dispose();
      }
    });
test("actual source distinguishes unrooted and true head-local; rooting cancels only after inverse head", () => {
  const unrooted = build({ quality: "overview" }),
    headLocal = build({ quality: "overview", coordinateSpace: "head-local" });
  assert.notDeepEqual(unrooted.frames.axisBase, headLocal.frames.axisBase);
  near(
    headLocal.frames.axisBase,
    [0, -2.15 * Math.cos(0.65), 2.15 * Math.sin(0.65)],
    1e-14,
  );
  const rooted = build({
    quality: "overview",
    rooted: true,
    coordinateSpace: "head-local",
    ...transforms[1],
  });
  near(rooted.frames.axisBase, headLocal.frames.axisBase, 1e-14);
});
test("tight source bounds reject transformed geometry AABBs", () => {
  const result = build({ ...transforms[1], quality: "overview" });
  const inflated = new THREE.Box3();
  for (const instance of result.instances) {
    const b = new THREE.Box3().setFromArray(
      result.geometries[instance.geometryIndex].positions,
    );
    b.applyMatrix4(new THREE.Matrix4().fromArray(instance.matrix));
    inflated.union(b);
  }
  assert.ok(
    inflated.min.distanceTo(new THREE.Vector3(...result.bounds.min)) +
      inflated.max.distanceTo(new THREE.Vector3(...result.bounds.max)) >
      0.01,
  );
});
for (const mutant of [
  "omit-root-wrapper",
  "omit-head-tilt",
  "reverse-pose-order",
  "head-local-is-unrooted",
  "camera-origin",
  "clamp-negative-fold",
  "wrong-support-prototype",
  "omit-support-body",
  "nonzero-support-fold",
  "stale-visited-vertices",
  "wrong-support-transform",
  "dormant-support-target-corruption",
  "use-initial-sprig",
] as const)
  test(`source comparator rejects ${mutant}`, () => {
    const options = {
      ...transforms[1],
      quality: "overview" as const,
      rooted: true,
      coordinateSpace:
        mutant === "head-local-is-unrooted"
          ? ("head-local" as const)
          : ("world" as const),
    };
    const r = build(options),
      oracle = evaluateFrozenRose(options);
    try {
      compare(r, oracle); // Prove the same comparator accepts the unchanged baseline.
      if (mutant === "omit-root-wrapper") r.frames.worldFromStem[13] -= 2.15;
      if (mutant === "omit-head-tilt")
        r.frames.worldFromHead.set(r.frames.worldFromStem);
      if (mutant === "reverse-pose-order")
        r.instances[0].matrix.set(
          new THREE.Matrix4()
            .makeRotationX(0.65)
            .multiply(new THREE.Matrix4().fromArray(r.instances[0].matrix))
            .elements,
        );
      if (mutant === "camera-origin") r.frames.head[14] += 5;
      if (mutant === "clamp-negative-fold") {
        const i = r.instances.find((i) => i.foldedWeight! < 0)!;
        Object.assign(i, { foldedWeight: 0 });
      }
      if (mutant === "wrong-support-prototype")
        Object.assign(
          r.instances.find((i) => i.source.kind === "sepal")!,
          {
            geometryIndex: r.instances.find((i) => i.source.kind === "leaflet")!
              .geometryIndex,
          },
        );
      if (mutant === "omit-support-body") (r.instances as unknown[]).pop();
      if (mutant === "nonzero-support-fold")
        Object.assign(
          r.instances.find((i) => i.source.kind === "leaflet")!,
          { foldedWeight: 0.25 },
        );
      if (mutant === "stale-visited-vertices")
        Object.assign(r.bounds, {
          vertexCount: r.instances
            .slice(0, 47)
            .reduce(
              (n, i) => n + r.geometries[i.geometryIndex].positions.length / 3,
              0,
            ),
        });
      if (mutant === "wrong-support-transform")
        r.instances
          .find((i) => i.source.kind === "sepal")!
          .matrix.set(r.frames.stem);
      if (mutant === "dormant-support-target-corruption")
        r.geometries[
          r.instances.find((i) => i.source.kind === "leaflet")!.geometryIndex
        ].closedPositions![0] += 0.01;
      if (mutant === "use-initial-sprig")
        r.instances
          .find((i) => i.source.kind === "rachis")!
          .matrix.set(oracle.beforeSprigMatrices[0].elements);
      const bad =
        mutant === "head-local-is-unrooted"
          ? { ...r, frames: { ...r.frames, axisBase: [0, -2.15, 0] as const } }
          : r;
      assert.throws(() => compare(bad, oracle), assert.AssertionError);
    } finally {
      oracle.dispose();
    }
  });

test("stale old bounds fail independently of correct body counts and vertex visits", () => {
  const options = {
    quality: "overview" as const,
    rotation: [3, 2, 2] as const,
  };
  const r = build(options),
    oracle = evaluateFrozenRose(options);
  try {
    const { priorBounds } = compare(r, oracle);
    assert.ok(
      priorBounds.min.x - r.bounds.min[0] > 0.2,
      "actual leaf bodies extend this selected bound face",
    );
    const stale = {
      ...r,
      bounds: {
        ...r.bounds,
        min: priorBounds.min.toArray() as [number, number, number],
        max: priorBounds.max.toArray() as [number, number, number],
      },
    };
    assert.equal(stale.bounds.vertexCount, r.bounds.vertexCount);
    assert.throws(() => compare(stale, oracle), /actual tight bounds min/);
  } finally {
    oracle.dispose();
  }
});

test("contained support bodies retain global bound faces while increasing visited vertices", () => {
  const options = { quality: "overview" as const };
  const r = build(options),
    oracle = evaluateFrozenRose(options);
  try {
    const { priorBounds } = compare(r, oracle);
    near(r.bounds.min, priorBounds.min.toArray(), 4e-7);
    near(r.bounds.max, priorBounds.max.toArray(), 4e-7);
    const oldVisits = r.instances
      .slice(0, 47)
      .reduce(
        (n, i) => n + r.geometries[i.geometryIndex].positions.length / 3,
        0,
      );
    assert.ok(r.bounds.vertexCount > oldVisits);
  } finally {
    oracle.dispose();
  }
});

for (const flag of ["leaves", "stem"] as const)
  test(`source body comparator rejects ignoring ${flag}=false`, () => {
    const options = { quality: "overview" as const, [flag]: false };
    const oracle = evaluateFrozenRose(options);
    try {
      compare(build(options), oracle);
      assert.throws(
        () => compare(build({ quality: "overview" }), oracle),
        assert.AssertionError,
      );
    } finally {
      oracle.dispose();
    }
  });
