import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { Mesh, MeshBasicMaterial, REVISION, Vector3 } from "three";
import { createPetalGeometry } from "../../../lib/three/geometry.js";
import { seededRandom } from "../../../lib/three/noise.js";
import {
  samplePetal,
  evaluatePetalPose,
  type PetalProfile,
  type PetalJob,
} from "../../../packages/geometry/src/sealed-petal/index.mjs";
import { job } from "./controls.mjs";

// The public V1 source is a test oracle only. We independently describe two
// restricted analytic studies, not a decoder for arbitrary V1 flower profiles.
// Use the same two prescribed noise draws to fix one scalar on the planar
// controls. No sampled vertex, triangle or normal flows in from the oracle.
function study(width: number, wrap: number, teeth: number): PetalProfile {
  const length = 0.94;
  return {
    width,
    length,
    marginTeeth: teeth,
    thickness: 0.0016,
    profileId: wrap ? "cup.study" : "blade.study",
    prepare(seed) {
      const draw = seededRandom(seed);
      draw();
      const bias = 0.09 * (draw() - 0.5);
      return (s, t) => {
        const x = 2 * s - 1,
          a = Math.PI * t;
        const arc = (
          radius: number,
          angle: number,
          lengthwise: number,
          rise: number,
        ): readonly [number, number, number] => [
          radius * Math.sin(x * angle),
          lengthwise,
          radius * Math.cos(x * angle) + rise,
        ];
        const cross = 1 - 0.12 * x * x;
        const folded = arc(
          0.028 + 0.235 * length * Math.sin(a),
          1.04,
          length * t * cross,
          0.125 * length * t - 0.028,
        );
        const rim = teeth ? 1 - 0.04 * Math.cos(teeth * a) ** 2 : 1;
        const across =
          0.5 * width * rim * (0.006 + Math.sin(Math.PI * t ** 0.83));
        const open = wrap
          ? arc(
              0.065 + 0.52 * width * Math.sin(0.66 * a),
              wrap,
              length * t * (0.8 + Math.sqrt(1 - x * x) / 5),
              -0.065,
            )
          : ([
              across * x * (1 + bias * x) + bias * width * Math.sin(a),
              length * t,
              0.067 * length * t * t,
            ] as const);
        const light =
          0.83 +
          0.13 * t ** 0.55 +
          0.025 * Math.abs(x) ** 3 +
          0.018 * Math.sin(a) * Math.cos(24 * x + 3 * t);
        return { open, folded, color: [light, light, light] };
      };
    },
  };
}
before(() => {
  assert.equal(REVISION, "185");
  // Compare against the historical Git blobs, independent of checkout EOL.
  for (const [file, digest] of [
    [
      "geometry",
      "7a2f746e46b76fc9e53fcb8d8d89b965255452370018cfa611dd48b0ecb191e6",
    ],
    [
      "noise",
      "d5ace314791867e7f82b1cf489d1fad7708a0f7cf8bae09594cdc7d831e92b14",
    ],
  ] as const) {
    const source = readFileSync(
      new URL(`../../../lib/three/${file}.ts`, import.meta.url),
      "utf8",
    ).replaceAll("\r\n", "\n");
    assert.equal(
      createHash("sha256").update(source).digest("hex"),
      digest,
      `lib/three/${file}.ts differs from the pinned V1 oracle`,
    );
  }
});
for (const [label, width, wrap, teeth, quality, seed] of [
  ["narrow", 0.14, 0, 0, "low", 101],
  ["narrow-variant", 0.14, 0, 0, "low", 102],
  ["broad", 1.1, 0, 0, "medium", 19],
  ["toothed", 0.41, 0, 9, "low", 31],
  ["cup", 0.5, 0.81, 0, "high", 4],
  ["cup-overview", 0.6, 1.13, 5, "overview", 0xffffffff],
  ["cup-u32", 1.0, 0.71, 96, "ultra", 25137],
] as const)
  test(
    label +
      ": V1 ordered attributes, closed normals and actual weighted positions",
    () => {
      const recipe = study(width, wrap, teeth);
      const input: PetalJob = { ...job, seed, quality };
      const panel = samplePetal(input, recipe);
      const legacy = createPetalGeometry(
        {
          width,
          length: 0.94,
          thickness: 0.0016,
          cup: 0.067,
          curl: 0,
          edge: 0,
          ripple: 0,
          twist: 0,
          taper: 1,
          foldWrap: 1.04,
          wrapAngle: wrap,
          marginTeeth: teeth,
          marginDepth: teeth ? 0.04 : 0,
        },
        seed,
        quality,
      );
      const material = new MeshBasicMaterial();
      const mesh = new Mesh(legacy, material);
      try {
        assert.equal(legacy.morphTargetsRelative, false);
        assert.deepEqual(Object.keys(legacy.attributes).sort(), [
          "color",
          "normal",
          "position",
          "uv",
        ]);
        for (const [key, actual] of [
          ["index", legacy.index!.array],
          ["position", legacy.attributes.position!.array],
          ["normal", legacy.attributes.normal!.array],
          ["color", legacy.attributes.color!.array],
          ["uv", legacy.attributes.uv!.array],
          ["foldedPosition", legacy.morphAttributes.position![0]!.array],
          ["foldedNormal", legacy.morphAttributes.normal![0]!.array],
        ] as const) {
          const expected = panel[key];
          assert.equal(expected.constructor, actual.constructor, key);
          assert.equal(expected.length, actual.length, key);
          const first = expected.findIndex((n, i) => !Object.is(n, actual[i]));
          assert.equal(
            first,
            -1,
            key +
              "[" +
              first +
              "]: " +
              expected[first] +
              " versus " +
              actual[first],
          );
        }
        let posDelta = 0,
          normalDelta = 0;
        const p = new Vector3(),
          n = new Vector3(),
          target = new Vector3();
        for (const w of [0, 0.25, 0.5, 0.75, 1]) {
          mesh.morphTargetInfluences![0] = w;
          const pose = evaluatePetalPose(panel, w);
          for (let i = 0; i < panel.metadata.vertices; i++) {
            mesh.getVertexPosition(i, p);
            n.fromBufferAttribute(legacy.attributes.normal!, i)
              .lerp(
                target.fromBufferAttribute(
                  legacy.morphAttributes.normal![0]!,
                  i,
                ),
                w,
              )
              .normalize();
            for (let k = 0; k < 3; k++) {
              posDelta = Math.max(
                posDelta,
                Math.abs(p.getComponent(k) - pose.position[i * 3 + k]!),
              );
              normalDelta = Math.max(
                normalDelta,
                Math.abs(n.getComponent(k) - pose.normal[i * 3 + k]!),
              );
            }
          }
        }
        assert.ok(posDelta <= 1e-12);
        assert.ok(normalDelta <= 1e-6);
        console.log(
          JSON.stringify({
            label,
            vertices: panel.metadata.vertices,
            triangles: panel.metadata.triangles,
            posDelta,
            normalDelta,
          }),
        );
      } finally {
        legacy.dispose();
        material.dispose();
      }
    },
  );
