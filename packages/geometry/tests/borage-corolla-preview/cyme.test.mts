import assert from "node:assert/strict";
import { test } from "node:test";
import { oracle, sourceOrdinals, type Quality } from "./oracle.mjs";

// oracle.mts guards all nine source hashes and the Three version before these imports.
const { BORAGE_MODEL, BORAGE_STALKS, borageCymeAxis } =
  await import("../../../../components/flowers/borage/borageGeometry.js");
const { specimenClusterPoint } =
  await import("../../../../lib/three/specimenModel.js");
const { Euler, Matrix3, Matrix4, Vector3 } = await import("three");
const runtime: typeof import("../../src/borage/legacy-corolla-preview/index.mjs") =
  await import(
    process.env.BORAGE_PREVIEW_MODULE ??
      new URL(
        "../../src/borage/legacy-corolla-preview/index.mts",
        import.meta.url,
      ).href
  );
const evaluate = runtime.evaluateBorageCymePreview;
type Preview = ReturnType<typeof evaluate>;

test("exports a separate static Borage cyme evaluator", () => {
  assert.equal(typeof evaluate, "function");
});

function checkFrame(p: Preview) {
  assert.equal(p.coordinateSpace, "borage-head-local");
  assert.equal(p.units, "legacy-authored-units-unresolved");
  assert.equal(p.clusters.length, BORAGE_MODEL.clusters.length);
  const tubes = BORAGE_MODEL.surfaces.filter((s) => s.role === "tube");
  assert.equal(tubes.length, 6);
  assert.deepEqual(
    p.clusters.map((c) => c.kind),
    ["cyme", "mature", "mature", "mature", "mature", "young", "young"],
  );
  const axes: [number, number, number][] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (const [i, ref] of BORAGE_MODEL.clusters.entries()) {
    const c = p.clusters[i];
    assert.equal(c.id, "borage-preview/cluster/" + i);
    assert.equal(c.sourceClusterOrdinal, i);
    assert.deepEqual(c.position, specimenClusterPoint(ref, [0, 0, 0]));
    assert.equal(c.rotationOrder, "XYZ");
    assert.deepEqual(c.rotation, ref.rotation, c.id);
    assert.equal(c.scale, ref.scale, c.id);
    assert.equal(c.nod, ref.nod, c.id);
    if (i) assert.equal(tubes[i - 1].cluster, i);
    assert.equal(c.delay, i ? tubes[i - 1].delay : null, c.id);
    assert.equal(c.basis.length, 3);
    for (const [k, axis] of axes.entries()) {
      const point = specimenClusterPoint(ref, axis);
      for (let j = 0; j < 3; j++)
        assert.ok(
          Math.abs(c.position[j] + c.basis[k][j] - point[j]) <= 1e-14,
          c.id,
        );
    }
  }
  assert.equal(p.firstCorolla.clusterId, p.clusters[1].id);
}

test("all seven ordered source frames preserve origin, axes, scale, nod and delay", () => {
  checkFrame(evaluate("overview", 0.5));
});

function checkStalks(p: Preview) {
  const refs = BORAGE_STALKS.filter(
    (s) => s.name === "nodding borage floral pedicel",
  );
  assert.equal(refs.length, 6);
  assert.equal(p.pedicels.length, refs.length);
  assert.equal(BORAGE_STALKS[0].name, "scorpioid borage cyme axis");
  const times = [0.14, 0.3, 0.46, 0.63, 0.8, 0.94];
  for (const [i, stalk] of [p.axis, ...p.pedicels].entries()) {
    const ref = BORAGE_STALKS[i];
    assert.equal(stalk.id, "borage-preview/stalk/" + i);
    assert.equal(stalk.sourceStalkOrdinal, i);
    assert.equal(stalk.name, ref.name, stalk.id);
    assert.equal(stalk.ownerId, p.clusters[ref.cluster].id);
    assert.equal(stalk.radius, ref.radius);
    assert.equal(stalk.endRadius, ref.endRadius);
    assert.deepEqual(stalk.points, ref.points, stalk.id);
  }
  for (const [i, pedicel] of p.pedicels.entries()) {
    assert.equal(refs[i], BORAGE_STALKS[i + 1]);
    assert.equal(pedicel.axisT, times[i]);
    assert.deepEqual(pedicel.points[0], borageCymeAxis(times[i]));
    const owner = p.clusters[i + 1];
    assert.equal(pedicel.tipClusterId, owner.id);
    assert.deepEqual(pedicel.points[3], owner.position);
    assert.notEqual(pedicel.points[3], owner.position);
    const incoming = new Vector3(...pedicel.points[3])
      .sub(new Vector3(...pedicel.points[2]))
      .normalize();
    assert.ok(
      incoming.distanceTo(new Vector3(...owner.basis[1]).normalize()) < 1e-13,
    );
  }
}

test("axis and six pedicels keep every source point, analytic root and owned tip", () => {
  checkStalks(evaluate("overview", 0));
});

