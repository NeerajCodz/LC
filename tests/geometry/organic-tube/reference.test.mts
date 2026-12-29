import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { CatmullRomCurve3, Vector3, REVISION } from "three";
import ts from "typescript";
import { createOrganicTube as createCurrentTube } from "../../../lib/three/organicTube.js";
import { transport } from "../../../packages/geometry/src/organic-tube/transport.mjs";
import {
  assertOrganicTube,
  buildOrganicTube,
  type TubeOptions,
  type TubeMesh,
} from "../../../packages/geometry/src/organic-tube/index.mjs";

// Run from the repository root, with the same frozen revision fetched by V2 CI.
// Execute the verified Git blob, not the working-tree module with compact caps.
const sha = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const frozenSource = execFileSync("git", [
  "show",
  "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5:lib/three/organicTube.ts",
]);
assert.equal(
  sha(frozenSource),
  "cf79787a538a3fa220316417dc60c7ee6cb8afa1ad6ea0b4bcf0d535a080ffa8",
);
assert.equal(REVISION, "185");
const { outputText } = ts.transpileModule(
  frozenSource
    .toString("utf8")
    .replace('from "three";', `from ${JSON.stringify(import.meta.resolve("three"))};`),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
);
const { createOrganicTube } = (await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
)) as {
  createOrganicTube: (
    options: Omit<Parameters<typeof createCurrentTube>[0], "compactCaps">,
  ) => ReturnType<typeof createCurrentTube>;
};

const axial: TubeOptions = {
  organId: "axial-default",
  points: [
    [0, 0, 0],
    [0, 1, 0],
  ],
  radius: 0.03,
};
const bent: TubeOptions = {
  organId: "bent-roll",
  points: [
    [0, 0, 0],
    [0.15, 0.32, 0.08],
    [0.08, 0.91, 0.27],
    [0.31, 1.44, 0.21],
  ],
  radius: 0.026,
  endRadius: 0.016,
  segments: 19,
  sides: 9,
  flatten: 0.69,
  sectionRoll: 0.37,
  grain: 0.08,
  color: "#e8bd41",
  tipColor: "#254c96",
};
const fixtures: TubeOptions[] = [
  axial,
  bent,
  {
    ...bent,
    organId: "reverse-roll",
    points: [...bent.points].reverse(),
    sectionRoll: -0.71,
    segments: 35,
    sides: 13,
    color: "#0A0b00",
    tipColor: "#00fF01",
  },
  {
    ...axial,
    organId: "tie-axis",
    points: [
      [0, 0, 0],
      [1, 1, 1],
    ],
    segments: 1,
    sides: 3,
  },
  {
    ...axial,
    organId: "ramp",
    points: [
      [0.04, 0.1, 0.12],
      [-0.1, 0.355, 0.08],
      [0.35, 0.99, -0.2],
    ],
    segments: 23,
    sides: 14,
    endRadius: 0.032,
    flatten: 1.15,
    sectionRoll: -0.47,
    grain: -0.09,
  },
  { ...axial, organId: "below-width-step", segments: 300, sides: 217 },
  { ...axial, organId: "first-32", segments: 301, sides: 217 },
];

function exact(id: string, a: ArrayBufferView, b: ArrayBufferView) {
  assert.equal(a.constructor, b.constructor, id + " component type");
  assert.equal(a.byteLength, b.byteLength, id + " byte length");
  const view = (x: ArrayBufferView) =>
    new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
  const actual = view(a),
    expected = view(b);
  assert.equal(
    actual.findIndex((v, i) => v !== expected[i]),
    -1,
    id + " first differing byte",
  );
  return sha(actual);
}

function topology(mesh: Pick<TubeMesh, "position" | "index">) {
  const vertexCount = mesh.position.length / 3;
  const edges = new Map<number, number>();
  const tris = mesh.index;
  let volume6 = 0,
    minArea2 = Infinity;
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i]!,
      b = tris[i + 1]!,
      c = tris[i + 2]!;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const key = Math.min(u, v) * vertexCount + Math.max(u, v);
      const sign = u < v ? 1 : -1;
      const old = edges.get(key);
      if (old !== undefined)
        assert.equal(old, -sign, "two opposite half-edges");
      edges.set(key, (old ?? 0) + sign);
    }
    const at = (j: number) => new Vector3().fromArray(mesh.position, 3 * j);
    const p = at(a),
      q = at(b),
      r = at(c);
    const cross = q.sub(p).cross(r.sub(p));
    volume6 += cross.dot(p);
    minArea2 = Math.min(minArea2, cross.length());
  }
  assert.ok([...edges.values()].every((balance) => balance === 0));
  assert.equal(vertexCount - edges.size + tris.length / 3, 2);
  assert.ok(volume6 > 0 && minArea2 > 1e-12);
}

