import assert from "node:assert/strict";
import type { Vec3 } from "../../lib/flowers/types";
import { holdout, keys, stages, sha, type Fixture } from "./source";
import {
  makeGrid,
  checkGrid,
  emit,
  verifyStage,
  sub,
  cross,
  length,
  lerp,
  type Grid,
  type Stage,
  type UV,
} from "./grid";

export const protocol = {
  keys,
  holdout,
  stages,
  domain:
    "semantic u,v in [0,1]; one physical u=0 on tube; +1 only for seam audit",
  plan: "split max 3-key midpoint chord over quarter stations in U; exact ties first lower V; shared rows, fixed U; no held-out samples",
  probe:
    "Cartesian U i/120; V j/140 plus j/16; both axes also 2^-k and 1-2^-k, k=7..14 for boundary curvature; unique canonical sites",
  normals:
    "oriented flat triangles vs centered source differences, one-sided at limits, periodic U wrap; exact diagonal uses first triangle",
  h: 2 ** -16,
  scale:
    "orthographic XY and ZY; common per-fixture training-key source AABB diagonal spans 80% of a 1024x1024 viewport",
  pixels: 1024,
  fill: 0.8,
  output:
    "binary64 authored source, parameter location and scoring; first-cast binary32 xyz and checked UVs; physical indices with original diagonal",
  units: {
    xyz: "authored coordinate units, not calibrated physical units",
    relative: "fraction of the common source AABB diagonal at training probes",
    xy: "projected pixels in the XY orthographic view",
    zy: "projected pixels in the ZY orthographic view",
    degrees: "degrees between oriented triangle and source normals",
  },
  normalAngleComparisonSlackDegrees: 0.001,
  relativeTolerance:
    "The pair can differ by up to twice the profile's XYZ cast bound from rounding alone; normalize by its reference diagonal or scale to projected pixels. Normal-angle slack is numerical, not a visual threshold.",
  decision:
    "Reject regression beyond numerical slack in any key or holdout maximum/RMS spatial, view, angle or landmark error, or any change in normal coverage. Require worst-stage maximum spatial improvement beyond slack. At equal output, adaptive is eligible for review only at no greater observed plan+emit calls. At a shared cap, quality eligibility does not imply equal observed work or justify extra work.",
  equalBudget:
    "Use adaptive plan+emit as a shared cap. Keep U fixed and take the largest uniform V segment count within the cap that exactly contains every locked V station; keep the original grid if none larger qualifies. Do not spend residual calls or include oracle/verification in the cap.",
  morph:
    "5/16 vs key interpolation of emitted 0 and .5 nodes with fraction .625, reported independently of spatial error",
  work: "counts direct source UV evaluations, not time. Planning memoizes training stations only. Each side freshly emits and verifies all stages; shared view-frame calls counted once. Each score probe uses one position and four finite-difference source calls. Hash parity, harness checks, fixed #609 shell construction and four cached pose callbacks are outside the paired measurement.",
};
const h = protocol.h;
const unit = (v: Vec3) => {
  const n = length(v);
  return n > 0 ? (v.map((c) => c / n) as Vec3) : null;
};
const clock = (x: number) => (x < 0 ? x + 1 : x > 1 ? x - 1 : x);
export function normal(s: Fixture, u: number, v: number, t: number) {
  const lo = s.periodic ? clock(u - h) : Math.max(0, u - h),
    hi = s.periodic ? clock(u + h) : Math.min(1, u + h);
  const du = sub(s.sample(hi, v, t), s.sample(lo, v, t)),
    dv = sub(
      s.sample(u, Math.min(v + h, 1), t),
      s.sample(u, Math.max(0, v - h), t),
    );
  return unit(cross(du, dv));
}
export const projection = ([x, y, z]: Vec3, k: number) => [
  k * Math.hypot(x, y),
  k * Math.hypot(z, y),
];
function interval(axis: number[], p: number, periodic = false) {
  const end = axis.length - Number(!periodic);
  let i = 0;
  while (i + 1 < end && p >= axis[i + 1]) i++;
  return [i, (p - axis[i]) / ((axis[i + 1] ?? 1) - axis[i])];
}
export function interpolate(g: Grid, stage: Stage, u: number, v: number) {
  const periodic = g.u[g.u.length - 1] !== 1;
  const [i, x] = interval(g.u, u, periodic),
    [j, y] = interval(g.v, v);
  const k = 6 * (j * (g.u.length - Number(!periodic)) + i) + (y <= x ? 0 : 3);
  const a = stage.xyz[g.indices[k]],
    b = stage.xyz[g.indices[k + 1]],
    c = stage.xyz[g.indices[k + 2]];
  const wb = y <= x ? x - y : x,
    wc = y <= x ? y : y - x;
  const point = a.map(
    (n, m) => n * (1 - Math.max(x, y)) + b[m] * wb + c[m] * wc,
  ) as Vec3;
  const n = unit(cross(sub(b, a), sub(c, a)));
  assert.ok(n, "degenerate triangle");
  return { point, normal: n };
}
function probes(s: Fixture) {
  const edge = Array.from({ length: 8 }, (_, i) => 2 ** (-7 - i)).flatMap(
    (x) => [x, 1 - x],
  );
  const sites = (...steps: number[]) =>
    [
      ...new Set([
        ...edge,
        ...steps.flatMap((n) => Array.from({ length: n + 1 }, (_, i) => i / n)),
      ]),
    ].sort((a, b) => a - b);
  const cols = sites(120).filter((x) => !s.periodic || x !== 1);
  return sites(140, 16).flatMap((y) => cols.map((x) => [x, y] as UV));
}
function accumulator() {
  let min = Infinity,
    max = -Infinity,
    n = 0,
    sum = 0,
    at: UV = [0, 0];
  return {
    add(d: number, uv: UV) {
      assert.ok(Number.isFinite(d) && d >= 0, "invalid sample");
      n++;
      sum += d * d;
      if (d > max) {
        max = d;
        at = uv;
      }
      min = Math.min(min, d);
    },
    result() {
      assert.ok(n);
      return { n, min, max, rms: Math.sqrt(sum / n), at };
    },
  };
}
function score(s: Fixture, g: Grid, stage: Stage, uvs: UV[], diag: number) {
  const [xyz, xy, zy, degrees] = Array.from({ length: 4 }, accumulator);
  const lines = [
    ...s.fixedU.map((x) => "u=" + x),
    ...s.fixedV.map((y) => "v=" + y),
  ];
  const landmarks = Object.fromEntries(
    lines.map((key) => [key, accumulator()]),
  );
  let singular = 0;
  for (const uv of uvs) {
    const [u, v] = uv,
      measured = interpolate(g, stage, u, v);
    const err = sub(measured.point, s.sample(u, v, stage.t)),
      d = length(err);
    const [front, side] = projection(
      err,
      (protocol.pixels * protocol.fill) / diag,
    );
    xyz.add(d, uv);
    xy.add(front, uv);
    zy.add(side, uv);
    if (s.fixedU.includes(u)) landmarks["u=" + u].add(d, uv);
    if (s.fixedV.includes(v)) landmarks["v=" + v].add(d, uv);
    const n = normal(s, u, v, stage.t),
      m = measured.normal;
    if (!n) singular++;
    else
      degrees.add(
        (Math.atan2(
          length(cross(n, m)),
          n[0] * m[0] + n[1] * m[1] + n[2] * m[2],
        ) *
          180) /
          Math.PI,
        uv,
      );
  }
  const pos = xyz.result();
  return {
    t: stage.t,
    xyz: pos,
    relative: { max: pos.max / diag, rms: pos.rms / diag },
    xy: xy.result(),
    zy: zy.result(),
    degrees: degrees.result(),
    singular,
    lines: Object.fromEntries(
      lines.map((key) => [key, landmarks[key].result()]),
    ),
  };
}
function evaluate(s: Fixture, g: Grid, uvs: UV[], diag: number, rows: number) {
  const topology = checkGrid(s, g, rows);
  const frames = stages.map((t) => emit(s, g, t));
  const checks = frames.map((m, i) =>
    verifyStage(s, g, topology, m, stages[i]),
  );
  const scores = frames.map((m) => score(s, g, m, uvs, diag));
  const morph = accumulator();
  for (const [i, uv] of g.uv.entries()) {
    const keyBlend = lerp(frames[0].xyz[i], frames[1].xyz[i], holdout / 0.5);
    morph.add(length(sub(keyBlend, frames[3].xyz[i])), uv);
  }
  const emitted = g.uv.length * frames.length,
    probes = uvs.length * frames.length;
  const oracle = 5 * probes,
    verify = checks.reduce((n, c) => n + c.checkCalls, 0);
  const planPlusEmit = g.scoutCalls + emitted;
  const worst = (
    metric: "xyz" | "xy" | "zy" | "degrees",
    training: boolean,
  ) => {
    const pool = training ? scores.slice(0, 3) : scores;
    const peak = pool.reduce((a, b) =>
      a[metric].max >= b[metric].max ? a : b,
    );
    return { t: peak.t, max: peak[metric].max, at: peak[metric].at };
  };
  const summary = (training: boolean) => ({
    xyz: worst("xyz", training),
    xy: worst("xy", training),
    zy: worst("zy", training),
    degrees: worst("degrees", training),
  });
  return {
    topology,
    checks,
    u: g.u,
    v: g.v,
    scores,
    morph: morph.result(),
    worstKeys: summary(true),
    worstAll: summary(false),
    budget: {
      vertices: g.uv.length,
      triangles: g.indices.length / 3,
      indexEntries: g.indices.length,
      emitted,
      planning: g.scoutCalls,
      planPlusEmit,
      probes,
      oracle,
      verify,
      allExceptSharedFrame: planPlusEmit + oracle + verify,
    },
  };
}
function compareQuality(
  adaptive: ReturnType<typeof evaluate>,
  uniform: ReturnType<typeof evaluate>,
  comparisonSlack: Record<"xyz" | "xy" | "zy" | "degrees", number>,
) {
  const regressions: string[] = [];
  for (const [i, a] of adaptive.scores.entries()) {
    const b = uniform.scores[i];
    for (const stat of ["max", "rms"] as const) {
      for (const metric of ["xyz", "xy", "zy", "degrees"] as const) {
        if (a[metric][stat] > b[metric][stat] + comparisonSlack[metric])
          regressions.push(a.t + ":" + metric + "." + stat);
      }
      for (const name of Object.keys(b.lines))
        if (a.lines[name][stat] > b.lines[name][stat] + comparisonSlack.xyz)
          regressions.push(a.t + ":" + name + "." + stat);
    }
    if (a.singular !== b.singular) regressions.push(a.t + ":normal coverage");
  }
  const gain =
    adaptive.worstAll.xyz.max + comparisonSlack.xyz < uniform.worstAll.xyz.max;
  return { regressions, gain };
}

