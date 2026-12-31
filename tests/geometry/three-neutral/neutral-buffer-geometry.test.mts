import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  REVISION,
  Vector3,
} from "three";
import {
  assertOrganicTube,
  buildOrganicTube,
  type TubeMesh,
} from "../../../packages/geometry/src/organic-tube/index.mjs";
import {
  sampleParametricShell,
  validateParametricShell,
  type ParametricShell,
} from "../../../packages/geometry/src/parametric-shell/index.mjs";
import {
  assertPetal,
  samplePetal,
  type Petal,
  type PetalProfile,
} from "../../../packages/geometry/src/sealed-petal/index.mjs";
import { strip } from "../parametric-shell/controls.mjs";
import { job, scroll } from "../sealed-petal/controls.mjs";

type NeutralMesh = TubeMesh | ParametricShell | Petal;
type Stream = Float32Array | Uint16Array | Uint32Array;

// Test-only consumer of the mutable producer payloads. Validate before copying;
// retain the authored coordinates and absolute endpoints, not producer metadata.
function copyToGeometry(input: NeutralMesh) {
  if ("foldedPosition" in input) assertPetal(input);
  else if ("closedPosition" in input) validateParametricShell(input);
  else assertOrganicTube(input);

  const copy = (view: Stream, width: number) =>
    new BufferAttribute(view.slice(), width);
  const geometry = new BufferGeometry();
  geometry.setIndex(copy(input.index, 1));
  geometry.setAttribute("position", copy(input.position, 3));
  geometry.setAttribute("normal", copy(input.normal, 3));
  geometry.setAttribute("color", copy(input.color, 3));
  if ("uv" in input) {
    geometry.setAttribute("uv", copy(input.uv, 2));
    const [position, normal] =
      "closedPosition" in input
        ? [input.closedPosition, input.closedNormal]
        : [input.foldedPosition, input.foldedNormal];
    geometry.morphAttributes.position = [copy(position, 3)];
    geometry.morphAttributes.normal = [copy(normal, 3)];
  }
  geometry.morphTargetsRelative = false;
  return geometry;
}

function mount(t: TestContext, input: NeutralMesh) {
  const geometry = copyToGeometry(input);
  const material = new MeshBasicMaterial({ vertexColors: true });
  t.after(() => {
    material.dispose();
    geometry.dispose();
  });
  return new Mesh(geometry, material);
}

function bytes(view: ArrayBufferView) {
  return Buffer.from(view.buffer, view.byteOffset, view.byteLength);
}

function assertPayload(input: NeutralMesh, geometry: BufferGeometry) {
  const streams: { source: Stream; output: Stream }[] = [];
  const exact = (
    label: string,
    value: unknown,
    source: Stream,
    width: number,
  ) => {
    assert.ok(value instanceof BufferAttribute, label);
    assert.equal(value.itemSize, width, label);
    assert.equal(value.count, source.length / width, label);
    assert.equal(value.normalized, false, label);
    assert.equal(value.array.constructor, source.constructor, label);
    assert.notEqual(value.array.buffer, source.buffer, label);
    assert.equal(bytes(value.array).compare(bytes(source)), 0, label);
    streams.push({ source, output: value.array as Stream });
  };
  exact("index", geometry.getIndex(), input.index, 1);
  exact("position", geometry.getAttribute("position"), input.position, 3);
  exact("normal", geometry.getAttribute("normal"), input.normal, 3);
  exact("color", geometry.getAttribute("color"), input.color, 3);
  const attributes = ["color", "normal", "position"];
  let targetPosition: Float32Array | undefined;
  if ("uv" in input) {
    attributes.push("uv");
    const petal = "foldedPosition" in input;
    targetPosition = petal ? input.foldedPosition : input.closedPosition;
    const targetNormal = petal ? input.foldedNormal : input.closedNormal;
    exact("uv", geometry.getAttribute("uv"), input.uv, 2);
    exact(
      "target position",
      geometry.morphAttributes.position?.[0],
      targetPosition,
      3,
    );
    exact("target normal", geometry.morphAttributes.normal?.[0], targetNormal, 3);
    assert.equal(geometry.morphAttributes.position?.length, 1);
    assert.equal(geometry.morphAttributes.normal?.length, 1);
    assert.notEqual(bytes(targetNormal).compare(bytes(input.normal)), 0);
  }
  assert.deepEqual(Object.keys(geometry.attributes).sort(), attributes);
  assert.deepEqual(
    Object.keys(geometry.morphAttributes).sort(),
    targetPosition ? ["normal", "position"] : [],
  );
  assert.equal(geometry.morphTargetsRelative, false);
  assert.deepEqual(geometry.groups, []);
  assert.deepEqual(geometry.drawRange, { start: 0, count: Infinity });
  assert.deepEqual(geometry.userData, {});
  const owners = new Set();
  for (const { source, output } of streams) {
    owners.add(source.buffer);
    owners.add(output.buffer);
  }
  assert.equal(owners.size, 2 * streams.length);
  if ("frames" in input) assert.ok(!owners.has(input.frames.buffer));
  return { streams, targetPosition };
}

