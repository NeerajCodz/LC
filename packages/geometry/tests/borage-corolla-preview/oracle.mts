import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const root = new URL("../../../../", import.meta.url);
const require = createRequire(import.meta.url);
const manifest = JSON.parse(
  await readFile(new URL("frozen-sources.json", import.meta.url), "utf8"),
);
for (const [path, expected] of Object.entries(manifest.sha256)) {
  const bytes = await readFile(new URL(path, root));
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest === expected) continue;
  const text = bytes.toString("utf8").replaceAll("\r\n", "\n");
  const exactCrlf = bytes.equals(Buffer.from(text.replaceAll("\n", "\r\n")));
  assert.equal(
    exactCrlf ? createHash("sha256").update(text).digest("hex") : digest,
    expected,
    `Frozen oracle drift: ${path}`,
  );
}
const threeEntry = require.resolve("three");
const threeManifest = JSON.parse(
  await readFile(new URL("../package.json", pathToFileURL(threeEntry)), "utf8"),
);
assert.equal(
  threeManifest.version,
  manifest.three,
  "Oracle requires frozen Three.js version",
);

// Dynamic imports follow the hash/version guards: this is the real frozen evaluator,
// not a second transcription of the new buffer sampler.
const { BORAGE_MODEL } =
  await import("../../../../components/flowers/borage/borageGeometry.js");
const { specimenGeometry } =
  await import("../../../../lib/three/specimenModel.js");
const { createSurfaceBatch } =
  await import("../../../../lib/three/surfaceBatch.js");
const { surfaceBatchVertex, surfaceBatchNormal } =
  await import("../../../../lib/three/surfaceBatchPose.js");
const { Vector3, Matrix3, Matrix4 } = await import("three");

export const sourceOrdinals = [0, 1, 4, 7, 10, 13] as const;
export type Quality = "overview" | "low" | "medium" | "high" | "ultra";
export function oracle(quality: Quality, bloom: number) {
  return sourceOrdinals.map((ordinal) => {
    const surface = BORAGE_MODEL.surfaces[ordinal];
    assert.equal(surface.cluster, 1);
    assert.equal(surface.delay, 0);
    const geometry = specimenGeometry(surface, quality);
    const batch = createSurfaceBatch(
      [{ surface, index: ordinal }],
      undefined,
      quality,
    );
    const position = new Float32Array(geometry.getAttribute("position").array);
    const closedPosition = new Float32Array(
      geometry.morphAttributes.position![0].array,
    );
    const normal = new Float32Array(geometry.getAttribute("normal").array);
    const closedNormal = new Float32Array(
      geometry.morphAttributes.normal![0].array,
    );
    const evaluatedPosition = new Float32Array(position.length);
    const evaluatedNormal = new Float32Array(position.length);
    const target = new Vector3(),
      matrix = new Matrix4(),
      normalMatrix = new Matrix3();
    const uniforms = {
      uBatchBloom: { value: bloom },
      uBatchPressure: { value: 0 },
    };
    for (let i = 0; i < position.length / 3; i++) {
      surfaceBatchVertex(batch, i, uniforms, target, matrix).toArray(
        evaluatedPosition,
        i * 3,
      );
      surfaceBatchNormal(batch, i, uniforms, target, normalMatrix).toArray(
        evaluatedNormal,
        i * 3,
      );
    }
    const result = {
      sourceSurfaceOrdinal: ordinal,
      name: surface.name,
      role: surface.role,
      periodic: surface.periodic ?? false,
      thickness: surface.thickness,
      bloomStart: batch.getAttribute("lcBloomStart").getX(0),
      index: new Uint16Array(geometry.index!.array),
      uv: new Float32Array(geometry.getAttribute("uv").array),
      color: new Float32Array(geometry.getAttribute("color").array),
      tissueSide: new Float32Array(geometry.getAttribute("tissueSide").array),
      position,
      normal,
      closedPosition,
      closedNormal,
      evaluatedPosition,
      evaluatedNormal,
    };
    geometry.dispose();
    batch.dispose();
    return result;
  });
}

// A deliberately different path for the negative control. Analytic stage sampling
// must not be mistaken for the production endpoint-shell morph.
export function analyticLobePoint(stage: number) {
  return BORAGE_MODEL.surfaces[1].sample(0.5, 0.5, stage);
}