export function compare(s: Fixture) {
  let calls = 0;
  const measured = {
    ...s,
    sample: (u: number, v: number, t: number) => {
      calls++;
      return s.sample(u, v, t);
    },
  };
  const scout = {
    ...s,
    sample: (u: number, v: number, t: number) => {
      assert.ok(
        keys.some((key) => key === t),
        "withheld stage seen during planning",
      );
      return measured.sample(u, v, t);
    },
  };
  const uniformGrid = makeGrid(scout, false),
    adaptiveGrid = makeGrid(scout, true);
  assert.equal(calls, uniformGrid.scoutCalls + adaptiveGrid.scoutCalls);
  const callsPerUniformRow = uniformGrid.u.length * stages.length;
  const cap = adaptiveGrid.scoutCalls + adaptiveGrid.uv.length * stages.length;
  const maxRows = Math.floor(cap / callsPerUniformRow) - 1;
  let uniformRows = maxRows;
  // Choose the closest grid from below without allocating rejected axes.
  // Compare i/n directly with the stored station, not rounded products.
  while (
    uniformRows > s.rows &&
    !s.fixedV.every((v) => Math.round(v * uniformRows) / uniformRows === v)
  )
    uniformRows--;
  const uvs = probes(s),
    lo = [Infinity, Infinity, Infinity],
    hi = lo.map((x) => -x);
  for (const t of keys)
    for (const [u, v] of uvs) {
      measured.sample(u, v, t).forEach((c, k) => {
        lo[k] = Math.min(lo[k], c);
        hi[k] = Math.max(hi[k], c);
      });
    }
  const diag = Math.hypot(...hi.map((c, i) => c - lo[i]));
  assert.ok(diag > 0 && Number.isFinite(diag));
  const uniform = evaluate(measured, uniformGrid, uvs, diag, s.rows),
    adaptive = evaluate(measured, adaptiveGrid, uvs, diag, s.rows);
  const reusesOriginal = uniformRows === s.rows;
  const budgetUniform = reusesOriginal
    ? uniform
    : evaluate(
        measured,
        makeGrid(s, false, uniformRows),
        uvs,
        diag,
        uniformRows,
      );
  const unused = cap - budgetUniform.budget.planPlusEmit;
  assert.ok(unused >= 0, "uniform emission exceeds shared cap");
  assert.equal(
    calls,
    uvs.length * keys.length +
      uniform.budget.allExceptSharedFrame +
      adaptive.budget.allExceptSharedFrame +
      (reusesOriginal ? 0 : budgetUniform.budget.allExceptSharedFrame),
    "source call ledger",
  );
  const slack = 2 * s.castBudget,
    pixels = (protocol.pixels * protocol.fill) / diag;
  const comparisonSlack = {
    xyz: slack,
    xy: pixels * slack,
    zy: pixels * slack,
    degrees: protocol.normalAngleComparisonSlackDegrees,
  };
  const { regressions, gain } = compareQuality(
    adaptive,
    uniform,
    comparisonSlack,
  );
  const budgetQuality = reusesOriginal
    ? { regressions, gain }
    : compareQuality(adaptive, budgetUniform, comparisonSlack);
  const extra = adaptive.budget.planPlusEmit - uniform.budget.planPlusEmit;
  const verdict =
    !regressions.length && gain && extra <= 0
      ? "eligible for review"
      : "retain uniform";
  return {
    id: s.id,
    profile: {
      columns: s.columns,
      rows: s.rows,
      floor: s.floor,
      periodic: s.periodic,
      fixedU: s.fixedU,
      fixedV: s.fixedV,
      firstCastPositionLimit: s.castBudget,
    },
    diag,
    lo,
    hi,
    calls,
    sharedFrameCalls: uvs.length * keys.length,
    sites: uvs.length,
    probeHash: sha(JSON.stringify(uvs)),
    pixelsPerSourceUnit: pixels,
    comparisonSlack,
    relativeSlack: slack / diag,
    uniform,
    adaptive,
    equalBudget: {
      cap,
      callsPerUniformRow,
      uniformRows,
      maxRows,
      unused,
      exactWorkMatch: unused === 0,
      reusesOriginal,
      choice: reusesOriginal
        ? "original grid is best uniform within budget"
        : "largest station-preserving uniform grid within budget",
      uniform: budgetUniform,
      eligibility: {
        ...budgetQuality,
        adaptiveQualifiesAtCap:
          budgetQuality.gain && !budgetQuality.regressions.length,
        adaptiveUsesNoMoreCalls: unused === 0,
      },
    },
    regressions,
    gain,
    extra,
    verdict,
  };
}
