import { pathToFileURL } from "node:url";
import {
  evaluateRose,
  evaluateRoseFixedBasalRims,
} from "../../packages/species/src/rose/index.mjs";

// These are hypothetical linear buffer blends, not evaluations of an authored
// continuous rose. The public evaluators intentionally accept only the keys.
export const fractions = [
  1 / 16,
  2 / 16,
  3 / 16,
  4 / 16,
  5 / 16,
  6 / 16,
  7 / 16,
  8 / 16,
  9 / 16,
  10 / 16,
  11 / 16,
  12 / 16,
  13 / 16,
  14 / 16,
  15 / 16,
];
const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const mix = (a, b, t) => a + (b - a) * t;
const station = (mesh, vertex) => ({
  vertex,
  u: mesh.uv[vertex * 2],
  v: mesh.uv[vertex * 2 + 1],
});

// The face normal follows index order. Each corner is checked separately
// against its unnormalized linearly blended authored normal.
export function auditMeshPair(a, b, t) {
  const correspondence = {
    identity: a.id === b.id && a.role === b.role,
    topology:
      a.positions.length === b.positions.length &&
      a.normals.length === b.normals.length &&
      equal(a.indices, b.indices),
    uv: equal(a.uv, b.uv),
  };
  const result = {
    correspondence,
    faces: 0,
    degenerateFaces: 0,
    nonpositiveCorners: 0,
    failingFaces: 0,
    examples: [],
    thickness: null,
  };
  if (!Object.values(correspondence).every(Boolean)) return result;
  const p = a.positions,
    q = b.positions,
    n = a.normals,
    m = b.normals;
  const positions = new Float64Array(p.length);
  const normals = new Float64Array(n.length);
  for (let i = 0; i < p.length; i++) positions[i] = mix(p[i], q[i], t);
  for (let i = 0; i < n.length; i++) normals[i] = mix(n[i], m[i], t);
  const indices = a.indices;
  for (let i = 0; i < indices.length; i += 3) {
    const v0 = indices[i],
      v1 = indices[i + 1],
      v2 = indices[i + 2];
    const i0 = 3 * v0,
      i1 = 3 * v1,
      i2 = 3 * v2;
    const ax = positions[i1] - positions[i0];
    const ay = positions[i1 + 1] - positions[i0 + 1];
    const az = positions[i1 + 2] - positions[i0 + 2];
    const bx = positions[i2] - positions[i0];
    const by = positions[i2 + 1] - positions[i0 + 1];
    const bz = positions[i2 + 2] - positions[i0 + 2];
    const x = ay * bz - az * by;
    const y = az * bx - ax * bz;
    const z = ax * by - ay * bx;
    const degenerate = Math.hypot(x, y, z) === 0;
    const bad0 =
      0 + x * normals[i0] + y * normals[i0 + 1] + z * normals[i0 + 2] <= 0;
    const bad1 =
      0 + x * normals[i1] + y * normals[i1 + 1] + z * normals[i1 + 2] <= 0;
    const bad2 =
      0 + x * normals[i2] + y * normals[i2 + 1] + z * normals[i2 + 2] <= 0;
    const badCount = Number(bad0) + Number(bad1) + Number(bad2);
    result.faces++;
    if (degenerate) result.degenerateFaces++;
    result.nonpositiveCorners += badCount;
    if (degenerate || badCount) {
      result.failingFaces++;
      if (result.examples.length < 3) {
        const corners = [];
        if (bad0) corners.push(station(a, v0));
        if (bad1) corners.push(station(a, v1));
        if (bad2) corners.push(station(a, v2));
        result.examples.push({ face: i / 3, degenerate, corners });
      }
    }
  }
  if (a.role === "petal" || a.role === "sepal") {
    const half = p.length / 6;
    let min = Infinity,
      max = -Infinity,
      maxAbsChange = 0,
      maxAbsDeviationFromEndpointLinear = 0,
      worst = null;
    for (let v = 0; v < half; v++) {
      const i = v * 3,
        j = (v + half) * 3;
      const start = Math.hypot(
        mix(p[i], p[i], 0) - mix(p[j], p[j], 0),
        mix(p[i + 1], p[i + 1], 0) - mix(p[j + 1], p[j + 1], 0),
        mix(p[i + 2], p[i + 2], 0) - mix(p[j + 2], p[j + 2], 0),
      );
      const end = Math.hypot(
        mix(q[i], q[i], 0) - mix(q[j], q[j], 0),
        mix(q[i + 1], q[i + 1], 0) - mix(q[j + 1], q[j + 1], 0),
        mix(q[i + 2], q[i + 2], 0) - mix(q[j + 2], q[j + 2], 0),
      );
      const current = Math.hypot(
        positions[i] - positions[j],
        positions[i + 1] - positions[j + 1],
        positions[i + 2] - positions[j + 2],
      );
      const change = current - start;
      const deviation = current - mix(start, end, t);
      min = Math.min(min, current);
      max = Math.max(max, current);
      maxAbsChange = Math.max(maxAbsChange, Math.abs(change));
      if (Math.abs(deviation) > maxAbsDeviationFromEndpointLinear) {
        maxAbsDeviationFromEndpointLinear = Math.abs(deviation);
        worst = { ...station(a, v), start, end, current, deviation };
      }
    }
    result.thickness = {
      stations: half,
      min,
      max,
      maxAbsChange,
      maxAbsDeviationFromEndpointLinear,
      worst,
    };
  }
  return result;
}

