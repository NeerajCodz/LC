import assert from "node:assert/strict";
import { test } from "node:test";
import { Matrix4, Euler, Quaternion, Vector3 } from "three";
import {
  createLegacyRoseOriginPreview as build,
  type LegacyRoseOriginOptions,
} from "../index";

export function near(
  actual: ArrayLike<number>,
  expected: ArrayLike<number>,
  tolerance = 2e-14,
) {
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++)
    assert.ok(
      Math.abs(actual[i] - expected[i]) <= tolerance,
      `index ${i}: ${actual[i]} != ${expected[i]} (tol ${tolerance})`,
    );
}
const pose = {
  position: [1.3, -2.7, 4.2] as const,
  rotation: [0.31, -0.47, 0.83] as const,
  scale: 1.7,
};
for (const rooted of [false, true])
  for (const coordinateSpace of ["world", "head-local"] as const)
    for (const transform of [{}, pose] as Pick<
      LegacyRoseOriginOptions,
      "position" | "rotation" | "scale"
    >[]) {
      test(`evaluated frames ${rooted}/${coordinateSpace}/${"scale" in transform}`, () => {
        const result = build({
          rooted,
          coordinateSpace,
          ...transform,
          quality: "overview",
        });
        const p = new Matrix4().compose(
          new Vector3(...(transform.position ?? [0, 0, 0])),
          new Quaternion().setFromEuler(
            new Euler(...(transform.rotation ?? [0, 0, 0])),
          ),
          new Vector3().setScalar(transform.scale ?? 1),
        );
        const stem = p
          .clone()
          .multiply(new Matrix4().makeTranslation(0, rooted ? 2.15 : 0, 0));
        const head = stem.clone().multiply(new Matrix4().makeRotationX(0.65));
        const inv =
          coordinateSpace === "head-local"
            ? head.clone().invert()
            : new Matrix4();
        near(result.frames.worldFromStem, stem.elements);
        near(result.frames.worldFromHead, head.elements);
        near(result.frames.spaceFromWorld, inv.elements);
        near(result.frames.stem, inv.clone().multiply(stem).elements);
        near(result.frames.head, inv.clone().multiply(head).elements);
        const base = new Vector3(0, -2.15, 0)
          .applyMatrix4(stem)
          .applyMatrix4(inv);
        near(result.frames.axisBase, base.toArray());
        if (coordinateSpace === "head-local")
          near(result.frames.axisBase, [
            0,
            -2.15 * Math.cos(0.65),
            2.15 * Math.sin(0.65),
          ]);
        assert.equal(result.units, "legacy-unmeasured");
        assert.equal(result.state, "mature-quiescent");
        assert.equal(result.bounds.scope, "available-mesh-only");
        assert.equal(result.coordinateSpace, coordinateSpace);
      });
    }
for (const [stem, leaves, count] of [
  [true, true, 67],
  [true, false, 49],
  [false, true, 48],
  [false, false, 48],
] as const)
  test(`flags stem=${stem} leaves=${leaves}`, () => {
    const result = build({ stem, leaves, rooted: true, quality: "overview" });
    assert.equal(result.instances.length, count);
    assert.ok(!("transformOnly" in result));
    assert.equal(
      result.instances.filter((x) => x.source.kind === "petal").length,
      42,
    );
    assert.equal(
      result.instances.filter((x) => x.source.kind === "collar").length,
      1,
    );
    assert.equal(
      result.instances.filter((x) => x.source.kind === "stem").length,
      Number(stem),
    );
    assert.equal(
      result.instances.filter((x) => x.source.kind === "rachis").length,
      stem && leaves ? 3 : 0,
    );
    assert.equal(
      result.instances.filter((x) => x.source.kind === "sepal").length,
      5,
    );
    assert.equal(
      result.instances.filter((x) => x.source.kind === "leaflet").length,
      stem && leaves ? 15 : 0,
    );
    near(result.frames.axisBase, [0, 0, 0]);
    near(result.frames.worldFromHead.slice(12, 15), [0, 2.15, 0]);
  });