test("three authored bracts retain their exact axis attachment and pose at bud, half and open", () => {
  const refs = BORAGE_STALKS.slice(7);
  const times = [0.14, 0.3, 0.46];
  assert.equal(refs.length, times.length);
  for (const bloom of [0, 0.5, 1]) {
    const p = evaluate("overview", bloom);
    assert.equal(p.bracts.length, times.length);
    for (const [i, ref] of refs.entries()) {
      const bract = p.bracts[i];
      const ordinal = 7 + i;
      const id = "borage-preview/stalk/" + ordinal;
      const pose = id + " at bloom " + bloom;
      const owner = p.clusters[ref.cluster];
      assert.equal(bract.id, id, pose);
      assert.equal(bract.sourceStalkOrdinal, ordinal, pose);
      assert.equal(bract.name, ref.name, pose);
      assert.equal(bract.ownerId, owner.id, pose);
      assert.equal(bract.axisT, times[i], pose);
      assert.deepEqual(bract.points[0], borageCymeAxis(times[i]), pose);
      assert.deepEqual(bract.points[0], p.pedicels[i].points[0], pose);
      assert.notEqual(bract.points[0], p.pedicels[i].points[0], pose);
      assert.deepEqual(
        bract.points,
        ref.points.map((point) =>
          specimenClusterPoint(BORAGE_MODEL.clusters[ref.cluster], point),
        ),
        pose,
      );
      assert.equal(bract.radius, ref.radius, pose);
      assert.equal(bract.endRadius, ref.endRadius, pose);
      assert.equal(bract.flatten, ref.flatten, pose);
    }
  }
});

test("frame and join oracles reject swapped slots, wrong IDs, scale, axis and aliasing", () => {
  const p = evaluate("overview", 1);
  const c = p.clusters[1];
  for (const change of [
    { id: "borage-preview/cluster/2" },
    { scale: 1 },
    { rotationOrder: "ZYX" },
    { basis: [c.basis[1], c.basis[0], c.basis[2]] },
  ]) {
    const copy = structuredClone(p);
    Object.assign(copy.clusters[1], change);
    assert.throws(() => checkFrame(copy), assert.AssertionError);
  }
  const swapped = structuredClone(p);
  swapped.clusters.splice(1, 2, p.clusters[2], p.clusters[1]);
  assert.throws(() => checkFrame(swapped), assert.AssertionError);
  const alias = structuredClone(p);
  alias.pedicels[0].points[3] = alias.clusters[1].position;
  assert.throws(() => checkStalks(alias), assert.AssertionError);
  p.pedicels[0].tipClusterId = p.clusters[2].id;
  assert.throws(() => checkStalks(p), assert.AssertionError);
});

const qualities: Quality[] = ["overview", "low", "medium", "high", "ultra"];
for (const quality of qualities) {
  test(
    quality +
      ": only the first mature corolla is transformed, at bud, half and open",
    () => {
      const ref = BORAGE_MODEL.clusters[1];
      const matrix = new Matrix4()
        .makeRotationFromEuler(new Euler(...ref.rotation))
        .scale(new Vector3().setScalar(ref.scale))
        .setPosition(...ref.position);
      const normalMatrix = new Matrix3().getNormalMatrix(matrix);
      const v = new Vector3();
      for (const bloom of [0, 0.5, 1]) {
        const p = evaluate(quality, bloom);
        assert.equal(p.quality, quality);
        assert.equal(p.bloom, bloom);
        const { clusterId, surfaces } = p.firstCorolla;
        assert.equal(clusterId, p.clusters[1].id);
        assert.deepEqual(
          surfaces.map((s) => s.sourceSurfaceOrdinal),
          sourceOrdinals,
        );
        for (const [i, shell] of oracle(quality, bloom).entries()) {
          const actual = surfaces[i];
          const id = "borage-preview/surface/" + shell.sourceSurfaceOrdinal;
          assert.equal(actual.id, id);
          assert.equal(
            BORAGE_MODEL.surfaces[shell.sourceSurfaceOrdinal].cluster,
            1,
            id,
          );
          for (const key of [
            "index",
            "uv",
            "color",
            "tissueSide",
            "name",
            "role",
          ] as const)
            assert.deepEqual(actual[key], shell[key], id + " " + key);
          const position = shell.evaluatedPosition;
          const normal = shell.evaluatedNormal;
          for (let k = 0; k < position.length; k += 3) {
            v.fromArray(position, k).applyMatrix4(matrix).toArray(position, k);
            v.fromArray(normal, k)
              .applyNormalMatrix(normalMatrix)
              .toArray(normal, k);
            assert.ok(
              Math.abs(v.fromArray(actual.normal, k).length() - 1) <= 1e-6,
            );
          }
          assert.deepEqual(actual.position, position, id + " positions");
          assert.deepEqual(actual.normal, normal, id + " normals");
        }
      }
    },
  );
}

test("owned buffers and mutable placements never leak into another evaluation", () => {
  const a = evaluate("overview", 0.5);
  const b = evaluate("overview", 0.5);
  assert.deepEqual(a, b);
  const buffers = [a, b].flatMap((p) =>
    p.firstCorolla.surfaces.flatMap((s) =>
      [s.position, s.normal, s.index, s.uv, s.color, s.tissueSide].map(
        (attr) => attr.buffer,
      ),
    ),
  );
  assert.equal(new Set(buffers).size, buffers.length);
  a.firstCorolla.surfaces[0].position.fill(NaN);
  a.clusters[1].position[0] = 99;
  a.axis.points[0][1] = 99;
  a.pedicels[0].points[3][2] = 99;
  a.bracts[1].points[0][0] = 99;
  assert.deepEqual(evaluate("overview", 0.5), b);
  assert.throws(() => evaluate("bad" as Quality, 0), RangeError);
  assert.throws(() => evaluate("overview", NaN), RangeError);
});