export function auditKeys(keys, samples = fractions) {
  const segments = [];
  for (let k = 0; k < keys.length - 1; k++) {
    const left = keys[k],
      right = keys[k + 1];
    const rightById = new Map(right.meshes.map((m) => [m.id, m]));
    const leftIds = new Set(left.meshes.map((m) => m.id));
    const missingLeft = right.meshes
      .filter((m) => !leftIds.has(m.id))
      .map((m) => m.id);
    const missingRight = left.meshes
      .filter((m) => !rightById.has(m.id))
      .map((m) => m.id);
    const duplicateIds = [left, right].map(
      (sample) =>
        sample.meshes.length - new Set(sample.meshes.map((m) => m.id)).size,
    );
    const segment = {
      from: left.bloom,
      to: right.bloom,
      missingLeft,
      missingRight,
      duplicateIds,
      samples: [],
    };
    for (const fraction of samples) {
      const sample = {
        fraction,
        bloom: mix(left.bloom, right.bloom, fraction),
        faces: 0,
        degenerateFaces: 0,
        nonpositiveCorners: 0,
        failingFaces: 0,
        correspondenceFailures: [],
        organs: [],
      };
      for (const a of left.meshes) {
        const b = rightById.get(a.id);
        if (!b) continue;
        const result = auditMeshPair(a, b, fraction);
        if (!Object.values(result.correspondence).every(Boolean))
          sample.correspondenceFailures.push({
            id: a.id,
            ...result.correspondence,
          });
        for (const name of [
          "faces",
          "degenerateFaces",
          "nonpositiveCorners",
          "failingFaces",
        ])
          sample[name] += result[name];
        if (result.failingFaces || result.thickness)
          sample.organs.push({ id: a.id, role: a.role, ...result });
      }
      segment.samples.push(sample);
    }
    segments.push(segment);
  }
  return segments;
}

export function report() {
  const keys = [0, 0.5, 1];
  return {
    interpretation:
      "Hypothetical linear interpolation of exact-key position and normal buffers; not authored continuous evaluator behavior. Thickness is Euclidean paired-skin distance in metres; deviation compares it with linear interpolation of endpoint distances. Zero-area and nonpositive ordered-face/corner-normal dot products are reported without tolerance.",
    fractions,
    original: auditKeys(keys.map((bloom) => evaluateRose({ bloom }))),
    fixedBasalRims: auditKeys(
      keys.map((bloom) => evaluateRoseFixedBasalRims({ bloom })),
    ),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(report(), null, 2));
