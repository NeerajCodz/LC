import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as threeAdapter from "./three-readback.mjs";
import * as neutralSampler from "./synthetic-bilinear-sampler.mjs";

const fixture = new URL("./canonical-local-mesh.json", import.meta.url);
const blender = fileURLToPath(
  new URL("./blender-readback.py", import.meta.url),
);
const frozenBytes = readFileSync(fixture);
const frozenSha =
  "db6df9f582f161cfbd697e2f9870979f3aab3837c098e9a75752e036352f6941";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
assert.equal(digest(frozenBytes), frozenSha, "fixture SHA-256 drift");
const { positions, triangles } = JSON.parse(frozenBytes);
const expected = { positions, triangles };

function exact(readback) {
  assert.deepEqual(
    readback,
    expected,
    "local positions or triangle order changed",
  );
}

function withFixture(bytes, run) {
  const directory = mkdtempSync(join(tmpdir(), "lc-local-mesh-"));
  try {
    const file = join(directory, "sample.json");
    writeFileSync(file, bytes, { mode: 0o444 });
    return run(file, directory);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}

function blenderChild(file, sha, directory) {
  const clean = Object.fromEntries(
    [
      "HOME",
      "XDG_CONFIG_HOME",
      "XDG_CACHE_HOME",
      "XDG_DATA_HOME",
      "TMPDIR",
    ].map((key) => {
      const path = join(directory, key);
      mkdirSync(path, { recursive: true });
      return [key, path];
    }),
  );
  return spawnSync(
    "/usr/bin/blender",
    [
      "--background",
      "--factory-startup",
      "--disable-autoexec",
      "--threads",
      "1",
      "--python-exit-code",
      "44",
      "--python",
      blender,
      "--",
      file,
      sha,
    ],
    {
      cwd: directory,
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 1024 * 1024,
      env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8", ...clean },
    },
  );
}

function successfulBlender(result) {
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const lines = result.stdout
    .split("\n")
    .filter((line) => line.startsWith("LC_LOCAL_MESH "));
  assert.equal(lines.length, 1, result.stdout);
  return JSON.parse(lines[0].slice("LC_LOCAL_MESH ".length));
}

function compareActual(path, directory) {
  assert.equal(typeof threeAdapter.readLocalMeshWithThree, "function");
  const three = threeAdapter.readLocalMeshWithThree(path, frozenSha);
  const blender = successfulBlender(blenderChild(path, frozenSha, directory));
  assert.equal(three.revision, "185");
  assert.equal(blender.version, "4.3.2");
  assert.equal(blender.background, true);
  assert.equal(three.sourceSha256, frozenSha);
  assert.equal(blender.sourceSha256, frozenSha);
  exact(three.readback);
  exact(blender.readback);
  assert.deepEqual(three.readback, blender.readback);
  assert.deepEqual(
    readFileSync(path),
    frozenBytes,
    "adapters modified fixture bytes",
  );
  return { three, blender };
}

test("actual Three BufferGeometry and Blender mesh retain exact canonical local coordinates and ordered triangles", () => {
  withFixture(frozenBytes, compareActual);
});

test("exact readback rejects axis swaps, scaling, position order, winding, triangle order and nonfinite output", () => {
  withFixture(frozenBytes, (path, directory) => {
    const { blender } = compareActual(path, directory);
    const edits = [
      [
        "axis swap",
        (x) => {
          [x.positions[0][0], x.positions[0][1]] = [
            x.positions[0][1],
            x.positions[0][0],
          ];
        },
      ],
      [
        "scale",
        (x) => {
          x.positions[0] = x.positions[0].map((n) => n * 2);
        },
      ],
      [
        "vertex order",
        (x) => {
          x.positions.reverse();
        },
      ],
      [
        "triangle winding",
        (x) => {
          x.triangles[0].reverse();
        },
      ],
      [
        "triangle order",
        (x) => {
          x.triangles.reverse();
        },
      ],
      [
        "wrong index",
        (x) => {
          x.triangles[0][0] = 3;
        },
      ],
      [
        "NaN",
        (x) => {
          x.positions[0][0] = NaN;
        },
      ],
    ];
    for (const [name, edit] of edits) {
      const changed = structuredClone(blender.readback);
      edit(changed);
      assert.throws(() => exact(changed), { code: "ERR_ASSERTION" }, name);
    }
  });
});

test("both actual adapters reject digest mismatches before accepting a source", () => {
  assert.equal(typeof threeAdapter.readLocalMeshWithThree, "function");
  withFixture(frozenBytes, (path, directory) => {
    const wrong = "f".repeat(64);
    assert.throws(
      () => threeAdapter.readLocalMeshWithThree(path, wrong),
      /fixture digest mismatch/,
    );
    const result = blenderChild(path, wrong, directory);
    assert.ifError(result.error);
    assert.equal(result.status, 44, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, /fixture digest mismatch/);
  });
});

test("both actual adapters reject nonfinite input even when its digest matches", () => {
  assert.equal(typeof threeAdapter.readLocalMeshWithThree, "function");
  const malformed = Buffer.from(
    frozenBytes.toString("utf8").replace("0.25", "NaN"),
  );
  assert.notEqual(digest(malformed), frozenSha);
  withFixture(malformed, (path, directory) => {
    const sha = digest(malformed);
    assert.throws(
      () => threeAdapter.readLocalMeshWithThree(path, sha),
      SyntaxError,
    );
    const result = blenderChild(path, sha, directory);
    assert.ifError(result.error);
    assert.equal(result.status, 44, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, /nonfinite JSON number/);
  });
});

const authoredFrame = Object.freeze({
  handedness: "right",
  up: "+Y",
  forward: "+Z",
  lengthUnit: "m",
});
const controlPoints = Object.freeze(
  positions.map((point) => Object.freeze([...point])),
);
const authoredPose = (id, translation) =>
  Object.freeze({
    id,
    timeSeconds: 0,
    translation: Object.freeze(translation),
    rotationXYZW: Object.freeze([0, 0, 0, 1]),
  });
const restPose = authoredPose("authored-synthetic-rest", [0, 0, 0]);

// Independently calculated with weights [9,3,3,1], [3,9,1,3],
// [3,1,9,3] and [1,3,3,9], each divided by 16.
// With corner coordinates in eighths, these exact results are multiples of 1/128.
const dyadicPositions = [
  [0.390625, -0.1640625, 0.7265625],
  [0.984375, -0.1796875, 0.4296875],
  [0.046875, 0.1953125, 1.1796875],
  [0.578125, -0.4765625, 1.2890625],
];
const sampleTriangles = [
  [0, 2, 1],
  [1, 2, 3],
];
const generatedSha =
  "d01eecbbdc82b1bad902be8c31195b500bf5afe598a1afc8b1ffe53bb622c81f";
const serialize = (sample) =>
  Buffer.from(JSON.stringify(sample) + "\n", "utf8");

function sample(pose, corners = controlPoints) {
  assert.equal(typeof neutralSampler.sampleBilinearFixture, "function");
  return neutralSampler.sampleBilinearFixture({
    frame: authoredFrame,
    pose,
    controlPoints: corners,
  });
}

test("neutral interior UV sampling matches independent dyadic coordinates and deterministic canonical bytes", () => {
  const before = JSON.stringify(controlPoints);
  const sampled = sample(restPose);
  assert.deepEqual(sampled.positions, dyadicPositions);
  assert.deepEqual(sampled.triangles, sampleTriangles);
  assert.deepEqual(sampled.frame, authoredFrame);
  assert.deepEqual(sampled.pose, restPose);
  for (const node of [
    sampled,
    sampled.frame,
    sampled.pose,
    sampled.pose.translation,
    sampled.pose.rotationXYZW,
    sampled.positions,
    ...sampled.positions,
    sampled.triangles,
    ...sampled.triangles,
  ])
    assert.ok(Object.isFrozen(node));
  assert.deepEqual(serialize(sampled), serialize(sample(restPose)));
  assert.equal(digest(serialize(sampled)), generatedSha);
  assert.equal(JSON.stringify(controlPoints), before);

  const swappedAxes = controlPoints.map(([x, y, z]) => [y, x, z]);
  assert.throws(
    () =>
      assert.deepEqual(
        sample(restPose, swappedAxes).positions,
        dyadicPositions,
      ),
    { code: "ERR_ASSERTION" },
  );
});

test("authored pose perturbation applies only the declared local translation", () => {
  const shifted = authoredPose(
    "authored-synthetic-perturbed",
    [0.5, -0.25, 0.125],
  );
  const sampled = sample(shifted);
  assert.deepEqual(sampled.pose, shifted);
  assert.deepEqual(sampled.positions, [
    [0.890625, -0.4140625, 0.8515625],
    [1.484375, -0.4296875, 0.5546875],
    [0.546875, -0.0546875, 1.3046875],
    [1.078125, -0.7265625, 1.4140625],
  ]);
  assert.deepEqual(sampled.triangles, sampleTriangles);
});

test("one exact serialized neutral sampler output is read independently and unchanged by both native adapters", () => {
  const bytes = serialize(sample(restPose));
  assert.equal(digest(bytes), generatedSha);
  withFixture(bytes, (path, directory) => {
    const three = threeAdapter.readLocalMeshWithThree(path, generatedSha);
    const blender = successfulBlender(
      blenderChild(path, generatedSha, directory),
    );
    assert.equal(three.revision, "185");
    assert.equal(blender.version, "4.3.2");
    assert.equal(blender.background, true);
    assert.equal(three.sourceSha256, generatedSha);
    assert.equal(blender.sourceSha256, generatedSha);
    const expected = { positions: dyadicPositions, triangles: sampleTriangles };
    assert.deepEqual(three.readback, expected);
    assert.deepEqual(blender.readback, expected);
    assert.deepEqual(three.readback, blender.readback);
    assert.deepEqual(readFileSync(path), bytes);
  });
});