for (const f of fixtures)
  test("pinned V1 tube and transported frames: " + f.organId, (t) => {
    const segments = f.segments ?? 28,
      sides = f.sides ?? 10;
    const mesh = buildOrganicTube(f);
    assertOrganicTube(mesh);
    const points = f.points.map(([x, y, z]): [number, number, number] => [
      x,
      y,
      z,
    ]);
    const ref = createOrganicTube({ ...f, points });
    try {
      assert.deepEqual(Object.keys(ref.attributes).sort(), [
        "color",
        "normal",
        "position",
      ]);
      const digests = Object.fromEntries(
        (["position", "normal", "color", "index"] as const).map((k) => [
          k,
          exact(
            f.organId + " " + k,
            mesh[k],
            (k === "index" ? ref.getIndex()! : ref.getAttribute(k)).array,
          ),
        ]),
      );
      assert.equal(mesh.position.length, 3 * ((segments + 1) * sides + 2));
      assert.equal(mesh.index.length, 6 * sides * (segments + 1));
      if (f.organId === "first-32")
        assert.ok(mesh.index instanceof Uint32Array);
      else assert.ok(mesh.index instanceof Uint16Array);
      const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
      const frames = curve.computeFrenetFrames(segments, false);
      let frameError = 0;
      for (let i = 0; i <= segments; i++) {
        const axis = frames.tangents[i]!,
          roll = f.sectionRoll ?? 0;
        const data = [
          curve.getPointAt(i / segments),
          axis,
          frames.normals[i]!.applyAxisAngle(axis, roll),
          frames.binormals[i]!.applyAxisAngle(axis, roll),
        ].flatMap((v) => v.toArray());
        for (let j = 0; j < 12; j++)
          frameError = Math.max(
            frameError,
            Math.abs(data[j]! - mesh.frames[i * 12 + j]!),
          );
      }
      assert.ok(frameError <= 1e-12, "max |frame delta| " + frameError);
      if (f === axial) {
        assert.equal(mesh.frames[8], -1);
        assert.equal(mesh.frames[9], -1);
      }
      for (let i = 0; i < mesh.normal.length; i += 3)
        assert.ok(
          Math.abs(new Vector3().fromArray(mesh.normal, i).length() - 1) <=
            1e-6,
        );
      topology(mesh);
      t.diagnostic(
        JSON.stringify({
          id: f.organId,
          vertexCount: mesh.position.length / 3,
          triangles: mesh.index.length / 3,
          frameError,
          maxFrameError: 1e-12,
          differingBytes: 0,
          digests,
        }),
      );
    } finally {
      ref.dispose();
    }
  });

// The production default must still be the center fan, even at the low side
// counts where the legacy overview path opts into a different cap layout.
for (const sides of [3, 4])
  test(`current V1 defaults to center caps with ${sides} sides`, () => {
    const segments = 5;
    const points = bent.points.map(([x, y, z]): [number, number, number] => [
      x,
      y,
      z,
    ]);
    const options = { ...bent, points, segments, sides };
    const neutral = buildOrganicTube(options);
    const current = createCurrentTube(options);
    const compact = createCurrentTube({ ...options, compactCaps: true });
    try {
      for (const key of ["position", "normal", "color"] as const)
        assert.deepEqual(current.getAttribute(key).array, neutral[key], key);
      assert.deepEqual(current.getIndex()!.array, neutral.index, "index");

      const ringVertices = (segments + 1) * sides;
      const wallIndices = segments * sides * 6;
      assert.equal(current.getAttribute("position").count, ringVertices + 2);
      assert.equal(current.getIndex()!.count, wallIndices + 6 * sides);
      assert.deepEqual(
        neutral.position.subarray(-6),
        Float32Array.of(...points[0]!, ...points[points.length - 1]!),
      );

      const position = compact.getAttribute("position").array;
      const index = compact.getIndex()!.array;
      assert.ok(position instanceof Float32Array);
      assert.ok(index instanceof Uint16Array);
      assert.deepEqual(position, neutral.position.subarray(0, ringVertices * 3));
      assert.deepEqual(
        compact.getAttribute("color").array,
        neutral.color.subarray(0, ringVertices * 3),
      );
      assert.deepEqual(index.subarray(0, wallIndices), neutral.index.subarray(0, wallIndices));
      const capIndices = 3 * (sides - 2);
      assert.equal(index.length, wallIndices + 2 * capIndices);
      for (const end of [0, 1]) {
        const ring = end * segments * sides;
        const start = wallIndices + end * capIndices;
        assert.ok(
          index.subarray(start, start + capIndices).every((i) => i >= ring && i < ring + sides),
          "compact caps use only their own end ring",
        );
      }
      topology({ position, index });
      assert.deepEqual(compact.boundingSphere, current.boundingSphere);
    } finally {
      current.dispose();
      compact.dispose();
    }
  });

