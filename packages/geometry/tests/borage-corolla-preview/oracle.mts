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
const { BufferGeometry, Float32BufferAttribute, Vector3, Matrix3, Matrix4 } =
  await import("three");

export const sourceOrdinals = [0, 1, 4, 7, 10, 13] as const;
export type Quality = "overview" | "low" | "medium" | "high" | "ultra";
export function oracle(quality: Quality, bloom: number) {
  return oracleSurfaces(quality, bloom, sourceOrdinals);
}

function oracleSurfaces(
  quality: Quality,
  bloom: number,
  ordinals: readonly number[],
) {
  return ordinals.map((ordinal) => {
    const surface = BORAGE_MODEL.surfaces[ordinal];
    assert.equal(surface.cluster, 1, `frozen surface ${ordinal}/cluster`);
    assert.equal(surface.delay, 0, `frozen surface ${ordinal}/delay`);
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

const calyxSurfaceOrdinals = [2, 3, 5, 6, 8, 9, 11, 12, 14, 15] as const;

export function oracleCalyxSurfaces(quality: Quality, bloom: number) {
  // The unit folded and pressure deltas isolate the two coefficients in
  // the real CPU evaluator without copying its easing or subtracting twice.
  // Only this coefficient probe uses unit pressure; the shell comparison is unpressed.
  const probe = new BufferGeometry();
  const start = new Float32BufferAttribute([0], 1);
  probe.setAttribute("lcBloomStart", start);
  probe.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
  probe.setAttribute(
    "lcClosedPosition",
    new Float32BufferAttribute([1, 0, 0], 3),
  );
  probe.setAttribute(
    "lcPressedPosition",
    new Float32BufferAttribute([0, 1, 0], 3),
  );
  const uniforms = {
    uBatchBloom: { value: bloom },
    uBatchPressure: { value: 1 },
  };
  const target = new Vector3();
  const matrix = new Matrix4();
  const result = oracleSurfaces(quality, bloom, calyxSurfaceOrdinals).map(
    (shell) => {
      start.setX(0, shell.bloomStart);
      // These open-sided UV grids run u=0..1 per row, once for each shell side.
      const columns =
        shell.uv.findIndex((u, i) => i % 2 === 0 && u === 1) / 2;
      const { x: closedWeight, y: openWeight } = surfaceBatchVertex(
        probe,
        0,
        uniforms,
        target,
        matrix,
      );
      return {
        descriptor: BORAGE_MODEL.surfaces[shell.sourceSurfaceOrdinal],
        shell,
        columns,
        rows: shell.uv.length / (4 * (columns + 1)) - 1,
        openWeight,
        closedWeight,
      };
    },
  );
  probe.dispose();
  return result;
}

export function oracleCalyxBristles() {
  return [13, 17, 21, 25, 29].map((sourceOrganOrdinal, lobe) => {
    const carrierSurfaceOrdinal = calyxSurfaceOrdinals[2 * lobe + 1];
    // The frozen bristle's authored UV is private to the first cyme node's
    // closure. That node's loop index is zero, so the index term vanishes.
    const rootUV = [0.5, 0.36 + ((lobe * 7) % 5) * 0.08] as const;
    return {
      sourceOrganOrdinal,
      carrierSurfaceOrdinal,
      rootUV,
      organ: BORAGE_MODEL.organs[sourceOrganOrdinal],
      carrierSample: BORAGE_MODEL.surfaces[carrierSurfaceOrdinal].sample,
    };
  });
}

// A deliberately different path for the negative control. Analytic stage sampling
// must not be mistaken for the production endpoint-shell morph.
export function analyticLobePoint(stage: number) {
  return BORAGE_MODEL.surfaces[1].sample(0.5, 0.5, stage);
}