const axial = () => buildOrganicTube({
  organId: "test-axial",
  points: [[0, 0, -0], [0, 1.4, -0]],
  segments: 3,
  sides: 11,
  radius: 0.13,
  endRadius: 0.1,
  color: "#48168C",
  tipColor: "#195E28",
});

const bent = () => buildOrganicTube({
  organId: "test-bent-roll",
  points: [[0, 0, 0], [0.19, 0.48, 0.11], [0.25, 0.95, 0.32]],
  segments: 13,
  sides: 11,
  radius: 0.11,
  endRadius: 0.073,
  flatten: 0.64,
  sectionRoll: 0.73,
  grain: 0.02,
  color: "#642C07",
  tipColor: "#214508",
});

const cuff = () => sampleParametricShell("test-lobed-cuff", {
  columns: 22,
  rows: 14,
  periodic: true,
  thickness: 0.04,
  sample(u, v, open) {
    const a = 2 * Math.PI * u;
    const r =
      (0.35 + 0.05 * Math.cos(3 * a + 0.2 * v)) *
      (1 + (0.17 * open - 0.12) * v);
    return [
      r * Math.cos(a),
      0.12 + 1.1 * v + 0.04 * (1 - open) * v * Math.cos(a),
      -r * Math.sin(a),
    ];
  },
});

function seededPetal(wrapped: boolean, seed: number) {
  const kind = wrapped ? "wrapped" : "spread";
  const width = wrapped ? 0.9 : 0.52;
  const length = 1.38;
  const profile: PetalProfile = {
    profileId: `${kind}-control`,
    width,
    length,
    thickness: 0.074,
    marginTeeth: 0,
    prepare(s) {
      const ripple = 0.018 + (s & 31) / 1800;
      return (u, v) => {
        const x = u - 0.5;
        const taper = 0.68 + 0.31 * Math.sin(Math.PI * v);
        const a = x * (wrapped ? 2.9 : 0.9);
        const r = 0.37 * taper;
        return {
          open: [
            x * width * taper,
            0.23 + length * v,
            ripple * x * x + 0.04 * v * u,
          ],
          folded: [
            r * Math.sin(a),
            0.23 + (1.08 + ripple) * v,
            r * (1 - Math.cos(a)) + (0.13 + ripple) * v ** 2,
          ],
          color: [0.17 + 0.24 * u, 0.23 * v, 0.31 + ripple],
        };
      };
    },
  };
  return samplePetal(
    { ...job, meshId: `test-${kind}`, quality: wrapped ? "medium" : "low", seed },
    profile,
  );
}

for (const [label, generate] of [
  ["axial tube", axial],
  ["bent tube", bent],
  ["open strip", () => sampleParametricShell("test-strip", strip)],
  ["periodic cuff", cuff],
  ["seeded spread petal", () => seededPetal(false, 57)],
  ["seeded wrapped petal", () => seededPetal(true, 170)],
] as const) {
  test(`${label}: one owned indexed draw with exact attribute bytes`, (t) => {
    const input = generate();
    const mesh = mount(t, input);
    assert.ok(mesh.material instanceof MeshBasicMaterial);
    assert.ok(mesh.geometry.getIndex()?.array instanceof Uint16Array);
    const { targetPosition } = assertPayload(input, mesh.geometry);
    if (generate === cuff) {
      // Ensure this byte comparison really exercises signed zero in each pose.
      assert.ok(input.position.some((x) => Object.is(x, -0)));
      assert.ok(targetPosition?.some((x) => Object.is(x, -0)));
    }

    const p = new Vector3();
    const weights = mesh.morphTargetInfluences;
    if (targetPosition === undefined) {
      assert.equal(weights, undefined);
      const vertex = input.metadata.vertices - 1;
      assert.deepEqual(
        mesh.getVertexPosition(vertex, p).toArray(),
        Array.from(input.position.subarray(3 * vertex)),
      );
      return;
    }

    assert.equal(weights?.length, 1);
    assert.ok(weights);
    // Compare Three's CPU positions to an independent convex combination at
    // ordinary weights. The exact endpoint contract is the stored bytes above.
    for (const w of [0, 0.25, 0.5, 0.75]) {
      weights[0] = w;
      for (let i = 0; i < input.metadata.vertices; i++) {
        mesh.getVertexPosition(i, p);
        for (let axis = 0; axis < 3; axis++) {
          const j = 3 * i + axis;
          const open = input.position[j]!;
          const folded: number = targetPosition[j]!;
          const expected = (1 - w) * open + w * folded;
          const limit =
            8 * Number.EPSILON * Math.max(1, Math.abs(open), Math.abs(folded));
          assert.ok(
            Math.abs(p.getComponent(axis) - expected) <= limit,
            `position[${j}] at weight ${w}`,
          );
        }
      }
    }

    // The same arrays would be wrong if the consumer treated them as deltas.
    const j = input.position.findIndex((x) => Math.abs(x) > 0.1);
    assert.ok(j >= 0);
    weights[0] = 0.5;
    mesh.geometry.morphTargetsRelative = true;
    const actual = mesh
      .getVertexPosition(Math.floor(j / 3), p)
      .getComponent(j % 3);
    const absolute = 0.5 * (input.position[j]! + targetPosition[j]!);
    assert.ok(Math.abs(actual - absolute) > 0.05);
  });
}