test("six shared petal shells, one shared rachis; preserves signed mature morph and authored geometry", () => {
  const r = build({ quality: "overview" });
  assert.equal(r.geometries.length, 11);
  const petals = r.instances.filter((x) => x.source.kind === "petal");
  assert.equal(new Set(petals.map((x) => x.geometryIndex)).size, 6);
  assert.ok(petals.some((x) => x.foldedWeight! < 0));
  assert.ok(petals.some((x) => x.foldedWeight! > 0));
  const rachises = r.instances.filter((x) => x.source.kind === "rachis");
  assert.equal(new Set(rachises.map((x) => x.geometryIndex)).size, 1);
  const stem =
    r.geometries[
      r.instances.find((x) => x.source.kind === "stem")!.geometryIndex
    ];
  const top = stem.positions.slice(28 * 11 * 3);
  assert.ok(Math.abs((top[0] + top[15]) / 2 - Math.sin(3.14) * 0.07) < 1e-8);
  assert.ok(
    Math.abs((top[0] + top[15]) / 2) > 0.0001,
    "do not weld authored top to origin",
  );
});
test("bounds are transformed evaluated vertices, not transformed local AABB, including restored support bodies", () => {
  const r = build({ ...pose, rooted: true, quality: "overview" });
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const instance of r.instances) {
    const g = r.geometries[instance.geometryIndex];
    const m = new Matrix4().fromArray(instance.matrix);
    for (let i = 0; i < g.positions.length; i += 3) {
      const p = new Vector3().fromArray(g.positions, i);
      if (g.closedPositions)
        p.add(
          new Vector3()
            .fromArray(g.closedPositions, i)
            .sub(p)
            .multiplyScalar(instance.foldedWeight!),
        );
      p.applyMatrix4(m)
        .toArray()
        .forEach((v, j) => {
          min[j] = Math.min(min[j], v);
          max[j] = Math.max(max[j], v);
        });
    }
  }
  near(r.bounds.min, min);
  near(r.bounds.max, max);
  assert.equal(
    r.bounds.vertexCount,
    r.instances.reduce(
      (n, x) => n + r.geometries[x.geometryIndex].positions.length / 3,
      0,
    ),
  );
});
test("outputs and repeated calls do not alias mutable assembly storage", () => {
  const a = build({ quality: "overview" }),
    b = build({ quality: "overview" });
  a.frames.head.fill(88);
  a.instances[0].matrix.fill(99);
  a.geometries[0].positions.fill(77);
  assert.notEqual(b.frames.head[0], 88);
  assert.notEqual(b.instances[0].matrix[0], 99);
  assert.notEqual(b.geometries[0].positions[0], 77);
});
for (const options of [
  { scale: 0 },
  { scale: -1 },
  { scale: NaN },
  { scale: Infinity },
  { position: [0, NaN, 0] },
  { rotation: [0, 0, Infinity] },
  { rooted: "yes" },
  { stem: 0 },
  { leaves: null },
  { coordinateSpace: "root" },
  { quality: "mediumish" },
  { bloom: 0.5 },
  { growth: 0.5 },
  { time: 1 },
  { seed: 42 },
])
  test(`reject unsupported/invalid ${JSON.stringify(options)}`, () => {
    assert.throws(() => build(options as never), RangeError);
  });

test("rejects finite inputs whose scale inversion or evaluated data overflow binary64", () => {
  for (const scale of [Number.MIN_VALUE, Number.MAX_VALUE]) {
    assert.throws(
      () =>
        build({
          scale,
          coordinateSpace: "head-local",
          rooted: true,
          quality: "overview",
        }),
      RangeError,
    );
  }
});

test("rejects axis-base overflow even when Stem is hidden and available bounds stay finite", () => {
  for (const leaves of [false, true]) {
    assert.throws(
      () => build({ scale: 1e308, stem: false, leaves, quality: "overview" }),
      RangeError,
    );
  }
});

test("large finite scale is not rejected when every exported pose remains representable", () => {
  const result = build({
    scale: 1e308,
    stem: false,
    coordinateSpace: "head-local",
    quality: "overview",
  });
  near(result.frames.axisBase, [
    0,
    -2.15 * Math.cos(0.65),
    2.15 * Math.sin(0.65),
  ]);
  assert.ok(
    Object.values(result.frames).every((values) =>
      values.every(Number.isFinite),
    ),
  );
  assert.ok(
    result.instances.every((value) => value.matrix.every(Number.isFinite)),
  );
  assert.ok(
    result.instances.every((value) => value.matrix.every(Number.isFinite)),
  );
  assert.ok(
    [...result.bounds.min, ...result.bounds.max].every(Number.isFinite),
  );
});

test("finite extreme poses either reject arithmetic overflow or return only finite derived pose data", () => {
  let accepted = 0,
    rejected = 0;
  for (let i = 0; i < 48; i++) {
    let result: ReturnType<typeof build>;
    try {
      result = build({
        scale: [1, 1e-308, 1e308][i % 3],
        position: i % 4 === 0 ? [0, -1.7e308, 0] : [0, 0, 0],
        rotation: i % 2 === 0 ? [0, 0, 0] : [0.31, -0.47, 0.83],
        coordinateSpace: i % 5 === 0 ? "head-local" : "world",
        rooted: i % 7 === 0,
        stem: i % 3 === 1,
        leaves: i % 2 === 0,
        quality: "overview",
      });
    } catch (error) {
      assert.ok(error instanceof RangeError);
      rejected++;
      continue;
    }
    accepted++;
    assert.ok(
      Object.values(result.frames).every((values) =>
        values.every(Number.isFinite),
      ),
      `nonfinite frame/axisBase for case ${i}`,
    );
    assert.ok(
      result.instances.every((value) => value.matrix.every(Number.isFinite)),
      `nonfinite mesh placement for case ${i}`,
    );
    assert.ok(
      result.instances.every((value) => value.matrix.every(Number.isFinite)),
      `nonfinite support-body placement for case ${i}`,
    );
    assert.ok(
      [...result.bounds.min, ...result.bounds.max].every(Number.isFinite),
      `nonfinite bounds for case ${i}`,
    );
  }
  assert.ok(accepted > 0 && rejected > 0);
});
