import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, Line3, Triangle, Vector3 } from "three";
import { pointAt, verifyBractContacts } from "../../src/borage/first-cyme-bract/contacts.mjs";
import { sampleParametricShell, validateParametricShell } from "../../src/parametric-shell/index.mjs";
import { frozenBlade, frozenBladeGeometry, frozenBladeHairs } from "./foliage-oracle.mjs";

type Runtime = typeof import("../../src/borage/legacy-corolla-preview/detached-blade.mjs");
type PointStream = Float32Array | Float64Array;
type Candidate = ReturnType<Runtime["evaluateBorageDetachedBladePreview"]>;
type Hair = Candidate["hairs"][number];
const moduleURL = process.env.BORAGE_PREVIEW_MODULE;
const source: Runtime = await import(new URL("../../src/borage/legacy-corolla-preview/detached-blade.mts", import.meta.url).href);
const runtime: Runtime = moduleURL ? await import(new URL("./detached-blade.mjs", moduleURL).href) : source;
const foliage: typeof import("../../src/borage/legacy-corolla-preview/foliage.mjs") = await import(
  (moduleURL ? new URL("./foliage.mjs", moduleURL)
    : new URL("../../src/borage/legacy-corolla-preview/foliage.mts", import.meta.url)).href,
);
const { evaluateBorageDetachedBladePreview: evaluate, validateBorageDetachedBladeBindings: validate } = runtime;
const tiers = { overview: 4, low: 10, medium: 18, high: 28, ultra: 42 } as const;
type Quality = keyof typeof tiers;

const vertex = (p: PointStream, i: number) => new Vector3(...pointAt(p, i));
const vec = (p: readonly number[]) => new Vector3(p[0], p[1], p[2]);
const faceLabel = (f: number) => `blade[${f}]`;

function span(p: ArrayLike<number>, axis: number) {
  let lo = Infinity, hi = -Infinity;
  for (let i = axis; i < p.length; i += 3) {
    lo = Math.min(lo, p[i]);
    hi = Math.max(hi, p[i]);
  }
  return hi - lo;
}

function assertStaticBlade({ blade, referencePosition }: Candidate, quality: Quality) {
  const { columns, rows, thickness, organId } = blade.metadata;
  const bridge = sampleParametricShell(organId, { columns, rows, thickness,
    sample: (u, v) => frozenBlade.sample(u, v, 1) });
  validateParametricShell({ ...bridge, ...blade, metadata: bridge.metadata,
    closedPosition: blade.position.slice(), closedNormal: blade.normal.slice() });
  assert.ok(!("closedPosition" in blade) && !("closedNormal" in blade) && !("morph" in blade.metadata),
    "A static, open blade does not expose a second pose or motion metadata");
  assert.deepEqual(blade.position, bridge.position, "the corrected shell uses the true open midsurface");
  assert.ok(referencePosition instanceof Float64Array);
  assert.deepEqual(blade.position, Float32Array.from(referencePosition), "ordered 64→32 blade coordinates");
  const faces = Array.from({ length: blade.index.length / 3 }, (_, f) => f);
  verifyBractContacts(referencePosition, blade.position, blade.index, faces.map(faceLabel), faces);

  const frozen = frozenBladeGeometry(quality);
  try {
    const index = frozen.getIndex();
    assert.ok(index);
    assert.deepEqual(blade.index, index.array);
    for (const attr of ["uv", "color"] as const) assert.deepEqual(blade[attr], frozen.getAttribute(attr).array);
    const painted = frozen.getAttribute("position").array;
    for (const positions of [referencePosition, blade.position]) {
      for (const [axis, tolerance] of [[0, 0.0012], [1, 0.0004]] as const) {
        assert.ok(Math.abs(span(positions, axis) / span(painted, axis) - 1) < tolerance,
          `${positions.constructor.name}: preserved ${axis === 0 ? "width" : "length"}`);
      }
      for (let i = 0; i < positions.length; i += 3) {
        assert.ok(Math.hypot(positions[i] - painted[i], positions[i + 1] - painted[i + 1], positions[i + 2] - painted[i + 2]) < 0.00101,
          `open blade surface displaced at vertex ${i / 3}`);
      }
    }
  } finally {
    frozen.dispose();
  }
}