test("a genuine tube index above 65535 survives Three's Uint32 path", (t) => {
  const input = buildOrganicTube({
    organId: "test-wide-index",
    points: [[0, 0, 0], [0, 1.4, 0]],
    segments: 255,
    sides: 256,
    radius: 0.13,
    endRadius: 0.11,
  });
  const mesh = mount(t, input);
  assertPayload(input, mesh.geometry);
  const index = mesh.geometry.getIndex();
  assert.ok(index?.array instanceof Uint32Array);
  const vertex = index.getX(index.count - 3); // Last fan triangle's tip center.
  assert.equal(vertex, 65537);
  assert.deepEqual(
    mesh.getVertexPosition(vertex, new Vector3()).toArray(),
    Array.from(input.position.subarray(3 * vertex)),
  );
});

test("mutating each output leaves the producer and a second draw unchanged", (t) => {
  const input = seededPetal(true, 170);
  const first = mount(t, input).geometry;
  const second = mount(t, input).geometry;
  const { streams } = assertPayload(input, first);
  const before = streams.map(({ source }) => Buffer.from(bytes(source)));
  for (const { output } of streams) output[0] = 7;
  streams.forEach(({ source, output }, i) => {
    assert.equal(output[0], 7);
    assert.equal(bytes(source).compare(before[i]!), 0);
  });
  assertPayload(input, second);
});

test("r185 can lose a folded coordinate at weight one; the stored endpoint stays exact", (t) => {
  assert.equal(REVISION, "185");
  const input = samplePetal(job, {
    ...scroll,
    prepare: () => (u, v) => ({
      open: [2 ** 60 * (1 + u), v, 0],
      folded: [u, v, 0],
      color: [0.8, 0.8, 0.8],
    }),
  });
  const mesh = mount(t, input);
  assertPayload(input, mesh.geometry);
  const vertex = 1;
  const endpoint = mesh.geometry.morphAttributes.position?.[0];
  assert.ok(endpoint instanceof BufferAttribute);
  const x = endpoint.getX(vertex);
  assert.equal(x, input.foldedPosition[3 * vertex]);
  assert.ok(x > 0);
  assert.ok(mesh.morphTargetInfluences);
  mesh.morphTargetInfluences[0] = 1;
  // r185 subtracts the huge base from the target before adding it back.
  assert.equal(mesh.getVertexPosition(vertex, new Vector3()).x, 0);
});

test("the producer validator rejects an in-range repeated index before handoff", () => {
  const input = axial();
  const index = input.index.slice();
  index[1] = index[0]!;
  assert.throws(
    () => copyToGeometry({ ...input, index }),
    /test-axial\/tube index\[1\]: outside canonical/,
  );
});

test("the producer validator rejects a collapsed folded triangle with unchanged indices", () => {
  const input = seededPetal(true, 170);
  const foldedPosition = input.foldedPosition.slice();
  const a = 3 * input.index[0]!;
  const b = 3 * input.index[1]!;
  foldedPosition.copyWithin(b, a, a + 3);
  assert.throws(
    () => copyToGeometry({ ...input, foldedPosition }),
    /test-wrapped.*folded triangle 0: degenerate surface/,
  );
});