// Probe short, gently bending paths independently of the fixed examples.
// The reference itself can lose orthogonality when two tangents almost agree:
// this bounded sampler must reject it, even with exact reference parity.
// This is a supported-domain limit here, not a defect claim about V1.
test("near-parallel transports retain the frame gate, even for reference drift", (t) => {
  let seed = 229,
    comparedBytes = 0;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  const held: { id: string; ring: number; absoluteDot: number }[] = [];
  for (let i = 0; i < 64; i++) {
    const points = Array.from(
      { length: 3 + (i % 4) },
      (_, k): [number, number, number] => [
        random() * 0.05,
        0.38 * k + random() * 0.03,
        random() * 0.1,
      ],
    );
    const f = {
      organId: "short-curve-" + i,
      points,
      radius: 0.005 + random() * 0.021,
      endRadius: 0.003 + random() * 0.017,
      segments: 10 + (i % 38),
      sides: 7 + (i % 9),
      sectionRoll: random() * 8 - 4,
      flatten: 0.56 + random() * 0.65,
      grain: random() * 0.12,
      color: "#34daf1",
      tipColor: "#cde912",
    };
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    const ref = curve.computeFrenetFrames(f.segments, false);
    const dots = ref.tangents.map((axis, j) =>
      Math.abs(axis.dot(ref.normals[j]!.applyAxisAngle(axis, f.sectionRoll))),
    );
    const ring = dots.findIndex((value) => value > 1e-10);
    if (ring !== -1) {
      // Preserve this specific independently generated, ill-conditioned
      // control. Do not retrospectively expand the accepted error budget.
      assert.equal(i, 16);
      assert.equal(ring, 22);
      assert.deepEqual(points, [
        [0.03750596726313234, 0.019177238394040615, 0.032732932129874825],
        [0.0037301385891623795, 0.3924431144911796, 0.007434899616055191],
        [0.04994510577525944, 0.7833963774121366, 0.07397991977632046],
      ]);
      const observed = transport(
        f.points,
        f.segments,
        f.sectionRoll,
        f.organId,
      );
      const measured = Math.abs(
        new Vector3()
          .fromArray(observed, ring * 12 + 3)
          .dot(new Vector3().fromArray(observed, ring * 12 + 6)),
      );
      assert.equal(measured, dots[ring]);
      assert.ok(measured > 3.3e-10 && measured < 3.31e-10);
      const label = f.organId + "/tube frames[" + ring + "]";
      assert.throws(
        () => buildOrganicTube(f),
        (e) =>
          e instanceof RangeError &&
          e.message.startsWith(
            label + ": require right-handed orthonormal section",
          ),
      );
      held.push({ id: f.organId, ring, absoluteDot: dots[ring]! });
      continue;
    }
    const actual = buildOrganicTube(f);
    assertOrganicTube(actual);
    const expected = createOrganicTube(f);
    try {
      for (const k of ["position", "normal", "color", "index"] as const) {
        exact(
          f.organId + " " + k,
          actual[k],
          (k === "index" ? expected.getIndex()! : expected.getAttribute(k))
            .array,
        );
        comparedBytes += actual[k].byteLength;
      }
    } finally {
      expected.dispose();
    }
  }
  assert.equal(held.length, 1);
  assert.equal(comparedBytes, 901368);
  t.diagnostic(
    JSON.stringify({
      seed: 229,
      cases: 64,
      admitted: 64 - held.length,
      comparedBytes,
      differingBytes: 0,
      held,
      maxAbsTangentNormalDot: 1e-10,
    }),
  );
});