// Candidate plane directions can be approximate. Acceptance is exact: lift the
// exposed dyadic coordinates/radii to an integer lattice and prove the projected
// gap exceeds the summed radii. Passing all endpoint pairs separates the convex
// hulls of the balls too, so this covers every section of the tapered segments.
const fixed = (x: number) => BigInt(x * 2 ** 128);
type Body = { points: Vector3[]; radii?: readonly number[] };
function separates(axis: Vector3, a: Body, b: Body) {
  const scale = Math.max(Math.abs(axis.x), Math.abs(axis.y), Math.abs(axis.z));
  if (scale === 0) return false;
  const [x, y, z] = axis.toArray().map((v) => BigInt(Math.round(v / scale * 2 ** 30)));
  const n2 = x * x + y * y + z * z;
  const project = (p: Vector3) => x * fixed(p.x) + y * fixed(p.y) + z * fixed(p.z);
  const from = a.points.map(project), to = b.points.map(project);
  let forward = true, backward = true;
  for (const [i, start] of from.entries()) for (const [j, end] of to.entries()) {
    const gap = end - start;
    const radius = fixed(a.radii?.[i] ?? 0) + fixed(b.radii?.[j] ?? 0);
    const clear = gap * gap > radius * radius * n2;
    forward &&= gap > 0n && clear;
    backward &&= gap < 0n && clear;
    if (!forward && !backward) return false;
  }
  return true;
}

function centerlineAxes(a: Line3, b: Line3) {
  const nearest = new Vector3();
  return [a.delta(new Vector3()).cross(b.delta(new Vector3())),
    ...[a.start, a.end].map((p) => b.closestPointToPoint(p, true, nearest).clone().sub(p)),
    ...[b.start, b.end].map((p) => a.closestPointToPoint(p, true, nearest).clone().sub(p))];
}

function assertHairClearance(candidate: Candidate, positions: PointStream) {
  const { blade, hairs } = candidate;
  const vertices = Array.from({ length: positions.length / 3 }, (_, i) => vertex(positions, i));
  const faces = Array.from({ length: blade.index.length / 3 }, (_, f) => {
    const points = [vertices[blade.index[3 * f]], vertices[blade.index[3 * f + 1]], vertices[blade.index[3 * f + 2]]];
    return { points, bounds: new Box3().setFromPoints(points) };
  });
  const previous: { hair: number; body: Body; line: Line3; bounds: Box3 }[] = [];
  for (const [i, hair] of hairs.entries()) {
    const path = (positions instanceof Float64Array ? hair.referencePoints : hair.points).map(vec);
    for (const j of [0, 1]) {
      const points = [path[j], path[j + 1]], radii = [hair.radii[j], hair.radii[j + 1]];
      const body = { points, radii }, line = new Line3(points[0], points[1]);
      // Pad the coarse box for binary64 rounding at the authored unit scale.
      const bounds = new Box3().setFromPoints(points).expandByScalar(Math.max(...radii) + 1e-12);
      for (const [f, face] of faces.entries()) {
        if ((j === 0 && f === hair.sourceFace) || !bounds.intersectsBox(face.bounds)) continue;
        const [a, b, c] = face.points;
        const triangle = new Triangle(a, b, c), closest = new Vector3();
        const axes = [triangle.getNormal(new Vector3()),
          ...points.map((p) => triangle.closestPointToPoint(p, closest).clone().sub(p)),
          ...[new Line3(a, b), new Line3(b, c), new Line3(c, a)].flatMap((edge) => centerlineAxes(line, edge))];
        assert.ok(axes.some((axis) => separates(axis, body, face)),
          `${positions.constructor.name}: no positive clearance for hair ${i} segment ${j} vs blade face ${f}`);
      }
      for (const other of previous) {
        if (other.hair === i || !bounds.intersectsBox(other.bounds)) continue;
        assert.ok(centerlineAxes(line, other.line).some((axis) => separates(axis, body, other.body)),
          `${positions.constructor.name}: no positive clearance for hairs ${i} and ${other.hair}`);
      }
      previous.push({ hair: i, body, line, bounds });
    }
  }
}

function assertHairGroom(candidate: Candidate, quality: Quality) {
  const { blade, referencePosition, hairs } = candidate;
  validate(candidate);
  const oldHairs = frozenBladeHairs(quality);
  assert.equal(hairs.length, tiers[quality]);
  assert.equal(hairs.length, oldHairs.length);
  assert.deepEqual(candidate.hairPalette, { color: oldHairs[0].color, tipColor: oldHairs[0].tipColor });
  const oneSkin = 2 * blade.metadata.columns * blade.metadata.rows;
  for (const [i, hair] of hairs.entries()) {
    const old = oldHairs[i];
    const oldRoot = vec(old.points[0]), oldDirection = vec(old.points[1]).sub(oldRoot);
    assert.ok(hair.sourceFace >= 0 && hair.sourceFace < 2 * oneSkin, `hair ${i}: source is a skin face, not a rim`);
    assert.equal(hair.sourceFace < oneSkin, old.name.startsWith("adaxial"), `hair ${i}: preserved leaf side`);
    assert.ok(hair.barycentric.every((w) => w > 0));
    assert.equal(hair.barycentric.reduce((sum, w) => sum + w, 0), 1);
    assert.equal(hair.radii.length, 3);
    const step = 0.44;
    assert.ok(old.endRadius !== undefined);
    const baseRadius = Math.fround(old.radius), tipRadius = Math.fround(old.endRadius);
    assert.deepEqual(hair.radii, [baseRadius, Math.fround((1 - step) * baseRadius + step * tipRadius), tipRadius]);
    for (const positions of [referencePosition, blade.position]) {
      const reference = positions instanceof Float64Array;
      const f = 3 * hair.sourceFace;
      const vertices = [0, 1, 2].map((k) => vertex(positions, blade.index[f + k]));
      const seat = vertices.reduce((point, v, k) => point.addScaledVector(v, hair.barycentric[k]), new Vector3());
      const path = reference ? hair.referencePoints : hair.points;
      const [root, bend, tip] = path.map(vec);
      if (reference) assert.ok(root.distanceTo(seat) < 2e-15, `hair ${i}: reference seat`);
      else assert.deepEqual(root.toArray(), seat.toArray().map(Math.fround), `hair ${i}: emitted seat`);
      assert.ok(root.distanceTo(oldRoot) < 0.005, `hair ${i}: preserved fringe placement`);
      const tolerance = reference ? 2e-15 : 2e-7;
      assert.ok(tip.clone().sub(root).distanceTo(oldDirection) < tolerance, `hair ${i}: visible tip direction and length`);
      assert.ok(bend.clone().sub(root).distanceTo(oldDirection.clone().multiplyScalar(step)) < tolerance,
        `hair ${i}: visible shaft`);
      const outward = new Triangle(vertices[0], vertices[1], vertices[2]).getNormal(new Vector3());
      assert.ok(outward.dot(bend.clone().sub(root)) > 0 && outward.dot(tip.clone().sub(bend)) > 0,
        `hair ${i}: both segments leave the owned skin`);
    }
  }
  assertHairClearance(candidate, referencePosition);
  assertHairClearance(candidate, blade.position);
}

for (const quality of Object.keys(tiers) as Quality[]) {
  test(`${quality} detached blade retains its open dimensions and seated visible groom`, () => {
    const candidate = evaluate(quality);
    if (moduleURL) assert.deepEqual(candidate, source.evaluateBorageDetachedBladePreview(quality),
      "source and emitted ordered geometry, bindings and curves are exact");
    assertStaticBlade(candidate, quality);
    assertHairGroom(candidate, quality);
  });

  test(`${quality} detached blade still intersects the unchanged docked petiole`, () => {
    const { blade, referencePosition } = evaluate(quality);
    const petiole = foliage.evaluateBoragePetiolePreview(quality);
    // A diagnostic overlap only: independent sets of indices; no common seam.
    const index = new Uint32Array(blade.index.length + petiole.index.length);
    index.set(blade.index);
    for (let i = 0; i < petiole.index.length; i++) index[blade.index.length + i] = petiole.index[i] + blade.position.length / 3;
    const split = blade.index.length / 3;
    const faceIds = Array.from({ length: index.length / 3 }, (_, f) => f < split ? faceLabel(f) : `petiole[${f - split}]`);
    const added = Array.from({ length: petiole.index.length / 3 }, (_, f) => split + f);
    const emitted = new Float32Array(blade.position.length + petiole.position.length);
    emitted.set(blade.position);
    emitted.set(petiole.position, blade.position.length);
    for (const positions of [referencePosition, blade.position]) {
      const reference = Float64Array.from(emitted);
      reference.set(positions);
      assert.throws(() => verifyBractContacts(reference, emitted, index, faceIds, added),
        /Forbidden Borage bract contact .*: petiole\[\d+\] \/ blade\[\d+\]/,
        `${positions.constructor.name}: retained petiole contact must not be an admission`);
    }
  });
}

test("the detached blade cannot substitute a real fold, reversed triangle, or stale root", () => {
  const candidate = evaluate("overview");
  const { columns, rows, thickness, organId } = candidate.blade.metadata;
  assert.throws(() => sampleParametricShell(organId, { columns, rows, thickness, sample: frozenBlade.sample }),
    /closedPosition\[\d+\]: triangle opposed skin winding/);
  const bridge = sampleParametricShell(organId, { columns, rows, thickness,
    sample: (u, v) => frozenBlade.sample(u, v, 1) });
  const index = candidate.blade.index.slice();
  [index[0], index[1]] = [index[1], index[0]];
  assert.throws(() => validateParametricShell({ ...bridge, index }), /index\[0\]: boundary, order or range mismatch/);

  const [first, second, ...rest] = candidate.hairs;
  const stale: Hair["points"] = [second.points[0], first.points[1], first.points[2]];
  assert.throws(() => validate({ ...candidate, hairs: [{ ...first, points: stale }, second, ...rest] }),
    /hair\[0\]: stale source-face binding or path/);
});
